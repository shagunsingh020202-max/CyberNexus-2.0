from __future__ import annotations

import json
import uuid

import pandas as pd
from fastapi import HTTPException

from ..core.config import get_settings
from ..core.db import db, dumps, now_iso, one
from ..ml import pipeline
from ..ml.severity import LEVELS
from . import datasets, settings_service

DET_COLS = ["run_id", "seq", "flow_id", "timestamp", "src_ip", "dst_ip", "protocol", "duration",
            "total_fwd_packets", "total_bwd_packets", "fwd_bytes", "bwd_bytes", "flow_bytes_per_s",
            "flow_packets_per_s", "dst_port", "syn_flag_count", "src_lat", "src_lon", "src_city", "dst_lat",
            "dst_lon", "dst_city", "true_label", "true_attack_type", "anomaly_score", "anomaly_margin",
            "is_anomaly", "severity", "attack_type", "attack_confidence", "reasons_json"]


def model_status() -> dict:
    b = pipeline.load_bundle()
    if b is None:
        return {"trained": False}
    m = b["metrics"]
    return {"trained": True, "trained_at": b["trained_at"], "version": b["version"],
            "data_origin": b["data_origin"], "source_name": b["source_name"], "n_train": b["n_train"],
            "has_classifier": b["rf"] is not None, "params": m["params"],
            "has_evaluation": m["isolation_forest"] is not None}


def model_metrics() -> dict:
    b = pipeline.load_bundle()
    if b is None:
        raise HTTPException(404, "No trained model. Train a model first.")
    return {"trained_at": b["trained_at"], "version": b["version"], **b["metrics"]}


def train(req: dict) -> dict:
    df, _ = datasets.load_valid(req["dataset_id"])
    ds = datasets.get_dataset(req["dataset_id"])
    try:
        bundle = pipeline.train_models(
            df, contamination=req["contamination"], n_estimators=req["n_estimators"],
            train_on_normal_only=req["train_on_normal_only"], train_classifier=req["train_classifier"],
            test_size=req["test_size"], random_state=req["random_state"],
            data_origin="synthetic demonstration data" if ds["kind"] == "synthetic" else "user-uploaded data",
            source_name=ds["filename"])
    except pipeline.TrainingError as e:
        raise HTTPException(422, str(e))
    pipeline.save_bundle(bundle)
    return {"status": model_status(), "metrics": bundle["metrics"]}


def _require_model() -> dict:
    b = pipeline.load_bundle()
    if b is None:
        raise HTTPException(409, "No trained model available. Train a model before running predictions.")
    return b


def predict_frame(df: pd.DataFrame) -> pd.DataFrame:
    bundle = _require_model()
    res = pipeline.predict(bundle, df, settings_service.get_rules())
    return res


def run_analysis(dataset_id: str) -> dict:
    bundle = _require_model()
    df, report = datasets.load_valid(dataset_id)
    ds = datasets.get_dataset(dataset_id)
    if df["timestamp"].notna().any():
        df = df.sort_values("timestamp", kind="stable", na_position="last").reset_index(drop=True)
    res = pipeline.predict(bundle, df, settings_service.get_rules())
    run_id = "run_" + uuid.uuid4().hex[:10]
    out = df.join(res.drop(columns=["reasons"]))
    out["reasons_json"] = [json.dumps(r) for r in res["reasons"]]
    out["run_id"] = run_id
    out["seq"] = range(len(out))
    sev = out["severity"].value_counts().to_dict()
    summary = {"severity": {k: int(sev.get(k, 0)) for k in LEVELS}, "n_rejected_rows": report["n_rejected"],
               "has_geo": report["has_geo"], "has_labels": report["has_labels"], "has_ips": report["has_ips"],
               "has_timestamps": report["has_timestamps"],
               "data_origin": "synthetic demonstration data" if ds["kind"] == "synthetic" else "user-uploaded data"}
    with db() as c:
        out[DET_COLS].to_sql("detections", c, if_exists="append", index=False, chunksize=2000)
        c.execute("INSERT INTO runs VALUES(?,?,?,?,?,?,?,?,?)",
                  (run_id, dataset_id, now_iso(), ds["kind"], ds["filename"], int(len(out)),
                   int(out["is_anomaly"].sum()), bundle["trained_at"], dumps(summary)))
    return get_run(run_id)


def get_run(run_id: str) -> dict:
    with db() as c:
        r = one(c, "SELECT * FROM runs WHERE id=?", (run_id,))
    if not r:
        raise HTTPException(404, f"Run '{run_id}' not found.")
    r["summary"] = json.loads(r.pop("summary_json"))
    return r


def list_runs() -> list[dict]:
    with db() as c:
        ids = [x["id"] for x in c.execute("SELECT id FROM runs ORDER BY created_at DESC, rowid DESC").fetchall()]
    return [get_run(i) for i in ids]


def resolve_run(run_id: str | None) -> dict:
    if run_id:
        return get_run(run_id)
    with db() as c:
        r = one(c, "SELECT id FROM runs ORDER BY created_at DESC, rowid DESC LIMIT 1")
    if not r:
        raise HTTPException(404, "No analysis run exists yet. Initialise the demo or run a batch analysis.")
    return get_run(r["id"])


def bootstrap(force: bool = False) -> dict:
    """Create the demo dataset, train, and analyse it (idempotent unless force)."""
    with db() as c:
        have = one(c, "SELECT id FROM runs LIMIT 1")
    if have and not force and pipeline.load_bundle() is not None:
        return resolve_run(None)
    datasets.ensure_demo_dataset(regenerate=False)
    train({"dataset_id": datasets.DEMO_ID, "contamination": 0.02, "n_estimators": 200,
           "train_on_normal_only": True, "train_classifier": True, "test_size": 0.3, "random_state": 42})
    return run_analysis(datasets.DEMO_ID)
