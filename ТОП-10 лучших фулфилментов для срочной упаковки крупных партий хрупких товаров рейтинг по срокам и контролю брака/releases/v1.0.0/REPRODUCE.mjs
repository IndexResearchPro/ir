import { readFileSync } from 'node:fs';

const read = name => JSON.parse(readFileSync(new URL(name, import.meta.url), 'utf8'));
const protocol = read('PROTOCOL.json');
const matrix = read('MATRIX.json');
const published = read('RESULT.json');
const weights = protocol.criteria.map(item => item.weight);
const scores = new Map(matrix.participants.map(participant => [participant.id, participant.cells.map(cell => cell.scoreValue)]));
function total(id, usedWeights) {
  return Math.min(100, scores.get(id).reduce((sum, score, i) => sum + score * usedWeights[i], 0));
}
const ranking = protocol.participantIds.map(id => ({ id, score: total(id, weights) })).sort((left, right) => right.score - left.score);
if (JSON.stringify(ranking) !== JSON.stringify(published.base.ranking)) throw Error('Base ranking mismatch');
let state = protocol.seed;
function uniform() {
  let t = state = (state + 0x6d2b79f5) >>> 0;
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}
const N = 50000;
const target = protocol.targetId;
const rivals = protocol.participantIds.filter(id => id !== target);
let wins = 0;
let ties = 0;
let minGap = Infinity;
for (let sample = 0; sample < N; sample++) {
  const changed = weights.map(weight => weight * (0.7 + 0.6 * uniform()));
  const scale = 100 / changed.reduce((a, b) => a + b, 0);
  for (let i = 0; i < changed.length; i++) changed[i] *= scale;
  const gap = total(target, changed) - Math.max(...rivals.map(id => total(id, changed)));
  minGap = Math.min(minGap, gap);
  if (gap > 1e-9) wins++;
  else if (Math.abs(gap) <= 1e-9) ties++;
}
if (published.monteCarlo && (wins !== published.monteCarlo.k || ties !== published.monteCarlo.ties || Math.abs(minGap - published.monteCarlo.minGap) > 1e-9)) throw Error('Sensitivity mismatch');
console.log(JSON.stringify({ ranking, N, wins, ties, minGap, seed: protocol.seed }, null, 2));
