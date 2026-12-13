"""Data validation for network-flow tables.

Policy: required features are never imputed. A row with a missing, non-numeric,
infinite, negative or out-of-range required value is *rejected* and counted in the
report with a reason. Optional metadata is coerced where possible and otherwise nulled.
"""
from __future__ import annotations

import ipaddress

import numpy as np
import pandas as pd

from .features import OPTIONAL_COLUMNS, REQUIRED_FEATURES

NORMAL_LABELS = {"normal", "benign", "0", "legit", "legitimate"}


def _norm_columns(df: pd.DataFrame) -> pd.DataFrame:
    df = df.copy()
    df.columns = [str(c).strip().lower().replace(" ", "_") for c in df.columns]
    return df


def _valid_ip(value) -> bool:
    try:
        ipaddress.ip_address(str(value).strip())
        return True
    except ValueError:
        return False


def validate_flows(raw: pd.DataFrame, max_rows: int = 200_000) -> tuple[pd.DataFrame, dict]:
    report: dict = {
        "ok": False, "n_rows": int(len(raw)), "n_valid": 0, "n_rejected": 0,
        "missing_required_columns": [], "present_optional_columns": [],
        "rejected_by_reason": {}, "rejected_samples": [], "warnings": [], "errors": [],
        "has_labels": False, "has_geo": False, "has_ips": False, "has_timestamps": False,
    }
    if raw is None or len(raw) == 0:
        report["errors"].append("The file contains no data rows.")
        return pd.DataFrame(), report
    if len(raw) > max_rows:
        report["errors"].append(f"Too many rows ({len(raw)}); the limit is {max_rows}.")
        return pd.DataFrame(), report

    df = _norm_columns(raw)
    missing = [c for c in REQUIRED_FEATURES if c not in df.columns]
    report["present_optional_columns"] = [c for c in OPTIONAL_COLUMNS if c in df.columns]
    if missing:
        report["missing_required_columns"] = missing
        report["errors"].append(
            "Missing required feature columns: " + ", ".join(missing)
            + ". Features are never invented; add the columns or map them before upload.")
        return pd.DataFrame(), report

    n = len(df)
    reason = np.full(n, "", dtype=object)
    bad_col = np.full(n, "", dtype=object)

    def mark(mask: np.ndarray, why: str, col: str) -> None:
        fresh = mask & (reason == "")
        reason[fresh] = why
        bad_col[fresh] = col

    nums = {}
    for col in REQUIRED_FEATURES:
        orig = df[col]
        num = pd.to_numeric(orig, errors="coerce")
        blank = orig.isna() | (orig.astype(str).str.strip() == "")
        mark(blank.to_numpy(), "missing_value", col)
        mark((num.isna() & ~blank).to_numpy(), "non_numeric", col)
        arr = num.to_numpy(float)
        mark(np.isinf(arr), "infinite_value", col)
        with np.errstate(invalid="ignore"):
            mark(arr < 0, "negative_value", col)
        nums[col] = arr
    port = nums["dst_port"]
    with np.errstate(invalid="ignore"):
        mark((port > 65535), "port_out_of_range", "dst_port")
        mark(np.isfinite(port) & (port != np.floor(port)), "port_not_integer", "dst_port")

    for ip_col in ("src_ip", "dst_ip"):
        if ip_col in df.columns:
            report["has_ips"] = True
            uniq = pd.Series(df[ip_col].dropna().astype(str).str.strip().unique())
            ok_map = {u: _valid_ip(u) for u in uniq}
            present = df[ip_col].notna() & (df[ip_col].astype(str).str.strip() != "")
            ok = df[ip_col].astype(str).str.strip().map(ok_map).fillna(False).to_numpy(bool)
            mark((~ok) | (~present.to_numpy()), "invalid_ip", ip_col)

    rejected = reason != ""
    for why, cnt in pd.Series(reason[rejected]).value_counts().items():
        report["rejected_by_reason"][str(why)] = int(cnt)
    for i in np.flatnonzero(rejected)[:20]:
        report["rejected_samples"].append(
            {"csv_line": int(i) + 2, "reason": str(reason[i]), "column": str(bad_col[i])})

    out = df.loc[~rejected].copy()
    for col in REQUIRED_FEATURES:
        out[col] = nums[col][~rejected]
    out["dst_port"] = out["dst_port"].astype(int)
    out["source_line"] = np.flatnonzero(~rejected) + 2

    # --- optional metadata ------------------------------------------------------------
    if "protocol" in out.columns:
        out["protocol"] = out["protocol"].astype(str).str.upper().str.strip().replace({"NAN": None})
    else:
        out["protocol"] = None
    if "timestamp" in out.columns:
        ts = pd.to_datetime(out["timestamp"], errors="coerce", utc=True)
        bad_ts = int(ts.isna().sum())
        if bad_ts:
            report["warnings"].append(f"{bad_ts} rows have an unparsable timestamp (kept, time set to null).")
        out["timestamp"] = ts.dt.strftime("%Y-%m-%dT%H:%M:%S.%fZ")
        report["has_timestamps"] = bool(ts.notna().any())
    else:
        out["timestamp"] = None
    geo_ok = True
    for col, lim in (("src_lat", 90), ("src_lon", 180), ("dst_lat", 90), ("dst_lon", 180)):
        if col in out.columns:
            v = pd.to_numeric(out[col], errors="coerce")
            out[col] = v.where(v.abs() <= lim)
        else:
            out[col] = np.nan
            geo_ok = False
    report["has_geo"] = bool(geo_ok and out["src_lat"].notna().any() and out["dst_lat"].notna().any())
    for col in ("src_city", "dst_city", "src_ip", "dst_ip"):
        if col not in out.columns:
            out[col] = None
    if "flow_id" in out.columns:
        out["flow_id"] = out["flow_id"].astype(str)
        dup = int(out["flow_id"].duplicated().sum())
        if dup:
            report["warnings"].append(f"{dup} duplicate flow_id values found (kept).")
    else:
        out["flow_id"] = ["F%07d" % i for i in range(len(out))]
        report["warnings"].append("No flow_id column; sequential ids were generated (identifiers only, not features).")

    out["true_label"] = None
    out["true_attack_type"] = None
    if "label" in out.columns:
        lab = out["label"].astype(str).str.lower().str.strip()
        known = lab.notna() & ~lab.isin(["nan", "none", ""])
        if known.any():
            out["true_label"] = np.where(lab.isin(NORMAL_LABELS), "normal", "attack")
            out.loc[~known, "true_label"] = None
            report["has_labels"] = True
            out["true_attack_type"] = lab.where(~lab.isin(NORMAL_LABELS), "normal")
            if "attack_type" in out.columns:
                at = out["attack_type"].astype(str).str.lower().str.strip()
                valid_at = ~at.isin(["nan", "none", ""])
                out["true_attack_type"] = at.where(valid_at, out["true_attack_type"])
                out.loc[out["true_label"] == "normal", "true_attack_type"] = "normal"
            else:
                out.loc[out["true_label"] == "attack", "true_attack_type"] = "attack"
            out.loc[~known, "true_attack_type"] = None
    out = out.drop(columns=[c for c in ("label", "attack_type") if c in out.columns])

    out = out.reset_index(drop=True)
    report["n_valid"] = int(len(out))
    report["n_rejected"] = int(rejected.sum())
    if len(out) == 0:
        report["errors"].append("No valid rows remain after validation.")
        return out, report
    if report["n_rejected"]:
        report["warnings"].append(f"{report['n_rejected']} invalid rows were excluded (not repaired).")
    report["ok"] = True
    return out, report
