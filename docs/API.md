# API reference

Interactive docs: **http://127.0.0.1:8000/docs** (Swagger) and `/redoc`. All routes are under `/api`.
Errors are JSON: `{"detail": "..."}` or `{"detail": {"message": "...", "errors": [...]}}` (422) or `{"detail": {"message", "report"}}` for dataset validation.

| Method & path | Purpose | Notable errors |
|---|---|---|
| `GET /health` | service + model status, limits | – |
| `GET /datasets` · `GET /datasets/{id}` | list / inspect registered datasets | 404 |
| `POST /datasets/validate` (multipart `file`) | validate a CSV without storing it | 400 non-CSV/empty, 413 too big |
| `POST /datasets/upload` (multipart `file`) | validate and store; refuses files with zero valid rows | 400, 413, 422 + report |
| `POST /demo/bootstrap` `{force}` | create synthetic dataset, train, analyse (idempotent) | – |
| `POST /model/train` | train Isolation Forest (+RF if labels) on `dataset_id`; params: contamination, n_estimators, train_on_normal_only, train_classifier, test_size, random_state | 404 dataset, 422 params / <100 rows |
| `GET /model/status` · `GET /model/metrics` | model info; held-out metrics, confusion matrices, importances | 404 no model |
| `POST /predict` | score one flow (9 required features) | 409 no model, 422 invalid input |
| `POST /predict/batch` `{flows:[…]}` | score up to 5000 flows (not stored) | 413, 422 |
| `POST /analysis/batch` `{dataset_id}` | analyse a stored dataset and persist a run | 404, 409 no model |
| `GET /analysis/runs[/{id}]` | list / get runs | 404 |
| `GET /stats/overview` | totals, severity, patterns, protocols, ports, top IPs | 404 no run |
| `GET /stats/timeline` | bucketed flows/anomalies; `bucket_minutes`, `from_ts`, `to_ts` | 422 bad date |
| `GET /stats/top-ips` | suspicious sources | – |
| `GET /detections` | filter/sort/page flows (`anomaly_only, severity, attack_type, q, src_ip, dst_port, from_ts, to_ts, sort, order, limit≤500, offset`) | 422 |
| `GET /stream/replay` | paged replay of a run for the live view (`cursor, limit`) | – |
| `GET /globe` | geo-aggregated nodes and arcs (empty with a note if no geolocation) | – |
| `GET /topology` | NetworkX graph + 3-D layout, roles, anomaly paths (`max_nodes` 10–300) | – |
| `GET /investigate/ip/{ip}` · `/investigate/flow/{flow_id}` | dossier / flow detail with reasons | 422 bad IP, 404 |
| `GET/POST /incidents`, `GET/PATCH /incidents/{id}`, `POST /incidents/{id}/notes`, `GET /incidents/summary` | incident management with event timeline | 404, 422 |
| `POST /reports` `{run_id?, format: html\|json\|csv, title}` · `GET /reports` · `GET /reports/{id}/download` | generate / list / download reports | 404, 422 |
| `GET/PUT /settings` | severity thresholds, replay pacing | 422 non-increasing thresholds |

Example:
```bash
curl -X POST http://127.0.0.1:8000/api/predict -H "Content-Type: application/json" -d '{
 "duration":0.002,"total_fwd_packets":2,"total_bwd_packets":0,"fwd_bytes":120,"bwd_bytes":0,
 "flow_bytes_per_s":60000,"flow_packets_per_s":1000,"dst_port":31337,"syn_flag_count":2}'
```
