"""Reproduce the published baseline and sample the recorded weight sensitivity."""
import csv
import json
import math
from pathlib import Path

HERE = Path(__file__).parent
RULES = json.loads((HERE / "CRITERIA.json").read_text())
PUBLISHED = json.loads((HERE / "RESULTS.json").read_text())
WEIGHTS = {rule["id"]: rule["weight"] for rule in RULES}
SCORES = {}
with (HERE / "SCORE_MATRIX.csv").open(newline="", encoding="utf-8") as file:
    for row in csv.DictReader(file):
        SCORES.setdefault(row["participant_id"], {})[row["criterion_id"]] = float(row["value"])


def mulberry32(seed):
    mask = (1 << 32) - 1
    while True:
        seed = (seed + 0x6D2B79F5) & mask
        x = ((seed ^ (seed >> 15)) * (seed | 1)) & mask
        x ^= (x + ((x ^ (x >> 7)) * (x | 61))) & mask
        yield ((x ^ (x >> 14)) & mask) / (1 << 32)


def totals(weights):
    return {entry: sum(weight * values[key] for key, weight in weights.items())
            for entry, values in SCORES.items()}


def main():
    computed = totals(WEIGHTS)
    assert all(math.isclose(computed[item["id"]], item["score"]) for item in PUBLISHED["base"]["ranking"])
    simulation = PUBLISHED["monteCarlo"]
    target = PUBLISHED["base"]["ranking"][0]["id"]
    random = mulberry32(simulation["seed"])
    lower, upper = simulation["weightMultiplier"]
    wins = ties = 0
    smallest_margin = float("inf")
    for _ in range(simulation["N"]):
        varied = {key: weight * (lower + (upper - lower) * next(random))
                  for key, weight in WEIGHTS.items()}
        normalizer = 100 / sum(varied.values())
        trial = totals({key: value * normalizer for key, value in varied.items()})
        margin = trial[target] - max(value for name, value in trial.items() if name != target)
        wins += margin > 0
        ties += margin == 0
        smallest_margin = min(smallest_margin, margin)
    assert wins == simulation["k"]
    assert ties == simulation["ties"]
    assert math.isclose(smallest_margin, simulation["minGap"], abs_tol=1e-10)
    print(json.dumps({"base": computed, "trials": simulation["N"], "wins": wins, "ties": ties,
                      "minimumMargin": smallest_margin}, indent=2))


if __name__ == "__main__":
    main()
