"""SQLite persistence (standard-library sqlite3; no ORM to keep the stack small)."""
from __future__ import annotations

import json
import sqlite3
from contextlib import contextmanager
from datetime import datetime, timezone
from typing import Iterator

from .config import ensure_dirs, get_settings

SCHEMA = """
CREATE TABLE IF NOT EXISTS datasets(
  id TEXT PRIMARY KEY, filename TEXT, path TEXT, kind TEXT, uploaded_at TEXT,
  n_rows INTEGER, n_valid INTEGER, n_rejected INTEGER,
  has_labels INTEGER, has_geo INTEGER, validation_json TEXT);
CREATE TABLE IF NOT EXISTS runs(
  id TEXT PRIMARY KEY, dataset_id TEXT, created_at TEXT, source_kind TEXT, source_name TEXT,
  n_flows INTEGER, n_anomalies INTEGER, model_trained_at TEXT, summary_json TEXT);
CREATE TABLE IF NOT EXISTS detections(
  run_id TEXT, seq INTEGER, flow_id TEXT, timestamp TEXT, src_ip TEXT, dst_ip TEXT, protocol TEXT,
  duration REAL, total_fwd_packets REAL, total_bwd_packets REAL, fwd_bytes REAL, bwd_bytes REAL,
  flow_bytes_per_s REAL, flow_packets_per_s REAL, dst_port INTEGER, syn_flag_count REAL,
  src_lat REAL, src_lon REAL, src_city TEXT, dst_lat REAL, dst_lon REAL, dst_city TEXT,
  true_label TEXT, true_attack_type TEXT,
  anomaly_score REAL, anomaly_margin REAL, is_anomaly INTEGER, severity TEXT,
  attack_type TEXT, attack_confidence REAL, reasons_json TEXT,
  PRIMARY KEY(run_id, seq));
CREATE INDEX IF NOT EXISTS idx_det_anom ON detections(run_id, is_anomaly);
CREATE INDEX IF NOT EXISTS idx_det_src ON detections(run_id, src_ip);
CREATE INDEX IF NOT EXISTS idx_det_dst ON detections(run_id, dst_ip);
CREATE TABLE IF NOT EXISTS incidents(
  id INTEGER PRIMARY KEY AUTOINCREMENT, created_at TEXT, updated_at TEXT, title TEXT,
  severity TEXT, status TEXT, run_id TEXT, src_ip TEXT, dst_ip TEXT, flow_ids_json TEXT,
  description TEXT, assignee TEXT);
CREATE TABLE IF NOT EXISTS incident_events(
  id INTEGER PRIMARY KEY AUTOINCREMENT, incident_id INTEGER, ts TEXT, kind TEXT, text TEXT);
CREATE TABLE IF NOT EXISTS reports(
  id TEXT PRIMARY KEY, created_at TEXT, run_id TEXT, title TEXT, format TEXT, path TEXT, size_bytes INTEGER);
CREATE TABLE IF NOT EXISTS settings(key TEXT PRIMARY KEY, value TEXT);
"""


def now_iso() -> str:
    return datetime.now(timezone.utc).isoformat(timespec="seconds")


def connect() -> sqlite3.Connection:
    s = ensure_dirs()
    conn = sqlite3.connect(s.db_path, check_same_thread=False, timeout=30)
    conn.row_factory = sqlite3.Row
    return conn


@contextmanager
def db() -> Iterator[sqlite3.Connection]:
    conn = connect()
    try:
        yield conn
        conn.commit()
    except Exception:
        conn.rollback()
        raise
    finally:
        conn.close()


def init_db() -> None:
    with db() as conn:
        conn.executescript(SCHEMA)


def rows(conn: sqlite3.Connection, sql: str, params: tuple | list = ()) -> list[dict]:
    return [dict(r) for r in conn.execute(sql, params).fetchall()]


def one(conn: sqlite3.Connection, sql: str, params: tuple | list = ()) -> dict | None:
    r = conn.execute(sql, params).fetchone()
    return dict(r) if r else None


def dumps(obj) -> str:
    return json.dumps(obj, default=str)
