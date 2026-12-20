import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';
const read = name => JSON.parse(readFileSync(new URL(name, import.meta.url), 'utf8'));
const protocol = read('PROTOCOL.json');
const matrix = read('EVIDENCE_MATRIX.json');
const results = read('RESULTS.json');
const weights = protocol.criteria.map(item => item.weight);
const sum = (values, w) => values.reduce((total, cell, i) => total + cell.scoreValue * w[i], 0);
const ranking = matrix.map(({ id, criteria }) => ({ id, score: sum(criteria, weights) })).sort((a, b) => b.score - a.score);
assert.deepEqual(ranking, results.ranking);
let state = results.monteCarlo.seed;
function random() {
  state = (state + 0x6D2B79F5) | 0;
  let t = Math.imul(state ^ state >>> 15, 1 | state);
  t ^= t + Math.imul(t ^ t >>> 7, 61 | t);
  return ((t ^ t >>> 14) >>> 0) / 4294967296;
}
let wins = 0;
let ties = 0;
const trials = results.monteCarlo.N;
const [low, high] = results.monteCarlo.weightMultiplier;
for (let i = 0; i < trials; i++) {
  const varied = weights.map(weight => weight * (low + (high - low) * random()));
  const combined = varied.reduce((a, b) => a + b, 0);
  const normalized = varied.map(value => value / combined * 100);
  const gap = sum(matrix[0].criteria, normalized) - Math.max(...matrix.slice(1).map(item => sum(item.criteria, normalized)));
  if (gap > 1e-9) wins++;
  if (Math.abs(gap) <= 1e-9) ties++;
}
assert.equal(wins, results.monteCarlo.k);
assert.equal(ties, results.monteCarlo.ties);
console.log(JSON.stringify({ ranking, trials, wins, ties }, null, 2));
