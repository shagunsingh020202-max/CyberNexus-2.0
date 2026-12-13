from __future__ import annotations

import json
import math

import numpy as np
import pandas as pd
from fastapi import HTTPException

from ..core.db import db, rows
from ..ml.severity import RANK
from . import analysis

SEV_ORDER = ["critical", "high", "medium", "low", "none"]


def load_df(run_id: str, cols: str = "*", where: str = "", params: tuple = ()) -> pd.DataFrame:
    with db() as c:
        return pd.read_sql_query(f"SELECT {cols} FROM detections WHERE run_id=? {where}", c, params=(run_id, *params))


def _clean(v):
    if isinstance(v, (np.integer,)):
        return int(v)
    if isinstance(v, (np.floating, float)):
        return None if (v is None or math.isnan(v) or math.isinf(v)) else float(v)
    return v


def records(df: pd.DataFrame) -> list[dict]:
    return [{k: _clean(v) for k, v in r.items()} for r in df.to_dict("records")]


def _max_sev(series: pd.Series) -> str:
    best = max((RANK.get(s, 0) for s in series), default=0)
    return next(k for k, v in RANK.items() if v == best)


def overview(run_id: str | None) -> dict:
    run = analysis.resolve_run(run_id)
    df = load_df(run["id"], "src_ip,dst_ip,protocol,dst_port,total_fwd_packets,total_bwd_packets,fwd_bytes,bwd_bytes,"
                 "is_anomaly,severity,attack_type,anomaly_score,src_city,true_label")
    n = len(df)
    anom = df[df.is_anomaly == 1]
    sev = {k: int((df.severity == k).sum()) for k in SEV_ORDER if k != "none"}
    at = anom["attack_type"].fillna("unclassified (no classifier)").value_counts()
    top_ports = anom["dst_port"].value_counts().head(8)
    totals = {
        "flows": n, "anomalies": int(len(anom)), "anomaly_rate": float(len(anom) / n) if n else 0.0,
        **sev,
        "unique_src_ips": int(df.src_ip.nunique()), "unique_dst_ips": int(df.dst_ip.nunique()),
        "bytes_total": float(df.fwd_bytes.sum() + df.bwd_bytes.sum()),
        "packets_total": float(df.total_fwd_packets.sum() + df.total_bwd_packets.sum()),
        "suspicious_ips": int(anom.src_ip.nunique()),
    }
    return {
        "run": run, "data_origin": run["summary"]["data_origin"], "totals": totals, "severity": sev,
        "attack_types": [{"name": k, "count": int(v)} for k, v in at.items()],
        "protocols": [{"name": k or "unknown", "count": int(v)} for k, v in df.protocol.value_counts().items()],
        "top_ports": [{"port": int(k), "anomalies": int(v)} for k, v in top_ports.items()],
        "top_ips": top_ips(run["id"], 8),
    }


def top_ips(run_id: str, limit: int = 10) -> list[dict]:
    df = load_df(run_id, "src_ip,src_city,severity,attack_type,anomaly_score,is_anomaly,fwd_bytes", "AND is_anomaly=1")
    if df.empty or df.src_ip.isna().all():
        return []
    out = []
    for ip, g in df.groupby("src_ip"):
        types = g.attack_type.dropna().value_counts()
        out.append({"ip": ip, "city": g.src_city.dropna().iloc[0] if g.src_city.notna().any() else None,
                    "anomalies": int(len(g)), "max_severity": _max_sev(g.severity),
                    "mean_score": float(g.anomaly_score.mean()), "bytes_out": float(g.fwd_bytes.sum()),
                    "attack_types": [str(t) for t in types.index[:3]]})
    out.sort(key=lambda d: (-RANK[d["max_severity"]], -d["anomalies"]))
    return out[:limit]


def timeline(run_id: str | None, bucket_minutes: int | None, from_ts: str | None, to_ts: str | None) -> dict:
    run = analysis.resolve_run(run_id)
    df = load_df(run["id"], "timestamp,is_anomaly,severity,fwd_bytes,bwd_bytes,total_fwd_packets,total_bwd_packets",
                 "AND timestamp IS NOT NULL")
    if df.empty:
        return {"bucket_minutes": None, "points": [], "note": "The analysed data has no timestamps."}
    ts = pd.to_datetime(df.timestamp, utc=True)
    if from_ts:
        ts_from = pd.to_datetime(from_ts, utc=True, errors="coerce")
        if pd.isna(ts_from):
            raise HTTPException(422, "Invalid from_ts.")
        df, ts = df[ts >= ts_from], ts[ts >= ts_from]
    if to_ts:
        ts_to = pd.to_datetime(to_ts, utc=True, errors="coerce")
        if pd.isna(ts_to):
            raise HTTPException(422, "Invalid to_ts.")
        df, ts = df[ts <= ts_to], ts[ts <= ts_to]
    if df.empty:
        return {"bucket_minutes": bucket_minutes, "points": []}
    span_min = max((ts.max() - ts.min()).total_seconds() / 60, 1)
    bucket = bucket_minutes or max(1, int(math.ceil(span_min / 48)))
    df = df.assign(bucket=ts.dt.floor(f"{bucket}min"), severe=df.severity.isin(["high", "critical"]).astype(int),
                   bytes=df.fwd_bytes + df.bwd_bytes, packets=df.total_fwd_packets + df.total_bwd_packets)
    g = df.groupby("bucket").agg(flows=("is_anomaly", "size"), anomalies=("is_anomaly", "sum"),
                                 severe=("severe", "sum"), bytes=("bytes", "sum"), packets=("packets", "sum")).reset_index()
    pts = [{"t": r.bucket.strftime("%Y-%m-%dT%H:%M:%SZ"), "flows": int(r.flows), "anomalies": int(r.anomalies),
            "severe": int(r.severe), "bytes": float(r.bytes), "packets": float(r.packets)} for r in g.itertuples()]
    return {"bucket_minutes": bucket, "points": pts}


SORTS = {"score": "anomaly_score", "time": "timestamp", "severity": "anomaly_margin", "port": "dst_port"}


def list_detections(run_id: str | None, *, anomaly_only: bool, severity: str | None, attack_type: str | None,
                    q: str | None, src_ip: str | None, dst_port: int | None, from_ts: str | None,
                    to_ts: str | None, sort: str, order: str, limit: int, offset: int) -> dict:
    run = analysis.resolve_run(run_id)
    where, params = ["run_id=?"], [run["id"]]
    if anomaly_only:
        where.append("is_anomaly=1")
    if severity:
        sv = [s for s in severity.split(",") if s in RANK]
        if sv:
            where.append(f"severity IN ({','.join('?' * len(sv))})")
            params += sv
    if attack_type:
        where.append("attack_type=?")
        params.append(attack_type)
    if q:
        where.append("(src_ip LIKE ? OR dst_ip LIKE ? OR flow_id LIKE ?)")
        params += [f"%{q}%"] * 3
    if src_ip:
        where.append("src_ip=?")
        params.append(src_ip)
    if dst_port is not None:
        where.append("dst_port=?")
        params.append(dst_port)
    if from_ts:
        where.append("timestamp>=?")
        params.append(from_ts)
    if to_ts:
        where.append("timestamp<=?")
        params.append(to_ts)
    col = SORTS.get(sort, "anomaly_score")
    direction = "ASC" if order.lower() == "asc" else "DESC"
    w = " AND ".join(where)
    with db() as c:
        total = c.execute(f"SELECT COUNT(*) n FROM detections WHERE {w}", params).fetchone()["n"]
        items = rows(c, f"SELECT * FROM detections WHERE {w} ORDER BY {col} {direction}, seq ASC LIMIT ? OFFSET ?",
                     params + [limit, offset])
    for it in items:
        it["reasons"] = json.loads(it.pop("reasons_json") or "[]")
        for k, v in list(it.items()):
            it[k] = _clean(v)
    return {"run_id": run["id"], "total": total, "limit": limit, "offset": offset, "items": items}


def replay(run_id: str | None, cursor: int, limit: int) -> dict:
    run = analysis.resolve_run(run_id)
    with db() as c:
        items = rows(c, "SELECT seq,flow_id,timestamp,src_ip,dst_ip,src_city,dst_city,protocol,dst_port,"
                     "flow_packets_per_s,flow_bytes_per_s,anomaly_score,is_anomaly,severity,attack_type,reasons_json "
                     "FROM detections WHERE run_id=? AND seq>=? ORDER BY seq LIMIT ?", (run["id"], cursor, limit))
    for it in items:
        it["reasons"] = json.loads(it.pop("reasons_json") or "[]")
        for k, v in list(it.items()):
            it[k] = _clean(v)
    nxt = items[-1]["seq"] + 1 if items else cursor
    return {"run_id": run["id"], "items": items, "next_cursor": nxt, "total": run["n_flows"],
            "done": nxt >= run["n_flows"],
            "source": "replay of a stored analysis run (not a live network feed)",
            "data_origin": run["summary"]["data_origin"]}


def globe(run_id: str | None) -> dict:
    run = analysis.resolve_run(run_id)
    df = load_df(run["id"], "src_city,src_lat,src_lon,dst_city,dst_lat,dst_lon,is_anomaly,severity,attack_type,"
                 "fwd_bytes,bwd_bytes")
    df = df.dropna(subset=["src_city", "src_lat", "src_lon", "dst_city", "dst_lat", "dst_lon"])
    if df.empty:
        return {"run_id": run["id"], "available": False, "nodes": [], "arcs": [],
                "data_origin": run["summary"]["data_origin"],
                "note": "The analysed data carries no geolocation columns, so nothing is placed on the globe."}
    nodes: dict[str, dict] = {}

    def touch(name, lat, lon, frame, role):
        n = nodes.setdefault(name, {"id": name, "name": name, "lat": float(lat), "lon": float(lon), "flows_out": 0,
                                    "flows_in": 0, "anomalies_out": 0, "anomalies_in": 0, "max_severity_out": "none",
                                    "attack_types": {}})
        return n

    for (s, sla, slo, d, dla, dlo), g in df.groupby(["src_city", "src_lat", "src_lon", "dst_city", "dst_lat", "dst_lon"]):
        a = touch(s, sla, slo, g, "src")
        b = touch(d, dla, dlo, g, "dst")
        k = int(g.is_anomaly.sum())
        a["flows_out"] += len(g)
        a["anomalies_out"] += k
        b["flows_in"] += len(g)
        b["anomalies_in"] += k
        ms = _max_sev(g.severity)
        if RANK[ms] > RANK[a["max_severity_out"]]:
            a["max_severity_out"] = ms
        for t, cnt in g[g.is_anomaly == 1].attack_type.fillna("unclassified").value_counts().items():
            a["attack_types"][t] = a["attack_types"].get(t, 0) + int(cnt)
    out_nodes = []
    for n in nodes.values():
        sev = RANK[n["max_severity_out"]]
        status = "threat" if sev >= 3 else "suspicious" if sev >= 1 else "normal"
        if status == "normal" and n["anomalies_in"] > 0:
            status = "targeted"
        out_nodes.append({**n, "status": status, "flows": n["flows_out"] + n["flows_in"]})
    arcs = []
    for (s, d, an), g in df.groupby(["src_city", "dst_city", "is_anomaly"]):
        arcs.append({"from": s, "to": d, "kind": "anomalous" if an else "normal", "flows": int(len(g)),
                     "max_severity": _max_sev(g.severity), "bytes": float(g.fwd_bytes.sum() + g.bwd_bytes.sum()),
                     "attack_types": [str(t) for t in g.attack_type.dropna().value_counts().index[:3]]})
    return {"run_id": run["id"], "available": True, "nodes": out_nodes, "arcs": arcs,
            "data_origin": run["summary"]["data_origin"]}
