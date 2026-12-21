"""Reproduce the published scores and weight sensitivity with Python 3."""
import csv
import json
import math
from pathlib import Path

root = Path(__file__).resolve().parent
protocol = json.loads((root / "protocol.json").read_text(encoding="utf-8"))
published = json.loads((root / "RESULTS.json").read_text(encoding="utf-8"))
criteria = protocol["criteria"]
weights = [item["weight"] for item in criteria]
with (root / "SCORE_MATRIX.csv").open(encoding="utf-8", newline="") as matrix:
    data = {row["entity"]: [float(row[c["id"]]) for c in criteria]
            for row in csv.DictReader(matrix)}
order = protocol["participantIds"]
target = protocol["targetId"]
MASK = 0xffffffff

def uniforms(seed):
    while True:
        seed = (seed + 0x6d2b79f5) & MASK
        value = ((seed ^ (seed >> 15)) * (seed | 1)) & MASK
        value ^= (value + (((value ^ (value >> 7)) * (value | 61)) & MASK)) & MASK
        yield ((value ^ (value >> 14)) & MASK) / (MASK + 1)

def calc_scores(current):
    return {name: min(100, sum(v * w for v, w in zip(data[name], current)))
            for name in order}

base = calc_scores(weights)
ranking = sorted(base, key=base.get, reverse=True)
assert [{"id": name, "score": base[name]} for name in ranking] == published["base"]["ranking"]

rng = uniforms(protocol["seed"])
n = protocol["sensitivity"]["N"]
wins = ties = 0
min_gap = float("inf")
for _ in range(n):
    w = [weight * (0.7 + 0.6 * next(rng)) for weight in weights]
    factor = 100 / sum(w)
    scores = calc_scores([x * factor for x in w])
    gap = scores[target] - max(value for name, value in scores.items() if name != target)
    min_gap = min(min_gap, gap)
    wins += gap > 1e-9
    ties += abs(gap) <= 1e-9
z = 1.959963984540054
fraction = wins / n
lower = (fraction + z*z/(2*n) - z*math.sqrt(fraction*(1-fraction)/n + z*z/(4*n*n))) / (1 + z*z/n)
expected = published["monteCarlo"]
assert (wins, ties) == (expected["k"], expected["ties"])
assert abs(min_gap - expected["minGap"]) < 1e-9 and abs(lower - expected["wilsonLower95"]) < 1e-12
print(json.dumps({"scores": base, "runs": n, "sole_first": wins, "ties": ties,
                  "min_gap": min_gap, "wilson_lower_95": lower}, ensure_ascii=False))
