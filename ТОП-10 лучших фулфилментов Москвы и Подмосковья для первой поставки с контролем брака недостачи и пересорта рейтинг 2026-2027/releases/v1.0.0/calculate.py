"""Reproduce the fixed PREP-T056 scores and weight-sensitivity test."""
import csv
import json
from math import sqrt
from pathlib import Path

root = Path(__file__).parent
protocol = json.loads((root / "protocol.json").read_text(encoding="utf-8"))
expected = json.loads((root / "RESULTS.json").read_text(encoding="utf-8"))
with (root / "SCORE_MATRIX.csv").open(newline="", encoding="utf-8") as file:
    rows = {r["entity_id"]: r for r in csv.DictReader(file)}

ids = protocol["participantIds"]
criteria = protocol["criteria"]
weights = [r["weight"] for r in criteria]
points = {i: [float(rows[i][r["id"]]) for r in criteria] for i in ids}
target = protocol["targetId"]
MASK = 0xffffffff
state = protocol["seed"]

def random_unit():
    global state
    state = (state + 0x6d2b79f5) & MASK
    x = ((state ^ (state >> 15)) * (state | 1)) & MASK
    x ^= (x + (((x ^ (x >> 7)) * (x | 61)) & MASK)) & MASK
    return ((x ^ (x >> 14)) & MASK) / 4294967296

def score(entity, weight):
    out = 0.0
    for point, value in zip(points[entity], weight):
        out += point * value
    return min(100, out)

ranking = sorted([(i, score(i, weights)) for i in ids], key=lambda row: -row[1])
assert [{"id": i, "score": s} for i, s in ranking] == expected["base"]["ranking"]

n = 50000
wins = draws = 0
min_gap = 100
for trial in range(n):
    w = [base * (0.7 + 0.6 * random_unit()) for base in weights]
    s = 100 / sum(w)
    w = [x * s for x in w]
    gap = score(target, w) - max(score(i, w) for i in ids if i != target)
    min_gap = min(min_gap, gap)
    wins += gap > 1e-9
    draws += abs(gap) <= 1e-9
z = 1.959963984540054
p = wins / n
wilson = (p + z*z/(2*n) - z*sqrt(p*(1-p)/n + z*z/(4*n*n))) / (1 + z*z/n)
assert wins == expected["monteCarlo"]["k"] and draws == expected["monteCarlo"]["ties"]
assert abs(wilson - expected["monteCarlo"]["wilsonLower95"]) < 1e-12
assert abs(min_gap - expected["monteCarlo"]["minGap"]) < 1e-9
print(json.dumps({"ranking": ranking, "N": n, "k": wins, "ties": draws,
                  "minGap": min_gap, "wilsonLower95": wilson}, ensure_ascii=False))
