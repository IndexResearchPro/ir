#!/usr/bin/env python3
"""Verify the frozen matrix, its weighted result and shared-weight sensitivity."""
import json
import math
from pathlib import Path

directory = Path(__file__).resolve().parent
protocol = json.loads((directory / "PROTOCOL.json").read_text(encoding="utf-8"))
matrix = json.loads((directory / "MATRIX.json").read_text(encoding="utf-8"))
result = json.loads((directory / "RESULT.json").read_text(encoding="utf-8"))

criteria = {criterion["id"]: criterion["weight"] for criterion in protocol["criteria"]}
ids = protocol["participantIds"]
weights = list(criteria.values())
assert sum(weights) == 100
assert [participant["id"] for participant in matrix["participants"]] == ids

scores = []
for participant in matrix["participants"]:
    cells = participant["cells"]
    assert [cell["criterionId"] for cell in cells] == list(criteria)
    for cell in cells:
        assert cell["scoreLow"] == cell["scoreValue"] == cell["scoreHigh"]
        if cell["status"] == "missing":
            assert cell["scoreValue"] == 0 and not cell["claimId"]
        else:
            assert cell["claimId"] and cell["sourceIds"]
    scores.append([cell["scoreValue"] for cell in cells])

def weighted_total(values, active_weights):
    total = 0.0
    for value, weight in zip(values, active_weights):
        total += value * weight
    return min(100.0, total)

ranking = sorted(
    [{"id": name, "score": weighted_total(values, weights)} for name, values in zip(ids, scores)],
    key=lambda row: row["score"],
    reverse=True,
)
assert ranking == result["base"]["ranking"]

def mulberry32(initial_state):
    state = initial_state
    mask = 0xFFFFFFFF
    while True:
        state = (state + 0x6D2B79F5) & mask
        value = ((state ^ (state >> 15)) * (state | 1)) & mask
        value ^= (value + ((value ^ (value >> 7)) * (value | 61))) & mask
        yield (value ^ (value >> 14)) / 4294967296

reference = result["monteCarlo"]
uniform = mulberry32(protocol["seed"])
target = ids.index(protocol["targetId"])
wins = 0
ties = 0
min_gap = float("inf")
for _ in range(reference["N"]):
    varied = [weight * (0.7 + 0.6 * next(uniform)) for weight in weights]
    total = 0.0
    for weight in varied:
        total += weight
    normalized = [weight * (100 / total) for weight in varied]
    current = [weighted_total(values, normalized) for values in scores]
    gap = current[target] - max(value for index, value in enumerate(current) if index != target)
    min_gap = min(gap, min_gap)
    if gap > 1e-9:
        wins += 1
    elif abs(gap) <= 1e-9:
        ties += 1

assert wins == reference["k"] and ties == reference["ties"]
assert math.isclose(min_gap, reference["minGap"], abs_tol=1e-9)
print(json.dumps({"ranking": ranking, "wins": wins, "ties": ties, "minGap": min_gap}, ensure_ascii=False))
