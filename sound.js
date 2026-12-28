// Howlgrid sound: every effect and the background music are synthesized here, no audio files.
'use strict';
let audio = null, sfx, effects, musicBus;
function wake() {
  if (!audio) {
    audio = new (window.AudioContext || window.webkitAudioContext)();
    const comp = audio.createDynamicsCompressor(); comp.connect(audio.destination);
    sfx = audio.createGain(); sfx.connect(comp);
    effects = audio.createGain(); effects.gain.value = 1.7; effects.connect(comp);
    musicBus = audio.createGain(); musicBus.gain.value = 0; musicBus.connect(comp);
  }
  if (audio.state !== 'running' && !document.hidden) audio.resume();
}
// Phones only allow sound after a tap, so get it ready on the first one.
for (const type of ['pointerup', 'click']) window.addEventListener(type, () => { if (store.sound || store.music) try { wake(); } catch (e) {} });

function tone(ctx, out, t, f, len, vol, o = {}) {
  const osc = ctx.createOscillator(), g = ctx.createGain(), a = o.attack || .008;
  osc.type = o.type || 'sine'; osc.frequency.setValueAtTime(f, t);
  if (o.to) osc.frequency.exponentialRampToValueAtTime(o.to, t + len);
  g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(vol, t + a);
  if (o.hold) g.gain.setValueAtTime(vol, t + o.hold);
  g.gain.exponentialRampToValueAtTime(.0004, t + len);
  osc.connect(g);
  if (o.cut) { const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = o.cut; g.connect(lp).connect(out); } else g.connect(out);
  osc.start(t); osc.stop(t + len + .03);
}
let hissBuffer = null;
function hiss(ctx, out, t, len, vol, freq, type = 'highpass') {
  if (!hissBuffer) {
    hissBuffer = ctx.createBuffer(1, 44100, 44100);
    const d = hissBuffer.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  }
  const s = ctx.createBufferSource(), f = ctx.createBiquadFilter(), g = ctx.createGain();
  s.buffer = hissBuffer; s.loop = true; f.type = type; f.frequency.value = freq;
  g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(.0004, t + len);
  s.connect(f).connect(g).connect(out); s.start(t); s.stop(t + len + .02);
}
const chord = (ctx, out, t, notes, len, vol, hold) => notes.forEach(f => {
  tone(ctx, out, t, f, len, vol, { type: 'sawtooth', cut: 3200, hold, attack: .015 });
  tone(ctx, out, t, f * 1.004, len, vol * .7, { type: 'square', cut: 1800, hold, attack: .015 });
});
const drum = (ctx, out, t, vol) => tone(ctx, out, t, 170, .24, vol, { to: 52 });

const SOUNDS = {
  // right spot: "ta-daaa" with sparkles
  tada(ctx, out, t) {
    chord(ctx, out, t, [392, 523.25, 659.25], .13, .1, .07);
    chord(ctx, out, t + .17, [523.25, 659.25, 783.99, 1046.5], .95, .1, .32);
    hiss(ctx, out, t + .17, .5, .09, 6500);
    [2093, 2637, 3136, 4186].forEach((f, i) => tone(ctx, out, t + .24 + i * .07, f, .4, .06));
  },
  // level opening: drums and a climbing run
  intro(ctx, out, t) {
    [0, .14, .28, .84].forEach(d => { drum(ctx, out, t + d, .5); hiss(ctx, out, t + d, .08, .1, 3000); });
    [392, 523.25, 659.25, 783.99, 880].forEach((f, i) => tone(ctx, out, t + .28 + i * .11, f, .2, .16, { type: 'square', cut: 2600 }));
    chord(ctx, out, t + .84, [523.25, 659.25, 783.99, 1046.5], 1, .09, .3);
    hiss(ctx, out, t + .84, .8, .1, 5500);
  },
  win(ctx, out, t) {
    [523.25, 659.25, 783.99, 1046.5, 1318.5].forEach((f, i) => tone(ctx, out, t + i * .1, f, .25, .16, { type: 'triangle' }));
    SOUNDS.tada(ctx, out, t + .5);
    howl(ctx, out, t + 1.35, 1.7, 700, .12); howl(ctx, out, t + 1.7, 1.6, 880, .08);
  },
  mistake(ctx, out, t) { howl(ctx, out, t, 1.15, 610, .34); },
  over(ctx, out, t) { howl(ctx, out, t, 2.9, 560, .34); howl(ctx, out, t + .8, 2.5, 420, .2); }
};
// A wolf: pitch climbs, holds with a wobble, then falls away, shaped by two throat resonances.
function howl(ctx, out, t, len, top, vol) {
  const g = ctx.createGain(), wob = ctx.createOscillator(), wobAmt = ctx.createGain();
  g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(vol, t + len * .18);
  g.gain.setValueAtTime(vol, t + len * .62); g.gain.linearRampToValueAtTime(0, t + len);
  wob.frequency.value = 5.6; wobAmt.gain.setValueAtTime(0, t); wobAmt.gain.linearRampToValueAtTime(top * .018, t + len * .5);
  wob.connect(wobAmt); wob.start(t); wob.stop(t + len);
  const throat = [[top * 1.1, 1.6, 1], [1250, 3, .45]].map(([f, q, v]) => {
    const b = ctx.createBiquadFilter(), a = ctx.createGain();
    b.type = 'bandpass'; b.frequency.value = f; b.Q.value = q; a.gain.value = v; b.connect(a).connect(g); return b;
  });
  for (const [type, m] of [['sawtooth', 1], ['triangle', 1.006]]) {
    const o = ctx.createOscillator(); o.type = type;
    o.frequency.setValueAtTime(top * .48 * m, t);
    o.frequency.exponentialRampToValueAtTime(top * m, t + len * .28);
    o.frequency.linearRampToValueAtTime(top * 1.04 * m, t + len * .6);
    o.frequency.exponentialRampToValueAtTime(top * .55 * m, t + len);
    wobAmt.connect(o.frequency); throat.forEach(b => o.connect(b)); o.start(t); o.stop(t + len);
  }
  g.connect(out);
}
function sound(name) { if (store.sound) try { wake(); SOUNDS[name](audio, effects, audio.currentTime + .02); } catch (e) {} }

// Drag buzz: a strong motor-like rumble for as long as the finger keeps moving.
let motor = null, motorTimer = 0, lastShake = 0;
function makeMotor(ctx, dest) {
  const out = ctx.createGain(), low = ctx.createBiquadFilter(), pulse = ctx.createGain(), lfo = ctx.createOscillator(), depth = ctx.createGain();
  out.gain.value = 0; low.type = 'lowpass'; low.frequency.value = 1500;
  pulse.gain.value = .55; lfo.type = 'square'; lfo.frequency.value = 27; depth.gain.value = .45;
  lfo.connect(depth).connect(pulse.gain); lfo.start();
  for (const [f, type] of [[78, 'square'], [156, 'sawtooth'], [237, 'sawtooth']]) { const o = ctx.createOscillator(); o.type = type; o.frequency.value = f; o.connect(low); o.start(); }
  low.connect(pulse).connect(out).connect(dest);
  return out;
}
const BUZZ = .3;
function rumble() {
  const now = performance.now();
  if (navigator.vibrate && now - lastShake > 70) { lastShake = now; navigator.vibrate(110); } // overlaps, so it feels continuous
  if (!store.sound) return;
  try {
    wake(); motor = motor || makeMotor(audio, sfx);
    motor.gain.setTargetAtTime(BUZZ, audio.currentTime, .01);
    clearTimeout(motorTimer); motorTimer = setTimeout(hush, 220);
  } catch (e) {}
}
function hush() { clearTimeout(motorTimer); if (motor) motor.gain.setTargetAtTime(0, audio.currentTime, .025); }

// Background music: an original slow four-chord loop; the melody wanders, so it never repeats exactly.
const EIGHTH = 60 / 74 / 2, hz = n => 440 * 2 ** ((n - 69) / 12);
const CHORDS = [[51, 58, 62, 67], [48, 55, 58, 63], [44, 56, 60, 63], [46, 53, 60, 65]], NOTES = [70, 72, 75, 77, 79, 82, 84];
let musicTimer = 0, beat = 0, nextBeat = 0, walk = 3;
function playBeat(ctx, out, t, k) {
  const at = k % 8, notes = CHORDS[(k >> 3) % 4];
  if (at === 0) notes.forEach((n, i) => tone(ctx, out, t + i * .02, hz(n + (i ? 0 : 12)), EIGHTH * 8.4, .055, { type: 'triangle', attack: .25, hold: EIGHTH * 4, cut: 1100 }));
  if (at === 0 || at === 5) tone(ctx, out, t, hz(notes[0]), EIGHTH * 2.4, .16);
  if (at === 0 || at === 4) tone(ctx, out, t, 110, .16, .16, { to: 48 });
  if (at % 2) hiss(ctx, out, t + .02, .05, .022, 8000);
  if (Math.random() < (at % 2 ? .3 : .55)) {
    walk = Math.max(0, Math.min(NOTES.length - 1, walk + Math.floor(Math.random() * 5) - 2));
    for (const [d, v] of [[0, .085], [EIGHTH * 1.5, .03], [EIGHTH * 3, .012]]) { // note and two soft echoes
      tone(ctx, out, t + d, hz(NOTES[walk]), .9, v); tone(ctx, out, t + d, hz(NOTES[walk] + 12), .35, v * .3);
    }
  }
}
function startMusic(delay) {
  try {
    wake(); clearInterval(musicTimer);
    nextBeat = audio.currentTime + delay + .1; beat -= beat % 8;
    musicBus.gain.cancelScheduledValues(0); musicBus.gain.setTargetAtTime(.8, audio.currentTime + delay, .4);
    musicTimer = setInterval(() => {
      if (nextBeat < audio.currentTime) nextBeat = audio.currentTime + .05;
      while (nextBeat < audio.currentTime + .5) { playBeat(audio, musicBus, nextBeat, beat++); nextBeat += EIGHTH; }
    }, 120);
  } catch (e) {}
}
function stopMusic() {
  clearInterval(musicTimer); musicTimer = 0;
  if (audio) { musicBus.gain.cancelScheduledValues(0); musicBus.gain.setTargetAtTime(0, audio.currentTime, .15); }
}
