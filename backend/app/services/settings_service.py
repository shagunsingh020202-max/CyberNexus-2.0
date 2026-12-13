from __future__ import annotations

import json

from fastapi import HTTPException

from ..core.db import db
from ..ml.severity import DEFAULT_RULES

DEFAULT_UI = {"replay_batch": 12, "replay_interval_ms": 2000}


def _get(key: str, default: dict) -> dict:
    with db() as c:
        r = c.execute("SELECT value FROM settings WHERE key=?", (key,)).fetchone()
    return {**default, **(json.loads(r["value"]) if r else {})}


def _put(key: str, value: dict) -> None:
    with db() as c:
        c.execute("INSERT INTO settings(key,value) VALUES(?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value",
                  (key, json.dumps(value)))


def get_rules() -> dict:
    return _get("rules", DEFAULT_RULES)


def get_all() -> dict:
    return {"rules": get_rules(), "defaults": DEFAULT_RULES, **_get("ui", DEFAULT_UI)}


def update(payload: dict) -> dict:
    if payload.get("rules"):
        r = {**get_rules(), **payload["rules"]}
        if not (r["low_max"] < r["medium_max"] < r["high_max"]):
            raise HTTPException(422, "Thresholds must satisfy low_max < medium_max < high_max.")
        _put("rules", r)
    ui = {k: payload[k] for k in DEFAULT_UI if payload.get(k) is not None}
    if ui:
        _put("ui", {**_get("ui", DEFAULT_UI), **ui})
    return get_all()
