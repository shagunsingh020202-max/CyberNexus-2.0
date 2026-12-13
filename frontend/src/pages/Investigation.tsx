import { useEffect, useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { api } from "../api/client";
import { ChartTip, Empty, ErrorBox, GlassPanel, Loader, PageHeader, SevBadge } from "../components/ui";
import { useApp } from "../lib/AppContext";
import { attackLabel, fmtBytes, fmtCompact, fmtTime } from "../lib/format";
import { useAsync } from "../lib/useAsync";

export default function Investigation() {
  const { runId } = useApp();
  const nav = useNavigate();
  const [params, setParams] = useSearchParams();
  const ip = params.get("ip") ?? "";
  const [input, setInput] = useState(ip);
  const [msg, setMsg] = useState<string | null>(null);
  const top = useAsync(() => api.overview(runId), [runId]);
  const dossier = useAsync(() => (ip ? api.investigateIp(ip, runId) : Promise.resolve(null)), [ip, runId]);
  useEffect(() => setInput(ip), [ip]);
  const d = dossier.data;

  const open = async () => {
    if (!d) return;
    try {
      const inc = await api.createIncident({ title: `Investigate ${d.ip} (${d.attack_types.map((a) => attackLabel(a.name)).join(", ") || "anomalous activity"})`,
        severity: d.max_severity === "none" ? "low" : d.max_severity, run_id: d.run_id, src_ip: d.ip, flow_ids: d.flows.filter((f) => f.is_anomaly).slice(0, 20).map((f) => f.flow_id),
        description: d.behaviour_tags.map((t) => `${t.tag}: ${t.evidence}`).join("\n") } as never);
      nav(`/incidents?open=${inc.id}`);
    } catch (e) { setMsg((e as Error).message); }
  };

  return (
    <div>
      <PageHeader kicker="Threat investigation" title="IP Dossier" sub="Pivot from any address to its flows, peers, behaviour indicators and model explanations." />
      <GlassPanel className="mb-4">
        <form className="flex flex-wrap gap-2" onSubmit={(e) => { e.preventDefault(); if (input.trim()) setParams({ ip: input.trim() }); }}>
          <input className="input max-w-sm font-mono" placeholder="e.g. 198.51.100.42" value={input} onChange={(e) => setInput(e.target.value)} aria-label="IP address" />
          <button className="btn" type="submit">Investigate</button>
          <div className="flex flex-wrap items-center gap-1.5">{top.data?.top_ips.slice(0, 6).map((t) => (
            <button type="button" key={t.ip} onClick={() => setParams({ ip: t.ip })} className="rounded border border-white/10 px-2 py-1 font-mono text-[11px] text-slate-300 hover:border-cyan/50 hover:text-cyan">{t.ip}</button>))}</div>
        </form>
      </GlassPanel>
      {msg && <ErrorBox message={msg} />}
      {!ip ? <GlassPanel><Empty>Enter an IP address, or pick one of the top suspicious sources above.</Empty></GlassPanel>
        : dossier.loading && !d ? <Loader label="Compiling dossier" /> : dossier.error ? <ErrorBox message={dossier.error} onRetry={dossier.reload} /> : d && (
        <div className="grid grid-cols-1 gap-4 xl:grid-cols-3">
          <GlassPanel className="xl:col-span-3">
            <div className="flex flex-wrap items-center justify-between gap-4">
              <div><div className="kicker">{d.role}{d.geo ? ` · ${d.geo.src_city}` : ""}</div><div className="num text-4xl font-semibold text-white">{d.ip}</div>
                <div className="mt-1 font-mono text-[11px] text-slate-500">first seen {fmtTime(d.first_seen, true)} · last seen {fmtTime(d.last_seen, true)}</div></div>
              <div className="grid grid-cols-3 gap-x-8 gap-y-2 md:grid-cols-6">
                <K k="flows out" v={fmtCompact(d.flows_as_source)} /><K k="flows in" v={fmtCompact(d.flows_as_destination)} /><K k="flagged" v={fmtCompact(d.anomalies)} />
                <K k="dst ports" v={fmtCompact(d.distinct_dst_ports)} /><K k="bytes out" v={fmtBytes(d.bytes_out)} /><div><div className="kicker !text-slate-500">max severity</div>{d.max_severity === "none" ? <span className="text-ok">none</span> : <SevBadge severity={d.max_severity} />}</div>
              </div>
              <button className="btn btn-violet" onClick={() => void open()}>Open incident</button>
            </div>
            {d.behaviour_tags.length > 0 && <div className="mt-4 flex flex-wrap gap-2">{d.behaviour_tags.map((t) => (
              <div key={t.tag} className="rounded-lg border border-amber/40 bg-amber/10 px-3 py-1.5"><div className="text-[12px] font-semibold text-amber">{t.tag}</div><div className="text-[11px] text-slate-400">{t.evidence}</div></div>))}
              <div className="self-center text-[10px] text-slate-600">{d.tag_note}</div></div>}
            {d.incidents.length > 0 && <div className="mt-3 text-[12px] text-slate-400">Related incidents: {d.incidents.map((i) => <Link key={i.id} className="mr-2 text-cyan hover:underline" to={`/incidents?open=${i.id}`}>#{i.id} {i.title} ({i.status})</Link>)}</div>}
          </GlassPanel>

          <GlassPanel className="xl:col-span-2" kicker="Activity" title="Flows over time (flagged in red)">
            <div className="h-[210px]">{d.timeline.length ? <ResponsiveContainer><BarChart data={d.timeline.map((p) => ({ ...p, time: fmtTime(p.t), normal: p.flows - p.anomalies, flagged: p.anomalies }))}>
              <CartesianGrid vertical={false} /><XAxis dataKey="time" minTickGap={40} tickLine={false} /><YAxis width={34} tickLine={false} axisLine={false} /><Tooltip content={<ChartTip />} cursor={{ fill: "rgba(34,229,255,.06)" }} />
              <Bar dataKey="normal" stackId="a" fill="#1b8cff" /><Bar dataKey="flagged" stackId="a" fill="#ff3b5c" /></BarChart></ResponsiveContainer> : <Empty>No timestamps.</Empty>}</div>
          </GlassPanel>
          <GlassPanel kicker="Why flagged" title="Most frequent deviating features">
            {d.top_reason_features.length ? d.top_reason_features.map((r) => (
              <div key={r.feature} className="mb-2"><div className="flex justify-between font-mono text-[11px]"><span className="text-white">{r.feature}</span><span className="text-slate-400">{r.count}×</span></div>
                <div className="mt-0.5 h-1.5 rounded bg-white/5"><div className="h-full rounded" style={{ width: `${(r.count / d.top_reason_features[0].count) * 100}%`, background: "linear-gradient(90deg,#22e5ff,#8b5cf6)" }} /></div></div>)) : <Empty>No flagged flows.</Empty>}
            {d.attack_types.length > 0 && <div className="mt-3 flex flex-wrap gap-1.5">{d.attack_types.map((a) => <span key={a.name} className="rounded border border-threat/30 bg-threat/10 px-2 py-0.5 text-[11px] text-red-200">{attackLabel(a.name)} · {a.count}</span>)}</div>}
          </GlassPanel>

          <GlassPanel kicker="Connected hosts" title="Peers" >
            {d.peers.map((p) => <button key={p.ip} onClick={() => setParams({ ip: p.ip })} className="flex w-full items-center justify-between border-b border-white/5 py-1.5 text-left font-mono text-[12px] last:border-0 hover:text-cyan">
              <span>{p.ip}</span><span className={p.anomalies ? "text-threat" : "text-slate-500"}>{p.flows} flows{p.anomalies ? ` · ${p.anomalies} flagged` : ""}</span></button>)}
          </GlassPanel>
          <GlassPanel kicker="Destination ports" title="Top ports contacted">
            {d.top_ports.length ? d.top_ports.map((p) => <div key={p.port} className="flex justify-between border-b border-white/5 py-1 font-mono text-[12px] last:border-0"><span className="text-white">:{p.port}</span><span className="text-slate-400">{p.flows}</span></div>) : <Empty>Source of no flows.</Empty>}
          </GlassPanel>
          <GlassPanel kicker="Evidence" title="Highest-risk flows" className="xl:col-span-1">
            <div className="max-h-[260px] overflow-y-auto">{d.flows.slice(0, 10).map((f) => (
              <Link key={f.flow_id} to={`/detection?flow=${f.flow_id}`} className="block border-b border-white/5 py-1.5 last:border-0 hover:bg-white/5">
                <div className="flex items-center justify-between"><span className="num text-[11px] text-white">{f.src_ip} → {f.dst_ip}:{f.dst_port}</span>{f.is_anomaly ? <SevBadge severity={f.severity} /> : <span className="text-[10px] text-slate-600">normal</span>}</div>
                <div className="line-clamp-1 text-[11px] text-slate-500">{f.reasons[0]?.text ?? "within baseline"}</div></Link>))}</div>
          </GlassPanel>
        </div>)}
    </div>
  );
}
function K({ k, v }: { k: string; v: string }) { return <div><div className="kicker !text-slate-500">{k}</div><div className="num text-xl text-white">{v}</div></div>; }
