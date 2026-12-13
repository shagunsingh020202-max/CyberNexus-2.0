import json

import pandas as pd
from fastapi import APIRouter, HTTPException

from ..core.config import get_settings
from ..ml.validation import validate_flows
from ..schemas import AnalysisRequest, BatchPredictRequest, FlowIn
from ..services import analysis

router = APIRouter(tags=["prediction"])


def _score(flows: list[dict]) -> list[dict]:
    df, rep = validate_flows(pd.DataFrame(flows), get_settings().max_rows)
    if not rep["ok"]:
        raise HTTPException(422, detail={"message": "Validation failed.", "report": rep})
    res = analysis.predict_frame(df)
    out = []
    for i in range(len(df)):
        r = res.iloc[i]
        out.append({"flow_id": df["flow_id"].iloc[i], "anomaly_score": round(float(r.anomaly_score), 5),
                    "anomaly_margin": round(float(r.anomaly_margin), 5), "is_anomaly": bool(r.is_anomaly),
                    "severity": r.severity, "attack_type": r.attack_type,
                    "attack_confidence": None if pd.isna(r.attack_confidence) else round(float(r.attack_confidence), 3),
                    "reasons": r.reasons})
    return out


@router.post("/predict")
def predict_one(flow: FlowIn):
    """Score one flow. Pydantic rejects missing/negative/out-of-range features with 422."""
    return _score([flow.model_dump(exclude_none=True)])[0]


@router.post("/predict/batch")
def predict_batch(req: BatchPredictRequest):
    limit = get_settings().max_batch_flows
    if len(req.flows) > limit:
        raise HTTPException(413, f"Batch too large: {len(req.flows)} flows (max {limit}).")
    items = _score([f.model_dump(exclude_none=True) for f in req.flows])
    return {"count": len(items), "anomalies": sum(i["is_anomaly"] for i in items), "items": items}


@router.post("/analysis/batch", status_code=201)
def batch_analysis(req: AnalysisRequest):
    """Analyse a stored dataset and persist the run (feeds dashboards, topology, reports)."""
    return analysis.run_analysis(req.dataset_id)


@router.get("/analysis/runs")
def runs():
    return analysis.list_runs()


@router.get("/analysis/runs/{run_id}")
def run(run_id: str):
    return analysis.get_run(run_id)
