// One channel at the AudioContext's requested 16 kHz. No audio is written to disk.
class Capture extends AudioWorkletProcessor {
  constructor() {
    super();
    this.chunk = new Int16Array(16000 * 8);
    this.offset = 0;
    this.port.onmessage = () => this.flush();
  }
  flush() {
    if (this.offset >= 1600) this.port.postMessage(this.chunk.slice(0, this.offset).buffer);
    this.offset = 0;
  }
  process(inputs) {
    const input = inputs[0]?.[0];
    if (input)
      for (const sample of input) {
        this.chunk[this.offset++] = Math.round(Math.min(1, Math.max(-1, sample)) * 32767);
        if (this.offset === this.chunk.length) this.flush();
      }
    return true;
  }
}
registerProcessor('clinic-capture', Capture);
