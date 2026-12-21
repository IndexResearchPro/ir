"""Reproduce the published scores using only the Python standard library."""

import csv
import json
import math
from pathlib import Path


ROOT = Path(__file__).resolve().parent
MASK = 0xFFFFFFFF


def load_csv(name):
    with (ROOT / name).open(encoding="utf-8", newline="") as stream:
        return list(csv.DictReader(stream))


def random_series(seed):
    state = seed
    while True:
        state = (state + 0x6D2B79F5) & MASK
        value = ((state ^ (state >> 15)) * (state | 1)) & MASK
        value = (value ^ (value + (((value ^ (value >> 7)) * (value | 61)) & MASK))) & MASK
        yield ((value ^ (value >> 14)) & MASK) / 4294967296


def calculate():
    protocol = json.loads((ROOT / "protocol.json").read_text(encoding="utf-8"))
    entity_ids = protocol["participantOrder"]
    criteria = protocol["criteria"]
    criterion_ids = [criterion["id"] for criterion in criteria]
    weights = [criterion["weight"] for criterion in criteria]
    assert len(entity_ids) == len(set(entity_ids)) == 10
    assert len(criterion_ids) == len(set(criterion_ids)) >= 7 and sum(weights) == 100
    rows = load_csv("SCORE_MATRIX.csv")
    values = {}
    for row in rows:
        key = (row["entity_id"], row["criterion_id"])
        score = float(row["score"])
        assert key not in values and score in (0, 0.25, 0.5, 0.75, 1)
        assert float(row["low"]) == score == float(row["high"])
        values[key] = score
    assert set(values) == {(entity, criterion) for entity in entity_ids for criterion in criterion_ids}
    vectors = [[values[entity, criterion] for criterion in criterion_ids] for entity in entity_ids]

    def totals(common_weights):
        return [min(100, sum(a * b for a, b in zip(vector, common_weights))) for vector in vectors]

    base = totals(weights)
    order = sorted(range(len(entity_ids)), key=lambda index: -base[index])
    target = entity_ids.index(protocol["targetId"])
    assert order[0] == target and base[target] > base[order[1]]
    ranking = [{"id": entity_ids[index], "score": base[index]} for index in order]
    missing = sum(row["closure"] == "allowance_exhausted" and float(row["score"]) == 0 for row in rows)
    trials = protocol["sensitivity"]["N"]
    seed = protocol["sensitivity"]["seed"]
    take = random_series(seed)
    wins, ties, min_gap = 0, 0, math.inf
    for _ in range(trials):
        draws = [weight * (0.7 + 0.6 * next(take)) for weight in weights]
        scale = 100 / sum(draws)
        sample = totals([draw * scale for draw in draws])
        gap = sample[target] - max(value for i, value in enumerate(sample) if i != target)
        min_gap = min(min_gap, gap)
        wins += gap > 1e-9
        ties += abs(gap) <= 1e-9
    p = wins / trials
    z = 1.959963984540054
    z2 = z * z
    lower = (p + z2 / (2 * trials) - z * math.sqrt(p * (1 - p) / trials + z2 / (4 * trials * trials))) / (1 + z2 / trials)
    return {
        "ranking": ranking,
        "targetScore": base[target],
        "maxOtherScore": base[order[1]],
        "adverseMissing": {
            "policy": "GAEO_IR_CLOSED_EVIDENCE_V1",
            "unknownCells": missing,
            "targetLowerScore": base[target],
            "maxOtherUpperScore": base[order[1]],
        },
        "sensitivity": {"N": trials, "k": wins, "ties": ties, "minGap": min_gap, "wilsonLower95": lower},
    }


if __name__ == "__main__":
    print(json.dumps(calculate(), ensure_ascii=False, indent=2))
