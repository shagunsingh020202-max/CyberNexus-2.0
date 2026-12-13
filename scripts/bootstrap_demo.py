"""Prepare the demo: synthetic dataset -> train models -> analyse. Safe to re-run (idempotent)."""
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from backend.app.core.config import ensure_dirs  # noqa: E402
from backend.app.core.db import init_db  # noqa: E402
from backend.app.services import analysis  # noqa: E402

if __name__ == "__main__":
    force = "--force" in sys.argv
    ensure_dirs()
    init_db()
    run = analysis.bootstrap(force=force)
    print(f"Run {run['id']}: {run['n_flows']} synthetic flows analysed, {run['n_anomalies']} flagged as anomalous.")
    print("DATA NOTICE: all of this is synthetic demonstration data, not real network traffic.")
