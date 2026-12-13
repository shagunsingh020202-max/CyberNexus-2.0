"""Training, evaluation, persistence and prediction for CYBERNEXUS 2.0.

* Isolation Forest (unsupervised) is the detector.
* Random Forest (supervised, optional) is trained only when the dataset carries labels and
  is used (a) as a supervised baseline in the evaluation and (b) to name the attack pattern
  of flows the Isolation Forest flagged. Without labels no attack type is ever produced.
"""
from __future__ import annotations

import json
from datetime import datetime, timezone

import joblib
import numpy as np
import pandas as pd
from sklearn.ensemble import IsolationForest, RandomForestClassifier
from sklearn.metrics import confusion_matrix, roc_auc_score
from sklearn.model_selection import train_test_split

from ..core.config import ensure_dirs, get_settings
from .explain import build_reasons, fit_baseline, raw_frame, zscores
from .features import MODEL_FEATURES, compute_port_freq, engineer
from .severity import DEFAULT_RULES, assign_severity

MODEL_VERSION = "2.0.0"
MIN_TRAIN_ROWS = 100


class TrainingError(ValueError):
    pass


def _binary_metrics(y_true: np.ndarray, y_pred: np.ndarray) -> dict:
    tn, fp, fn, tp = confusion_matrix(y_true, y_pred, labels=[0, 1]).ravel()
    prec = tp / (tp + fp) if tp + fp else 0.0
    rec = tp / (tp + fn) if tp + fn else 0.0
    f1 = 2 * prec * rec / (prec + rec) if prec + rec else 0.0
    fpr = fp / (fp + tn) if fp + tn else 0.0
    return {"precision": float(prec), "recall": float(rec), "f1": float(f1), "false_positive_rate": float(fpr),
            "confusion": {"tn": int(tn), "fp": int(fp), "fn": int(fn), "tp": int(tp)}}


def train_models(df: pd.DataFrame, *, contamination: float = 0.02, n_estimators: int = 200,
                 train_on_normal_only: bool = True, train_classifier: bool = True,
                 test_size: float = 0.3, random_state: int = 42,
                 data_origin: str = "unknown", source_name: str = "") -> dict:
    if len(df) < MIN_TRAIN_ROWS:
        raise TrainingError(f"At least {MIN_TRAIN_ROWS} valid flows are required to train (got {len(df)}).")
    has_labels = bool(df["true_label"].notna().all())
    split_info: dict = {"has_labels": has_labels}
    if has_labels:
        counts = df["true_label"].value_counts()
        if len(counts) < 2 or counts.min() < 5:
            has_labels = False
            split_info["has_labels"] = False
            split_info["note"] = "Labels need at least 5 flows in both classes; trained unsupervised without evaluation."
    if has_labels:
        tr_idx, te_idx = train_test_split(df.index, test_size=test_size, random_state=random_state,
                                          stratify=df["true_label"])
        train_df, test_df = df.loc[tr_idx], df.loc[te_idx]
    else:
        train_df, test_df = df, None

    iso_df = train_df
    normal_only = False
    if has_labels and train_on_normal_only:
        normals = train_df[train_df["true_label"] == "normal"]
        if len(normals) >= MIN_TRAIN_ROWS:
            iso_df, normal_only = normals, True
    port_freq = compute_port_freq(iso_df["dst_port"])
    X_iso = engineer(iso_df, port_freq)
    iso = IsolationForest(n_estimators=n_estimators, contamination=contamination,
                          max_samples=min(256, len(X_iso)), random_state=random_state, n_jobs=-1).fit(X_iso)
    baseline = fit_baseline(X_iso, raw_frame(iso_df))

    metrics: dict = {
        "data_origin": data_origin, "source_name": source_name,
        "split": {"train_rows": int(len(train_df)), "iso_training_rows": int(len(iso_df)),
                  "test_rows": int(len(test_df)) if test_df is not None else 0,
                  "test_size": test_size if has_labels else None, "iso_trained_on_normal_only": normal_only},
        "isolation_forest": None, "random_forest": None,
        "note": ("Metrics are computed on a held-out split of the training source. If that source is the "
                 "synthetic demo dataset they describe the synthetic data only, not real-world detection performance.")
        if has_labels else "No labels available: the model was trained unsupervised and cannot be evaluated.",
    }
    # score distribution on training data (useful without labels too)
    tr_scores = -iso.score_samples(X_iso)
    metrics["score_distribution"] = {k: float(v) for k, v in zip(
        ["min", "p50", "p95", "p99", "max"], np.quantile(tr_scores, [0, 0.5, 0.95, 0.99, 1.0]))}
    metrics["score_distribution"]["threshold"] = float(-iso.offset_)

    rf = None
    rf_classes: list[str] = []
    if has_labels:
        Xt = engineer(test_df, port_freq)
        y_true = (test_df["true_label"] == "attack").astype(int).to_numpy()
        score = -iso.score_samples(Xt)
        pred = (-(iso.decision_function(Xt)) > 0).astype(int)
        m = _binary_metrics(y_true, pred)
        try:
            m["roc_auc"] = float(roc_auc_score(y_true, score))
        except ValueError:
            m["roc_auc"] = None
        per_type = {}
        for t, grp in test_df[test_df["true_label"] == "attack"].groupby("true_attack_type"):
            idx = test_df.index.get_indexer(grp.index)
            per_type[str(t)] = {"support": int(len(grp)), "recall": float(pred[idx].mean())}
        m["per_attack_recall"] = per_type
        metrics["isolation_forest"] = m

        if train_classifier:
            y_tr = train_df["true_attack_type"].astype(str)
            if y_tr.nunique() >= 2:
                rf = RandomForestClassifier(n_estimators=200, class_weight="balanced", random_state=random_state,
                                            n_jobs=-1).fit(engineer(train_df, port_freq), y_tr)
                rf_classes = [str(c) for c in rf.classes_]
                rf_pred = rf.predict(Xt)
                y_te = test_df["true_attack_type"].astype(str).to_numpy()
                labels = rf_classes
                cm = confusion_matrix(y_te, rf_pred, labels=labels)
                per_class = {}
                f1s = []
                for i, c in enumerate(labels):
                    tp = cm[i, i]
                    fp = cm[:, i].sum() - tp
                    fn = cm[i, :].sum() - tp
                    p = tp / (tp + fp) if tp + fp else 0.0
                    r = tp / (tp + fn) if tp + fn else 0.0
                    f = 2 * p * r / (p + r) if p + r else 0.0
                    per_class[c] = {"precision": float(p), "recall": float(r), "f1": float(f), "support": int(cm[i, :].sum())}
                    if cm[i, :].sum() > 0:
                        f1s.append(f)
                rf_bin = _binary_metrics(y_true, (rf_pred != "normal").astype(int)) if "normal" in labels else None
                metrics["random_forest"] = {
                    "accuracy": float((rf_pred == y_te).mean()), "macro_f1": float(np.mean(f1s)) if f1s else 0.0,
                    "per_class": per_class, "confusion_matrix": {"labels": labels, "matrix": cm.tolist()},
                    "binary_attack_vs_normal": rf_bin,
                    "feature_importance": sorted(
                        [{"feature": f, "importance": float(i)} for f, i in zip(MODEL_FEATURES, rf.feature_importances_)],
                        key=lambda d: -d["importance"]),
                }
    metrics["params"] = {"contamination": contamination, "n_estimators": n_estimators,
                         "train_on_normal_only": train_on_normal_only, "train_classifier": train_classifier,
                         "random_state": random_state}
    bundle = {
        "version": MODEL_VERSION, "trained_at": datetime.now(timezone.utc).isoformat(timespec="seconds"),
        "iso": iso, "rf": rf, "rf_classes": rf_classes, "port_freq": port_freq, "baseline": baseline,
        "data_origin": data_origin, "source_name": source_name, "n_train": int(len(iso_df)), "metrics": metrics,
        "feature_columns": MODEL_FEATURES,
    }
    return bundle


def save_bundle(bundle: dict) -> None:
    s = ensure_dirs()
    joblib.dump(bundle, s.model_path)
    s.metrics_path.write_text(json.dumps({"trained_at": bundle["trained_at"], "version": bundle["version"],
                                          "n_train": bundle["n_train"], "metrics": bundle["metrics"]}, indent=2))


def load_bundle() -> dict | None:
    """Only load model files created by this application (joblib uses pickle)."""
    p = get_settings().model_path
    return joblib.load(p) if p.exists() else None


def predict(bundle: dict, df: pd.DataFrame, rules: dict | None = None) -> pd.DataFrame:
    r = {**DEFAULT_RULES, **(rules or {})}
    X = engineer(df, bundle["port_freq"])
    iso = bundle["iso"]
    score = -iso.score_samples(X)
    margin = score - (-iso.offset_)
    is_anom = margin > 0
    Z = zscores(X, bundle["baseline"])
    n_strong = (np.abs(Z) >= r["strong_z"]).sum(axis=1)
    raw = raw_frame(df)
    out = pd.DataFrame(index=df.index)
    out["anomaly_score"] = score
    out["anomaly_margin"] = margin
    out["is_anomaly"] = is_anom.astype(int)
    sev, reasons = [], []
    for i in range(len(df)):
        sev.append(assign_severity(float(margin[i]), bool(is_anom[i]), int(n_strong[i]), r))
        reasons.append(build_reasons(Z[i], raw.iloc[i], bundle["baseline"], bundle["port_freq"],
                                     int(df["dst_port"].iloc[i]), r["reason_z_min"]) if is_anom[i] else [])
    out["severity"] = sev
    out["reasons"] = reasons
    out["attack_type"] = None
    out["attack_confidence"] = np.nan
    rf = bundle.get("rf")
    if rf is not None and is_anom.any():
        proba = rf.predict_proba(X[is_anom])
        classes = np.array(bundle["rf_classes"])
        top = proba.argmax(axis=1)
        names = classes[top]
        conf = proba.max(axis=1)
        final = np.where((names == "normal") | (conf < 0.5), "unclassified", names)
        out.loc[is_anom, "attack_type"] = final
        out.loc[is_anom, "attack_confidence"] = conf
    return out
