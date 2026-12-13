import { useState } from "react";
import { Bar, BarChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { api } from "../api/client";
import type { Metrics, ValidationReport } from "../api/types";
import { ChartTip, Empty, ErrorBox, Gauge, GlassPanel, Loader, PageHeader } from "../components/ui";
import { useApp } from "../lib/AppContext";
import { attackLabel, fmtPct } from "../lib/format";
import { useAsync } from "../lib/useAsync";

export default function ModelPerformance() {
  const { refresh } = useApp();
  const status = useAsync(() => api.modelStatus(), []);
  const metrics = useAsync(() => (status.data?.trained ? api.metrics() : Promise.resolve(null)), [status.data?.trained, status.data?.trained_at]);
  const datasets = useAsync(() => api.datasets(), []);
  const [dsId, setDsId] = useState("synthetic-demo");
  const [params, setParams] = useState({ contamination: 0.02, n_estimators: 200, train_on_normal_only: true, train_classifier: true, test_size: 0.3, random_state: 42 });
  const [busy, setBusy] = useState<string | null>(null);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [report, setReport] = useState<ValidationReport | null>(null);

  const run = async (label: string, fn: () => Promise<string>) => {
    setBusy(label); setMsg(null);
    try { setMsg({ ok: true, text: await fn() }); } catch (e) { setMsg({ ok: false, text: (e as Error).message }); } finally { setBusy(null); }
  };
  const onFile = (f: File | undefined, upload: boolean) => f && void run(upload ? "upload" : "validate", async () => {
    setReport(null);
    if (!upload) { const r = await api.validate(f); setReport(r); return r.ok ? `Valid: ${r.n_valid} usable rows, ${r.n_rejected} rejected.` : r.errors.join(" "); }
    const d = await api.upload(f); datasets.reload(); setDsId(d.id); return `Registered ${d.filename} as ${d.id}: ${d.n_valid} valid rows, ${d.n_rejected} rejected.`;
  });
  const m: Metrics | null = metrics.data;
  const iso = m?.isolation_forest;

  return (
    <div>
      <PageHeader kicker="Model performance" title="Model Laboratory" sub="Upload data, train, evaluate and re-analyse. Metrics are computed on a held-out split and describe only the data they were computed from." />
      {msg && <div className={`mb-4 rounded-lg border px-3 py-2 text-sm ${msg.ok ? "border-ok/40 bg-ok/10 text-ok" : "border-threat/40 bg-threat/10 text-red-200"}`}>{msg.text}</div>}
      <div className="grid gap-4 xl:grid-cols-3">
        <GlassPanel kicker="1 · Data" title="Dataset" className="xl:col-span-1">
          <select className="input" value={dsId} onChange={(e) => setDsId(e.target.value)} aria-label="Dataset">
            {datasets.data?.map((d) => <option key={d.id} value={d.id}>{d.filename} · {d.kind} · {d.n_valid} rows</option>)}
          </select>
          <label className="mt-3 block"><span className="kicker !text-slate-500">Check or upload a CSV (9 required feature columns)</span>
            <input type="file" accept=".csv" className="input mt-1" onChange={(e) => { onFile(e.target.files?.[0], false); }} aria-label="Validate CSV" /></label>
          <label className="mt-2 flex items-center gap-2 text-[12px] text-slate-400"><span className="btn btn-ghost cursor-pointer">Upload & register…
            <input type="file" accept=".csv" hidden onChange={(e) => onFile(e.target.files?.[0], true)} /></span></label>
          {report && <div className="mt-3 rounded border border-white/10 bg-black/30 p-2 font-mono text-[11px] text-slate-300">
            <div>rows {report.n_rows} · valid {report.n_valid} · rejected {report.n_rejected}</div>
            {Object.entries(report.rejected_by_reason).map(([k, v]) => <div key={k} className="text-amber">{k}: {v}</div>)}
            {report.missing_required_columns.length > 0 && <div className="text-threat">missing: {report.missing_required_columns.join(", ")}</div>}
            {report.warnings.map((w) => <div key={w} className="text-slate-500">{w}</div>)}</div>}
        </GlassPanel>
        <GlassPanel kicker="2 · Train" title="Training parameters" className="xl:col-span-2">
          <div className="grid gap-4 md:grid-cols-2">
            <label className="block text-[12px]">contamination (expected flagged share): <b className="num text-cyan">{params.contamination}</b>
              <input type="range" min={0.005} max={0.2} step={0.005} value={params.contamination} onChange={(e) => setParams({ ...params, contamination: +e.target.value })} className="w-full accent-cyan" /></label>
            <label className="block text-[12px]">trees: <b className="num text-cyan">{params.n_estimators}</b>
              <input type="range" min={50} max={500} step={10} value={params.n_estimators} onChange={(e) => setParams({ ...params, n_estimators: +e.target.value })} className="w-full accent-cyan" /></label>
            <label className="block text-[12px]">test split: <b className="num text-cyan">{params.test_size}</b>
              <input type="range" min={0.1} max={0.5} step={0.05} value={params.test_size} onChange={(e) => setParams({ ...params, test_size: +e.target.value })} className="w-full accent-cyan" /></label>
            <div className="space-y-1 text-[12px] text-slate-300">
              <label className="flex gap-2"><input type="checkbox" checked={params.train_on_normal_only} onChange={(e) => setParams({ ...params, train_on_normal_only: e.target.checked })} />Fit Isolation Forest on normal flows only (needs labels)</label>
              <label className="flex gap-2"><input type="checkbox" checked={params.train_classifier} onChange={(e) => setParams({ ...params, train_classifier: e.target.checked })} />Train Random Forest attack-pattern classifier (needs labels)</label></div>
          </div>
          <div className="mt-4 flex flex-wrap gap-2">
            <button className="btn" disabled={!!busy} onClick={() => void run("train", async () => { const r = await api.train({ dataset_id: dsId, ...params }); status.reload(); return `Trained on ${r.status.n_train} flows (${r.status.source_name}).`; })}>{busy === "train" ? "Training…" : "Train model"}</button>
            <button className="btn btn-violet" disabled={!!busy || !status.data?.trained} onClick={() => void run("analyse", async () => { const r = await api.analyse(dsId); await refresh(); return `Analysis ${r.id}: ${r.n_flows} flows, ${r.n_anomalies} flagged. Open the dashboard to explore it.`; })}>{busy === "analyse" ? "Analysing…" : "Analyse selected dataset"}</button>
          </div>
        </GlassPanel>
      </div>

      {status.loading || metrics.loading ? <Loader label="Loading metrics" /> : !status.data?.trained ? <GlassPanel className="mt-4"><Empty>No trained model yet. Train one above (the demo dataset works out of the box).</Empty></GlassPanel>
        : metrics.error ? <ErrorBox message={metrics.error} /> : m && (
        <div className="mt-4 grid gap-4 lg:grid-cols-6">
          <div className="rounded-lg border border-amber/30 bg-amber/5 px-3 py-2 font-mono text-[11px] text-amber lg:col-span-6">{m.note} · source: {m.source_name} ({m.data_origin}) · trained {m.trained_at}</div>
          {iso ? (<>
            <GlassPanel className="lg:col-span-4" kicker="Isolation Forest · held-out test" title="Detection quality (anomaly vs normal)">
              <div className="flex flex-wrap justify-around gap-4"><Gauge value={iso.precision} label="Precision" /><Gauge value={iso.recall} label="Recall" color="#8b5cf6" /><Gauge value={iso.f1} label="F1" color="#34d399" />
                <Gauge value={iso.false_positive_rate} label="False-pos. rate" color="#ff3b5c" /><Gauge value={iso.roc_auc ?? 0} label="ROC-AUC" color="#ffb020" /></div>
              <p className="mt-3 text-[11px] text-slate-500">{m.split.iso_trained_on_normal_only ? "Trained on normal flows only." : "Trained on all flows."} Train rows {m.split.iso_training_rows.toLocaleString("en-US")} · test rows {m.split.test_rows.toLocaleString("en-US")} · contamination {m.params.contamination}</p>
            </GlassPanel>
            <GlassPanel className="lg:col-span-2" kicker="Confusion matrix" title="Anomaly vs normal">
              <div className="mx-auto grid max-w-[260px] grid-cols-2 gap-1.5 text-center">
                <Cell t="TN" v={iso.confusion.tn} c="#34d399" /><Cell t="FP" v={iso.confusion.fp} c="#ffb020" /><Cell t="FN" v={iso.confusion.fn} c="#ff7a45" /><Cell t="TP" v={iso.confusion.tp} c="#22e5ff" /></div>
              <div className="mt-2 text-center font-mono text-[10px] text-slate-500">rows: actual normal / attack · cols: predicted normal / anomaly</div>
            </GlassPanel>
            <GlassPanel className="lg:col-span-3" kicker="Per pattern" title="Isolation Forest recall by attack type">
              <div className="h-[220px]"><ResponsiveContainer><BarChart data={Object.entries(iso.per_attack_recall).map(([k, v]) => ({ name: attackLabel(k), recall: +(v.recall * 100).toFixed(1), support: v.support }))} layout="vertical">
                <XAxis type="number" domain={[0, 100]} hide /><YAxis type="category" dataKey="name" width={110} tickLine={false} axisLine={false} /><Tooltip content={<ChartTip />} cursor={{ fill: "rgba(34,229,255,.06)" }} />
                <Bar dataKey="recall" name="recall %" fill="#22e5ff" radius={[0, 4, 4, 0]} /></BarChart></ResponsiveContainer></div>
            </GlassPanel>
          </>) : <GlassPanel className="lg:col-span-6"><Empty>The data had no labels, so no evaluation is possible. Score distribution: {JSON.stringify(m.score_distribution)}</Empty></GlassPanel>}
          {m.random_forest && (<>
            <GlassPanel className="lg:col-span-3" kicker="Random Forest · supervised" title="Attack-pattern classifier">
              <div className="mb-3 flex gap-8"><div><div className="kicker !text-slate-500">accuracy</div><div className="num text-2xl text-white">{fmtPct(m.random_forest.accuracy)}</div></div><div><div className="kicker !text-slate-500">macro F1</div><div className="num text-2xl text-white">{fmtPct(m.random_forest.macro_f1)}</div></div></div>
              <table className="w-full"><thead><tr>{["Class", "Prec.", "Recall", "F1", "n"].map((h) => <th key={h} className="th">{h}</th>)}</tr></thead>
                <tbody>{Object.entries(m.random_forest.per_class).map(([k, v]) => <tr key={k}><td className="td text-white">{attackLabel(k)}</td><td className="td num">{v.precision.toFixed(3)}</td><td className="td num">{v.recall.toFixed(3)}</td><td className="td num">{v.f1.toFixed(3)}</td><td className="td num text-slate-500">{v.support}</td></tr>)}</tbody></table>
              <p className="mt-2 text-[11px] text-slate-500">Near-perfect scores here reflect how cleanly separable the synthetic patterns are — they are not evidence of real-world accuracy.</p>
            </GlassPanel>
            <GlassPanel className="lg:col-span-3" kicker="Interpretability" title="Random Forest feature importance">
              <div className="h-[260px]"><ResponsiveContainer><BarChart data={m.random_forest.feature_importance.slice(0, 8).map((f) => ({ name: f.feature.replace("log_", ""), importance: +f.importance.toFixed(3) }))} layout="vertical">
                <XAxis type="number" hide /><YAxis type="category" dataKey="name" width={104} tickLine={false} axisLine={false} /><Tooltip content={<ChartTip />} cursor={{ fill: "rgba(139,92,246,.08)" }} />
                <Bar dataKey="importance" fill="#8b5cf6" radius={[0, 4, 4, 0]} /></BarChart></ResponsiveContainer></div>
            </GlassPanel>
          </>)}
        </div>)}
    </div>
  );
}
function Cell({ t, v, c }: { t: string; v: number; c: string }) {
  return <div className="rounded-lg border p-3" style={{ borderColor: c + "66", background: c + "14" }}><div className="font-mono text-[10px]" style={{ color: c }}>{t}</div><div className="num text-2xl text-white">{v.toLocaleString("en-US")}</div></div>;
}
