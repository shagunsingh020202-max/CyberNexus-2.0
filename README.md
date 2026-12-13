# CYBERNEXUS 2.0
**Explainable AI-Driven Network Threat Detection and Cyber Threat Intelligence Platform**

An academic SOC platform: network-flow validation → Isolation Forest anomaly detection (+ optional Random Forest attack-pattern classifier) → explainable alerts → an immersive 3D command center (interactive globe + 3D network topology), investigation, incidents and reports.

> **Data notice.** The bundled dataset (`datasets/synthetic_flows.csv`) is **synthetic demonstration data**. The UI shows a "Synthetic demo data" badge everywhere and every metric describes that generated data only — never real-world detection performance. "Live monitoring" is a **replay** of a stored analysis run, not a live network feed.

## Stack
Backend: Python, FastAPI, Pydantic, Pandas, NumPy, scikit-learn, NetworkX, Joblib, SQLite.
Frontend: React 18, TypeScript, Vite, Tailwind CSS, React Three Fiber / Three.js / drei, Framer Motion, Recharts (fonts bundled locally, works offline).

## Windows setup (exact)
Prerequisites: **Python 3.10+** (with the `py` launcher, "Add to PATH") and **Node.js 18+ LTS**. No paid API or external dataset is needed.

**One click:** extract the ZIP, open the folder, double-click **`start.bat`**.
It creates `.venv`, installs dependencies, prepares the demo model, starts both servers and opens http://localhost:5173.

**Manual (PowerShell, from the project root):**
```powershell
py -3 -m venv .venv
.\.venv\Scripts\Activate.ps1          # if blocked: Set-ExecutionPolicy -Scope Process Bypass
pip install -r requirements.txt
python scripts\bootstrap_demo.py      # synthetic data -> train -> analyse (takes ~2-10 s)

# terminal 1 - backend (http://127.0.0.1:8000, docs at /docs)
python -m uvicorn backend.app.main:app --port 8000

# terminal 2 - frontend (http://localhost:5173)
cd frontend
npm install
npm run dev
```
If the first screen says "No analysis exists yet", click **Initialise demo** (same as `bootstrap_demo.py`).
Project inside OneDrive and seeing SQLite lock errors? Set `CYBERNEXUS_DATA_DIR` (see `.env.example`).

## Tests
```powershell
python -m pytest -q                                   # backend: 45 tests
cd frontend
npm test                                              # 9 unit tests (3 live tests skipped)
npm run build                                         # strict TypeScript check + production build
# live frontend<->backend integration test (backend must be running):
$env:RUN_LIVE="1"; $env:VITE_API_BASE="http://127.0.0.1:8000"; npm test
# optional browser sweep of all pages (pip install playwright; python -m playwright install chromium):
python scripts\browser_smoke.py http://localhost:5173
```

## Project structure
```
CYBERNEXUS_2/
├─ backend/app/        core/ (config, sqlite)  ml/ (validation, features, pipeline, explain, severity)
│                      services/  routers/  demo/generator.py  schemas.py  main.py
├─ frontend/src/       pages/ (10 modules)  three/ (Globe, TopologyScene, glow)  components/  api/  lib/
├─ datasets/           synthetic_flows.csv + README (feature dictionary, labels)
├─ models/             trained model is written here on first run
├─ scripts/            generate_dataset.py  bootstrap_demo.py  browser_smoke.py
├─ tests/              test_validation.py  test_ml.py  test_api.py  conftest.py
├─ docs/               ARCHITECTURE  API  ML_WORKFLOW  LIMITATIONS  VIVA
├─ README.md  requirements.txt  .env.example  start.bat
```

## Dashboard modules
1. **Command Center** – full-bleed 3D globe (holographic Earth, land point-cloud, animated arcs and particle streams, pulsing threat markers, hover/click/zoom/pan/rotate, camera fly-to), floating glass HUD with animated counters, severity mix, top sources, highest-risk detections, timeline, "cinematic view" toggle.
2. **Live Monitoring** – replay stream, throughput chart, flow radar, event feed.
3. **AI Threat Detection** – search, severity/pattern/date filters, sortable table, feature-level explanations, open incident.
4. **Network Topology** – 3D graph (shapes per role, status colours, anomalous edges with moving particles, selectable anomaly paths, node intel).
5. **Investigation** – IP dossier: KPIs, behaviour tags, timeline, peers, ports, evidence flows.
6. **Incidents** – board with status workflow, assignee, notes, event timeline.
7. **Attack Analytics** – pattern treemap, severity donut, timeline, ports, tables.
8. **Reports & Export** – HTML / JSON / CSV, preview and download.
9. **Model Performance** – CSV validation/upload, training parameters, precision/recall/F1/FPR/ROC-AUC, confusion matrices, feature importance.
10. **System Settings** – severity thresholds, replay pacing, backend status, rebuild demo.

## Implemented vs not implemented
| Implemented and tested | Not implemented / not verified |
|---|---|
| CSV upload, validation (reject-not-impute), batch & single prediction | Authentication / multi-user |
| Isolation Forest + Random Forest, evaluation, persistence, explanations, severity rules | Real packet capture, NetFlow/PCAP ingestion, WebSocket streaming |
| SQLite runs, incidents, reports, settings | Evaluation on real-world datasets |
| 3D globe + 3D topology + 10 pages, rendered and exercised in headless Chromium | Verification on a physical GPU / other browsers |
| 45 backend tests, 9 + 3 frontend tests, strict TS build | `start.bat` was not executed (no Windows machine available); its steps mirror the manual commands |
| Windows launcher and docs | SHAP, MITRE ATT&CK mapping, Docker |

See `docs/LIMITATIONS.md` for details and `docs/VIVA.md` for viva preparation.
