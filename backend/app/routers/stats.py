from typing import Optional

from fastapi import APIRouter, Query

from ..services import graph, stats

router = APIRouter(tags=["statistics & visualisation"])


@router.get("/stats/overview")
def overview(run_id: Optional[str] = None):
    return stats.overview(run_id)


@router.get("/stats/timeline")
def timeline(run_id: Optional[str] = None, bucket_minutes: Optional[int] = Query(None, ge=1, le=1440),
             from_ts: Optional[str] = None, to_ts: Optional[str] = None):
    return stats.timeline(run_id, bucket_minutes, from_ts, to_ts)


@router.get("/stats/top-ips")
def top_ips(run_id: Optional[str] = None, limit: int = Query(10, ge=1, le=50)):
    from ..services import analysis
    return stats.top_ips(analysis.resolve_run(run_id)["id"], limit)


@router.get("/detections")
def detections(run_id: Optional[str] = None, anomaly_only: bool = False, severity: Optional[str] = None,
               attack_type: Optional[str] = None, q: Optional[str] = Query(None, max_length=64),
               src_ip: Optional[str] = None, dst_port: Optional[int] = Query(None, ge=0, le=65535),
               from_ts: Optional[str] = None, to_ts: Optional[str] = None,
               sort: str = "score", order: str = "desc", limit: int = Query(50, ge=1, le=500),
               offset: int = Query(0, ge=0)):
    return stats.list_detections(run_id, anomaly_only=anomaly_only, severity=severity, attack_type=attack_type, q=q,
                                 src_ip=src_ip, dst_port=dst_port, from_ts=from_ts, to_ts=to_ts, sort=sort,
                                 order=order, limit=limit, offset=offset)


@router.get("/stream/replay")
def replay(run_id: Optional[str] = None, cursor: int = Query(0, ge=0), limit: int = Query(12, ge=1, le=100)):
    return stats.replay(run_id, cursor, limit)


@router.get("/globe")
def globe(run_id: Optional[str] = None):
    return stats.globe(run_id)


@router.get("/topology")
def topology(run_id: Optional[str] = None, max_nodes: int = Query(120, ge=10, le=300)):
    return graph.topology(run_id, max_nodes)
