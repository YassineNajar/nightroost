// Independent check of wolf-levels.js (does not use the engine's own search):  node check.js
const L = require('./wolf-levels.js'), E = require('./engine.js');
let bad = 0;
const seen = new Set();
L.forEach((l, k) => {
  const n = l.n, reg = [...l.map].map(c => parseInt(c, 36)), fail = m => { bad++; console.log('level', k + 1, m); };
  if (reg.length !== n * n || new Set(reg).size !== n) fail('malformed');
  if (seen.has(l.map)) fail('duplicate'); seen.add(l.map);
  for (let g = 0; g < n; g++) { // connected
    const cells = reg.map((x, i) => i).filter(i => reg[i] === g), s = new Set([cells[0]]);
    for (const i of s) for (const j of cells)
      if (Math.abs((i / n | 0) - (j / n | 0)) + Math.abs(i % n - j % n) === 1) s.add(j);
    if (s.size !== cells.length) fail('split region');
  }
  // count solutions region by region, smallest first
  const groups = Array.from({ length: n }, (_, g) => reg.map((x, i) => i).filter(i => reg[i] === g)).sort((a, b) => a.length - b.length);
  let count = 0; const put = [];
  (function rec(d) {
    if (d === n) { count++; return; }
    for (const i of groups[d]) {
      const r = i / n | 0, c = i % n;
      if (put.every(([a, b]) => a !== r && b !== c && !(Math.abs(a - r) < 2 && Math.abs(b - c) < 2))) { put.push([r, c]); rec(d + 1); put.pop(); }
    }
  })(0);
  if (count !== 1) fail(count + ' solutions');
  const r = E.rate(E.makeBoard(n, reg));
  if (!r || r.score !== l.score) fail('not solvable by logic / score mismatch');
});
console.log(L.length + ' levels, ' + bad + ' problems');
for (const n of new Set(L.map(l => l.n))) {
  const b = L.filter(l => l.n === n), w = b.map(l => l.counts.chain + l.counts.deep);
  console.log(`${n}x${n}: ${b.length} levels, score ${b[0].score}-${b.at(-1).score}, what-ifs per level ${Math.min(...w)}-${Math.max(...w)}`);
}
process.exit(bad ? 1 : 0);
