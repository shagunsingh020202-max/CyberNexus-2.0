import { AnimatePresence, motion } from "framer-motion";
import { useEffect, useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { api } from "../api/client";
import type { Detection as Det, Severity } from "../api/types";
import { Empty, ErrorBox, GlassPanel, Loader, PageHeader, SevBadge } from "../components/ui";
import { useApp } from "../lib/AppContext";
import { attackLabel, fmtBytes, fmtCompact, fmtTime, SEV_COLOR } from "../lib/format";
import { useAsync } from "../lib/useAsync";

const SEVS: Severity[] = ["critical", "high", "medium", "low"];
const PAGE = 20;

export default function Detection() {
  const { runId } = useApp();
  const nav = useNavigate();
  const [params, setParams] = useSearchParams();
  const [q, setQ] = useState("");
  const [sev, setSev] = useState<Severity[]>([]);
  const [attack, setAttack] = useState("");
  const [onlyAnom, setOnlyAnom] = useState(true);
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [sort, setSort] = useState("score");
  const [page, setPage] = useState(0);
  const [selected, setSelected] = useState<Det | null>(null);
  const [msg, setMsg] = useState<string | null>(null);

  const ov = useAsync(() => api.overview(runId), [runId]);
  const list = useAsync(() => api.detections({
    run_id: runId, anomaly_only: onlyAnom, severity: sev.join(","), attack_type: attack, q, sort, order: "desc", limit: PAGE, offset: page * PAGE,
    from_ts: from ? new Date(from).toISOString().slice(0, 19) + "Z" : undefined, to_ts: to ? new Date(to).toISOString().slice(0, 19) + "Z" : undefined,
  }), [runId, onlyAnom, sev.join(","), attack, q, sort, page, from, to]);

  const flowParam = params.get("flow");
  useEffect(() => { if (flowParam) api.flow(flowParam, runId).then(setSelected).catch(() => setMsg(`Flow ${flowParam} not found in this run.`)); }, [flowParam, runId]);
  useEffect(() => setPage(0), [onlyAnom, sev.join(","), attack, q, sort, from, to, runId]);

  const toggleSev = (s: Severity) => setSev((cur) => (cur.includes(s) ? cur.filter((x) => x !== s) : [...cur, s]));
  const createIncident = async (d: Det) => {
    try {
      const inc = await api.createIncident({ title: `${d.attack_type ? attackLabel(d.attack_type) : "Anomalous flow"} from ${d.src_ip ?? "unknown source"}`, severity: d.severity === "none" ? "low" : d.severity,
        run_id: runId, src_ip: d.src_ip, dst_ip: d.dst_ip, flow_ids: [d.flow_id], description: d.reasons.map((r) => r.text).join("\n") } as never);
      nav(`/incidents?open=${inc.id}`);
    } catch (e) { setMsg((e as Error).message); }
  };

  const pages = list.data ? Math.max(1, Math.ceil(list.data.total / PAGE)) : 1;
  return (
    <div>
      <PageHeader kicker="AI threat detection" title="Detection Console" sub="Isolation Forest verdicts with feature-level explanations. Click a row to see why a flow was flagged." />
      <GlassPanel className="mb-4">
        <div className="grid grid-cols-1 gap-3 md:grid-cols-6">
          <input className="input md:col-span-2" placeholder="Search IP or flow id…" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Search" />
          <select className="input" value={attack} onChange={(e) => setAttack(e.target.value)} aria-label="Attack type">
            <option value="">All patterns</option>{ov.data?.attack_types.filter((a) => !a.name.startsWith("unclassified (")).map((a) => <option key={a.name} value={a.name}>{attackLabel(a.name)}</option>)}
          </select>
          <input type="datetime-local" className="input" value={from} onChange={(e) => setFrom(e.target.value)} aria-label="From" />
          <input type="datetime-local" className="input" value={to} onChange={(e) => setTo(e.target.value)} aria-label="To" />
          <select className="input" value={sort} onChange={(e) => setSort(e.target.value)} aria-label="Sort"><option value="score">Sort: anomaly score</option><option value="time">Sort: time</option><option value="port">Sort: port</option></select>
        </div>
        <div className="mt-3 flex flex-wrap items-center gap-2">
          {SEVS.map((s) => (
            <button key={s} onClick={() => toggleSev(s)} className="rounded-full border px-3 py-1 font-mono text-[11px] uppercase tracking-wider transition"
              style={{ color: sev.includes(s) ? "#000" : SEV_COLOR[s], background: sev.includes(s) ? SEV_COLOR[s] : "transparent", borderColor: SEV_COLOR[s] + "88" }}>{s}</button>
          ))}
          <label className="ml-2 flex items-center gap-2 text-[12px] text-slate-400"><input type="checkbox" checked={onlyAnom} onChange={(e) => setOnlyAnom(e.target.checked)} /> flagged only</label>
          <span className="ml-auto font-mono text-[11px] text-slate-500">{list.data ? `${list.data.total.toLocaleString("en-US")} results` : ""}</span>
        </div>
      </GlassPanel>
      {msg && <ErrorBox message={msg} />}
      <div className="grid grid-cols-1 gap-4 xl:grid-cols-[1fr_400px]">
        <GlassPanel className="overflow-hidden !p-0">
          {list.loading && !list.data ? <Loader label="Querying detections" /> : list.error ? <ErrorBox message={list.error} onRetry={list.reload} /> : (
            <div className="overflow-x-auto"><table className="w-full">
              <thead><tr>{["Time", "Source", "Destination", "Pattern", "Score", "Severity"].map((h) => <th key={h} className="th">{h}</th>)}</tr></thead>
              <tbody>
                {list.data?.items.map((d) => (
                  <tr key={d.seq} onClick={() => { setSelected(d); setParams({}); }} className={`cursor-pointer transition hover:bg-cyan/5 ${selected?.flow_id === d.flow_id ? "bg-cyan/10" : ""}`}>
                    <td className="td num text-slate-400">{fmtTime(d.timestamp)}</td>
                    <td className="td num text-white">{d.src_ip ?? "—"}</td>
                    <td className="td num text-slate-300">{d.dst_ip ?? "—"}:{d.dst_port}</td>
                    <td className="td">{d.is_anomaly ? attackLabel(d.attack_type ?? "unclassified") : <span className="text-slate-600">normal</span>}</td>
                    <td className="td num">{d.anomaly_score.toFixed(3)}</td>
                    <td className="td">{d.is_anomaly ? <SevBadge severity={d.severity} /> : <span className="font-mono text-[10px] text-slate-600">—</span>}</td>
                  </tr>
                ))}
              </tbody>
            </table>{list.data && !list.data.items.length && <Empty>No detections match these filters.</Empty>}</div>
          )}
          <div className="flex items-center justify-between border-t border-white/5 px-4 py-2 font-mono text-[11px] text-slate-400">
            <button className="btn btn-ghost !py-1" disabled={page === 0} onClick={() => setPage((p) => p - 1)}>← Prev</button>
            <span>page {page + 1} / {pages}</span>
            <button className="btn btn-ghost !py-1" disabled={page + 1 >= pages} onClick={() => setPage((p) => p + 1)}>Next →</button>
          </div>
        </GlassPanel>

        <AnimatePresence mode="wait">
          {selected ? (
            <motion.div key={selected.flow_id} initial={{ opacity: 0, x: 30 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: 30 }}>
              <Explain d={selected} onIncident={() => void createIncident(selected)} onClose={() => setSelected(null)} />
            </motion.div>
          ) : <GlassPanel kicker="Explanation"><Empty>Select a detection to see the features that drove the verdict.</Empty></GlassPanel>}
        </AnimatePresence>
      </div>
    </div>
  );
}

function Explain({ d, onIncident, onClose }: { d: Det; onIncident: () => void; onClose: () => void }) {
  const max = Math.max(6, ...d.reasons.map((r) => Math.abs(r.z)));
  return (
    <GlassPanel kicker={`Flow ${d.flow_id}`} title={d.is_anomaly ? "Why this flow was flagged" : "Why this flow looks normal"} right={<button className="btn btn-ghost !px-2 !py-1" onClick={onClose}>✕</button>}>
      <div className="flex items-end justify-between">
        <div><div className="kicker !text-slate-500">Anomaly score</div><div className="num text-4xl font-semibold text-white">{d.anomaly_score.toFixed(3)}</div></div>
        <div className="text-right">{d.is_anomaly ? <SevBadge severity={d.severity} /> : <span className="font-mono text-xs text-ok">WITHIN BASELINE</span>}
          {d.attack_type && <div className="mt-1 text-sm text-white">{attackLabel(d.attack_type)} <span className="text-slate-500">({((d.attack_confidence ?? 0) * 100).toFixed(0)}%)</span></div>}</div>
      </div>
      <div className="mt-1 text-[11px] text-slate-500">margin above decision threshold: <span className="num">{d.anomaly_margin.toFixed(4)}</span> · attack pattern comes from the supervised classifier, only when labelled training data exists</div>
      {d.reasons.length > 0 && <div className="mt-4 space-y-3">
        {d.reasons.map((r, i) => (
          <div key={i}><div className="text-[13px] text-slate-200">{r.text}</div>
            <div className="mt-1 flex items-center gap-2"><div className="h-1.5 flex-1 overflow-hidden rounded bg-white/5">
              <motion.div initial={{ width: 0 }} animate={{ width: `${Math.min(100, (Math.abs(r.z) / max) * 100)}%` }} className="h-full rounded" style={{ background: "linear-gradient(90deg,#22e5ff,#8b5cf6)" }} /></div>
              <span className="num w-[70px] text-right text-[10px] text-slate-500">|z|={Math.abs(r.z).toFixed(1)}</span></div></div>
        ))}
      </div>}
      <div className="mt-4 grid grid-cols-3 gap-2 border-t border-white/5 pt-3 font-mono text-[11px]">
        {([["duration", `${d.duration.toFixed(2)} s`], ["fwd pkts", fmtCompact(d.total_fwd_packets)], ["bwd pkts", fmtCompact(d.total_bwd_packets)], ["fwd bytes", fmtBytes(d.fwd_bytes)], ["bwd bytes", fmtBytes(d.bwd_bytes)],
          ["pkt/s", fmtCompact(d.flow_packets_per_s)], ["B/s", fmtCompact(d.flow_bytes_per_s)], ["dst port", String(d.dst_port)], ["SYN flags", fmtCompact(d.syn_flag_count)]] as [string, string][]).map(([k, v]) => (
          <div key={k}><div className="text-slate-600">{k}</div><div className="text-white">{v}</div></div>))}
      </div>
      {d.true_attack_type && <div className="mt-3 rounded border border-amber/30 bg-amber/5 p-2 font-mono text-[10px] text-amber">synthetic ground-truth label: {d.true_attack_type} (available only because this is generated demo data)</div>}
      <div className="mt-4 flex flex-wrap gap-2">
        {d.src_ip && <Link className="btn" to={`/investigate?ip=${d.src_ip}`}>Investigate {d.src_ip}</Link>}
        {d.is_anomaly && <button className="btn btn-violet" onClick={onIncident}>Open incident</button>}
      </div>
    </GlassPanel>
  );
}
