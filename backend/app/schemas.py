from __future__ import annotations

from typing import Literal, Optional

from pydantic import BaseModel, ConfigDict, Field

Num = dict(allow_inf_nan=False)


class FlowIn(BaseModel):
    """One network flow. The nine feature fields are mandatory: nothing is imputed."""
    model_config = ConfigDict(extra="ignore")
    duration: float = Field(ge=0, **Num, description="Flow duration in seconds")
    total_fwd_packets: float = Field(ge=0, **Num)
    total_bwd_packets: float = Field(ge=0, **Num)
    fwd_bytes: float = Field(ge=0, **Num)
    bwd_bytes: float = Field(ge=0, **Num)
    flow_bytes_per_s: float = Field(ge=0, **Num)
    flow_packets_per_s: float = Field(ge=0, **Num)
    dst_port: int = Field(ge=0, le=65535)
    syn_flag_count: float = Field(ge=0, **Num)
    flow_id: Optional[str] = None
    src_ip: Optional[str] = None
    dst_ip: Optional[str] = None
    protocol: Optional[str] = None
    timestamp: Optional[str] = None


class BatchPredictRequest(BaseModel):
    flows: list[FlowIn] = Field(min_length=1)


class TrainRequest(BaseModel):
    dataset_id: str = "synthetic-demo"
    contamination: float = Field(0.02, ge=0.001, le=0.5)
    n_estimators: int = Field(200, ge=20, le=600)
    train_on_normal_only: bool = True
    train_classifier: bool = True
    test_size: float = Field(0.3, ge=0.1, le=0.5)
    random_state: int = 42


class AnalysisRequest(BaseModel):
    dataset_id: str = "synthetic-demo"


class BootstrapRequest(BaseModel):
    force: bool = False


Severity = Literal["low", "medium", "high", "critical"]
Status = Literal["open", "investigating", "contained", "resolved", "false_positive"]


class IncidentCreate(BaseModel):
    title: str = Field(min_length=3, max_length=160)
    severity: Severity = "medium"
    run_id: Optional[str] = None
    src_ip: Optional[str] = None
    dst_ip: Optional[str] = None
    description: str = Field("", max_length=4000)
    flow_ids: list[str] = Field(default_factory=list, max_length=200)
    assignee: Optional[str] = Field(None, max_length=80)


class IncidentPatch(BaseModel):
    status: Optional[Status] = None
    severity: Optional[Severity] = None
    assignee: Optional[str] = Field(None, max_length=80)
    title: Optional[str] = Field(None, min_length=3, max_length=160)


class NoteCreate(BaseModel):
    text: str = Field(min_length=1, max_length=2000)


class ReportRequest(BaseModel):
    run_id: Optional[str] = None
    format: Literal["html", "json", "csv"] = "html"
    title: str = Field("CYBERNEXUS Threat Analysis Report", min_length=3, max_length=160)


class DetectionRules(BaseModel):
    low_max: float = Field(0.03, gt=0, lt=1)
    medium_max: float = Field(0.08, gt=0, lt=1)
    high_max: float = Field(0.15, gt=0, lt=1)
    strong_z: float = Field(6.0, ge=2, le=30)
    escalate_min_strong: int = Field(3, ge=1, le=12)
    reason_z_min: float = Field(3.0, ge=1, le=10)


class SettingsIn(BaseModel):
    rules: Optional[DetectionRules] = None
    replay_batch: Optional[int] = Field(None, ge=1, le=100)
    replay_interval_ms: Optional[int] = Field(None, ge=500, le=10000)
