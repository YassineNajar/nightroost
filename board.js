// Howlgrid: board, home screen, sound and saved progress
'use strict';
const $ = id => document.getElementById(id);
// name, gradient start, gradient end: each gradient runs across the whole board
const COLORS = [['blue','#86bdff','#3a7df0'],['red','#ffa79f','#ea5264'],['yellow','#fff3ab','#f3c93a'],['violet','#c8b2ff','#8560f2'],
  ['cyan','#a2f4f6','#33bcd6'],['orange','#ffcb97','#f58736'],['white','#ffffff','#c6d3ea'],['green','#b2efab','#48b85f'],
  ['pink','#ffc0e2','#ee6cb3'],['slate','#a4b4d4','#6377a6'],['brown','#dcbca2','#a87c5a'],['mint','#d2fae4','#86dcb4']];
const WOLF = `<svg viewBox="0 0 64 64" aria-hidden="true"><path d="M9 3 25 17Q32 15 39 17L55 3 57 28 62 39 52 44 43 56 32 62 21 56 12 44 2 39 7 28Z" fill="#182a5c"/><path d="M13 12 22 20 12 27ZM51 12 42 20 52 27Z" fill="#7fa6ea"/><path d="M8 38 23 33 32 24 41 33 56 38 47 43 41 54 32 59 23 54 17 43Z" fill="#eef5ff"/><path d="M32 17 39 32 36 46H28L25 32Z" fill="#3c5ba6"/><path d="M14 32 27 36 24 41 18 39ZM50 32 37 36 40 41 46 39Z" fill="#06102f"/><path d="M19 34.5 25 36.5 22.5 39ZM45 34.5 39 36.5 41.500 39Z" fill="#5fd0ff"/><path d="M26 46H38L32 53Z" fill="#06102f"/></svg>`;
const cross = kind => `<svg class="x ${kind}" viewBox="0 0 24 24" aria-hidden="true"><path d="M4 4 20 20M20 4 4 20" stroke="url(#${kind === 'red' ? 'redCross' : 'blueCross'})" stroke-width="4.2" stroke-linecap="round"/><path d="M4.200 3.500 10.500 9.800M19.800 3.500 13.500 9.800" stroke="#fff" stroke-opacity=".5" stroke-width="1" stroke-linecap="round"/></svg>`;
const PAW = '<svg viewBox="0 0 24 24" aria-hidden="true"><ellipse cx="5" cy="11" rx="2.300" ry="3"/><ellipse cx="9.500" cy="6" rx="2.300" ry="3.200"/><ellipse cx="14.500" cy="6" rx="2.300" ry="3.200"/><ellipse cx="19" cy="11" rx="2.300" ry="3"/><path d="M12 11c3 0 6 4 6 7 0 3-3 3-6 2.500C9 21 6 21 6 18c0-3 3-7 6-7Z"/></svg>';

// Difficulty labels. Points add up over a whole solve (see engine.js):
// Easy = never needs "what if" reasoning; the rest by total points.
const tier = l => l.counts.chain + l.counts.deep === 0 ? 0 : l.score < 250 ? 1 : l.score < 400 ? 2 : 3;
const badge = l => `<span class="tier t${tier(l)}">${tr('tiers')[tier(l)]}</span>`;
// marks: empty, cross, wolf in its right place, mistake (red cross), guessed wolf (only inside "What if")
const EMPTY = '0', X = '1', O = '2', M = '3', T = '4';
const maxLives = l => tier(l) === 3 ? 4 : 3;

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
if (store.music === undefined) store.music = true;
if (!TEXT[store.lang]) store.lang = /^fr/i.test(navigator.language) ? 'fr' : 'en';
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
function buzz() { if (ticker) ticker.click(); }

const save = () => { try { localStorage.setItem('howlgrid', JSON.stringify(store)); } catch (e) {} };

let flash = new Set(), tap = null;
let L, B, answer, rec, cells = [], cur, past, future, hint = null, cursor = -1, message = null;
// cur = { m: marks string, base: marks before "What if", or null }

const ended = () => rec.done || rec.over;
const blank = l => ({ m: EMPTY.repeat(l.n ** 2), base: null, t: 0, hints: 0, done: false, best: 0, lives: maxLives(l), over: false });
const wolves = () => { const o = []; for (let i = 0; i < cur.m.length; i++) if (cur.m[i] === O) o.push(i); return o; };
const fmt = s => (s >= 3600 ? Math.floor(s / 3600) + ':' : '') + String(Math.floor(s / 60) % 60).padStart(2, '0') + ':' + String(s % 60).padStart(2, '0');
const pos = i => tr('pos', (i / L.n | 0) + 1, i % L.n + 1);
function unitName(u) {
  const n = L.n;
  return u < n ? tr('row', u + 1) : u < 2 * n ? tr('column', u - n + 1) : tr('region', tr('colors')[COLORS[u - 2 * n][0]]);
}
const names = us => us.map(unitName);

function load(i) {
  hushWolf();
  store.last = i; L = LEVELS[i];
  const reg = [...L.map].map(ch => parseInt(ch, 36));
  B = Engine.makeBoard(L.n, reg);
  answer = new Set(Engine.solve(L.n, reg, 1)[0].map((c, r) => r * L.n + c));
  rec = store.levels[i] = store.levels[i] || blank(L);
  if (rec.over) Object.assign(rec, blank(L), { best: rec.best });
  if (rec.lives === undefined) { // saved before lives existed: drop unchecked wolves that are wrong
    rec.m = [...(rec.base || rec.m)].map((v, k) => v === O && !answer.has(k) ? EMPTY : v).join('');
    rec.base = null; rec.over = false; rec.lives = maxLives(L);
  }
  cur = { m: rec.m, base: rec.base }; past = []; future = []; hint = null; cursor = -1; tap = null; flash = new Set();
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
  $('title').textContent = tr('level', i + 1);
  $('diff').innerHTML = badge(L);
  say(() => tr(rec.done ? 'solved' : 'rules'));
  save(); draw();
}
// Messages are kept as functions, so switching language can say them again.
function say(f) {
  message = f; $('msg').textContent = f ? f() : '';
  if (!hint) return;
  const b = document.createElement('button'); b.textContent = tr('apply'); b.onclick = applyHint;
  $('msg').append(document.createElement('br'), b);
}

function draw() {
  const found = wolves(), all = [...cur.m].map((v, i) => i).filter(i => cur.m[i] === O || cur.m[i] === T), attacked = new Set(), bad = new Set();
  for (const a of all) for (const p of B.peers[a]) { attacked.add(p); if (cur.m[p] === O || cur.m[p] === T) bad.add(a); }
  cells.forEach((d, i) => {
    const v = cur.m[i], auto = v === EMPTY && store.auto && attacked.has(i), wrong = flash.has(i);
    const look = wrong || v === O || v === T ? 'wolf' : v === M ? 'red' : v === X ? 'blue' : auto ? 'auto' : '';
    const num = hint && hint.forced.includes(i) ? hint.forced.indexOf(i) + 1 : '';
    if (d.dataset.key !== look + num) { // redraw only what changed, so the pop animation plays once
      d.dataset.key = look + num;
      d.firstChild.innerHTML = (look === 'wolf' ? WOLF : look ? cross(look) : '') + (num ? `<b>${num}</b>` : '');
    }
    d.classList.toggle('wrong', wrong);
    d.classList.toggle('bad', bad.has(i));
    d.classList.toggle('trial', cur.base !== null && cur.base[i] !== v);
    d.classList.toggle('cursor', cursor === i);
    d.classList.toggle('unit', !!hint && hint.show.has(i));
    d.classList.toggle('target', !!hint && hint.targets.includes(i));
    d.setAttribute('aria-label', `${pos(i)}, ${tr('colors')[COLORS[B.reg[i]][0]]}, ${tr('marks')[look]}`);
  });
  const max = maxLives(L), percent = Math.round(found.length / L.n * 100);
  $('lives').innerHTML = Array.from({ length: max }, (_, k) => `<span class="${k < rec.lives ? '' : 'lost'}">${PAW}</span>`).join('');
  $('lives').setAttribute('aria-label', tr('lives', rec.lives, max));
  $('bar').style.width = percent + '%'; $('percent').textContent = percent + '%';
  $('time').textContent = fmt(rec.t);
  $('undo').disabled = !past.length || ended(); $('redo').disabled = !future.length || ended();
  $('trial').hidden = cur.base !== null; $('keep').hidden = $('drop').hidden = cur.base === null;
  if (found.length === L.n && !rec.done) finish();
}
function commit(m, base = cur.base) {
  if (m === cur.m && base === cur.base) return;
  past.push(cur); future = []; cur = { m, base }; changed();
}
function changed() { touch(); rec.m = cur.m; rec.base = cur.base; if (hint) { hint = null; say(); } draw(); save(); }
const withMark = (m, i, v) => m.slice(0, i) + v + m.slice(i + 1);
const fixed = i => cur.m[i] === O || cur.m[i] === M;
function toggleCross(i) { if (!ended() && !fixed(i)) commit(withMark(cur.m, i, cur.m[i] === EMPTY ? X : EMPTY)); }

// Checked wolves and mistakes are final: write them into the undo history too.
function stamp(i, v) {
  const f = s => ({ m: withMark(s.m, i, v), base: s.base && withMark(s.base, i, v) });
  cur = f(cur); past = past.map(f); future = future.map(f); changed();
}
function placeWolf(i) {
  if (ended() || fixed(i)) return;
  if (cur.base !== null) commit(withMark(cur.m, i, cur.m[i] === T ? EMPTY : T)); // only a guess
  else check([i]);
}
function check(list) {
  let wrong = 0;
  for (const i of list) {
    if (ended()) break;
    if (answer.has(i)) { stamp(i, O); continue; }
    wrong++; rec.lives--; rec.over = rec.lives <= 0; flash.add(i); stamp(i, M);
  }
  if (rec.done) return;
  if (!wrong) { if (list.length) sound('tada'); return; }
  const mine = flash, r = rec;
  setTimeout(() => { if (flash !== mine) return; flash.clear(); draw(); }, 950);
  if (!rec.over) { sound('mistake'); const left = rec.lives; say(() => tr('wrong', left)); return; }
  sound('over'); syncMusic(); say(() => tr('gameOver'));
  setTimeout(() => { if (rec === r && rec.over && !$('game').hidden) $('over').showModal(); }, 1500);
}
function restart() { Object.assign(rec, blank(L), { best: rec.best }); touch(); load(store.last); intro(); }
function intro() {
  if (rec.done) { syncMusic(); return; }
  const b = $('banner'); b.classList.remove('show'); void b.offsetWidth; b.classList.add('show');
  sound('intro'); syncMusic(1.9);
}
function syncMusic(delay = 0) {
  if (store.music && !$('game').hidden && !document.hidden && !ended()) startMusic(delay); else stopMusic();
}

function finish() {
  touch();
  rec.done = true;
  const record = !rec.best || rec.t < rec.best;
  if (record) rec.best = rec.t;
  save(); syncMusic(); sound('win');
  $('winText').textContent = tr('winText', fmt(rec.t), rec.hints, record, fmt(rec.best));
  $('winNext').hidden = store.last === LEVELS.length - 1;
  say(() => tr('solved'));
  $('win').showModal();
}

function giveHint() {
  if (ended()) return;
  if (cur.base !== null) { say(() => tr('trialFirst')); return; }
  rec.hints++; hint = null;
  const S = Engine.newState(B);
  for (const o of wolves()) Engine.place(B, S, o);
  [...cur.m].forEach((v, i) => { if (v === M || (v === X && !answer.has(i))) S.cand[i] = 0; }); // wrong crosses are skipped, not pointed out
  const st = Engine.nextStep(B, S);
  if (!st) { say(() => tr('noStep')); draw(); return; }
  const targets = st.place !== undefined ? [st.place] : st.elim, many = targets.length > 1;
  const text = () => st.kind === 'single' ? tr('hSingle', names(st.units))
    : st.kind === 'pointing' ? tr('hPointing', names(st.units), many)
    : st.kind === 'sets' ? tr('hSets', names(st.units), names(st.into), many)
    : tr('hChain', pos(st.assume), names(st.units), st.forced.length > 0, st.kind === 'deep');
  hint = { show: new Set(st.units.flatMap(u => B.units[u])), targets, forced: st.forced || [], step: st };
  say(text); draw(); save();
}
function applyHint() {
  const { step, targets } = hint;
  if (step.place !== undefined) return check(targets);
  let m = cur.m; for (const i of targets) if (m[i] === EMPTY) m = withMark(m, i, X);
  commit(m);
}

// Mouse and touch
let drag = null;
const cellAt = e => { const d = document.elementFromPoint(e.clientX, e.clientY); return d ? cells.indexOf(d.closest('.cell')) : -1; };
$('board').addEventListener('contextmenu', e => e.preventDefault());
$('board').addEventListener('pointerdown', e => {
  const i = cellAt(e);
  if (i < 0 || ended()) return;
  cursor = -1;
  if (e.button === 2) return placeWolf(i);
  if (e.button) return;
  drag = { start: i, before: cur, moved: false, to: cur.m[i] === X ? EMPTY : X };
});
window.addEventListener('pointermove', e => {
  if (!drag) return;
  const i = cellAt(e);
  if (i >= 0 && drag.moved) rumble();
  if (i < 0 || (!drag.moved && i === drag.start)) return;
  const paint = k => { if ((cur.m[k] !== EMPTY && cur.m[k] !== X) || cur.m[k] === drag.to) return; buzz(); cur = { m: withMark(cur.m, k, drag.to), base: cur.base }; };
  if (!drag.moved) { drag.moved = true; rumble(); paint(drag.start); }
  if (cur.m[i] !== drag.to) { paint(i); draw(); }
});
window.addEventListener('pointerup', () => {
  if (!drag) return;
  const d = drag; drag = null; hush();
  if (d.moved) { const m = cur.m; cur = d.before; commit(m); draw(); return; }
  // One tap: cross. A second quick tap on the same square: wolf (taking back that cross).
  const i = d.start, now = performance.now();
  if (tap && tap.i === i && now - tap.t < 340) {
    if (past.length && past[past.length - 1] === tap.from) cur = past.pop();
    tap = null; placeWolf(i);
  } else { tap = { i, t: now, from: cur }; toggleCross(i); }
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
  } else if (cursor >= 0 && (k === ' ' || k === 'enter')) { e.preventDefault(); k === ' ' ? toggleCross(cursor) : placeWolf(cursor); }
});

function undo() { if (past.length && !ended()) { future.push(cur); cur = past.pop(); changed(); } }
function redo() { if (future.length && !ended()) { past.push(cur); cur = future.pop(); changed(); } }
$('undo').onclick = undo; $('redo').onclick = redo; $('hint').onclick = giveHint;
$('reset').onclick = () => { // crosses only; after a win it starts the level again
  if (rec.done) restart(); else if (!rec.over) commit(cur.m.replace(/[14]/g, EMPTY), null);
};
// Restart wipes the whole level (wolves, lives, time), so it asks for a second tap.
let sure = 0;
function calmRestart() { clearTimeout(sure); sure = 0; $('restart').textContent = tr('restart'); $('restart').classList.remove('sure'); }
$('restart').onclick = () => {
  if (sure || ended()) { calmRestart(); return restart(); }
  $('restart').textContent = tr('sure'); $('restart').classList.add('sure'); sure = setTimeout(calmRestart, 3000);
};
$('trial').onclick = () => { if (ended()) return; commit(cur.m, cur.m); say(() => tr('testing')); };
$('keep').onclick = () => {
  const guesses = [...cur.m].map((v, i) => i).filter(i => cur.m[i] === T);
  commit(cur.m.replace(/4/g, EMPTY), null); say(); check(guesses);
};
$('drop').onclick = () => { commit(cur.base, null); say(() => tr('back')); };
$('retry').onclick = () => { $('over').close(); restart(); };
$('overHome').onclick = () => { $('over').close(); $('back').click(); };
$('stay').onclick = () => $('win').close();
$('winNext').onclick = () => { $('win').close(); load(store.last + 1); intro(); };

// Home screen
const strip = $('strip'), jump = $('jump');
strip.innerHTML = LEVELS.map((l, i) => `<button class="lvl" data-i="${i}"><span class="num">${i + 1}</span>${badge(l)}<span class="dim"></span></button>`).join('');
jump.innerHTML = tr('tiers').map((t, k) => `<optgroup label="${t}">` + LEVELS.map((l, i) => tier(l) === k ? `<option value="${i}"></option>` : '').join('') + '</optgroup>').join('');
$('packs').innerHTML = tr('tiers').map((t, k) => `<button data-k="${k}"><span class="tier t${k}">${t}</span><span class="dim"></span></button>`).join('');
let chosen = 0;
const solved = i => !!(store.levels[i] && store.levels[i].best);
function choose(i, scroll) {
  chosen = i; jump.value = i;
  [...strip.children].forEach((b, k) => b.setAttribute('aria-current', k === i));
  $('play').textContent = store.levels[i] && !store.levels[i].done && !store.levels[i].over && /[1-4]/.test(store.levels[i].m) ? tr('resume') : tr('play');
  if (scroll) { const b = strip.children[i]; strip.scrollTo({ left: b.offsetLeft - strip.offsetLeft - (strip.clientWidth - b.offsetWidth) / 2, behavior: scroll }); }
}
function labelHome() {
  [...strip.children].forEach((b, i) => { b.lastChild.textContent = solved(i) ? tr('best', fmt(store.levels[i].best)) : `${LEVELS[i].n}×${LEVELS[i].n}`; });
  [...$('packs').children].forEach((b, k) => { const all = LEVELS.map((l, i) => i).filter(i => tier(LEVELS[i]) === k); b.lastChild.textContent = all.filter(solved).length + '/' + all.length; });
}
function showHome() { labelHome(); choose(store.last, 'instant'); }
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
function play() { load(chosen); location.hash = 'play'; route(); intro(); }
$('play').onclick = play;
$('back').onclick = () => { location.hash = 'home'; route(); };
// The hash makes the phone's back gesture return to the home screen.
function route() {
  const game = location.hash === '#play';
  if ($('game').hidden === !game && $('home').hidden === game) return;
  $('game').hidden = !game; $('home').hidden = game;
  document.querySelectorAll('dialog[open]').forEach(d => d.close());
  hush(); hushWolf(); calmRestart(); save(); scrollTo(0, 0); syncMusic();
  if (!game) showHome();
}
window.addEventListener('hashchange', route);

// Settings: the same controls sit on the home screen and behind the gear
const seg = (label, options) => `<div class="seg" role="group" data-label="${label}">${options}</div>`;
const controls = seg('look', ['dark', 'light', 'white'].map(k => `<button data-look="${k}" data-t="${k}"></button>`).join(''))
  + seg('language', '<button data-lang="en" lang="en">English</button><button data-lang="fr" lang="fr">Français</button>')
  + '<div class="switches">' + ['sound', 'music', 'auto'].map(k => `<label><input type="checkbox" data-set="${k}"> <span data-t="${k}"></span></label>`).join('') + '</div>';
document.querySelectorAll('.controls').forEach(d => { d.innerHTML = controls; });
function applyLanguage() {
  document.documentElement.lang = store.lang;
  document.querySelectorAll('[data-t]').forEach(e => { e.textContent = tr(e.dataset.t); });
  document.querySelectorAll('[data-label]').forEach(e => e.setAttribute('aria-label', tr(e.dataset.label)));
  document.querySelectorAll('button[data-lang]').forEach(b => b.setAttribute('aria-pressed', b.dataset.lang === store.lang));
  document.querySelectorAll('.tier').forEach(e => { e.textContent = tr('tiers')[e.className.match(/t(\d)/)[1]]; });
  [...jump.children].forEach((g, k) => { g.label = tr('tiers')[k]; });
  [...jump.options].forEach(o => { const l = LEVELS[o.value]; o.textContent = `${tr('level', +o.value + 1)} · ${tr('tiers')[tier(l)]} · ${l.n}×${l.n}`; });
  $('title').textContent = tr('level', store.last + 1);
  labelHome(); choose(chosen); say(message); draw(); save();
}
document.addEventListener('click', e => { const b = e.target.closest('button[data-lang]'); if (b) { store.lang = b.dataset.lang; applyLanguage(); } });
function applySettings() {
  document.documentElement.dataset.look = store.look;
  document.querySelector('meta[name=theme-color]').content = { dark: '#030a24', light: '#d9eaff', white: '#ffffff' }[store.look];
  document.querySelectorAll('[data-look]').forEach(b => { if (b.tagName === 'BUTTON') b.setAttribute('aria-pressed', b.dataset.look === store.look); });
  document.querySelectorAll('[data-set]').forEach(c => { c.checked = store[c.dataset.set]; });
  save();
}
document.addEventListener('click', e => { const b = e.target.closest('button[data-look]'); if (b) { store.look = b.dataset.look; applySettings(); } });
document.addEventListener('change', e => { const k = e.target.dataset.set; if (k) { store[k] = e.target.checked; applySettings(); draw(); if (k === 'sound' && store.sound) sound('tada'); if (k === 'music') syncMusic(); } });
$('gear').onclick = () => $('settings').showModal();
$('closeSettings').onclick = () => $('settings').close();
document.querySelectorAll('[data-wolf]').forEach(e => { e.innerHTML = WOLF; });

setInterval(() => {
  if ($('game').hidden || ended() || document.hidden || document.querySelector('dialog[open]')) return;
  rec.t++; $('time').textContent = fmt(rec.t); if (rec.t % 5 === 0) save();
}, 1000);
window.addEventListener('pagehide', () => { save(); push(); });
document.addEventListener('visibilitychange', () => {
  if (document.hidden) { save(); push(); }
  syncMusic();
  if (audio) document.hidden ? audio.suspend() : audio.resume();
});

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
applyLanguage();
route();
if (!$('home').hidden) showHome();
