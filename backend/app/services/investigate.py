from __future__ import annotations

import ipaddress
import json
from collections import Counter

import pandas as pd
from fastapi import HTTPException

from ..core.db import db, rows
from ..ml.severity import RANK
from . import analysis, stats
from .graph import role_of

REMOTE_ACCESS_PORTS = {21, 22, 23, 3389}


def investigate_ip(ip: str, run_id: str | None) -> dict:
    try:
        ipaddress.ip_address(ip)
    except ValueError:
        raise HTTPException(422, "Not a valid IP address.")
    run = analysis.resolve_run(run_id)
    df = stats.load_df(run["id"], "*", "AND (src_ip=? OR dst_ip=?)", (ip, ip))
    if df.empty:
        raise HTTPException(404, f"No flows involving {ip} in run {run['id']}.")
    out = df[df.src_ip == ip]
    inn = df[df.dst_ip == ip]
    anom = df[df.is_anomaly == 1]
    reasons = Counter()
    for js in anom.reasons_json:
        for r in json.loads(js or "[]"):
            reasons[r["feature"]] += 1
    srcs_to_ip = inn.src_ip.nunique()
    tags = []
    if len(out):
        if out.dst_port.nunique() >= 25:
            tags.append({"tag": "Wide port fan-out", "evidence": f"{out.dst_port.nunique()} distinct destination ports contacted"})
        for (dst), g in out[out.dst_port.isin(REMOTE_ACCESS_PORTS)].groupby("dst_ip"):
            if len(g) >= 30:
                tags.append({"tag": "Repeated remote-access attempts",
                             "evidence": f"{len(g)} flows to {dst} on ports {sorted(g.dst_port.unique().tolist())}"})
        big = out[out.is_anomaly == 1].fwd_bytes.sum()
        if big >= 100e6:
            tags.append({"tag": "Large anomalous outbound volume", "evidence": f"{big / 1e6:,.0f} MB sent in flagged flows"})
        if (out.syn_flag_count >= 1000).sum() >= 5:
            tags.append({"tag": "SYN-heavy flows", "evidence": f"{int((out.syn_flag_count >= 1000).sum())} flows with >=1000 SYN flags"})
    peers = []
    for peer, g in pd.concat([out.assign(peer=out.dst_ip), inn.assign(peer=inn.src_ip)]).groupby("peer"):
        peers.append({"ip": peer, "flows": int(len(g)), "anomalies": int(g.is_anomaly.sum())})
    peers.sort(key=lambda p: (-p["anomalies"], -p["flows"]))
    tl = []
    if df.timestamp.notna().any():
        t = pd.to_datetime(df.timestamp, utc=True)
        span = max((t.max() - t.min()).total_seconds() / 60, 1)
        b = max(1, int(span / 24) + 1)
        g = df.assign(bucket=t.dt.floor(f"{b}min")).groupby("bucket").agg(flows=("is_anomaly", "size"), anomalies=("is_anomaly", "sum"))
        tl = [{"t": i.strftime("%Y-%m-%dT%H:%M:%SZ"), "flows": int(r.flows), "anomalies": int(r.anomalies)} for i, r in g.iterrows()]
    recent = df.sort_values(["is_anomaly", "anomaly_score"], ascending=False).head(25)
    flows = []
    for r in stats.records(recent):
        r["reasons"] = json.loads(r.pop("reasons_json") or "[]")
        flows.append(r)
    with db() as c:
        inc = rows(c, "SELECT id,title,severity,status FROM incidents WHERE src_ip=? OR dst_ip=? ORDER BY id DESC", (ip, ip))
    max_sev = max((RANK[s] for s in anom.severity), default=0)
    return {
        "ip": ip, "run_id": run["id"], "role": role_of(ip, srcs_to_ip), "geo": (stats.records(out[["src_city", "src_lat", "src_lon"]].dropna().head(1)) or [None])[0],
        "flows_as_source": int(len(out)), "flows_as_destination": int(len(inn)), "anomalies": int(len(anom)),
        "max_severity": next(k for k, v in RANK.items() if v == max_sev),
        "distinct_dst_ports": int(out.dst_port.nunique()) if len(out) else 0, "distinct_peers": len(peers),
        "bytes_out": float(out.fwd_bytes.sum()), "bytes_in": float(inn.fwd_bytes.sum()),
        "first_seen": df.timestamp.dropna().min() if df.timestamp.notna().any() else None,
        "last_seen": df.timestamp.dropna().max() if df.timestamp.notna().any() else None,
        "attack_types": [{"name": k, "count": int(v)} for k, v in anom.attack_type.fillna("unclassified").value_counts().items()],
        "top_reason_features": [{"feature": k, "count": v} for k, v in reasons.most_common(6)],
        "top_ports": [{"port": int(k), "flows": int(v)} for k, v in out.dst_port.value_counts().head(8).items()],
        "behaviour_tags": tags, "peers": peers[:12], "timeline": tl, "flows": flows, "incidents": inc,
        "tag_note": "Behaviour tags are simple rule-based indicators computed from this run, not model output.",
    }


def investigate_flow(flow_id: str, run_id: str | None) -> dict:
    run = analysis.resolve_run(run_id)
    res = stats.list_detections(run["id"], anomaly_only=False, severity=None, attack_type=None, q=None, src_ip=None,
                                dst_port=None, from_ts=None, to_ts=None, sort="time", order="asc", limit=1, offset=0)
    with db() as c:
        r = c.execute("SELECT * FROM detections WHERE run_id=? AND flow_id=? ORDER BY seq LIMIT 1", (run["id"], flow_id)).fetchone()
        if not r:
            raise HTTPException(404, f"Flow '{flow_id}' not found in run {run['id']}.")
        r = dict(r)
        same = c.execute("SELECT COUNT(*) n, SUM(is_anomaly) a FROM detections WHERE run_id=? AND src_ip=?", (run["id"], r["src_ip"])).fetchone()
    r["reasons"] = json.loads(r.pop("reasons_json") or "[]")
    r = {k: stats._clean(v) for k, v in r.items()}
    r["same_source_flows"] = int(same["n"] or 0)
    r["same_source_anomalies"] = int(same["a"] or 0)
    return r
