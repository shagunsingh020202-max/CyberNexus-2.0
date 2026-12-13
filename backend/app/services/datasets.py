from __future__ import annotations

import io
import json
import uuid

import pandas as pd
from fastapi import HTTPException

from ..core.config import ensure_dirs, get_settings
from ..core.db import db, dumps, now_iso, one, rows
from ..ml.validation import validate_flows

DEMO_ID = "synthetic-demo"


def _read_csv(content: bytes) -> pd.DataFrame:
    for enc in ("utf-8-sig", "latin-1"):
        try:
            return pd.read_csv(io.BytesIO(content), encoding=enc, low_memory=False)
        except UnicodeDecodeError:
            continue
        except pd.errors.EmptyDataError:
            raise HTTPException(400, "The file is empty.")
        except pd.errors.ParserError as e:
            raise HTTPException(400, f"The file is not a valid CSV: {str(e)[:200]}")
    raise HTTPException(400, "Could not decode the file as text.")


def parse_and_validate(content: bytes, filename: str) -> tuple[pd.DataFrame, dict]:
    s = get_settings()
    if not filename.lower().endswith(".csv"):
        raise HTTPException(400, "Only .csv files are accepted.")
    if len(content) > s.max_upload_mb * 1024 * 1024:
        raise HTTPException(413, f"File exceeds the {s.max_upload_mb} MB upload limit.")
    if not content.strip():
        raise HTTPException(400, "The file is empty.")
    return validate_flows(_read_csv(content), s.max_rows)


def _store(dataset_id: str, filename: str, path: str, kind: str, report: dict) -> dict:
    with db() as c:
        c.execute("""INSERT OR REPLACE INTO datasets VALUES(?,?,?,?,?,?,?,?,?,?,?)""",
                  (dataset_id, filename, path, kind, now_iso(), report["n_rows"], report["n_valid"],
                   report["n_rejected"], int(report["has_labels"]), int(report["has_geo"]), dumps(report)))
    return get_dataset(dataset_id)


def save_upload(content: bytes, filename: str) -> dict:
    _, report = parse_and_validate(content, filename)
    if not report["ok"]:
        raise HTTPException(422, detail={"message": "Dataset validation failed.", "report": report})
    ds_id = "ds_" + uuid.uuid4().hex[:10]
    path = ensure_dirs().uploads_dir / f"{ds_id}.csv"  # server-chosen name: user filename never used as a path
    path.write_bytes(content)
    return _store(ds_id, filename[:120], str(path), "upload", report)


def ensure_demo_dataset(regenerate: bool = False) -> dict:
    from ..demo.generator import generate
    s = ensure_dirs()
    p = s.demo_dataset_path
    if regenerate or not p.exists():
        generate().to_csv(p, index=False)
    raw = pd.read_csv(p, low_memory=False)
    _, report = validate_flows(raw, s.max_rows)
    return _store(DEMO_ID, p.name, str(p), "synthetic", report)


def get_dataset(dataset_id: str) -> dict:
    with db() as c:
        r = one(c, "SELECT * FROM datasets WHERE id=?", (dataset_id,))
    if not r:
        raise HTTPException(404, f"Dataset '{dataset_id}' not found.")
    r["validation"] = json.loads(r.pop("validation_json"))
    return r


def list_datasets() -> list[dict]:
    with db() as c:
        out = rows(c, "SELECT * FROM datasets ORDER BY uploaded_at DESC")
    for r in out:
        r.pop("validation_json", None)
        r.pop("path", None)
    return out


def load_valid(dataset_id: str) -> tuple[pd.DataFrame, dict]:
    ds = get_dataset(dataset_id)
    raw = pd.read_csv(ds["path"], low_memory=False)
    df, report = validate_flows(raw, get_settings().max_rows)
    if not report["ok"]:
        raise HTTPException(422, detail={"message": "Dataset is no longer valid.", "report": report})
    return df, report
