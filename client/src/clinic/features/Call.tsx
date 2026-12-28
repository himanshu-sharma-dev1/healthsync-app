import { useEffect, useRef, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { MediaRoom } from './MediaRoom';
import { Mic, MicOff, MonitorUp, PhoneOff, Video, VideoOff } from 'lucide-react';
import { api, appointment, useAction, useClinic, when } from '../api';
import type { Visit } from '../types';
import { Avatar, Panel, Problem, Status } from '../ui';
import { Thread } from './Lists';
import { Editor } from './Visit';
import { VisitHistory } from './History';

function Duration() {
  const [elapsed, setElapsed] = useState(0);
  useEffect(() => {
    const connectedAt = Date.now();
    const timer = setInterval(() => setElapsed(Math.floor((Date.now() - connectedAt) / 1000)), 1000);
    return () => clearInterval(timer);
  }, []);
  return (
    <time className="call-timer">
      {String(Math.floor(elapsed / 60)).padStart(2, '0')}:{String(elapsed % 60).padStart(2, '0')}
    </time>
  );
}
export function Call({ v }: { v: Visit }) {
  const { me, open } = useClinic();
  const cache = useQueryClient();
  const doctor = me.role === 'doctor';
  const local = useRef<HTMLVideoElement>(null),
    remote = useRef<HTMLVideoElement>(null);
  const room = useRef<MediaRoom | null>(null);
  const [state, setState] = useState('Device check'),
    [failure, fail] = useState('');
  const [muted, mute] = useState(false),
    [hidden, hide] = useState(false),
    [audioOnly, audio] = useState(false);
  const [sharing, setShared] = useState(false),
    [recording, record] = useState(false);
  const { busy, run, error } = useAction();
  useEffect(() => () => room.current?.stop(), []);
  useEffect(() => {
    if (!v.consent || v.status !== 'in-progress' || state !== 'Connected') {
      room.current?.stopCapture();
      record(false);
    }
  }, [v.consent, v.status, state]);
  const preview = (only: boolean) =>
    run(async () => {
      room.current?.stop();
      fail('');
      mute(false);
      hide(only);
      audio(only);
      setShared(false);
      record(false);
      setState('Device check');
      const media = new MediaRoom(
        v.id,
        doctor,
        local.current!,
        remote.current!,
        setState,
        fail,
        setShared,
        (consent) => {
          if (!consent) record(false);
          cache.setQueryData<Visit[]>(['/appointments'], (rows) =>
            rows?.map((row) => (row.id === v.id ? { ...row, consent } : row)),
          );
        },
      );
      room.current = media;
      await media.preview(only);
    });
  function toggle(kind: 'video' | 'audio') {
    const track = room.current?.local?.getTracks().find((t) => t.kind === kind);
    if (track) {
      track.enabled = !track.enabled;
      (kind === 'audio' ? mute : hide)(!track.enabled);
    }
  }
  const person = doctor ? v.patient : v.doctor;
  const previewing = state === 'Preview ready' && !audioOnly && !hidden;
  return (
    <div className="stack">
      <div className="page-heading">
        <div>
          <h1>{doctor ? person.name : 'Dr. ' + person.name}</h1>
          <p>
            {v.specialty} · {when(v.date)} · {v.time} IST
          </p>
        </div>
        <button
          className="primary destructive"
          onClick={() => {
            room.current?.stop();
            open(v);
          }}
        >
          <PhoneOff />
          Leave room
        </button>
      </div>
      <div className="grid call-grid">
        <div className="stack">
          <div className="call-screen">
            <div className={'video-stage' + (previewing ? ' previewing' : '')}>
              <video
                ref={remote}
                autoPlay
                playsInline
                controls={state === 'Connected'}
                aria-label="Remote participant"
              />
              {state !== 'Connected' && (
                <div className="video-label" aria-live="polite">
                  {!previewing && <Avatar name={person.name} size={80} />}
                  <strong>{state}</strong>
                  {state === 'Device check' && (
                    <span>Check your camera and microphone before joining.</span>
                  )}
                  {state === 'Waiting for the other participant' && (
                    <span>Keep this window open. You can send a message while you wait.</span>
                  )}
                  {state === 'Interrupted' && <span>Try reconnecting or switch to audio only.</span>}
                </div>
              )}
              <video className="self" ref={local} muted playsInline autoPlay aria-label="Local preview" />
            </div>
            <div className="wrap call-controls">
              {state === 'Connected' && (
                <>
                  <Status value="connected" />
                  <Duration />
                </>
              )}
              {recording && <Status value="transcribing" />}
              {['Device check', 'Interrupted', 'Connecting media'].includes(state) && (
                <>
                  <button className="primary" disabled={busy} onClick={() => preview(false)}>
                    {state === 'Device check' ? 'Test camera & mic' : 'Reconnect'}
                  </button>
                  <button className="secondary" disabled={busy} onClick={() => preview(true)}>
                    Audio only
                  </button>
                </>
              )}
              {state === 'Preview ready' && (
                <button className="primary" disabled={busy} onClick={() => run(() => room.current!.join())}>
                  Enter room
                </button>
              )}
              {room.current?.local && state !== 'Closed' && (
                <>
                  <button className="secondary" onClick={() => toggle('audio')}>
                    {muted ? <MicOff /> : <Mic />}
                    {muted ? 'Unmute' : 'Mute'}
                  </button>
                  {!audioOnly && (
                    <button className="secondary" disabled={sharing} onClick={() => toggle('video')}>
                      {hidden ? <VideoOff /> : <Video />}
                      {hidden ? 'Start camera' : 'Stop camera'}
                    </button>
                  )}
                  {!audioOnly && state === 'Connected' && 'getDisplayMedia' in navigator.mediaDevices && (
                    <button className="secondary" onClick={() => run(() => room.current!.share())}>
                      <MonitorUp />
                      {sharing ? 'Stop sharing' : 'Share screen'}
                    </button>
                  )}
                </>
              )}
            </div>
          </div>
          <Problem error={error || failure} />
          <Panel title="Consultation transcript">
            <p>
              English speech recognition runs on the clinic server. Each participant can send their own
              microphone audio after patient consent. Audio is processed in memory. The doctor can review
              the stored text.
            </p>
            <div className="wrap spaced">
              {!doctor && (
                <button
                  className="secondary"
                  disabled={busy}
                  onClick={() =>
                    run(async () => {
                      if (v.consent) {
                        room.current?.stopCapture();
                        record(false);
                      }
                      await api(appointment(v.id, 'consent'), { enabled: !v.consent });
                    })
                  }
                >
                  {v.consent ? 'Withdraw consent' : 'Allow transcription'}
                </button>
              )}
              {doctor && (
                <small>{v.consent ? 'Patient consent recorded' : 'Awaiting patient consent'}</small>
              )}
              {v.consent && state === 'Connected' && v.status === 'in-progress' && (
                <button
                  disabled={busy}
                  className="primary"
                  onClick={() =>
                    run(async () => {
                      if (recording) room.current!.stopCapture(true);
                      else await room.current!.capture();
                      record(!recording);
                    })
                  }
                >
                  {recording ? 'Stop my transcript' : 'Transcribe my microphone'}
                </button>
              )}
            </div>
            {v.transcript?.map((t, i) => (
              <p className="spaced" key={i}>
                <b>{t.speaker}</b> · {t.text}
              </p>
            ))}
          </Panel>
        </div>
        <div className="stack">
          <Thread v={v} />
          {doctor && <VisitHistory v={v} inRoom />}
          {doctor ? (
            v.status === 'confirmed' ? (
              <Panel title="Clinical workspace">
                <p className="prose">{v.symptoms}</p>
                <button
                  disabled={busy}
                  className="primary spaced"
                  onClick={() => run(() => api(appointment(v.id, 'start'), {}))}
                >
                  Start consultation
                </button>
              </Panel>
            ) : (
              <Editor inRoom v={v} done={() => open(v)} />
            )
          ) : (
            <Panel title="Visit details">
              <p className="prose">{v.symptoms}</p>
              <p className="spaced">
                {v.status === 'in-progress'
                  ? 'Your doctor has started the consultation.'
                  : 'A video connection is separate from the doctor starting the consultation.'}
              </p>
              {v.status === 'confirmed' && !v.checkedInAt && (
                <button
                  className="secondary spaced"
                  disabled={busy}
                  onClick={() => run(() => api(appointment(v.id, 'check-in'), {}))}
                >
                  Check in
                </button>
              )}
            </Panel>
          )}
        </div>
      </div>
    </div>
  );
}
