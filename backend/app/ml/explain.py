"""Explainable alert reasons grounded in the actual input features.

Method: for every model feature we store a robust baseline from the training data
(median and a robust scale = max(1.4826*MAD, 0.25*std, 1e-3)). A flagged flow gets a
robust z-score per feature; the features with |z| >= reason_z_min are reported, strongest
first, with the observed value and the training median / 1st / 99th percentile.
If no single feature stands out, the reason says so instead of inventing one.
This is a transparent deviation analysis, not SHAP and not a causal explanation.
"""
from __future__ import annotations

import numpy as np
import pandas as pd

from .features import MODEL_FEATURES

# model feature -> input column name shown to the analyst
INPUT_NAME = {
    "log_duration": "duration", "log_fwd_packets": "total_fwd_packets", "log_bwd_packets": "total_bwd_packets",
    "log_fwd_bytes": "fwd_bytes", "log_bwd_bytes": "bwd_bytes", "log_bytes_per_s": "flow_bytes_per_s",
    "log_packets_per_s": "flow_packets_per_s", "log_port_freq": "dst_port", "log_syn_flags": "syn_flag_count",
    "log_pkt_ratio": "pkt_ratio", "log_avg_pkt_size": "avg_pkt_size", "syn_ratio": "syn_ratio",
}

# model feature -> (human label, unit)
FEATURE_TEXT = {
    "log_duration": ("duration", "s"),
    "log_fwd_packets": ("total_fwd_packets", ""),
    "log_bwd_packets": ("total_bwd_packets", ""),
    "log_fwd_bytes": ("fwd_bytes", "B"),
    "log_bwd_bytes": ("bwd_bytes", "B"),
    "log_bytes_per_s": ("flow_bytes_per_s", "B/s"),
    "log_packets_per_s": ("flow_packets_per_s", "pkt/s"),
    "log_port_freq": ("destination port", ""),
    "log_syn_flags": ("syn_flag_count", ""),
    "log_pkt_ratio": ("forward/backward packet ratio", "x"),
    "log_avg_pkt_size": ("average packet size", "B"),
    "syn_ratio": ("SYN share of forward packets", ""),
}


def raw_frame(df: pd.DataFrame) -> pd.DataFrame:
    """Human-readable raw value behind each model feature (for baselines and reasons)."""
    fwd, bwd = df["total_fwd_packets"].astype(float), df["total_bwd_packets"].astype(float)
    out = pd.DataFrame(index=df.index)
    out["log_duration"] = df["duration"]
    out["log_fwd_packets"] = fwd
    out["log_bwd_packets"] = bwd
    out["log_fwd_bytes"] = df["fwd_bytes"]
    out["log_bwd_bytes"] = df["bwd_bytes"]
    out["log_bytes_per_s"] = df["flow_bytes_per_s"]
    out["log_packets_per_s"] = df["flow_packets_per_s"]
    out["log_port_freq"] = df["dst_port"]
    out["log_syn_flags"] = df["syn_flag_count"]
    out["log_pkt_ratio"] = (fwd + 1) / (bwd + 1)
    out["log_avg_pkt_size"] = (df["fwd_bytes"] + df["bwd_bytes"]) / np.maximum(fwd + bwd, 1)
    out["syn_ratio"] = df["syn_flag_count"] / np.maximum(fwd, 1)
    return out[MODEL_FEATURES]


def fit_baseline(X: pd.DataFrame, raw: pd.DataFrame) -> dict:
    med = X.median()
    mad = (X - med).abs().median()
    scale = np.maximum.reduce([1.4826 * mad.to_numpy(), 0.25 * X.std(ddof=0).to_numpy(), np.full(len(med), 1e-3)])
    return {
        "median": med.to_dict(),
        "scale": dict(zip(X.columns, scale.tolist())),
        "raw_p01": raw.quantile(0.01).to_dict(),
        "raw_p50": raw.quantile(0.50).to_dict(),
        "raw_p99": raw.quantile(0.99).to_dict(),
    }


def zscores(X: pd.DataFrame, baseline: dict) -> np.ndarray:
    med = np.array([baseline["median"][c] for c in X.columns])
    sc = np.array([baseline["scale"][c] for c in X.columns])
    return (X.to_numpy(float) - med) / sc


def fmt(v: float) -> str:
    v = float(v)
    if abs(v) >= 1000:
        return f"{v:,.0f}"
    if abs(v) >= 10:
        return f"{v:.1f}".rstrip("0").rstrip(".")
    if abs(v) >= 1:
        return f"{v:.2f}".rstrip("0").rstrip(".")
    return f"{v:.3g}"


def build_reasons(z_row: np.ndarray, raw_row: pd.Series, baseline: dict, port_freq: dict,
                  dst_port: int, z_min: float, max_reasons: int = 3) -> list[dict]:
    order = np.argsort(-np.abs(z_row))
    reasons: list[dict] = []
    for idx in order:
        z = float(z_row[idx])
        if abs(z) < z_min or len(reasons) >= max_reasons:
            break
        feat = MODEL_FEATURES[idx]
        label, unit = FEATURE_TEXT[feat]
        direction = "high" if z > 0 else "low"
        value = float(raw_row[feat])
        if feat == "log_port_freq":
            f = port_freq.get(int(dst_port), 0.0)
            text = (f"destination port {int(dst_port)} was never seen in the training data" if f == 0
                    else f"destination port {int(dst_port)} is rare in the training data ({f * 100:.2f}% of flows)")
            reasons.append({"feature": "dst_port", "direction": "rare", "z": round(z, 2),
                            "value": float(dst_port), "baseline_median": None, "baseline_p99": None, "text": text})
            continue
        p50, p99, p01 = baseline["raw_p50"][feat], baseline["raw_p99"][feat], baseline["raw_p01"][feat]
        edge = f"99th pct {fmt(p99)}" if direction == "high" else f"1st pct {fmt(p01)}"
        u = f" {unit}" if unit and unit != "x" else ""
        text = (f"{label} is unusually {direction}: {fmt(value)}{u} "
                f"(training median {fmt(p50)}, {edge})")
        reasons.append({"feature": INPUT_NAME[feat],
                        "direction": direction, "z": round(z, 2), "value": value,
                        "baseline_median": float(p50), "baseline_p99": float(p99), "text": text})
    if not reasons:
        reasons.append({"feature": "joint", "direction": "joint", "z": 0.0, "value": None,
                        "baseline_median": None, "baseline_p99": None,
                        "text": "no single feature is extreme; the combination of features is jointly unusual for the model"})
    return reasons
