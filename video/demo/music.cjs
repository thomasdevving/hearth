// Writes video/demo/music.wav: a quiet, original bed for the jury video, synthesised here so
// there is no licence to clear. Soft pads on a slow four-chord loop, a sparse bell-like
// arpeggio, a little reverb. assemble.cjs mixes it under the voice and ducks it while you talk.
//   node video/demo/music.cjs <seconds>
const fs = require("fs");
const path = require("path");

const SR = 48000;
const DUR = Number(process.argv[2] || 170);
const N = Math.ceil(DUR * SR);
const BPM = 66;
const BEAT = 60 / BPM;
const BAR = BEAT * 4;
const CHORD_BARS = 2;

const hz = (m) => 440 * Math.pow(2, (m - 69) / 12);
// Cmaj9, Am7(add11), Fmaj7, Gsus2 → G: warm, unresolved enough to sit under speech.
const CHORDS = [
  [48, 55, 59, 62, 64],
  [45, 52, 55, 60, 62],
  [41, 48, 52, 57, 60],
  [43, 50, 55, 57, 62],
];
const ARP = [
  [72, 67, 71, 74, 76, 74, 71, 67],
  [69, 64, 67, 72, 74, 72, 67, 64],
  [65, 69, 72, 76, 77, 76, 72, 69],
  [67, 71, 74, 79, 81, 79, 74, 71],
];

const L = new Float32Array(N);
const R = new Float32Array(N);
const chordLen = BAR * CHORD_BARS;

// Pads: three slightly detuned sines per note, each chord fading in and out over a second
// so the changes overlap.
for (let c = 0; c * chordLen < DUR + chordLen; c++) {
  const notes = CHORDS[c % CHORDS.length];
  const t0 = c * chordLen - 0.8;
  const t1 = t0 + chordLen + 1.6;
  const i0 = Math.max(0, Math.floor(t0 * SR));
  const i1 = Math.min(N, Math.floor(t1 * SR));
  for (const [k, m] of notes.entries()) {
    const f = hz(m);
    const pan = 0.5 + (k - 2) * 0.12;
    const amp = (m < 50 ? 0.05 : 0.032) / 1.6;
    for (let i = i0; i < i1; i++) {
      const t = i / SR;
      const u = (t - t0) / (t1 - t0);
      const env = Math.pow(Math.sin(Math.PI * Math.min(1, Math.max(0, u))), 1.6);
      const lfo = 1 + 0.08 * Math.sin(2 * Math.PI * 0.11 * t + k);
      const s =
        Math.sin(2 * Math.PI * f * t) +
        0.6 * Math.sin(2 * Math.PI * f * 1.003 * t + 1.3) +
        0.6 * Math.sin(2 * Math.PI * f * 0.997 * t + 2.1) +
        0.12 * Math.sin(2 * Math.PI * f * 2 * t);
      const v = s * amp * env * lfo;
      L[i] += v * (1 - pan);
      R[i] += v * pan;
    }
  }
}

// Arpeggio: one soft note every other beat, a sine with a quiet octave and a slow decay.
let step = 0;
for (let t = BAR * 2; t < DUR - 2; t += BEAT * 2, step++) {
  const c = Math.floor(t / chordLen) % CHORDS.length;
  const m = ARP[c][step % 8];
  const f = hz(m);
  const vel = 0.022 * (0.8 + 0.2 * Math.sin(step * 1.7));
  const pan = 0.35 + 0.3 * ((step * 3) % 5) / 4;
  const i0 = Math.floor(t * SR);
  const i1 = Math.min(N, i0 + Math.floor(3.5 * SR));
  for (let i = i0; i < i1; i++) {
    const u = (i - i0) / SR;
    const env = Math.min(1, u / 0.012) * Math.exp(-u * 1.6);
    const v = vel * env * (Math.sin(2 * Math.PI * f * u) + 0.25 * Math.sin(2 * Math.PI * 2 * f * u) * Math.exp(-u * 3));
    L[i] += v * (1 - pan);
    R[i] += v * pan;
  }
}

// Gentle low-pass (one pole, about 3 kHz) and a small Schroeder reverb.
function lowpass(x, fc) {
  const a = Math.exp((-2 * Math.PI * fc) / SR);
  let y = 0;
  for (let i = 0; i < x.length; i++) x[i] = y = (1 - a) * x[i] + a * y;
}
function reverb(x, seed) {
  const combs = [1557, 1617, 1491, 1422].map((d) => d + seed);
  const out = new Float32Array(x.length);
  for (const d of combs) {
    const buf = new Float32Array(d);
    let j = 0;
    for (let i = 0; i < x.length; i++) {
      const y = buf[j];
      buf[j] = x[i] + y * 0.84;
      out[i] += y * 0.25;
      j = (j + 1) % d;
    }
  }
  for (const d of [225, 556]) {
    const buf = new Float32Array(d);
    let j = 0;
    for (let i = 0; i < out.length; i++) {
      const b = buf[j];
      const y = -out[i] + b;
      buf[j] = out[i] + b * 0.5;
      out[i] = y;
      j = (j + 1) % d;
    }
  }
  for (let i = 0; i < x.length; i++) x[i] = x[i] * 0.75 + out[i] * 0.35;
}
lowpass(L, 3000);
lowpass(R, 3000);
reverb(L, 0);
reverb(R, 23);

// Fade in over 3 s and out over 4 s, then normalise to a peak of -6 dBFS.
let peak = 0;
for (let i = 0; i < N; i++) {
  const t = i / SR;
  const g = Math.min(1, t / 3) * Math.min(1, Math.max(0, (DUR - t) / 4));
  L[i] *= g;
  R[i] *= g;
  peak = Math.max(peak, Math.abs(L[i]), Math.abs(R[i]));
}
const gain = 0.5 / peak;

const buf = Buffer.alloc(44 + N * 4);
buf.write("RIFF", 0);
buf.writeUInt32LE(36 + N * 4, 4);
buf.write("WAVEfmt ", 8);
buf.writeUInt32LE(16, 16);
buf.writeUInt16LE(1, 20);
buf.writeUInt16LE(2, 22);
buf.writeUInt32LE(SR, 24);
buf.writeUInt32LE(SR * 4, 28);
buf.writeUInt16LE(4, 32);
buf.writeUInt16LE(16, 34);
buf.write("data", 36);
buf.writeUInt32LE(N * 4, 40);
for (let i = 0; i < N; i++) {
  buf.writeInt16LE(Math.round(Math.max(-1, Math.min(1, L[i] * gain)) * 32767), 44 + i * 4);
  buf.writeInt16LE(Math.round(Math.max(-1, Math.min(1, R[i] * gain)) * 32767), 46 + i * 4);
}
fs.writeFileSync(path.join(__dirname, "music.wav"), buf);
console.log("music.wav", DUR, "s");
