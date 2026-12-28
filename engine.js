// Nightroost logic engine: shared by the level generator (Node) and the game (browser).
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.Engine = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  // reg: array of n*n region numbers (0..n-1)
  function makeBoard(n, reg) {
    const units = [];
    for (let r = 0; r < n; r++) units.push(Array.from({ length: n }, (_, c) => r * n + c));
    for (let c = 0; c < n; c++) units.push(Array.from({ length: n }, (_, r) => r * n + c));
    for (let g = 0; g < n; g++) units.push([]);
    for (let i = 0; i < n * n; i++) units[2 * n + reg[i]].push(i);
    const sees = [], peers = [];
    for (let a = 0; a < n * n; a++) {
      const s = new Uint8Array(n * n), ar = (a / n) | 0, ac = a % n, list = [];
      for (let b = 0; b < n * n; b++) {
        const br = (b / n) | 0, bc = b % n;
        if (a !== b && (ar === br || ac === bc || reg[a] === reg[b] ||
          (Math.abs(ar - br) <= 1 && Math.abs(ac - bc) <= 1))) { s[b] = 1; list.push(b); }
      }
      sees.push(s); peers.push(list);
    }
    return { n, reg, units, sees, peers };
  }

  // Exhaustive search, one row at a time. Returns up to `limit` solutions (arrays of columns).
  function solve(n, reg, limit) {
    const out = [], cols = new Array(n);
    (function rec(r, cm, gm, prev) {
      if (r === n) { out.push(cols.slice()); return; }
      for (let c = 0; c < n && out.length < limit; c++) {
        const g = reg[r * n + c];
        if (cm >> c & 1 || gm >> g & 1 || Math.abs(c - prev) <= 1) continue;
        cols[r] = c;
        rec(r + 1, cm | 1 << c, gm | 1 << g, c);
      }
    })(0, 0, 0, -9);
    return out;
  }

  function newState(B) {
    return { cand: new Uint8Array(B.n * B.n).fill(1), done: new Uint8Array(3 * B.n), placed: 0 };
  }
  function clone(S) { return { cand: S.cand.slice(), done: S.done.slice(), placed: S.placed }; }

  function place(B, S, cell) {
    const n = B.n;
    for (const p of B.peers[cell]) S.cand[p] = 0;
    S.cand[cell] = 0;
    S.done[(cell / n) | 0] = S.done[n + cell % n] = S.done[2 * n + B.reg[cell]] = 1;
    S.placed++;
  }
  function apply(B, S, step) {
    if (step.place !== undefined) place(B, S, step.place);
    else for (const e of step.elim) S.cand[e] = 0;
  }

  function open(B, S, u) { return B.units[u].filter(i => S.cand[i]); }

  // First unit that can no longer hold an owl, or -1.
  function deadUnit(B, S) {
    for (let u = 0; u < 3 * B.n; u++) {
      if (S.done[u]) continue;
      let ok = false;
      for (const i of B.units[u]) if (S.cand[i]) { ok = true; break; }
      if (!ok) return u;
    }
    return -1;
  }

  function findSingle(B, S) {
    for (let k = 0; k < 3 * B.n; k++) {
      const u = (k + 2 * B.n) % (3 * B.n); // regions first
      if (S.done[u]) continue;
      let only = -1, count = 0;
      for (const i of B.units[u]) if (S.cand[i]) { only = i; if (++count > 1) break; }
      if (count === 1) return { kind: 'single', cost: 1, place: only, units: [u] };
    }
    return null;
  }

  // Every remaining spot of a unit attacks the same outside cell.
  function findPointing(B, S) {
    for (let k = 0; k < 3 * B.n; k++) {
      const u = (k + 2 * B.n) % (3 * B.n);
      if (S.done[u]) continue;
      const cs = open(B, S, u);
      if (!cs.length || cs.length > 2 * B.n) continue;
      const elim = [];
      for (const i of B.peers[cs[0]]) {
        if (S.cand[i] && cs.every(c => B.sees[c][i])) elim.push(i);
      }
      if (elim.length) return { kind: 'pointing', cost: 2, elim, units: [u], from: cs };
    }
    return null;
  }

  // k groups confined to k groups of another type.
  function findSets(B, S, maxK) {
    const n = B.n;
    const idx = [i => (i / n) | 0, i => i % n, i => B.reg[i]];
    const pairs = [[2, 0], [2, 1], [0, 2], [1, 2]];
    const tables = pairs.map(([a, b]) => {
      const live = [], mask = [];
      for (let x = 0; x < n; x++) {
        if (S.done[a * n + x]) continue;
        let m = 0;
        for (const i of B.units[a * n + x]) if (S.cand[i]) m |= 1 << idx[b](i);
        if (popcount(m) <= maxK) { live.push(x); mask.push(m); }
      }
      return { a, b, live, mask };
    });
    for (let k = 2; k <= maxK; k++) {
      for (const { a, b, live, mask } of tables) {
        if (live.length < k) continue;
        const pick = [];
        const found = (function rec(from, m) {
          if (popcount(m) > k) return null;
          if (pick.length === k) {
            const inA = new Set(pick.map(p => live[p])), elim = [];
            for (let i = 0; i < n * n; i++)
              if (S.cand[i] && (m >> idx[b](i) & 1) && !inA.has(idx[a](i))) elim.push(i);
            if (!elim.length) return null;
            const bs = []; for (let x = 0; x < n; x++) if (m >> x & 1) bs.push(b * n + x);
            return { kind: 'sets', cost: 3 * k, elim, units: [...inA].map(x => a * n + x), into: bs };
          }
          for (let p = from; p < live.length; p++) {
            pick.push(p);
            const r = rec(p + 1, m | mask[p]);
            pick.pop();
            if (r) return r;
          }
          return null;
        })(0, 0);
        if (found) return found;
      }
    }
    return null;
  }
  function popcount(x) { let c = 0; while (x) { x &= x - 1; c++; } return c; }

  const MAX_CHAIN = 16; // longest what-if a person could reasonably follow

  // Assume an owl in a cell, follow the consequences, look for a contradiction.
  // deep=false follows only forced placements; deep=true uses every simpler technique.
  function findChain(B, S, deep) {
    let best = null;
    for (let i = 0; i < B.n * B.n; i++) {
      if (!S.cand[i]) continue;
      const T = clone(S), forced = [];
      place(B, T, i);
      let len = 1, dead;
      while ((dead = deadUnit(B, T)) < 0) {
        if (len >= (best ? best.len : MAX_CHAIN)) break;
        const st = findSingle(B, T) || (deep ? findPointing(B, T) || findSets(B, T, 2) : null);
        if (!st) break;
        if (st.place !== undefined) forced.push(st.place);
        apply(B, T, st);
        len++;
      }
      if (dead >= 0 && (!best || len < best.len))
        best = { kind: deep ? 'deep' : 'chain', len, elim: [i], assume: i, forced, units: [dead], cost: (deep ? 20 : 8) + 2 * len };
    }
    return best;
  }

  function nextStep(B, S) {
    return findSingle(B, S) || findPointing(B, S) || findSets(B, S, 4) ||
      findChain(B, S, false) || findChain(B, S, true);
  }

  // Solve like a person. Returns null if the board resists all techniques.
  function rate(B) {
    const S = newState(B), counts = { single: 0, pointing: 0, sets: 0, chain: 0, deep: 0 };
    let score = 0, steps = 0;
    while (S.placed < B.n) {
      if (deadUnit(B, S) >= 0) return null;
      const st = nextStep(B, S);
      if (!st) return null;
      counts[st.kind]++; score += st.cost; steps++;
      apply(B, S, st);
    }
    return { score, steps, counts };
  }

  return { makeBoard, solve, newState, place, apply, nextStep, deadUnit, rate };
});
