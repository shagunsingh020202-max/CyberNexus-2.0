from __future__ import annotations

import json

from fastapi import HTTPException

from ..core.db import db, dumps, now_iso, one, rows

STATUSES = ["open", "investigating", "contained", "resolved", "false_positive"]


def _inflate(r: dict) -> dict:
    r["flow_ids"] = json.loads(r.pop("flow_ids_json") or "[]")
    return r


def _event(c, incident_id: int, kind: str, text: str) -> None:
    c.execute("INSERT INTO incident_events(incident_id,ts,kind,text) VALUES(?,?,?,?)", (incident_id, now_iso(), kind, text))


def create(p: dict) -> dict:
    t = now_iso()
    with db() as c:
        cur = c.execute("INSERT INTO incidents(created_at,updated_at,title,severity,status,run_id,src_ip,dst_ip,flow_ids_json,description,assignee)"
                        " VALUES(?,?,?,?,?,?,?,?,?,?,?)",
                        (t, t, p["title"], p["severity"], "open", p.get("run_id"), p.get("src_ip"), p.get("dst_ip"),
                         dumps(p.get("flow_ids", [])), p.get("description", ""), p.get("assignee")))
        _event(c, cur.lastrowid, "created", f"Incident opened with severity {p['severity']}.")
        iid = cur.lastrowid
    return get(iid)


def get(iid: int) -> dict:
    with db() as c:
        r = one(c, "SELECT * FROM incidents WHERE id=?", (iid,))
        if not r:
            raise HTTPException(404, f"Incident {iid} not found.")
        r = _inflate(r)
        r["events"] = rows(c, "SELECT ts,kind,text FROM incident_events WHERE incident_id=? ORDER BY id", (iid,))
    return r


def list_all(status: str | None = None) -> list[dict]:
    with db() as c:
        out = rows(c, "SELECT * FROM incidents" + (" WHERE status=?" if status else "") + " ORDER BY id DESC",
                   (status,) if status else ())
    return [_inflate(r) for r in out]


def patch(iid: int, p: dict) -> dict:
    cur = get(iid)
    sets, vals = [], []
    with db() as c:
        for k in ("status", "severity", "assignee", "title"):
            v = p.get(k)
            if v is not None and v != cur[k]:
                sets.append(f"{k}=?")
                vals.append(v)
                _event(c, iid, f"{k}_change" if k != "title" else "rename", f"{k} changed: {cur[k]} -> {v}")
        if sets:
            c.execute(f"UPDATE incidents SET {', '.join(sets)}, updated_at=? WHERE id=?", (*vals, now_iso(), iid))
    return get(iid)


def add_note(iid: int, text: str) -> dict:
    get(iid)
    with db() as c:
        _event(c, iid, "note", text)
        c.execute("UPDATE incidents SET updated_at=? WHERE id=?", (now_iso(), iid))
    return get(iid)


def summary() -> dict:
    with db() as c:
        r = rows(c, "SELECT status, COUNT(*) n FROM incidents GROUP BY status")
    return {s: next((x["n"] for x in r if x["status"] == s), 0) for s in STATUSES}
