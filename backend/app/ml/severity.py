"""Documented, rule-based severity assignment (heuristic, tunable in Settings).

Rules
1. Not flagged by the Isolation Forest            -> "none".
2. Flagged: map the anomaly margin (score above the model's decision threshold):
      margin <  low_max     -> low
      margin <  medium_max  -> medium
      margin <  high_max    -> high
      otherwise             -> critical
3. Escalation: if at least `escalate_min_strong` features deviate by |z| >= strong_z from
   the training baseline, severity is raised by one level (capped at critical).
These cut-offs are heuristics calibrated on the synthetic score scale; they are not
statistically derived and should be recalibrated for real traffic.
"""
from __future__ import annotations

LEVELS = ["none", "low", "medium", "high", "critical"]
RANK = {name: i for i, name in enumerate(LEVELS)}

DEFAULT_RULES = {
    "low_max": 0.03, "medium_max": 0.08, "high_max": 0.15,
    "strong_z": 6.0, "escalate_min_strong": 3, "reason_z_min": 3.0,
}


def assign_severity(margin: float, is_anomaly: bool, n_strong: int, rules: dict | None = None) -> str:
    r = {**DEFAULT_RULES, **(rules or {})}
    if not is_anomaly:
        return "none"
    if margin < r["low_max"]:
        level = 1
    elif margin < r["medium_max"]:
        level = 2
    elif margin < r["high_max"]:
        level = 3
    else:
        level = 4
    if n_strong >= r["escalate_min_strong"]:
        level = min(level + 1, 4)
    return LEVELS[level]
