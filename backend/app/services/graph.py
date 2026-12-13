from __future__ import annotations

import ipaddress

import networkx as nx
import numpy as np

from ..ml.severity import RANK
from . import analysis, stats


_INTERNAL = [ipaddress.ip_network(n) for n in ("10.0.0.0/8", "172.16.0.0/12", "192.168.0.0/16")]


def is_internal(ip: str) -> bool:
    """RFC 1918 only. (ipaddress.is_private also covers documentation ranges, which the demo uses as 'public'.)"""
    try:
        a = ipaddress.ip_address(ip)
    except ValueError:
        return False
    return any(a in n for n in _INTERNAL)


def role_of(ip: str, distinct_sources: int) -> str:
    """Role heuristic (documented): public -> external; private ending .1 -> gateway;
    private receiving traffic from >= 8 distinct sources -> server; otherwise device."""
    if not is_internal(ip):
        return "external"
    if ip.endswith(".1"):
        return "gateway"
    return "server" if distinct_sources >= 8 else "device"


def topology(run_id: str | None, max_nodes: int = 120) -> dict:
    run = analysis.resolve_run(run_id)
    df = stats.load_df(run["id"], "src_ip,dst_ip,dst_port,is_anomaly,severity,attack_type,fwd_bytes,bwd_bytes",
                       "AND src_ip IS NOT NULL AND dst_ip IS NOT NULL")
    if df.empty:
        return {"run_id": run["id"], "available": False, "nodes": [], "edges": [], "paths": [], "metrics": {},
                "data_origin": run["summary"]["data_origin"], "note": "The analysed data has no IP addresses."}
    df["rank"] = df.severity.map(RANK).fillna(0).astype(int)
    df["bytes"] = df.fwd_bytes + df.bwd_bytes
    edges_df = df.groupby(["src_ip", "dst_ip"]).agg(
        flows=("is_anomaly", "size"), anomalies=("is_anomaly", "sum"), max_rank=("rank", "max"),
        bytes=("bytes", "sum"), ports=("dst_port", "nunique")).reset_index()
    top_type = (df[df.is_anomaly == 1].groupby(["src_ip", "dst_ip"]).attack_type
                .agg(lambda s: s.dropna().mode().iat[0] if s.notna().any() else None))
    in_src = edges_df.groupby("dst_ip").src_ip.nunique().to_dict()

    G = nx.DiGraph()
    for r in edges_df.itertuples():
        G.add_edge(r.src_ip, r.dst_ip, flows=int(r.flows), anomalies=int(r.anomalies), max_rank=int(r.max_rank),
                   bytes=float(r.bytes), ports=int(r.ports))
    involve = {n: 0 for n in G.nodes}
    for u, v, d in G.edges(data=True):
        involve[u] += d["anomalies"]
        involve[v] += d["anomalies"]
    keep = sorted(G.nodes, key=lambda n: -(involve[n] * 3 + G.degree(n)))[:max_nodes]
    H = G.subgraph(keep).copy()
    U = H.to_undirected()
    pos = nx.spring_layout(U, dim=3, seed=7, iterations=120, k=2.4 / max(np.sqrt(max(len(U), 1)), 1)) if len(U) else {}
    dc = nx.degree_centrality(U) if len(U) > 1 else {n: 0.0 for n in U}
    bc = nx.betweenness_centrality(U, k=min(len(U), 60), seed=7) if len(U) > 2 else {n: 0.0 for n in U}

    nodes = []
    for n in H.nodes:
        out_e = [d for _, _, d in H.out_edges(n, data=True)]
        in_e = [d for _, _, d in H.in_edges(n, data=True)]
        src_rank = max((d["max_rank"] for d in out_e if d["anomalies"] > 0), default=0)
        status = "threat" if src_rank >= 3 else "suspicious" if src_rank >= 1 else "normal"
        p = pos[n] * 16
        nodes.append({
            "id": n, "role": role_of(n, in_src.get(n, 0)), "status": status,
            "under_attack": any(d["anomalies"] > 0 for d in in_e),
            "flows_out": int(sum(d["flows"] for d in out_e)), "flows_in": int(sum(d["flows"] for d in in_e)),
            "anomalies_out": int(sum(d["anomalies"] for d in out_e)), "anomalies_in": int(sum(d["anomalies"] for d in in_e)),
            "peers": int(U.degree(n)), "degree_centrality": round(float(dc[n]), 4),
            "betweenness": round(float(bc[n]), 4), "pos": [round(float(x), 3) for x in p]})
    edges = []
    for u, v, d in H.edges(data=True):
        edges.append({"source": u, "target": v, "flows": d["flows"], "anomalies": d["anomalies"],
                      "anomalous": d["anomalies"] > 0, "max_severity": next(k for k, x in RANK.items() if x == d["max_rank"]),
                      "bytes": d["bytes"], "distinct_ports": d["ports"], "attack_type": top_type.get((u, v))})
    A = nx.Graph()
    for e in edges:
        if e["anomalous"]:
            A.add_edge(e["source"], e["target"])
    paths = []
    for i, comp in enumerate(sorted(nx.connected_components(A), key=len, reverse=True)[:12]):
        sub = A.subgraph(comp)
        types = {e["attack_type"] for e in edges if e["anomalous"] and e["source"] in comp and e["attack_type"]}
        paths.append({"id": f"path-{i + 1}", "nodes": sorted(comp), "edges": [[a, b] for a, b in sub.edges],
                      "attack_types": sorted(types), "flows": int(sum(e["anomalies"] for e in edges
                                                                       if e["anomalous"] and e["source"] in comp))})
    top_c = sorted(nodes, key=lambda n: -n["betweenness"])[:5]
    metrics = {"nodes": len(nodes), "edges": len(edges), "total_nodes_in_data": G.number_of_nodes(),
               "truncated": G.number_of_nodes() > len(nodes), "density": round(float(nx.density(U)), 4) if len(U) > 1 else 0.0,
               "anomalous_edges": sum(e["anomalous"] for e in edges),
               "most_central": [{"id": n["id"], "betweenness": n["betweenness"]} for n in top_c]}
    return {"run_id": run["id"], "available": True, "nodes": nodes, "edges": edges, "paths": paths,
            "metrics": metrics, "data_origin": run["summary"]["data_origin"]}
