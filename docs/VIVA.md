# Viva preparation

## 60-second pitch
CYBERNEXUS 2.0 ingests network-flow records, validates them, scores each flow with an Isolation Forest (unsupervised anomaly detection), explains *why* a flow was flagged using the actual features, optionally names the attack pattern with a supervised Random Forest, and presents everything in an immersive 3D SOC dashboard: a globe of geolocated traffic, a 3D network graph, an investigation dossier, incidents and reports. The bundled data is synthetic and labelled as such; every number on screen comes from the backend.

## Likely questions and answers
1. **Why Isolation Forest?** Attacks are rare and labels are scarce in practice. Isolation Forest isolates outliers with random splits (short path = anomalous), needs no labels, scales linearly and handles mixed-scale features.
2. **How does it work?** Build many random trees on subsamples (256). An outlier needs fewer splits to be isolated, so its average path length is short; score = 2^(−E[h]/c(n)). sklearn exposes the negative of this as `score_samples`; I report −score_samples (higher = more anomalous).
3. **What is `contamination`?** The expected anomaly share; it sets the decision threshold as a quantile of the training scores. With normal-only training it is effectively the false-positive rate on normal data (default 2 %).
4. **Why train on normal flows only?** It defines "normal" cleanly. When no labels exist the app trains on all data and skips evaluation.
5. **Why is the Random Forest also there?** (a) supervised baseline, (b) it names the attack pattern. It is trained only when labels exist; otherwise the app never claims an attack type.
6. **Your Random Forest scores 100 %. Is that real?** On *synthetic* data with deliberately distinct patterns, yes, and that is exactly why it must not be read as real-world accuracy. I say so in the UI and docs. Real validation needs CIC-IDS2017 / UNSW-NB15.
7. **Why precision 0.82 but recall 1.0 for the Isolation Forest?** The threshold flags ~2 % of normal flows (42 FP on 2,190 normals) while catching every attack in the test split. Raising precision means lowering `contamination`, which trades recall.
8. **Which metrics and why?** Precision (alert quality), recall (missed attacks), F1, false-positive rate (analyst workload), ROC-AUC (threshold-free ranking), confusion matrix. Accuracy alone is misleading with ~10 % attacks.
9. **How are explanations produced?** Robust z-scores against per-feature training medians/MADs; the top deviating features are reported with value, median and percentile. It is transparent but not causal and not SHAP.
10. **How is severity assigned?** Documented rules: margin above the decision threshold → low/medium/high/critical, +1 if ≥3 features deviate strongly. They are heuristics, adjustable in Settings, not calibrated probabilities.
11. **Why log transforms?** Bytes, packets and rates span many orders of magnitude; logs make distances meaningful for tree splits and for z-scores.
12. **What is `log_port_freq`?** The log of how often the destination port occurred in training. A learned, non-hard-coded way to say "this port is unusual".
13. **How do you handle bad data?** Required features are never imputed. Invalid rows are rejected with a reason and reported; a file with zero valid rows is refused.
14. **Is the "live" view live?** No. It replays a stored analysis run in pages. The UI says so. Real streaming is future work.
15. **Where does the globe data come from?** From `src_lat/lon/city` columns of the analysed run, aggregated by `/api/globe`. Without geolocation columns it shows an explicit empty state. IPs are never geolocated by the app.
16. **How is the 3D rendered efficiently?** One shared additive point shader for nodes and particles, one line-segments object for all arcs, land as a single points cloud, capped pixel ratio, lazy-loaded chunks.
17. **How is the topology built?** Flows are aggregated per (src, dst) into a NetworkX DiGraph; nodes are ranked by anomaly involvement then degree, a 3-D spring layout is computed server-side, betweenness/degree centrality are included, anomalous edges form connected "anomaly paths".
18. **Why SQLite?** Zero-setup, transactional, enough for single-user academic scale. PostgreSQL is the future path.
19. **How did you test?** 45 pytest tests (validation, training, prediction, explanations, severity rules, CSV upload, API contract, invalid inputs, incidents, reports, settings), 9 vitest unit tests plus 3 live frontend↔backend integration tests, a TypeScript strict build, and a headless-browser sweep of all pages.
20. **What would you do with real data?** Ingest CICFlow CSVs, compare against baselines (LOF, One-Class SVM, autoencoder, supervised RF), add per-host aggregation windows, calibrate severities, measure with time-based splits.
21. **Security considerations?** Upload limits and CSV-only, server-chosen filenames, parameterised SQL with whitelisted sorts, restricted CORS, sandboxed report preview; no auth (documented limitation); joblib pickle caveat.
22. **Biggest weakness?** Flow-level scoring cannot see cross-flow behaviour, and all evaluation is on synthetic data.

## Demo script (5 minutes)
Overview globe (hover Moscow/Mumbai, click a top source) → AI Detection (open a SYN-flood row, show reasons) → Topology (click *path-1*, then a server) → Investigation (an attacker IP, behaviour tags, open incident) → Incidents (move to *investigating*, add a note) → Model Performance (confusion matrix, note about synthetic data) → Reports (generate HTML).
