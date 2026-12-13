# Limitations and future scope

## Limitations (honest list)
- **Synthetic data only for the bundled demo.** Nothing here was validated on real network captures; metrics describe generated data.
- **Flow-level model.** Each flow is scored independently. Behaviour across flows (a scanner sweeping ports, distributed attacks) is surfaced only by rule-based indicators in the IP dossier, not by the model.
- **No packet capture / live feed.** "Live Monitoring" replays a stored run. There is no PCAP/NetFlow ingestion, streaming, or WebSocket push.
- **Heuristic severity and explanations.** Thresholds are not calibrated; reasons are statistical deviations, not causal or SHAP attributions.
- **Isolation Forest limitations.** It flags rare traffic, which can be benign (false positives) and may miss attacks that look like common traffic (the weakest synthetic pattern is brute force).
- **Geolocation is supplied by the data.** The app never looks up IP locations; without lat/lon columns the globe is empty by design.
- **Topology roles are heuristics** (RFC1918 vs public, `.1` = gateway, ≥8 distinct sources = server).
- **Single user, no authentication**; intended for local academic demonstration. The joblib model file must only come from this app.
- **Not tested here:** the Windows `start.bat` launcher, behaviour on GPU-equipped laptops (3D was verified in a headless software renderer), browsers other than Chromium, datasets above 200k rows.

## Future scope
Authentication/roles; real NetFlow/CICFlow ingestion on public datasets (CIC-IDS2017, UNSW-NB15) with proper benchmarking against baselines; temporal/sequence models and per-host aggregate features; SHAP explanations; WebSocket streaming; MITRE ATT&CK mapping; model monitoring and drift detection; PostgreSQL; Docker packaging.
