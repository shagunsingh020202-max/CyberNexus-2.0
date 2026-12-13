import { motion } from "framer-motion";
import { useState } from "react";
import { api } from "../api/client";
import type { ReportMeta } from "../api/types";
import { Empty, ErrorBox, GlassPanel, PageHeader } from "../components/ui";
import { useApp } from "../lib/AppContext";
import { fmtBytes, fmtTime } from "../lib/format";
import { useAsync } from "../lib/useAsync";

const FORMATS = [
  { key: "html", title: "HTML report", sub: "Printable summary (use Print → Save as PDF)" },
  { key: "json", title: "JSON", sub: "Machine-readable totals, model metrics, limitations" },
  { key: "csv", title: "CSV export", sub: "All flagged flows with explanations" },
] as const;

export default function Reports() {
  const { runId, run } = useApp();
  const list = useAsync(() => api.reports(), []);
  const [fmt, setFmt] = useState<"html" | "json" | "csv">("html");
  const [title, setTitle] = useState("CYBERNEXUS Threat Analysis Report");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [preview, setPreview] = useState<ReportMeta | null>(null);

  const generate = async () => {
    setBusy(true); setErr(null);
    try { const r = await api.createReport({ run_id: runId, format: fmt, title }); list.reload(); if (r.format === "html") setPreview(r); } catch (e) { setErr((e as Error).message); } finally { setBusy(false); }
  };

  return (
    <div>
      <PageHeader kicker="Reports and export" title="Reporting Studio" sub="Reports are generated server-side from the stored run and always state whether the data is synthetic." />
      {err && <ErrorBox message={err} />}
      <div className="grid gap-4 xl:grid-cols-[380px_1fr]">
        <div className="space-y-4">
          <GlassPanel kicker="Generate" title="New report">
            <div className="mb-3 text-[12px] text-slate-400">Run <b className="num text-white">{runId ?? "—"}</b> · {run?.source_name}</div>
            <input className="input mb-3" value={title} onChange={(e) => setTitle(e.target.value)} maxLength={160} aria-label="Report title" />
            <div className="space-y-2">{FORMATS.map((f) => (
              <button key={f.key} onClick={() => setFmt(f.key)} className={`w-full rounded-lg border p-3 text-left transition ${fmt === f.key ? "border-cyan bg-cyan/10 shadow-glow" : "border-white/10 hover:border-cyan/40"}`}>
                <div className="text-sm font-semibold text-white">{f.title}</div><div className="text-[11px] text-slate-400">{f.sub}</div></button>))}</div>
            <button className="btn mt-4 w-full justify-center" disabled={busy || title.trim().length < 3} onClick={() => void generate()}>{busy ? "Generating…" : "Generate report"}</button>
          </GlassPanel>
          <GlassPanel kicker="Archive" title="Generated reports">
            {list.data?.length ? <div className="space-y-2">{list.data.map((r, i) => (
              <motion.div key={r.id} initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: i * 0.04 }} className="flex items-center justify-between gap-2 rounded-lg border border-white/10 bg-black/20 p-2.5">
                <div className="min-w-0"><div className="truncate text-[13px] text-white">{r.title}</div><div className="font-mono text-[10px] text-slate-500">{r.format.toUpperCase()} · {fmtBytes(r.size_bytes)} · {fmtTime(r.created_at, true)}</div></div>
                <div className="flex shrink-0 gap-1.5">{r.format === "html" && <button className="btn btn-ghost !px-2 !py-1" onClick={() => setPreview(r)}>View</button>}
                  <a className="btn !px-2 !py-1" href={api.reportUrl(r.id)} download>Download</a></div></motion.div>))}</div> : <Empty>No reports yet.</Empty>}
          </GlassPanel>
        </div>
        <GlassPanel kicker="Preview" title={preview?.title ?? "Report preview"} className="min-h-[560px]">
          {preview ? <iframe title="report preview" sandbox="" src={api.reportUrl(preview.id)} className="h-[640px] w-full rounded-lg border border-white/10 bg-white" /> : <Empty>Generate or open an HTML report to preview it here.</Empty>}
        </GlassPanel>
      </div>
    </div>
  );
}
