import numpy as np
import pandas as pd
import pytest

from backend.app.ml import pipeline
from backend.app.ml.features import MODEL_FEATURES, compute_port_freq, engineer
from backend.app.ml.severity import assign_severity
from backend.app.ml.validation import validate_flows


@pytest.fixture(scope="module")
def valid(small_df):
    return validate_flows(small_df)[0]


@pytest.fixture(scope="module")
def bundle(valid):
    return pipeline.train_models(valid, n_estimators=80, data_origin="synthetic", source_name="t")


def test_engineer_shape_and_finite(valid):
    X = engineer(valid, compute_port_freq(valid.dst_port))
    assert list(X.columns) == MODEL_FEATURES and len(X) == len(valid)
    assert np.isfinite(X.to_numpy()).all()


def test_training_produces_honest_metrics(bundle):
    m = bundle["metrics"]
    iso = m["isolation_forest"]
    assert m["split"]["iso_trained_on_normal_only"] is True
    c = iso["confusion"]
    assert c["tn"] + c["fp"] + c["fn"] + c["tp"] == m["split"]["test_rows"]
    assert 0 <= iso["false_positive_rate"] <= 1 and iso["recall"] > 0.5
    assert "synthetic" in m["note"].lower()
    assert bundle["rf"] is not None and m["random_forest"]["confusion_matrix"]["labels"]


def test_training_is_deterministic(valid):
    a = pipeline.train_models(valid, n_estimators=40, random_state=3)
    b = pipeline.train_models(valid, n_estimators=40, random_state=3)
    assert a["metrics"]["isolation_forest"] == b["metrics"]["isolation_forest"]


def test_prediction_flags_attacks_and_explains(bundle, valid):
    res = pipeline.predict(bundle, valid)
    attack = valid.true_label == "attack"
    assert res.loc[attack, "is_anomaly"].mean() > 0.8
    assert res.loc[~attack, "is_anomaly"].mean() < 0.1
    flagged = res[res.is_anomaly == 1]
    assert flagged.reasons.map(len).min() >= 1
    assert (res.loc[res.is_anomaly == 0, "severity"] == "none").all()
    assert (res.loc[res.is_anomaly == 0, "reasons"].map(len) == 0).all()
    syn = valid.index[valid.true_attack_type == "syn_flood"]
    feats = {r["feature"] for rs in res.loc[syn, "reasons"] for r in rs}
    assert feats & {"syn_flag_count", "syn_ratio", "flow_packets_per_s"}


def test_attack_type_only_with_classifier(bundle, valid):
    res = pipeline.predict(bundle, valid)
    assert res.loc[res.is_anomaly == 0, "attack_type"].isna().all()
    assert set(res.loc[res.is_anomaly == 1, "attack_type"].dropna()) & {"port_scan", "syn_flood"}
    unl = valid.assign(true_label=None, true_attack_type=None)
    b2 = pipeline.train_models(unl, n_estimators=40)
    assert b2["rf"] is None and b2["metrics"]["isolation_forest"] is None
    assert pipeline.predict(b2, valid)["attack_type"].isna().all()


def test_too_few_rows_rejected(valid):
    with pytest.raises(pipeline.TrainingError):
        pipeline.train_models(valid.head(20))


@pytest.mark.parametrize("margin,anom,strong,expected", [
    (0.5, False, 9, "none"), (0.01, True, 0, "low"), (0.05, True, 0, "medium"), (0.10, True, 0, "high"),
    (0.20, True, 0, "critical"), (0.01, True, 3, "medium"), (0.20, True, 5, "critical")])
def test_severity_rules(margin, anom, strong, expected):
    assert assign_severity(margin, anom, strong) == expected
