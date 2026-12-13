from __future__ import annotations

import html
import json
import uuid
from pathlib import Path

from fastapi import HTTPException

from ..core.config import ensure_dirs
from ..core.db import db, now_iso, one, rows
from . import analysis, incidents, stats

LIMITATIONS = [
    "Flows are analysed individually; cross-flow behaviour (e.g. scan sweeps) is not part of the model features.",
    "Isolation Forest flags statistical outliers, not malicious intent: benign rare traffic can be flagged.",
    "Severity levels come from documented heuristic thresholds, not from calibrated risk probabilities.",
    "Reasons are robust-deviation explanations of the model inputs, not causal proofs.",
]


def build(run_id: str | None, title: str) -> dict:
    ov = stats.overview(run_id)
    m = None
    try:
        m = analysis.model_metrics()
    except HTTPException:
        pass
    return {"title": title, "generated_at": now_iso(), "run": ov["run"], "data_origin": ov["data_origin"],
            "totals": ov["totals"], "severity": ov["severity"], "attack_types": ov["attack_types"],
            "top_suspicious_ips": ov["top_ips"], "incidents": incidents.summary(),
            "model": ({"trained_at": m["trained_at"], "isolation_forest": m["isolation_forest"],
                       "random_forest_macro_f1": (m["random_forest"] or {}).get("macro_f1"), "note": m["note"]} if m else None),
            "method": "Isolation Forest anomaly detection on 12 engineered flow features; optional Random Forest attack-pattern classifier when labels exist.",
            "limitations": LIMITATIONS}


def _html(rep: dict) -> str:
    e = html.escape
    t = rep["totals"]
    syn = "synthetic" in rep["data_origin"]
    banner = ('<p class="warn">SYNTHETIC DEMONSTRATION DATA &mdash; figures below describe generated data, not a real network.</p>' if syn else "")
    ips = "".join(f"<tr><td>{e(i['ip'])}</td><td>{e(str(i['city'] or '-'))}</td><td>{i['anomalies']}</td><td>{e(i['max_severity'])}</td><td>{e(', '.join(i['attack_types']) or '-')}</td></tr>" for i in rep["top_suspicious_ips"])
    at = "".join(f"<tr><td>{e(a['name'])}</td><td>{a['count']}</td></tr>" for a in rep["attack_types"])
    mdl = ""
    if rep["model"] and rep["model"]["isolation_forest"]:
        f = rep["model"]["isolation_forest"]
        mdl = (f"<h2>Model evaluation (held-out split)</h2><p>Precision {f['precision']:.3f} &middot; Recall {f['recall']:.3f} &middot; "
               f"F1 {f['f1']:.3f} &middot; False-positive rate {f['false_positive_rate']:.3f}</p><p class='muted'>{e(rep['model']['note'])}</p>")
    lim = "".join(f"<li>{e(x)}</li>" for x in rep["limitations"])
    return f"""<!doctype html><html><head><meta charset="utf-8"><title>{e(rep['title'])}</title><style>
body{{font-family:Segoe UI,Arial,sans-serif;max-width:900px;margin:32px auto;color:#101828;padding:0 20px}}
h1{{margin-bottom:4px}}h2{{margin-top:28px;border-bottom:2px solid #22d3ee;padding-bottom:4px}}
table{{border-collapse:collapse;width:100%}}td,th{{border:1px solid #d0d5dd;padding:6px 8px;text-align:left;font-size:14px}}
th{{background:#f2f4f7}}.warn{{background:#fff4e5;border-left:4px solid #f59e0b;padding:10px}}.muted{{color:#667085}}
.kpi{{display:flex;gap:12px;flex-wrap:wrap}}.kpi div{{border:1px solid #d0d5dd;border-radius:8px;padding:10px 16px}}
.kpi b{{display:block;font-size:22px}}</style></head><body>
<h1>{e(rep['title'])}</h1><p class="muted">Generated {e(rep['generated_at'])} &middot; run {e(rep['run']['id'])} &middot; source {e(rep['run']['source_name'])}</p>{banner}
<div class="kpi"><div><b>{t['flows']:,}</b>flows analysed</div><div><b>{t['anomalies']:,}</b>flagged anomalies</div>
<div><b>{t['critical']}</b>critical</div><div><b>{t['high']}</b>high</div><div><b>{t['medium']}</b>medium</div><div><b>{t['low']}</b>low</div></div>
<h2>Attack patterns among flagged flows</h2><table><tr><th>Pattern</th><th>Flows</th></tr>{at}</table>
<h2>Top suspicious source IPs</h2><table><tr><th>IP</th><th>Location</th><th>Anomalies</th><th>Max severity</th><th>Patterns</th></tr>{ips}</table>
<h2>Incidents</h2><p>{', '.join(f'{k}: {v}' for k, v in rep['incidents'].items())}</p>{mdl}
<h2>Method</h2><p>{e(rep['method'])}</p><h2>Limitations</h2><ul>{lim}</ul></body></html>"""


def generate(run_id: str | None, fmt: str, title: str) -> dict:
    rep = build(run_id, title)
    rid = "rpt_" + uuid.uuid4().hex[:10]
    path = ensure_dirs().reports_dir / f"{rid}.{fmt}"
    if fmt == "json":
        path.write_text(json.dumps(rep, indent=2, default=str), encoding="utf-8")
    elif fmt == "html":
        path.write_text(_html(rep), encoding="utf-8")
    else:
        df = stats.load_df(rep["run"]["id"], "flow_id,timestamp,src_ip,dst_ip,protocol,dst_port,anomaly_score,severity,attack_type,reasons_json", "AND is_anomaly=1")
        df["reasons"] = df.pop("reasons_json").map(lambda s: " | ".join(r["text"] for r in json.loads(s or "[]")))
        df.to_csv(path, index=False)
    with db() as c:
        c.execute("INSERT INTO reports VALUES(?,?,?,?,?,?,?)", (rid, now_iso(), rep["run"]["id"], title, fmt, str(path), path.stat().st_size))
    return get(rid)


def get(rid: str) -> dict:
    with db() as c:
        r = one(c, "SELECT * FROM reports WHERE id=?", (rid,))
    if not r:
        raise HTTPException(404, "Report not found.")
    return r


def list_all() -> list[dict]:
    with db() as c:
        out = rows(c, "SELECT id,created_at,run_id,title,format,size_bytes FROM reports ORDER BY created_at DESC, rowid DESC")
    return out


def file_path(rid: str) -> tuple[Path, str]:
    r = get(rid)
    p = Path(r["path"])
    if not p.exists():
        raise HTTPException(404, "Report file is missing on disk.")
    return p, r["format"]
