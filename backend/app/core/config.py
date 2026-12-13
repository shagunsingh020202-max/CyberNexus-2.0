"""Runtime configuration. Values are read from environment variables on every call
so tests (and users) can redirect data directories without re-importing modules."""
from __future__ import annotations

import os
from dataclasses import dataclass
from pathlib import Path

PROJECT_ROOT = Path(__file__).resolve().parents[3]


def _load_dotenv() -> None:
    env_file = PROJECT_ROOT / ".env"
    if not env_file.exists():
        return
    for line in env_file.read_text(encoding="utf-8").splitlines():
        line = line.strip()
        if not line or line.startswith("#") or "=" not in line:
            continue
        key, _, value = line.partition("=")
        os.environ.setdefault(key.strip(), value.strip().strip('"').strip("'"))


_load_dotenv()


@dataclass(frozen=True)
class Settings:
    root: Path
    datasets_dir: Path
    data_dir: Path
    uploads_dir: Path
    reports_dir: Path
    models_dir: Path
    db_path: Path
    max_upload_mb: int
    max_rows: int
    max_batch_flows: int
    cors_origins: list[str]

    @property
    def demo_dataset_path(self) -> Path:
        return self.datasets_dir / "synthetic_flows.csv"

    @property
    def model_path(self) -> Path:
        return self.models_dir / "cybernexus_model.joblib"

    @property
    def metrics_path(self) -> Path:
        return self.models_dir / "model_metrics.json"


def get_settings() -> Settings:
    root = PROJECT_ROOT
    data_dir = Path(os.environ.get("CYBERNEXUS_DATA_DIR", root / "data"))
    models_dir = Path(os.environ.get("CYBERNEXUS_MODELS_DIR", root / "models"))
    datasets_dir = Path(os.environ.get("CYBERNEXUS_DATASETS_DIR", root / "datasets"))
    origins = os.environ.get(
    "CYBERNEXUS_CORS_ORIGINS", "https://cyber-nexus-2-0.vercel.app,http://localhost:5173,http://127.0.0.1:5173"    )
    return Settings(
        root=root,
        datasets_dir=datasets_dir,
        data_dir=data_dir,
        uploads_dir=data_dir / "uploads",
        reports_dir=data_dir / "reports",
        models_dir=models_dir,
        db_path=Path(os.environ.get("CYBERNEXUS_DB", data_dir / "cybernexus.db")),
        max_upload_mb=int(os.environ.get("CYBERNEXUS_MAX_UPLOAD_MB", "25")),
        max_rows=int(os.environ.get("CYBERNEXUS_MAX_ROWS", "200000")),
        max_batch_flows=int(os.environ.get("CYBERNEXUS_MAX_BATCH", "5000")),
        cors_origins=[o.strip() for o in origins.split(",") if o.strip()],
    )


def ensure_dirs() -> Settings:
    s = get_settings()
    for d in (s.data_dir, s.uploads_dir, s.reports_dir, s.models_dir, s.datasets_dir):
        d.mkdir(parents=True, exist_ok=True)
    return s
