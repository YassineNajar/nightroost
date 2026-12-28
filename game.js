// Howlgrid: board, home screen, sound and saved progress
'use strict';
const $ = id => document.getElementById(id);
// name, gradient start, gradient end: each gradient runs across the whole board
const COLORS = [['blue','#86bdff','#3a7df0'],['red','#ffa79f','#ea5264'],['yellow','#fff3ab','#f3c93a'],['violet','#c8b2ff','#8560f2'],
  ['cyan','#a2f4f6','#33bcd6'],['orange','#ffcb97','#f58736'],['white','#ffffff','#c6d3ea'],['green','#b2efab','#48b85f'],
  ['pink','#ffc0e2','#ee6cb3'],['slate','#a4b4d4','#6377a6'],['brown','#dcbca2','#a87c5a'],['mint','#d2fae4','#86dcb4']];
const WOLF = `<svg viewBox="0 0 64 64" aria-hidden="true"><path d="M9 3 25 17Q32 15 39 17L55 3 57 28 62 39 52 44 43 56 32 62 21 56 12 44 2 39 7 28Z" fill="#182a5c"/><path d="M13 12 22 20 12 27ZM51 12 42 20 52 27Z" fill="#7fa6ea"/><path d="M8 38 23 33 32 24 41 33 56 38 47 43 41 54 32 59 23 54 17 43Z" fill="#eef5ff"/><path d="M32 17 39 32 36 46H28L25 32Z" fill="#3c5ba6"/><path d="M14 32 27 36 24 41 18 39ZM50 32 37 36 40 41 46 39Z" fill="#06102f"/><path d="M19 34.5 25 36.5 22.5 39ZM45 34.5 39 36.5 41.500 39Z" fill="#5fd0ff"/><path d="M26 46H38L32 53Z" fill="#06102f"/></svg>`;
const cross = auto => `<svg class="x${auto ? ' auto' : ''}" viewBox="0 0 20 20" aria-hidden="true"><path d="M2 2 18 18M18 2 2 18" stroke="#071a4d" stroke-width="2.5" stroke-linecap="round"/></svg>`;

// Difficulty labels. Points add up over a whole solve (see engine.js):
// Easy = never needs "what if" reasoning; the rest by total points.
const TIERS = ['Easy', 'Medium', 'Hard', 'Legendary'];
const tier = l => l.counts.chain + l.counts.deep === 0 ? 0 : l.score < 250 ? 1 : l.score < 400 ? 2 : 3;
const badge = l => `<span class="tier t${tier(l)}">${TIERS[tier(l)]}</span>`;
const EMPTY = '0', X = '1', O = '2';

const EASY_ADDED = 10; // older saves were made before the easy levels were put in front
let store = null;
try {
  store = JSON.parse(localStorage.getItem('howlgrid'));
  if (!store) {
    const before = JSON.parse(localStorage.getItem('nightroost'));
    if (before) {
      store = { ...before, last: (before.last || 0) + EASY_ADDED, levels: {} };
      for (const i in before.levels) store.levels[+i + EASY_ADDED] = before.levels[i];
    }
  }
} catch (e) {}
store = store || {};
store.levels = store.levels || {};
if (store.auto === undefined) store.auto = true;
if (store.sound === undefined) store.sound = true;
if (!['dark', 'light', 'white'].includes(store.look)) store.look = 'dark';

// Vibration. Android has navigator.vibrate. iPhones don't, but Safari's native switch
// control ticks when toggled: older iOS allows that from script (used while dragging),
// newer iOS only for a real tap, so each square also carries an invisible switch.
const iosSwitch = !navigator.vibrate && 'switch' in HTMLInputElement.prototype;
const makeSwitch = () => { const s = document.createElement('input'); s.type = 'checkbox'; s.setAttribute('switch', ''); s.tabIndex = -1; s.setAttribute('aria-hidden', 'true'); return s; };
let ticker = null;
if (iosSwitch) {
  ticker = document.createElement('label'); ticker.append(makeSwitch());
  ticker.setAttribute('aria-hidden', 'true');
  ticker.style.cssText = 'position:fixed;left:0;top:0;opacity:0;pointer-events:none';
  document.body.append(ticker);
}
function buzz() { if (navigator.vibrate) navigator.vibrate(35); else if (ticker) ticker.click(); }

// A metallic "bling", synthesized so there is no sound file to load:
// a hi-hat tick (filtered noise) with a small bell shimmer on top.
let audio = null;
function ring(ctx, t0) {
  const out = ctx.createGain(); out.gain.value = .5; out.connect(ctx.destination);
  const fade = (t, vol, len) => {
    const g = ctx.createGain();
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(vol, t + .002);
    g.gain.exponentialRampToValueAtTime(.0005, t + len);
    g.connect(out); return g;
  };
  const buf = ctx.createBuffer(1, Math.ceil(ctx.sampleRate * .1), ctx.sampleRate), d = buf.getChannelData(0);
  for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  const hat = ctx.createBufferSource(), hp = ctx.createBiquadFilter();
  hat.buffer = buf; hp.type = 'highpass'; hp.frequency.value = 7500;
  hat.connect(hp).connect(fade(t0, .55, .08)); hat.start(t0);
  // slightly out-of-tune partials are what make it sound like metal
  for (const [at, f, vol, len] of [[0, 2093, .22, .22], [.055, 3136, .3, .42], [.055, 5190, .1, .25], [.055, 8420, .06, .14]]) {
    const o = ctx.createOscillator();
    o.frequency.value = f; o.connect(fade(t0 + at, vol, len));
    o.start(t0 + at); o.stop(t0 + at + len + .02);
  }
}
function wake() {
  audio = audio || new (window.AudioContext || window.webkitAudioContext)();
  if (audio.state !== 'running') audio.resume();
}
// Phones only allow sound after a tap, so get it ready on the first one.
for (const type of ['pointerup', 'click']) window.addEventListener(type, () => { if (store.sound) try { wake(); } catch (e) {} });

// The vibration sound: a low motor-like buzz that runs for as long as the finger keeps moving.
let motor = null, motorTimer = 0;
function makeMotor(ctx) {
  const out = ctx.createGain(), low = ctx.createBiquadFilter(), pulse = ctx.createGain(), lfo = ctx.createOscillator(), depth = ctx.createGain();
  out.gain.value = 0; low.type = 'lowpass'; low.frequency.value = 1100;
  pulse.gain.value = .6; lfo.type = 'square'; lfo.frequency.value = 32; depth.gain.value = .4;
  lfo.connect(depth).connect(pulse.gain); lfo.start();
  for (const f of [155, 233]) { const o = ctx.createOscillator(); o.type = 'sawtooth'; o.frequency.value = f; o.connect(low); o.start(); }
  low.connect(pulse).connect(out).connect(ctx.destination);
  return out;
}
function rumble() {
  if (!store.sound) return;
  try {
    wake(); motor = motor || makeMotor(audio);
    motor.gain.setTargetAtTime(.16, audio.currentTime, .012);
    clearTimeout(motorTimer); motorTimer = setTimeout(hush, 220);
  } catch (e) {}
}
function hush() { clearTimeout(motorTimer); if (motor) motor.gain.setTargetAtTime(0, audio.currentTime, .025); }

function bling() {
  if (!store.sound) return;
  try {
    wake();
    ring(audio, audio.currentTime + .01);
  } catch (e) {}
}
const wolfCount = m => m.split(O).length;
const save = () => { try { localStorage.setItem('howlgrid', JSON.stringify(store)); } catch (e) {} };

let L, B, answer, rec, cells = [], cur, past, future, hint = null, cursor = -1, shown = '';
// cur = { m: marks string, base: marks before "What if", or null }

const wolves = () => { const o = []; for (let i = 0; i < cur.m.length; i++) if (cur.m[i] === O) o.push(i); return o; };
const fmt = s => (s >= 3600 ? Math.floor(s / 3600) + ':' : '') + String(Math.floor(s / 60) % 60).padStart(2, '0') + ':' + String(s % 60).padStart(2, '0');
const pos = i => `row ${(i / L.n | 0) + 1}, column ${i % L.n + 1}`;
function unitName(u) {
  const n = L.n;
  return u < n ? `row ${u + 1}` : u < 2 * n ? `column ${u - n + 1}` : `the ${COLORS[u - 2 * n][0]} region`;
}
const names = us => us.map(unitName).join(', ').replace(/, ([^,]*)$/, ' and $1');

function load(i) {
  store.last = i; L = LEVELS[i];
  const reg = [...L.map].map(ch => parseInt(ch, 36));
  B = Engine.makeBoard(L.n, reg);
  answer = new Set(Engine.solve(L.n, reg, 1)[0].map((c, r) => r * L.n + c));
  rec = store.levels[i] = store.levels[i] || { m: EMPTY.repeat(L.n ** 2), base: null, t: 0, hints: 0, done: false, best: 0 };
  cur = { m: rec.m, base: rec.base }; past = []; future = []; hint = null; cursor = -1;
  const el = $('board'); el.innerHTML = ''; cells = [];
  el.style.gridTemplate = `repeat(${L.n},minmax(0,1fr)) / repeat(${L.n},minmax(0,1fr))`;
  reg.forEach((g, k) => {
    const d = document.createElement('div'), r = k / L.n | 0, c = k % L.n;
    d.className = 'cell'; d.setAttribute('role', 'gridcell');
    d.style.background = `linear-gradient(135deg,${COLORS[g][1]},${COLORS[g][2]}) ${c / (L.n - 1) * 100}% ${r / (L.n - 1) * 100}% / ${L.n * 100}% ${L.n * 100}%`;
    if (r && reg[k - L.n] !== g) d.style.borderTopWidth = '3px';
    if (c && reg[k - 1] !== g) d.style.borderLeftWidth = '3px';
    d.innerHTML = '<span class="mark"></span>';
    if (iosSwitch) { const s = makeSwitch(); s.className = 'tap'; d.append(s); }
    el.append(d); cells.push(d);
  });
  $('title').textContent = `Level ${i + 1}`;
  $('diff').innerHTML = badge(L);
  say(rec.done ? 'Solved. Press Clear to play it again.' : 'Place one wolf in every row, column and color region. Wolves never touch, not even diagonally.');
  save(); draw();
}
function say(text) { shown = text; $('msg').textContent = text; }

function draw() {
  const os = wolves(), attacked = new Set(), bad = new Set();
  for (const a of os) for (const p of B.peers[a]) { attacked.add(p); if (cur.m[p] === O) bad.add(a); }
  cells.forEach((d, i) => {
    const v = cur.m[i], auto = v === EMPTY && store.auto && attacked.has(i);
    const mark = d.firstChild;
    mark.innerHTML = v === O ? WOLF : v === X || auto ? cross(auto) : '';
    d.classList.toggle('bad', bad.has(i));
    d.classList.toggle('trial', cur.base !== null && cur.base[i] !== v);
    d.classList.toggle('cursor', cursor === i);
    d.classList.toggle('unit', !!hint && hint.show.has(i));
    d.classList.toggle('target', !!hint && hint.targets.includes(i));
    d.setAttribute('aria-label', `${pos(i)}, ${COLORS[B.reg[i]][0]}, ${v === O ? 'wolf' : v === X || auto ? 'crossed' : 'empty'}`);
    if (hint && hint.forced.includes(i)) mark.insertAdjacentHTML('beforeend', `<b>${hint.forced.indexOf(i) + 1}</b>`);
  });
  $('count').textContent = `${os.length} / ${L.n} wolves`;
  $('time').textContent = fmt(rec.t);
  $('undo').disabled = !past.length; $('redo').disabled = !future.length;
  $('trial').hidden = cur.base !== null; $('keep').hidden = $('drop').hidden = cur.base === null;
  
  if (os.length === L.n && !bad.size && !rec.done) finish();
}
function commit(m, base = cur.base) {
  if (m === cur.m && base === cur.base) return;
  if (base === cur.base && wolfCount(m) > wolfCount(cur.m)) bling();
  past.push(cur); future = []; cur = { m, base }; changed();
}
function changed() { touch(); rec.m = cur.m; rec.base = cur.base; if (hint) { hint = null; say(''); } draw(); save(); }
const withMark = (m, i, v) => m.slice(0, i) + v + m.slice(i + 1);
function toggle(i, v) { if (!rec.done) commit(withMark(cur.m, i, cur.m[i] === v ? EMPTY : v)); }

function finish() {
  touch();
  rec.done = true;
  const record = !rec.best || rec.t < rec.best;
  if (record) rec.best = rec.t;
  save();
  $('winText').textContent = `Solved in ${fmt(rec.t)}${rec.hints ? ` with ${rec.hints} hint${rec.hints > 1 ? 's' : ''}` : ' without hints'}. ${record ? 'That is your best time.' : `Your best is ${fmt(rec.best)}.`}`;
  $('winNext').hidden = store.last === LEVELS.length - 1;
  say('Solved. Press Clear to play it again.');
  $('win').showModal();
}

function giveHint() {
  if (rec.done) return;
  const wrong = [...cur.m].map((v, i) => i).filter(i => (cur.m[i] === O && !answer.has(i)) || (cur.m[i] === X && answer.has(i)));
  rec.hints++;
  if (wrong.length) {
    hint = { show: new Set(), targets: wrong.slice(0, 1), forced: [], step: null };
    say(`The mark at ${pos(wrong[0])} is wrong. Undo back past it, or change it.`);
    draw(); save(); return;
  }
  const S = Engine.newState(B);
  for (const o of wolves()) Engine.place(B, S, o);
  [...cur.m].forEach((v, i) => { if (v === X) S.cand[i] = 0; });
  const st = Engine.nextStep(B, S);
  if (!st) { say('No simple next step from here. Try a "What if" on a square with few options.'); return; }
  const targets = st.place !== undefined ? [st.place] : st.elim, many = targets.length > 1 ? 'these squares' : 'this square';
  let t;
  if (st.kind === 'single') t = `Only one square is left in ${names(st.units)}, so a wolf goes there.`;
  else if (st.kind === 'pointing') t = `Wherever the wolf in ${names(st.units)} goes, it rules out ${many}.`;
  else if (st.kind === 'sets') t = `The wolves of ${names(st.units)} must all fall in ${names(st.into)}. That uses those up, so ${many} can be crossed out.`;
  else t = `Suppose a wolf sat at ${pos(st.assume)}. ` + (st.forced.length ? `That forces the numbered wolves${st.kind === 'deep' ? ' (after some smaller eliminations)' : ''}, and then ` : 'After some smaller eliminations, ') + `${names(st.units)} has no square left. So cross it out.`;
  hint = { show: new Set(st.units.flatMap(u => B.units[u])), targets, forced: st.forced || [], step: st };
  say(t);
  const b = document.createElement('button'); b.textContent = 'Apply';
  b.onclick = () => { let m = cur.m; for (const i of targets) m = withMark(m, i, st.place !== undefined ? O : X); commit(m); };
  $('msg').append(document.createElement('br'), b);
  draw(); save();
}

// Mouse and touch
let drag = null;
const cellAt = e => { const d = document.elementFromPoint(e.clientX, e.clientY); return d ? cells.indexOf(d.closest('.cell')) : -1; };
$('board').addEventListener('contextmenu', e => e.preventDefault());
$('board').addEventListener('pointerdown', e => {
  const i = cellAt(e);
  if (i < 0 || rec.done) return;
  cursor = -1;
  if (e.button === 2) return toggle(i, O);
  if (e.button) return;
  drag = { start: i, before: cur, moved: false, to: cur.m[i] === X ? EMPTY : X };
});
window.addEventListener('pointermove', e => {
  if (!drag) return;
  const i = cellAt(e);
  if (i >= 0 && drag.moved) rumble();
  if (i < 0 || (!drag.moved && i === drag.start)) return;
  const paint = k => { if (cur.m[k] === O || cur.m[k] === drag.to) return; buzz(); cur = { m: withMark(cur.m, k, drag.to), base: cur.base }; };
  if (!drag.moved) { drag.moved = true; rumble(); paint(drag.start); }
  if (cur.m[i] !== drag.to) { paint(i); draw(); }
});
window.addEventListener('pointerup', () => {
  if (!drag) return;
  const d = drag; drag = null; hush();
  if (d.moved) { const m = cur.m; cur = d.before; commit(m); draw(); return; }
  const v = cur.m[d.start];
  commit(withMark(cur.m, d.start, v === EMPTY ? X : v === X ? O : EMPTY));
});
window.addEventListener('pointercancel', () => { if (drag) { cur = drag.before; drag = null; hush(); draw(); } });

document.addEventListener('keydown', e => {
  if ($('game').hidden || document.querySelector('dialog[open]') || e.altKey) return;
  const k = e.key.toLowerCase(), n = L.n;
  if (k === 'z') { e.preventDefault(); return e.shiftKey ? redo() : undo(); }
  if (k === 'y') { e.preventDefault(); return redo(); }
  if (e.ctrlKey || e.metaKey) return;
  if (k === 'h') return giveHint();
  if (document.activeElement !== $('board') && document.activeElement !== document.body) return;
  const step = { arrowup: -n, arrowdown: n, arrowleft: -1, arrowright: 1 }[k];
  if (step) {
    e.preventDefault();
    if (cursor < 0) cursor = 0;
    else if (Math.abs(step) === n ? cells[cursor + step] : (cursor / n | 0) === Math.floor((cursor + step) / n)) cursor += step;
    draw();
  } else if (cursor >= 0 && (k === ' ' || k === 'enter')) { e.preventDefault(); toggle(cursor, k === ' ' ? X : O); }
});

function undo() { if (past.length && !rec.done) { future.push(cur); cur = past.pop(); changed(); } }
function redo() { if (future.length && !rec.done) { past.push(cur); cur = future.pop(); changed(); } }
$('undo').onclick = undo; $('redo').onclick = redo; $('hint').onclick = giveHint;
$('reset').onclick = () => {
  if (rec.done) { rec.done = false; rec.t = 0; rec.hints = 0; cur = { m: EMPTY.repeat(L.n ** 2), base: null }; past = []; future = []; changed(); say('Fresh start.'); }
  else commit(EMPTY.repeat(L.n ** 2), null);
};
$('trial').onclick = () => { if (rec.done) return; commit(cur.m, cur.m); say('Testing an idea. New marks are outlined. Keep them if they work out, or Discard to jump back here.'); };
$('keep').onclick = () => { commit(cur.m, null); say(''); };
$('drop').onclick = () => { commit(cur.base, null); say('Back to where you were.'); };
$('stay').onclick = () => $('win').close();
$('winNext').onclick = () => { $('win').close(); load(store.last + 1); };

// Home screen
const strip = $('strip'), jump = $('jump');
strip.innerHTML = LEVELS.map((l, i) => `<button class="lvl" data-i="${i}"><span class="num">${i + 1}</span>${badge(l)}<span class="dim"></span></button>`).join('');
jump.innerHTML = TIERS.map((t, k) => `<optgroup label="${t}">` + LEVELS.map((l, i) => tier(l) === k ? `<option value="${i}">Level ${i + 1} · ${t} · ${l.n}×${l.n}</option>` : '').join('') + '</optgroup>').join('');
$('packs').innerHTML = TIERS.map((t, k) => `<button data-k="${k}"><span class="tier t${k}">${t}</span><span class="dim"></span></button>`).join('');
let chosen = 0;
const solved = i => !!(store.levels[i] && store.levels[i].best);
function choose(i, scroll) {
  chosen = i; jump.value = i;
  [...strip.children].forEach((b, k) => b.setAttribute('aria-current', k === i));
  $('play').textContent = store.levels[i] && !store.levels[i].done && /[12]/.test(store.levels[i].m) ? 'Continue' : 'Play';
  if (scroll) { const b = strip.children[i]; strip.scrollTo({ left: b.offsetLeft - strip.offsetLeft - (strip.clientWidth - b.offsetWidth) / 2, behavior: scroll }); }
}
function showHome() {
  [...strip.children].forEach((b, i) => { b.lastChild.textContent = solved(i) ? 'Best ' + fmt(store.levels[i].best) : `${LEVELS[i].n}×${LEVELS[i].n}`; });
  [...$('packs').children].forEach((b, k) => { const all = LEVELS.map((l, i) => i).filter(i => tier(LEVELS[i]) === k); b.lastChild.textContent = all.filter(solved).length + '/' + all.length; });
  choose(store.last, 'instant');
}
let settle = 0;
strip.addEventListener('scroll', () => {
  clearTimeout(settle);
  settle = setTimeout(() => {
    if ($('home').hidden) return;
    const first = strip.children[0], step = strip.children[1].offsetLeft - first.offsetLeft;
    const i = Math.max(0, Math.min(LEVELS.length - 1, Math.round(strip.scrollLeft / step)));
    if (i !== chosen) choose(i);
  }, 90);
}, { passive: true });
strip.onclick = e => { const b = e.target.closest('.lvl'); if (!b) return; if (+b.dataset.i === chosen) play(); else choose(+b.dataset.i, 'smooth'); };
jump.onchange = () => choose(+jump.value, 'smooth');
$('packs').onclick = e => {
  const b = e.target.closest('button'); if (!b) return;
  const all = LEVELS.map((l, i) => i).filter(i => tier(LEVELS[i]) === +b.dataset.k), next = all.find(i => !solved(i));
  choose(next === undefined ? all[0] : next, 'smooth');
};
function play() { load(chosen); location.hash = 'play'; route(); }
$('play').onclick = play;
$('back').onclick = () => { location.hash = 'home'; route(); };
// The hash makes the phone's back gesture return to the home screen.
function route() {
  const game = location.hash === '#play';
  if ($('game').hidden === !game && $('home').hidden === game) return;
  $('game').hidden = !game; $('home').hidden = game;
  hush(); save(); scrollTo(0, 0);
  if (!game) showHome();
}
window.addEventListener('hashchange', route);

// Settings: the same controls sit on the home screen and behind the gear
const controls = `<div class="seg" role="group" aria-label="Screen look"><button data-look="dark">Dark</button><button data-look="light">Light</button><button data-look="white">White</button></div>
<div class="switches"><label><input type="checkbox" data-set="sound"> Sound</label><label><input type="checkbox" data-set="auto"> Auto-cross ruled-out squares</label></div>`;
document.querySelectorAll('.controls').forEach(d => { d.innerHTML = controls; });
function applySettings() {
  document.documentElement.dataset.look = store.look;
  document.querySelector('meta[name=theme-color]').content = { dark: '#030a24', light: '#d9eaff', white: '#ffffff' }[store.look];
  document.querySelectorAll('[data-look]').forEach(b => { if (b.tagName === 'BUTTON') b.setAttribute('aria-pressed', b.dataset.look === store.look); });
  document.querySelectorAll('[data-set]').forEach(c => { c.checked = store[c.dataset.set]; });
  save();
}
document.addEventListener('click', e => { const b = e.target.closest('button[data-look]'); if (b) { store.look = b.dataset.look; applySettings(); } });
document.addEventListener('change', e => { const k = e.target.dataset.set; if (k) { store[k] = e.target.checked; applySettings(); draw(); if (k === 'sound' && store.sound) bling(); } });
$('gear').onclick = () => $('settings').showModal();
$('closeSettings').onclick = () => $('settings').close();
document.querySelectorAll('[data-wolf]').forEach(e => { e.innerHTML = WOLF; });

setInterval(() => {
  if ($('game').hidden || rec.done || document.hidden || document.querySelector('dialog[open]')) return;
  rec.t++; $('time').textContent = fmt(rec.t); if (rec.t % 5 === 0) save();
}, 1000);
window.addEventListener('pagehide', () => { save(); push(); });
document.addEventListener('visibilitychange', () => { if (document.hidden) { save(); push(); } });

// When published as a Claude page, progress is also kept in the player's private
// database area, so it survives cleared storage and follows them between devices.
let cloud = null, pushing = false;
const dirty = new Set();
function touch() { rec.at = Date.now(); dirty.add(store.last); }
async function push() {
  if (!cloud || pushing) return;
  pushing = true;
  for (const i of [...dirty]) {
    dirty.delete(i);
    try { await cloud.db.doc(cloud.path + '/W' + i).set({ ...store.levels[i], i, v: 2 }); }
    catch (e) { dirty.add(i); break; }
  }
  pushing = false;
}
async function connect() {
  if (!window.claude || !window.claude.use) return;
  const [db, user] = await Promise.all([window.claude.use('db'), window.claude.use('user')]);
  const id = db && user && await user.id();
  if (!id) return;
  const path = 'data/users/' + id, snap = await db.collection(path).get();
  let reload = false;
  for (const d of snap.docs) {
    const { i: at, v, ...r } = d.data(), i = v === 2 ? at : at + EASY_ADDED, mine = store.levels[i];
    if (!LEVELS[i] || typeof r.m !== 'string' || r.m.length !== LEVELS[i].n ** 2) continue;
    if (mine && (mine.at || 0) >= (r.at || 0)) { if (mine.at > r.at) dirty.add(i); continue; }
    store.levels[i] = r;
    if (i === store.last) reload = true;
  }
  for (const i in store.levels) if (store.levels[i].at && !snap.docs.some(d => d.data().v === 2 && d.data().i === +i)) dirty.add(+i);
  cloud = { db, path };
  if (reload && !drag) load(store.last);
  save(); push();
  if (!$('home').hidden) showHome();
}
setInterval(push, 4000);
connect().catch(() => {});

// Offline play, on the public site only
if ('serviceWorker' in navigator && /\.github\.io$|^localhost$/.test(location.hostname)) navigator.serviceWorker.register('sw.js').catch(() => {});
if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {});

load(Math.min(store.last || 0, LEVELS.length - 1));
applySettings();
route();
if (!$('home').hidden) showHome();
