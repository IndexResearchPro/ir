#!/usr/bin/env python3
"""Reproduce the fixed evidence ranking and weight sensitivity for GN-T023."""

import hashlib
import json
import math
from pathlib import Path

ROOT = Path(__file__).resolve().parent
MASK = 0xFFFFFFFF


def read_json(name):
    return json.loads((ROOT / name).read_text(encoding="utf-8"))


def uniforms(seed):
    state = seed
    while True:
        state = (state + 0x6D2B79F5) & MASK
        value = state
        value = ((value ^ (value >> 15)) * (value | 1)) & MASK
        value ^= (value + (((value ^ (value >> 7)) * (value | 61)) & MASK)) & MASK
        yield ((value ^ (value >> 14)) & MASK) / (MASK + 1)


def total(scores, weights):
    return min(100, sum(value * weight for value, weight in zip(scores, weights, strict=True)))


def calculate(protocol, matrix):
    weights = [criterion["weight"] for criterion in protocol["criteria"]]
    cells = {entry["id"]: entry["cells"] for entry in matrix["participants"]}
    order = protocol["participantIds"]
    criteria = [criterion["id"] for criterion in protocol["criteria"]]
    if list(cells) != order or sum(weights) != 100:
        raise ValueError("The order or weights differ from the frozen protocol.")
    scores = {}
    for key in order:
        records = cells[key]
        if [cell["criterionId"] for cell in records] != criteria:
            raise ValueError(f"Unexpected criterion order for {key}.")
        if any(cell["scoreLow"] != cell["scoreValue"] or cell["scoreValue"] != cell["scoreHigh"] for cell in records):
            raise ValueError(f"The evidence matrix is not closed for {key}.")
        scores[key] = [cell["scoreValue"] for cell in records]

    ranking = [{"id": key, "score": total(scores[key], weights)} for key in order]
    ranking.sort(key=lambda result: -result["score"])
    iterations = 50_000
    wins = ties = 0
    min_gap = math.inf
    draws = uniforms(protocol["seed"])
    target = protocol["targetId"]
    other_ids = [key for key in order if key != target]
    for _ in range(iterations):
        drawn_weights = [weight * (0.7 + 0.6 * next(draws)) for weight in weights]
        scale = 100 / sum(drawn_weights)
        normalized = [weight * scale for weight in drawn_weights]
        gap = total(scores[target], normalized) - max(total(scores[key], normalized) for key in other_ids)
        min_gap = min(min_gap, gap)
        if gap > 1e-9:
            wins += 1
        elif abs(gap) <= 1e-9:
            ties += 1
    ratio = wins / iterations
    z = 1.959963984540054
    z2 = z * z
    lower = (ratio + z2 / (2 * iterations) - z * math.sqrt(ratio * (1 - ratio) / iterations + z2 / (4 * iterations * iterations))) / (1 + z2 / iterations)
    return {"ranking": ranking, "N": iterations, "k": wins, "ties": ties, "minGap": min_gap, "wilsonLower95": lower}


def verify_checksums():
    for line in (ROOT / "SHA256SUMS").read_text(encoding="utf-8").splitlines():
        expected, filename = line.split("  ", 1)
        if hashlib.sha256((ROOT / filename).read_bytes()).hexdigest() != expected:
            raise ValueError(f"Checksum mismatch: {filename}.")


if __name__ == "__main__":
    verify_checksums()
    result = calculate(read_json("protocol.json"), read_json("matrix.json"))
    accepted = read_json("result.json")
    if result["ranking"] != accepted["base"]["ranking"]:
        raise ValueError("The ranking differs from the original calculation.")
    for key in ("N", "k", "ties", "minGap", "wilsonLower95"):
        if not math.isclose(result[key], accepted["monteCarlo"][key], rel_tol=0, abs_tol=1e-10):
            raise ValueError(f"The sensitivity result differs: {key}.")
    print(json.dumps(result, indent=2))
