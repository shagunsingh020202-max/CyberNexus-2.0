"""Feature definitions and engineering for network-flow analysis."""
from __future__ import annotations

import numpy as np
import pandas as pd

REQUIRED_FEATURES = [
    "duration", "total_fwd_packets", "total_bwd_packets", "fwd_bytes", "bwd_bytes",
    "flow_bytes_per_s", "flow_packets_per_s", "dst_port", "syn_flag_count",
]

# Optional metadata columns. They are never used as model inputs (except where noted).
OPTIONAL_COLUMNS = [
    "flow_id", "timestamp", "src_ip", "dst_ip", "protocol",
    "src_lat", "src_lon", "src_city", "dst_lat", "dst_lon", "dst_city",
    "label", "attack_type",
]

# Model input columns produced by engineer().
MODEL_FEATURES = [
    "log_duration", "log_fwd_packets", "log_bwd_packets", "log_fwd_bytes", "log_bwd_bytes",
    "log_bytes_per_s", "log_packets_per_s", "log_port_freq", "log_syn_flags",
    "log_pkt_ratio", "log_avg_pkt_size", "syn_ratio",
]

PORT_FREQ_FLOOR = 1e-5


def compute_port_freq(ports: pd.Series) -> dict[int, float]:
    """Relative frequency of each destination port in the training data."""
    vc = ports.astype(int).value_counts(normalize=True)
    return {int(p): float(f) for p, f in vc.items()}


def engineer(df: pd.DataFrame, port_freq: dict[int, float]) -> pd.DataFrame:
    """Turn the 9 validated raw features into the 12 model features.

    Heavy-tailed quantities are log1p-transformed; the destination port is represented
    by how common it was in the training data (a learned, not hard-coded, signal).
    """
    fwd = df["total_fwd_packets"].to_numpy(float)
    bwd = df["total_bwd_packets"].to_numpy(float)
    total_pkts = np.maximum(fwd + bwd, 1.0)
    freq = df["dst_port"].astype(int).map(port_freq).fillna(0.0).to_numpy(float)
    out = pd.DataFrame(index=df.index)
    out["log_duration"] = np.log1p(df["duration"].to_numpy(float))
    out["log_fwd_packets"] = np.log1p(fwd)
    out["log_bwd_packets"] = np.log1p(bwd)
    out["log_fwd_bytes"] = np.log1p(df["fwd_bytes"].to_numpy(float))
    out["log_bwd_bytes"] = np.log1p(df["bwd_bytes"].to_numpy(float))
    out["log_bytes_per_s"] = np.log1p(df["flow_bytes_per_s"].to_numpy(float))
    out["log_packets_per_s"] = np.log1p(df["flow_packets_per_s"].to_numpy(float))
    out["log_port_freq"] = np.log(np.maximum(freq, PORT_FREQ_FLOOR))
    out["log_syn_flags"] = np.log1p(df["syn_flag_count"].to_numpy(float))
    out["log_pkt_ratio"] = np.log1p(fwd) - np.log1p(bwd)
    out["log_avg_pkt_size"] = np.log1p((df["fwd_bytes"].to_numpy(float) + df["bwd_bytes"].to_numpy(float)) / total_pkts)
    out["syn_ratio"] = np.clip(df["syn_flag_count"].to_numpy(float) / np.maximum(fwd, 1.0), 0, 1)
    return out[MODEL_FEATURES]
