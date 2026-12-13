import numpy as np
import pandas as pd

from backend.app.ml.features import REQUIRED_FEATURES
from backend.app.ml.validation import validate_flows


def good(n=5):
    return pd.DataFrame({
        "duration": [1.0] * n, "total_fwd_packets": [5] * n, "total_bwd_packets": [4] * n, "fwd_bytes": [500] * n,
        "bwd_bytes": [900] * n, "flow_bytes_per_s": [1400.0] * n, "flow_packets_per_s": [9.0] * n,
        "dst_port": [443] * n, "syn_flag_count": [1] * n})


def test_clean_data_passes():
    df, rep = validate_flows(good())
    assert rep["ok"] and rep["n_valid"] == 5 and rep["n_rejected"] == 0 and len(df) == 5


def test_missing_required_column_is_reported_not_invented():
    for col in REQUIRED_FEATURES:
        df, rep = validate_flows(good().drop(columns=[col]))
        assert not rep["ok"] and rep["missing_required_columns"] == [col] and df.empty


def test_bad_rows_rejected_with_reasons():
    d = good(8).astype(object)
    d.loc[0, "duration"] = np.nan
    d.loc[1, "fwd_bytes"] = "abc"
    d.loc[2, "bwd_bytes"] = -5
    d.loc[3, "dst_port"] = 70000
    d.loc[4, "flow_bytes_per_s"] = np.inf
    d.loc[5, "dst_port"] = 80.5
    df, rep = validate_flows(d)
    assert rep["ok"] and rep["n_valid"] == 2 and rep["n_rejected"] == 6
    assert rep["rejected_by_reason"] == {"missing_value": 1, "non_numeric": 1, "negative_value": 1,
                                         "port_out_of_range": 1, "infinite_value": 1, "port_not_integer": 1}
    assert {s["csv_line"] for s in rep["rejected_samples"]} == {2, 3, 4, 5, 6, 7}


def test_no_valid_rows_is_error():
    d = good(3)
    d["duration"] = -1
    df, rep = validate_flows(d)
    assert not rep["ok"] and df.empty and rep["errors"]


def test_invalid_ip_rejected_and_valid_kept():
    d = good(3)
    d["src_ip"] = ["10.0.0.5", "999.1.1.1", "10.0.0.7"]
    d["dst_ip"] = ["10.0.1.1"] * 3
    df, rep = validate_flows(d)
    assert rep["rejected_by_reason"] == {"invalid_ip": 1} and len(df) == 2


def test_empty_and_row_cap():
    assert not validate_flows(pd.DataFrame())[1]["ok"]
    assert "Too many rows" in validate_flows(good(10), max_rows=5)[1]["errors"][0]


def test_optional_metadata_handling():
    d = good(3)
    d["timestamp"] = ["2026-01-01T00:00:00Z", "garbage", "2026-01-01T00:01:00Z"]
    d["label"] = ["normal", "attack", "Benign"]
    d["attack_type"] = ["normal", "port_scan", "normal"]
    df, rep = validate_flows(d)
    assert rep["has_labels"] and list(df.true_label) == ["normal", "attack", "normal"]
    assert list(df.true_attack_type) == ["normal", "port_scan", "normal"]
    assert df.timestamp.isna().sum() == 1 and any("timestamp" in w for w in rep["warnings"])
    assert not rep["has_geo"]


def test_column_names_normalised():
    d = good().rename(columns={"duration": " Duration ", "dst_port": "DST_PORT"})
    assert validate_flows(d)[1]["ok"]
