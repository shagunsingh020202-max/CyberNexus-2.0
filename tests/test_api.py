import io

import pandas as pd

FLOW = {"duration": 0.002, "total_fwd_packets": 2, "total_bwd_packets": 0, "fwd_bytes": 120, "bwd_bytes": 0,
        "flow_bytes_per_s": 60000, "flow_packets_per_s": 1000, "dst_port": 31337, "syn_flag_count": 2}
NORMAL = {"duration": 1.2, "total_fwd_packets": 14, "total_bwd_packets": 22, "fwd_bytes": 1800, "bwd_bytes": 19000,
          "flow_bytes_per_s": 17300, "flow_packets_per_s": 30, "dst_port": 443, "syn_flag_count": 1}


def csv_bytes(df: pd.DataFrame) -> bytes:
    return df.to_csv(index=False).encode()


def test_health(client):
    r = client.get("/api/health")
    assert r.status_code == 200 and r.json()["status"] == "ok" and r.json()["model"]["trained"] is False


def test_docs_available(client):
    assert client.get("/docs").status_code == 200
    assert "/api/predict" in client.get("/openapi.json").json()["paths"]


def test_predict_requires_model(client):
    r = client.post("/api/predict", json=FLOW)
    assert r.status_code == 409


def test_train_unknown_dataset_404(client):
    assert client.post("/api/model/train", json={"dataset_id": "nope"}).status_code == 404


def test_train_param_validation(client):
    assert client.post("/api/model/train", json={"contamination": 0.9}).status_code == 422
    assert client.post("/api/model/train", json={"n_estimators": 1}).status_code == 422


def test_train_and_metrics(trained):
    st = trained.get("/api/model/status").json()
    assert st["trained"] and st["has_classifier"] and st["has_evaluation"]
    m = trained.get("/api/model/metrics").json()
    assert {"precision", "recall", "f1", "false_positive_rate"} <= set(m["isolation_forest"])


def test_predict_single(trained):
    a = trained.post("/api/predict", json=FLOW).json()
    n = trained.post("/api/predict", json=NORMAL).json()
    assert a["is_anomaly"] and a["severity"] != "none" and a["reasons"]
    assert not n["is_anomaly"] and n["severity"] == "none"


def test_predict_invalid_inputs(trained):
    bad = [{**FLOW, "duration": -1}, {**FLOW, "dst_port": 70000}, {**FLOW, "fwd_bytes": "x"},
           {k: v for k, v in FLOW.items() if k != "syn_flag_count"}]
    for b in bad:
        r = trained.post("/api/predict", json=b)
        assert r.status_code == 422, b
        assert r.json()["detail"]["errors"]


def test_predict_batch_and_limits(trained):
    r = trained.post("/api/predict/batch", json={"flows": [FLOW, NORMAL]})
    assert r.status_code == 200 and r.json()["count"] == 2 and r.json()["anomalies"] == 1
    assert trained.post("/api/predict/batch", json={"flows": []}).status_code == 422


def test_upload_valid_csv_then_analyse(trained, small_df):
    r = trained.post("/api/datasets/upload", files={"file": ("my flows.csv", csv_bytes(small_df.head(600)), "text/csv")})
    assert r.status_code == 201
    ds = r.json()
    assert ds["kind"] == "upload" and ds["n_valid"] == 600 and "path" in ds
    run = trained.post("/api/analysis/batch", json={"dataset_id": ds["id"]}).json()
    assert run["n_flows"] == 600 and run["summary"]["data_origin"] == "user-uploaded data"


def test_upload_rejections(client, small_df):
    r = client.post("/api/datasets/upload", files={"file": ("x.txt", b"a,b", "text/plain")})
    assert r.status_code == 400
    r = client.post("/api/datasets/upload", files={"file": ("x.csv", b"", "text/csv")})
    assert r.status_code == 400
    r = client.post("/api/datasets/upload", files={"file": ("x.csv", b"a,b\n1,2\n", "text/csv")})
    assert r.status_code == 422 and r.json()["detail"]["report"]["missing_required_columns"]
    all_bad = small_df.head(50).assign(duration=-1)
    r = client.post("/api/datasets/upload", files={"file": ("x.csv", csv_bytes(all_bad), "text/csv")})
    assert r.status_code == 422


def test_validate_endpoint_reports_partial_rejects(client, small_df):
    d = small_df.head(100).copy()
    d.loc[:4, "dst_port"] = 99999
    r = client.post("/api/datasets/validate", files={"file": ("x.csv", csv_bytes(d), "text/csv")})
    assert r.status_code == 200 and r.json()["n_rejected"] == 5 and r.json()["ok"]


def test_upload_size_limit(client, monkeypatch, small_df):
    monkeypatch.setenv("CYBERNEXUS_MAX_UPLOAD_MB", "0")
    r = client.post("/api/datasets/upload", files={"file": ("x.csv", csv_bytes(small_df.head(10)), "text/csv")})
    assert r.status_code == 413


def test_analysis_requires_model(client):
    assert client.post("/api/analysis/batch", json={"dataset_id": "synthetic-demo"}).status_code == 409


def test_no_run_gives_404(client):
    assert client.get("/api/stats/overview").status_code == 404


def test_overview_detections_timeline(analysed):
    c, run = analysed
    ov = c.get("/api/stats/overview").json()
    assert ov["totals"]["flows"] == run["n_flows"] and "synthetic" in ov["data_origin"]
    assert ov["totals"]["anomalies"] == run["n_anomalies"] > 0
    d = c.get("/api/detections", params={"anomaly_only": True, "severity": "critical,high", "limit": 5}).json()
    assert d["items"] and all(i["severity"] in ("critical", "high") and i["reasons"] for i in d["items"])
    s = c.get("/api/detections", params={"q": d["items"][0]["src_ip"], "limit": 500}).json()
    assert s["total"] >= 1
    assert c.get("/api/detections", params={"limit": 9999}).status_code == 422
    t = c.get("/api/stats/timeline").json()
    assert t["points"] and sum(p["flows"] for p in t["points"]) == run["n_flows"]
    assert c.get("/api/stats/timeline", params={"from_ts": "garbage"}).status_code == 422
    assert c.get("/api/stats/top-ips").json()


def test_replay_pages_through_run(analysed):
    c, run = analysed
    r1 = c.get("/api/stream/replay", params={"limit": 10}).json()
    assert len(r1["items"]) == 10 and r1["next_cursor"] == 10 and not r1["done"] and "not a live" in r1["source"]
    last = c.get("/api/stream/replay", params={"cursor": run["n_flows"] - 3, "limit": 10}).json()
    assert last["done"] and len(last["items"]) == 3


def test_globe_and_topology_use_backend_data(analysed):
    c, _ = analysed
    g = c.get("/api/globe").json()
    assert g["available"] and g["nodes"] and g["arcs"] and {"status", "lat", "lon"} <= set(g["nodes"][0])
    assert any(a["kind"] == "anomalous" for a in g["arcs"])
    t = c.get("/api/topology", params={"max_nodes": 40}).json()
    assert t["available"] and len(t["nodes"]) <= 40 and len(t["nodes"][0]["pos"]) == 3
    roles = {n["role"] for n in t["nodes"]}
    assert "external" in roles and "server" in roles
    ids = {n["id"] for n in t["nodes"]}
    assert all(e["source"] in ids and e["target"] in ids for e in t["edges"])
    assert c.get("/api/topology", params={"max_nodes": 5}).status_code == 422


def test_globe_without_geo_is_honest(trained, small_df):
    d = small_df.drop(columns=["src_lat", "src_lon", "dst_lat", "dst_lon", "src_city", "dst_city"]).head(800)
    ds = trained.post("/api/datasets/upload", files={"file": ("n.csv", csv_bytes(d), "text/csv")}).json()
    run = trained.post("/api/analysis/batch", json={"dataset_id": ds["id"]}).json()
    g = trained.get("/api/globe", params={"run_id": run["id"]}).json()
    assert g["available"] is False and g["nodes"] == [] and "geolocation" in g["note"]


def test_incident_lifecycle(analysed):
    c, run = analysed
    r = c.post("/api/incidents", json={"title": "Scan from X", "severity": "high", "run_id": run["id"], "src_ip": "198.51.100.5"})
    assert r.status_code == 201
    iid = r.json()["id"]
    assert r.json()["status"] == "open" and r.json()["events"][0]["kind"] == "created"
    r = c.patch(f"/api/incidents/{iid}", json={"status": "investigating", "assignee": "analyst1"})
    assert r.json()["status"] == "investigating"
    assert c.post(f"/api/incidents/{iid}/notes", json={"text": "blocked at firewall"}).json()["events"][-1]["kind"] == "note"
    assert c.get("/api/incidents/summary").json()["investigating"] == 1
    assert len(c.get("/api/incidents", params={"status": "investigating"}).json()) == 1
    assert c.patch(f"/api/incidents/{iid}", json={"status": "bogus"}).status_code == 422
    assert c.get("/api/incidents/9999").status_code == 404
    assert c.post("/api/incidents", json={"title": "x"}).status_code == 422


def test_investigation(analysed):
    c, _ = analysed
    top = c.get("/api/stats/top-ips").json()[0]["ip"]
    r = c.get(f"/api/investigate/ip/{top}")
    assert r.status_code == 200
    j = r.json()
    assert j["anomalies"] > 0 and j["flows"] and j["peers"] and "rule-based" in j["tag_note"]
    assert c.get("/api/investigate/ip/not-an-ip").status_code == 422
    assert c.get("/api/investigate/ip/203.0.113.250").status_code == 404
    fid = j["flows"][0]["flow_id"]
    assert c.get(f"/api/investigate/flow/{fid}").json()["flow_id"] == fid
    assert c.get("/api/investigate/flow/nope").status_code == 404


def test_reports_all_formats(analysed):
    c, _ = analysed
    for fmt, needle in (("html", "SYNTHETIC DEMONSTRATION DATA"), ("json", '"totals"'), ("csv", "anomaly_score")):
        r = c.post("/api/reports", json={"format": fmt})
        assert r.status_code == 201, r.text
        d = c.get(f"/api/reports/{r.json()['id']}/download")
        assert d.status_code == 200 and needle in d.text
    assert len(c.get("/api/reports").json()) == 3
    assert c.get("/api/reports/rpt_missing/download").status_code == 404
    assert c.post("/api/reports", json={"format": "pdf"}).status_code == 422


def test_settings_validation_and_effect(analysed):
    c, _ = analysed
    assert c.put("/api/settings", json={"rules": {"low_max": 0.2, "medium_max": 0.1, "high_max": 0.3}}).status_code == 422
    assert c.put("/api/settings", json={"replay_interval_ms": 10}).status_code == 422
    r = c.put("/api/settings", json={"rules": {"low_max": 0.9, "medium_max": 0.95, "high_max": 0.99}})
    assert r.status_code == 200
    run2 = c.post("/api/analysis/batch", json={"dataset_id": "synthetic-demo"}).json()
    assert run2["summary"]["severity"]["critical"] <= 5  # thresholds changed -> far fewer criticals


def test_bootstrap_idempotent(client):
    a = client.post("/api/demo/bootstrap").json()
    b = client.post("/api/demo/bootstrap").json()
    assert a["id"] == b["id"]
    assert len(client.get("/api/analysis/runs").json()) == 1
