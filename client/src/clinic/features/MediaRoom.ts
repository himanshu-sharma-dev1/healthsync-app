import { io, type Socket } from 'socket.io-client';
import { api, appointment, token, apiRoot } from '../api';

export type MediaStatus = { mic: boolean; camera: boolean; sharing: boolean };

export class MediaRoom {
  peer?: RTCPeerConnection;
  socket?: Socket;
  local?: MediaStream;
  shared?: MediaStream;
  closed = false;
  audio?: AudioContext;
  recorder?: AudioWorkletNode;
  remoteStream?: MediaStream;
  constructor(
    private id: string,
    private isDoctor: boolean,
    private localVideo: HTMLVideoElement,
    private remoteVideo: HTMLVideoElement,
    private state: (s: string) => void,
    private fail: (s: string) => void,
    private setShared: (b: boolean) => void,
    private consentChanged: (enabled: boolean) => void,
    private receivedStatus: (status: MediaStatus | undefined) => void,
  ) {}
  async preview(audioOnly: boolean) {
    if (!navigator.mediaDevices) throw new Error('Camera access needs HTTPS and browser permission.');
    let stream: MediaStream;
    try {
      stream = await navigator.mediaDevices.getUserMedia({ video: !audioOnly, audio: true });
    } catch (err) {
      if (err instanceof DOMException && err.name === 'NotAllowedError')
        throw new Error(
          audioOnly
            ? 'Allow microphone access in your browser, then choose Audio only again.'
            : 'Allow camera and microphone access in your browser, or try Audio only with a microphone.',
        );
      throw new Error(
        audioOnly
          ? 'Microphone unavailable. Check the selected device and try again.'
          : 'Camera or microphone unavailable. Close any other app using the device or try Audio only.',
      );
    }
    if (this.closed) {
      stream.getTracks().forEach((t) => t.stop());
      return;
    }
    this.local = stream;
    this.localVideo.srcObject = stream;
    for (const track of stream.getTracks())
      track.onended = () => {
        if (this.closed) return;
        this.publishStatus();
        this.state('Interrupted');
        this.fail('A device disconnected. Reconnect or try audio only.');
      };
    this.state('Preview ready');
  }
  publishStatus() {
    if (!this.socket?.connected) return;
    const live = (track?: MediaStreamTrack) => !!track && track.enabled && track.readyState === 'live';
    this.socket.emit('media', {
      mic: live(this.local?.getAudioTracks()[0]),
      camera: live(this.local?.getVideoTracks()[0]),
      sharing: live(this.shared?.getVideoTracks()[0]),
    });
  }
  resetPeer() {
    this.receivedStatus(undefined);
    const pc = this.peer;
    this.peer = undefined;
    if (this.shared) {
      this.shared.getTracks().forEach((t) => t.stop());
      this.shared = undefined;
      this.setShared(false);
    }
    pc?.close();
    this.remoteVideo.srcObject = null;
    this.remoteStream = undefined;
  }
  async join() {
    const { iceServers } = await api<{ iceServers: RTCIceServer[] }>('/video/create-room', {
      appointmentId: this.id,
    });
    if (this.closed || !this.local) return;
    const socket = io({
      path: apiRoot() + '/socket.io',
      auth: { token: token(), id: this.id },
      transports: ['websocket'],
      forceNew: true,
    });
    this.state('Joining room');
    this.socket = socket;
    const handler = (e: unknown) => this.fail(e instanceof Error ? e.message : 'Unable to connect media');
    const prepare = () => {
      this.resetPeer();
      const pc = new RTCPeerConnection({ iceServers });
      this.peer = pc;
      this.remoteStream = new MediaStream();
      this.remoteVideo.srcObject = this.remoteStream;
      const video = this.shared?.getVideoTracks()[0] || this.local?.getVideoTracks()[0];
      for (const track of this.local!.getAudioTracks()) pc.addTrack(track, this.local!);
      if (video) pc.addTrack(video, this.local!);
      else pc.addTransceiver('video', { direction: 'recvonly' });
      pc.ontrack = (e) => {
        if (this.peer === pc) {
          this.remoteStream!.addTrack(e.track);
          this.remoteVideo
            .play()
            .catch(() => this.fail('Use the video controls to enable audio playback.'));
        }
      };
      pc.onicecandidate = (e) => {
        if (e.candidate && this.peer === pc) socket.emit('signal', e.candidate.toJSON());
      };
      pc.onconnectionstatechange = () => {
        if (this.peer !== pc) return;
        const state = pc.connectionState;
        if (state === 'connected') this.state('Connected');
        if (state === 'disconnected' || state === 'failed') this.state('Interrupted');
      };
      return pc;
    };
    let pending: RTCIceCandidateInit[] = [];
    socket.on('connect', () => {
      this.fail('');
      this.state('Waiting for the other participant');
    });
    socket.on('media', (status: MediaStatus) => this.receivedStatus(status));
    socket.on('consent', (enabled: boolean) => {
      if (!enabled) this.stopCapture();
      this.consentChanged(enabled);
    });
    socket.on('connect_error', (e) => {
      this.state('Interrupted');
      handler(e);
    });
    socket.on('disconnect', () => {
      this.resetPeer();
      if (!this.closed) this.state('Interrupted');
    });
    socket.on('closed', (msg) => {
      this.stop();
      this.state('Closed');
      this.fail(msg);
    });
    socket.on('left', () => {
      this.resetPeer();
      this.state('Waiting for the other participant');
    });
    socket.on('ready', () => {
      pending = [];
      const pc = prepare();
      this.publishStatus();
      this.state('Connecting media');
      if (this.isDoctor)
        pc.setLocalDescription()
          .then(() => socket.emit('signal', pc.localDescription))
          .catch(handler);
    });
    const signal = async (msg: RTCSessionDescriptionInit | RTCIceCandidateInit) => {
      const pc = this.peer;
      if (!pc) return;
      if ('type' in msg) {
        await pc.setRemoteDescription(msg);
        for (const candidate of pending) await pc.addIceCandidate(candidate);
        pending = [];
        if (msg.type === 'offer') {
          await pc.setLocalDescription();
          socket.emit('signal', pc.localDescription);
        }
      } else if (!pc.remoteDescription) pending.push(msg);
      else await pc.addIceCandidate(msg);
    };
    socket.on('signal', (msg) => signal(msg).catch(handler));
  }
  async share() {
    const original = this.peer;
    const sender = original?.getSenders().find((s) => s.track?.kind === 'video');
    if (!sender) return;
    const restore = async () => {
      this.shared?.getTracks().forEach((t) => t.stop());
      this.shared = undefined;
      this.setShared(false);
      if (!this.closed && this.peer === original) {
        await sender.replaceTrack(this.local!.getVideoTracks()[0]);
        this.publishStatus();
      }
    };
    if (this.shared) return restore();
    const stream = await navigator.mediaDevices.getDisplayMedia({ video: true });
    if (this.closed || this.peer !== original) {
      stream.getTracks().forEach((t) => t.stop());
      return;
    }
    this.shared = stream;
    const track = stream.getVideoTracks()[0];
    track.onended = () => restore().catch(() => this.fail('Restart camera to resume sharing.'));
    try {
      await sender.replaceTrack(track);
      this.setShared(true);
      this.publishStatus();
    } catch (error) {
      stream.getTracks().forEach((t) => t.stop());
      this.shared = undefined;
      throw error;
    }
  }
  async capture() {
    const audio = new AudioContext({ sampleRate: 16000 });
    this.audio = audio;
    try {
      await audio.audioWorklet.addModule('/audio-capture.js');
      await audio.resume();
    } catch (error) {
      this.stopCapture();
      throw error;
    }
    if (this.audio !== audio) return;
    const recorder = new AudioWorkletNode(audio, 'clinic-capture');
    recorder.port.onmessage = (e) => {
      api(appointment(this.id, 'speech'), new Blob([e.data])).catch(() =>
        this.fail('Transcript segment unavailable. Check consent and connection.'),
      );
    };
    audio.createMediaStreamSource(this.local!).connect(recorder);
    this.recorder = recorder;
  }
  stopCapture(finish = false) {
    // Only an explicit stop with consent still active may send the final fragment.
    if (this.recorder) {
      if (finish) this.recorder.port.postMessage('finish');
      else {
        this.recorder.port.onmessage = null;
        this.recorder.port.close();
      }
    }
    this.recorder?.disconnect();
    this.recorder = undefined;
    this.audio?.close();
    this.audio = undefined;
  }
  stop() {
    this.closed = true;
    this.stopCapture();
    this.socket?.disconnect();
    this.resetPeer();
    for (const stream of [this.local, this.shared]) stream?.getTracks().forEach((t) => t.stop());
    this.localVideo.srcObject = null;
    this.local = undefined;
  }
}
