# Architecture

```
┌────────────────────────── React + TypeScript + Vite (frontend/) ───────────────────────────┐
│ Shell (nav, run selector, transitions)                                                      │
│ Pages: Overview(3D globe) Live Detection Topology(3D) Investigation Incidents Analytics     │
│        Reports Model Settings        api/client.ts  (typed fetch, error mapping)            │
│ three/: Globe.tsx  TopologyScene.tsx  glow.tsx (shared shader points)    React Three Fiber  │
└──────────────────────────────────────── /api (Vite proxy) ──────────────────────────────────┘
                                          │ JSON
┌────────────────────────────── FastAPI (backend/app/) ───────────────────────────────────────┐
│ routers/   health datasets model predict stats incidents investigate reports                │
│ services/  datasets analysis stats graph(NetworkX) investigate incidents reports settings   │
│ ml/        validation → features → pipeline(train/predict) → explain / severity             │
│ core/      config (env), db (sqlite3)        demo/generator.py (synthetic flows)            │
└───────────────┬───────────────────────────────────────────────┬─────────────────────────────┘
                │ SQLite (data/cybernexus.db)                   │ joblib model (models/)
                │ datasets, runs, detections, incidents,        │ IsolationForest, RandomForest,
                │ reports, settings                             │ baselines, metrics
```

## Request flow
1. **Upload / demo** → `validation.validate_flows` (reject, never impute) → dataset row + file in `data/uploads`.
2. **Train** → `pipeline.train_models` (stratified split, Isolation Forest, optional Random Forest, held-out metrics) → `models/cybernexus_model.joblib`.
3. **Analyse** → `pipeline.predict` scores every flow, builds reasons and severities → rows in `detections` + a `runs` record.
4. **Dashboards** read the stored run: `stats` (overview, timeline, replay, globe), `graph` (NetworkX topology with a 3-D spring layout), `investigate` (IP dossier), `reports`.

## Design decisions
- **Stored runs, not a live feed.** "Live monitoring" replays a stored run in pages so every row has a real model verdict. The UI labels it a replay.
- **Server-side everything.** The globe, topology and counters render exactly what the API returns; the frontend contains no demo numbers.
- **Settings are read per call** (`core/config.py`), which keeps tests isolated and allows `.env` overrides.
- **Three.js performance:** one shared additive point shader for nodes and particles, a single `LineSegments` for all arcs, `dpr` capped at 1.6, land dots drawn as one `Points` object, 3-D chunks lazy-loaded.
- **Security basics:** server-chosen upload filenames, size/row/batch limits, CSV-only, parameterised SQL with whitelisted sort columns, sandboxed report preview iframe, CORS restricted to the dev origins. The model file uses joblib (pickle): only load models created by this app.
