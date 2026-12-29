// Composes the original music loop and wolf howls, and writes audio-data.js:  node make-audio.js
// Tuned for phone speakers, which reproduce very little below 300 Hz.
const fs = require('fs'), path = require('path');
const RATE = 22050, TAU = Math.PI * 2;
let seed = 7; const rnd = () => (seed = seed * 16807 % 2147483647) / 2147483647;
const hz = n => 440 * 2 ** ((n - 69) / 12);
const smooth = x => { x = Math.max(0, Math.min(1, x)); return x * x * (3 - 2 * x); };

// ---------- wolf ----------
// contour: [time, pitch] points. Voice = harmonics shaped by throat resonances, plus breath and valley echo.
function howl(contour, vol, tail) {
  const len = contour.at(-1)[0], out = new Float32Array(Math.round((len + tail) * RATE));
  let phase = 0, drift = 0, breath = 0;
  for (let i = 0; i < len * RATE; i++) {
    const t = i / RATE; let k = 1; while (k < contour.length - 1 && contour[k][0] < t) k++;
    const [t0, f0] = contour[k - 1], [t1, f1] = contour[k];
    drift += (rnd() - .5) * .002 - drift * .0008;
    const f = f0 * (f1 / f0) ** smooth((t - t0) / (t1 - t0)) * (1 + drift + .007 * Math.sin(TAU * 5.2 * t) * smooth((t - len * .35) / .4));
    phase += f / RATE;
    let v = 0;
    for (let h = 1; h <= 8 && h * f < 9000; h++) {
      const q = h * f, body = Math.exp(-(((q - 750) / 520) ** 2)) + .5 * Math.exp(-(((q - 1650) / 480) ** 2)) + .16 * Math.exp(-(((q - 2900) / 700) ** 2));
      v += Math.sin(TAU * phase * h) * (body + .05) / h ** .35;
    }
    breath += (rnd() * 2 - 1 - breath) * .35;
    const env = smooth(t / .16) * smooth((len - t) / (len * .3));
    out[i] = (v + breath * .1) * env;
  }
  for (const [d, g] of [[.13, .3], [.29, .22], [.47, .14]]) { // echo off the hills
    const n = Math.round(d * RATE); for (let i = out.length - 1; i >= n; i--) out[i] += out[i - n] * g;
  }
  return level(out, vol);
}
function mix(len, parts) { const o = new Float32Array(Math.round(len * RATE)); for (const [a, at, g] of parts) { const s = Math.round(at * RATE); for (let i = 0; i < a.length && i + s < o.length; i++) o[i + s] += a[i] * g; } return o; }
function level(a, peak) { let m = 0; for (const v of a) m = Math.max(m, Math.abs(v)); return a.map(v => v / m * peak); }

const short = howl([[0, 330], [.22, 560], [.32, 690], [.85, 670], [1.25, 400]], .92, .5);
const long = level(mix(4.6, [
  [howl([[0, 300], [.35, 520], [.5, 640], [1.7, 655], [2.3, 560], [3, 340]], 1, .6), 0, 1],
  [howl([[0, 360], [.3, 700], [.45, 820], [1.3, 800], [2.2, 450]], 1, .6), 1.1, .5],
  [howl([[0, 280], [.4, 470], [1.4, 490], [2.1, 300]], 1, .6), 1.8, .4]]), .95);

// ---------- music: 8 bars, wraps around seamlessly ----------
const E8 = 60 / 76 / 2, BARS = 8, N = Math.round(E8 * 8 * BARS * RATE), song = new Float32Array(N);
function note(at, n, len, vol, kind) {
  const f = hz(n), s = Math.round(at * RATE), count = Math.round(len * RATE);
  for (let i = 0; i < count; i++) {
    const t = i / RATE, p = TAU * f * t, off = smooth((len - t) / .08);
    let v;
    if (kind === 'keys') v = (Math.sin(p) + .45 * Math.sin(2 * p) * Math.exp(-t * 2) + .18 * Math.sin(4 * p) * Math.exp(-t * 7)) * Math.exp(-t * .9) * (1 + .1 * Math.sin(TAU * 4.5 * t)) * smooth(t / .012);
    else if (kind === 'bell') v = (Math.sin(p) + .35 * Math.sin(2 * p) * Math.exp(-t * 4) + .14 * Math.sin(3.01 * p) * Math.exp(-t * 9)) * Math.exp(-t * 3.2) * smooth(t / .004);
    else v = (Math.sin(p) + .6 * Math.sin(2 * p) + .35 * Math.sin(3 * p) + .15 * Math.sin(4 * p)) * Math.exp(-t * 2.2) * smooth(t / .01); // bass with audible overtones
    song[(s + i) % N] += v * off * vol;
  }
}
function brush(at, len, vol) { const s = Math.round(at * RATE); let last = 0; for (let i = 0; i < len * RATE; i++) { const w = rnd() * 2 - 1, v = w - last; last = w; song[(s + i) % N] += v * vol * Math.exp(-i / RATE * 45); } }
function thump(at, vol) { const s = Math.round(at * RATE); let p = 0; for (let i = 0; i < .16 * RATE; i++) { const t = i / RATE; p += (70 + 190 * Math.exp(-t * 32)) / RATE; song[(s + i) % N] += Math.sin(TAU * p) * vol * Math.exp(-t * 20); } }
const PROG = [[53, [65, 69, 72, 76]], [50, [65, 69, 72, 77]], [46, [65, 70, 74, 77]], [48, [64, 70, 72, 76]]];
const SCALE = [72, 74, 77, 79, 81, 84, 86];
const motif = Array.from({ length: 16 }, (_, k) => k % 2 === 0 ? rnd() < .72 : rnd() < .3); let step = 3;
const tune = motif.map(on => on ? (step = Math.max(0, Math.min(6, step + Math.floor(rnd() * 5) - 2))) : null);
for (let b = 0; b < BARS; b++) {
  const [bass, keys] = PROG[b % 4], t = b * 8 * E8;
  keys.forEach((n, i) => { note(t + i * .025, n, E8 * 4.6, .13, 'keys'); note(t + E8 * 5 + i * .015, n, E8 * 2.8, .085, 'keys'); });
  note(t, bass, E8 * 3.5, .16, 'bass'); note(t + E8 * 5, bass, E8 * 2.4, .12, 'bass');
  thump(t, .3); thump(t + E8 * 5, .2);
  for (let k = 0; k < 8; k++) {
    brush(t + k * E8 + (k % 2 ? .03 : 0), .06, k % 4 === 2 ? .07 : .028);
    let d = tune[(b % 2) * 8 + k]; if (d === null) continue;
    if (b >= 4 && k > 4) d = Math.min(6, d + 1); // the second half answers a little higher
    for (const [e, v] of [[0, .2], [1.5, .06], [3, .025]]) note(t + (k + e) * E8, SCALE[d], 1.3, v, 'bell');
  }
}
const music = level(song, .8);

function report(name, a) {
  let q = 0, h = 0, l1 = 0, l2 = 0; const c = 1 - Math.exp(-TAU * 300 / RATE);
  for (const v of a) { l1 += (v - l1) * c; const x = v - l1; l2 += (x - l2) * c; const y = x - l2; q += v * v; h += y * y; }
  console.log(name.padEnd(6), (a.length / RATE).toFixed(1) + 's', 'loudness', Math.sqrt(q / a.length).toFixed(3), 'of which phone-audible', Math.sqrt(h / a.length).toFixed(3));
}
const pack = a => { const b = Buffer.alloc(a.length * 2); a.forEach((v, i) => b.writeInt16LE(Math.round(Math.max(-1, Math.min(1, v)) * 32767), i * 2)); return b.toString('base64'); };
report('short', short); report('long', long); report('music', music);
console.log('loop seam jump', Math.abs(music[0] - music[N - 1]).toFixed(3));
fs.writeFileSync(path.join(__dirname, 'audio-data.js'), `// Generated by make-audio.js: original recordings, 16-bit mono at ${RATE} Hz\nvar AUDIO = {\n${Object.entries({ howl: short, pack: long, music }).map(([k, a]) => `  ${k}: "${pack(a)}"`).join(',\n')}\n};\n`);
