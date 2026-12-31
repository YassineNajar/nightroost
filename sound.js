// Howlgrid sound: short effects are synthesized here; music and the howl are recordings from audio-data.js.
'use strict';
let audio = null, sfx, effects, musicBus;
function wake() {
  if (!audio) {
    // Count as media playback, so the iPhone's silent switch doesn't mute the game.
    try { if (navigator.audioSession) navigator.audioSession.type = 'playback'; } catch (e) {}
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
    howl(ctx, out, t + 1.5, 4.2, .12);
  },
  mistake(ctx, out, t) { howl(ctx, out, t, 2.1, .15); },
  over(ctx, out, t) { howl(ctx, out, t, 7.6, .2); }
};
// A real wolf (sounds/CREDITS.txt): one long howl, then a second wolf answers from far away after 4 seconds.
let wolf = null;
function howl(ctx, out, t, len, vol) {
  hushWolf();
  const g = ctx.createGain(), s = playTape(ctx, g, t, 'howl', 1);
  g.gain.setValueAtTime(vol, t); g.gain.setValueAtTime(vol, t + len * .5); g.gain.linearRampToValueAtTime(0, t + len);
  g.connect(out); s.stop(t + len); wolf = { ctx, g, s };
}
function hushWolf() { // leaving or restarting cuts the howl short
  if (!wolf) return;
  const { ctx, g, s } = wolf, now = ctx.currentTime; wolf = null;
  g.gain.cancelScheduledValues(now); g.gain.setTargetAtTime(0, now, .06);
  try { s.stop(now + .4); } catch (e) {}
}
// Recordings are unpacked by hand (plain 16-bit samples), so no browser decoder is involved.
const tapes = {};
function tape(ctx, name) {
  if (!tapes[name]) {
    const raw = atob(AUDIO[name]), n = raw.length >> 1, buf = ctx.createBuffer(1, n, 22050), d = buf.getChannelData(0);
    for (let i = 0; i < n; i++) d[i] = ((raw.charCodeAt(2 * i) | raw.charCodeAt(2 * i + 1) << 8) << 16 >> 16) / 32768;
    tapes[name] = buf;
  }
  return tapes[name];
}
function playTape(ctx, out, t, name, vol, loop) {
  const s = ctx.createBufferSource(), g = ctx.createGain();
  s.buffer = tape(ctx, name); s.loop = !!loop; g.gain.value = vol;
  s.connect(g); g.connect(out); s.start(t); return s;
}
function sound(name) { if (store.sound) try { wake(); SOUNDS[name](audio, effects, audio.currentTime + .02); } catch (e) { console.warn('sound', name, e); } }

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

// Background music: one looping recording.
let song = null;
function startMusic(delay) {
  try {
    wake();
    if (typeof AUDIO === 'undefined') return; // still downloading: audio-data.js calls syncMusic when it arrives
    if (!song) song = playTape(audio, musicBus, audio.currentTime + delay + .05, 'music', 1, true);
    const g = musicBus.gain, now = audio.currentTime;
    g.cancelScheduledValues(now); g.setValueAtTime(g.value, now); g.linearRampToValueAtTime(.42, now + delay + 1);
  } catch (e) { console.warn('music', e); }
}
function stopMusic() {
  if (!song) return;
  const g = musicBus.gain, now = audio.currentTime;
  g.cancelScheduledValues(now); g.setValueAtTime(g.value, now); g.linearRampToValueAtTime(0, now + .3);
  song.stop(now + .35); song = null;
}
