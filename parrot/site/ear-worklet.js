// The parrot's ear in the audio thread: the microphone's samples (resampled to 16 kHz) into log-mel frames, one
// every 10 ms, each sent to the page with its 160 new samples and their loudness.
import { EarStream, HOP } from './dsp.js';

const EAR_RATE = 16000;

/** The audio thread's own rate (a microphone's 44.1 or 48 kHz) to the ear's 16 kHz: a windowed-sinc
 *  low-pass below the new Nyquist, then the samples between by linear interpolation. */
class Resampler {
  constructor(rate) {
    this.step = rate / EAR_RATE; this.pos = 0; this.t = 0; this.prev = 0;
    const taps = 33, fc = 7200 / rate;
    this.h = new Float32Array(taps); let sum = 0;
    for (let i = 0; i < taps; i++) {
      const m = i - (taps - 1) / 2, sinc = m === 0 ? 2 * fc : Math.sin(2 * Math.PI * fc * m) / (Math.PI * m);
      this.h[i] = sinc * (0.54 - 0.46 * Math.cos((2 * Math.PI * i) / (taps - 1))); sum += this.h[i];
    }
    for (let i = 0; i < taps; i++) this.h[i] /= sum;
    this.hist = new Float32Array(taps); this.at = 0;
  }
  push(x, emit) {
    const n = this.hist.length; this.hist[this.at] = x; this.at = (this.at + 1) % n;
    let y = 0; for (let k = 0; k < n; k++) y += this.h[k] * this.hist[(this.at + k) % n];
    while (this.pos <= this.t) { emit(this.prev + (y - this.prev) * (this.pos - (this.t - 1))); this.pos += this.step; }
    this.prev = y; this.t += 1;
  }
}

class ParrotEar extends AudioWorkletProcessor {
  constructor() {
    super();
    this.ear = new EarStream();
    this.hop = new Float32Array(HOP); this.fill = 0;
    this.resampler = Math.abs(sampleRate - EAR_RATE) > 1 ? new Resampler(sampleRate) : null; // (sampleRate: the thread's)
    this.port.postMessage({ hello: { rate: sampleRate, ear: EAR_RATE, resampled: !!this.resampler } });
    this.take = (v) => {
      this.hop[this.fill++] = v;
      if (this.fill === HOP) {
        const samples = this.hop.slice(); this.fill = 0;
        let e = 0; for (let k = 0; k < HOP; k++) e += samples[k] * samples[k];
        let frame = null;
        this.ear.push(samples, (f) => { frame = Float32Array.from(f); });
        this.port.postMessage({ samples, frame, rms: Math.sqrt(e / HOP) }, frame ? [samples.buffer, frame.buffer] : [samples.buffer]);
      }
    };
  }
  process(inputs) {
    const ch = inputs[0] && inputs[0][0];
    if (!ch) return true;
    if (this.resampler) for (let i = 0; i < ch.length; i++) this.resampler.push(ch[i], this.take);
    else for (let i = 0; i < ch.length; i++) this.take(ch[i]);
    return true;
  }
}
registerProcessor('parrot-ear', ParrotEar);
