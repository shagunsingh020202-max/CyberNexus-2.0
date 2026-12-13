import { AnimatePresence, motion } from "framer-motion";
import { lazy, Suspense, useState } from "react";
import { Link } from "react-router-dom";
import { Area, AreaChart, ResponsiveContainer, Tooltip, XAxis } from "recharts";
import { api } from "../api/client";
import type { GlobeNode } from "../api/types";
import { AnimatedNumber, ChartTip, DataOrigin, Empty, GlassPanel, Loader, SceneBoundary, SevBadge } from "../components/ui";
import { useApp } from "../lib/AppContext";
import { attackLabel, fmtBytes, fmtCompact, fmtTime, SEV_COLOR, STATUS_COLOR } from "../lib/format";
import { useAsync } from "../lib/useAsync";

const GlobeScene = lazy(() => import("../three/Globe"));

export default function Overview() {
  const { runId } = useApp();
  const ov = useAsync(() => api.overview(runId), [runId]);
  const globe = useAsync(() => api.globe(runId), [runId]);
  const tl = useAsync(() => api.timeline(runId), [runId]);
  const latest = useAsync(() => api.detections({ run_id: runId, anomaly_only: true, severity: "critical,high", limit: 6, sort: "score" }), [runId]);
  const [hovered, setHovered] = useState<GlobeNode | null>(null);
  const [selected, setSelected] = useState<GlobeNode | null>(null);
  const [token, setToken] = useState(0);
  const [hud, setHud] = useState(true);
  const t = ov.data?.totals;
  const info = hovered ?? selected;
  const focusCity = (city: string | null) => {
    const n = globe.data?.nodes.find((x) => x.id === city);
    if (n) { setSelected(n); setToken((k) => k + 1); }
  };

  return (
    <div className="relative h-full w-full overflow-hidden">
      <div className="absolute inset-0">
        <SceneBoundary>
          <Suspense fallback={<Loader label="Rendering globe" />}>
            {globe.data?.available ? (
              <GlobeScene nodes={globe.data.nodes} arcs={globe.data.arcs} selectedId={selected?.id ?? null} hoveredId={hovered?.id ?? null}
                onHover={setHovered} onSelect={setSelected} focusToken={token} />
            ) : globe.loading ? <Loader label="Loading geo telemetry" /> : (
              <Empty>{globe.data?.note ?? globe.error ?? "No geolocated data in this run."}</Empty>
            )}
          </Suspense>
        </SceneBoundary>
      </div>
      <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_at_center,transparent_35%,rgba(2,4,11,.85)_100%)]" />

      <div className="pointer-events-none absolute inset-0 flex flex-col p-4 md:p-6">
        <div className="flex items-start justify-between gap-4">
          <motion.div initial={{ opacity: 0, x: -24 }} animate={{ opacity: 1, x: 0 }} transition={{ duration: 0.7 }}>
            <div className="kicker">Global threat picture · {ov.data ? ov.data.run.id : "…"}</div>
            <h1 className="hero-title text-5xl leading-none md:text-7xl">CYBERNEXUS</h1>
            <p className="mt-2 max-w-md text-sm text-slate-400">Explainable AI threat detection — every marker, arc and counter is computed from the analysed run.</p>
            <div className="pointer-events-auto mt-2"><DataOrigin origin={ov.data?.data_origin} /></div>
          </motion.div>
          <button className="btn btn-ghost pointer-events-auto" onClick={() => setHud((h) => !h)}>{hud ? "Cinematic view" : "Show panels"}</button>
        </div>

        <AnimatePresence>
          {hud && (
            <motion.div key="hud" className="mt-4 flex min-h-0 flex-1 items-stretch justify-between gap-4" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0, scale: 0.98 }}>
              <div className="pointer-events-auto hidden w-[270px] flex-col gap-3 md:flex">
                <GlassPanel kicker="Threat counters" title="Live analysis totals" delay={0.1}>
                  {t ? (
                    <div className="grid grid-cols-2 gap-x-3 gap-y-4">
                      <Counter label="Flagged" value={t.anomalies} color="#ff7a45" big />
                      <Counter label="Critical" value={t.critical} color={SEV_COLOR.critical} big />
                      <Counter label="Flows" value={t.flows} />
                      <Counter label="Suspect IPs" value={t.suspicious_ips} />
                      <div className="col-span-2 flex justify-between border-t border-white/5 pt-2 font-mono text-[11px] text-slate-400">
                        <span>Traffic {fmtBytes(t.bytes_total)}</span><span>Anomaly rate {(t.anomaly_rate * 100).toFixed(1)}%</span>
                      </div>
                    </div>
                  ) : <Loader label="Counting" />}
                </GlassPanel>
                <GlassPanel kicker="Severity mix" delay={0.2}>
                  {ov.data && <SeverityBar sev={ov.data.severity} />}
                </GlassPanel>
                <GlassPanel kicker="Detected patterns" delay={0.3} className="min-h-0 flex-1 overflow-y-auto">
                  {ov.data?.attack_types.length ? ov.data.attack_types.map((a) => (
                    <div key={a.name} className="flex items-center justify-between border-b border-white/5 py-1.5 text-[13px] last:border-0">
                      <span>{attackLabel(a.name)}</span><b className="num text-white">{fmtCompact(a.count)}</b>
                    </div>
                  )) : <Empty>No flagged flows.</Empty>}
                </GlassPanel>
              </div>

              <div className="flex flex-1 flex-col justify-end">
                <AnimatePresence>
                  {info && (
                    <motion.div key={info.id} initial={{ opacity: 0, y: 14 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} className="glass pointer-events-auto mx-auto mb-3 w-full max-w-md p-4">
                      <div className="flex items-center justify-between">
                        <div><div className="kicker" style={{ color: STATUS_COLOR[info.status] }}>{info.status}</div><div className="text-lg font-semibold text-white">{info.name}</div></div>
                        {info.max_severity_out !== "none" && <SevBadge severity={info.max_severity_out} />}
                      </div>
                      <div className="mt-2 grid grid-cols-4 gap-2 font-mono text-[11px] text-slate-400">
                        <Mini k="out" v={info.flows_out} /><Mini k="in" v={info.flows_in} /><Mini k="anom out" v={info.anomalies_out} /><Mini k="anom in" v={info.anomalies_in} />
                      </div>
                      {Object.keys(info.attack_types).length > 0 && (
                        <div className="mt-2 flex flex-wrap gap-1.5">{Object.entries(info.attack_types).map(([k, v]) => <span key={k} className="rounded border border-threat/30 bg-threat/10 px-1.5 py-0.5 text-[11px] text-red-200">{attackLabel(k)} · {v}</span>)}</div>
                      )}
                    </motion.div>
                  )}
                </AnimatePresence>
                <GlassPanel kicker="Detection timeline" title="Flows vs flagged anomalies" delay={0.4} className="mx-auto w-full max-w-3xl">
                  {tl.data?.points.length ? (
                    <div className="h-[92px]"><ResponsiveContainer>
                      <AreaChart data={tl.data.points.map((p) => ({ ...p, time: fmtTime(p.t) }))} margin={{ top: 4, right: 4, left: 4, bottom: 0 }}>
                        <defs>
                          <linearGradient id="gf" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stopColor="#22e5ff" stopOpacity={0.5} /><stop offset="100%" stopColor="#22e5ff" stopOpacity={0} /></linearGradient>
                          <linearGradient id="ga" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stopColor="#ff3b5c" stopOpacity={0.7} /><stop offset="100%" stopColor="#ff3b5c" stopOpacity={0} /></linearGradient>
                        </defs>
                        <XAxis dataKey="time" tickLine={false} axisLine={false} minTickGap={50} />
                        <Tooltip content={<ChartTip />} />
                        <Area type="monotone" dataKey="flows" name="flows" stroke="#22e5ff" fill="url(#gf)" strokeWidth={1.5} />
                        <Area type="monotone" dataKey="anomalies" name="flagged" stroke="#ff3b5c" fill="url(#ga)" strokeWidth={1.5} />
                      </AreaChart>
                    </ResponsiveContainer></div>
                  ) : <Empty>{tl.data?.note ?? "No timeline."}</Empty>}
                </GlassPanel>
              </div>

              <div className="pointer-events-auto hidden w-[300px] flex-col gap-3 lg:flex">
                <GlassPanel kicker="Top suspicious sources" delay={0.15} className="min-h-0 flex-1 overflow-y-auto">
                  {ov.data?.top_ips.length ? ov.data.top_ips.slice(0, 6).map((ip) => (
                    <div key={ip.ip} className="group flex items-center justify-between gap-2 border-b border-white/5 py-2 last:border-0">
                      <button className="min-w-0 text-left" onClick={() => focusCity(ip.city)} title="Focus on globe">
                        <div className="num truncate text-[13px] text-white group-hover:text-cyan">{ip.ip}</div>
                        <div className="truncate text-[11px] text-slate-500">{ip.city ?? "unknown"} · {ip.anomalies} flagged · {ip.attack_types.map(attackLabel).join(", ") || "—"}</div>
                      </button>
                      <div className="flex shrink-0 flex-col items-end gap-1"><SevBadge severity={ip.max_severity} />
                        <Link className="font-mono text-[10px] text-cyan/80 hover:text-cyan" to={`/investigate?ip=${ip.ip}`}>investigate →</Link></div>
                    </div>
                  )) : <Empty>No suspicious sources.</Empty>}
                </GlassPanel>
                <GlassPanel kicker="Highest-risk detections" delay={0.25} className="min-h-0 flex-1 overflow-y-auto">
                  {latest.data?.items.length ? latest.data.items.map((d) => (
                    <Link key={d.flow_id} to={`/detection?flow=${d.flow_id}`} className="block border-b border-white/5 py-2 last:border-0 hover:bg-white/5">
                      <div className="flex items-center justify-between"><span className="num text-[12px] text-white">{d.src_ip} → :{d.dst_port}</span><SevBadge severity={d.severity} /></div>
                      <div className="mt-0.5 line-clamp-2 text-[11px] text-slate-400">{d.reasons[0]?.text}</div>
                    </Link>
                  )) : <Empty>No high-severity detections.</Empty>}
                </GlassPanel>
              </div>
            </motion.div>
          )}
        </AnimatePresence>
      </div>
    </div>
  );
}

function Counter({ label, value, color = "#ffffff", big = false }: { label: string; value: number; color?: string; big?: boolean }) {
  return (
    <div><div className="kicker !text-slate-500">{label}</div>
      <AnimatedNumber value={value} className={`${big ? "text-3xl" : "text-xl"} font-semibold`} format={(n) => Math.round(n).toLocaleString("en-US")} />
      <i className="mt-1 block h-0.5 w-8 rounded" style={{ background: color, boxShadow: `0 0 10px ${color}` }} /></div>
  );
}
function Mini({ k, v }: { k: string; v: number }) {
  return <div><div className="text-slate-600">{k}</div><div className="text-white">{fmtCompact(v)}</div></div>;
}
export function SeverityBar({ sev }: { sev: Record<string, number> }) {
  const order = ["critical", "high", "medium", "low"] as const;
  const total = order.reduce((s, k) => s + (sev[k] ?? 0), 0) || 1;
  return (
    <div>
      <div className="flex h-2.5 overflow-hidden rounded-full bg-white/5">
        {order.map((k) => <motion.div key={k} initial={{ width: 0 }} animate={{ width: `${((sev[k] ?? 0) / total) * 100}%` }} transition={{ duration: 1 }} style={{ background: SEV_COLOR[k], boxShadow: `0 0 10px ${SEV_COLOR[k]}88` }} />)}
      </div>
      <div className="mt-2 grid grid-cols-4 gap-1 font-mono text-[10px]">
        {order.map((k) => <div key={k}><div style={{ color: SEV_COLOR[k] }} className="uppercase">{k}</div><div className="text-sm text-white">{fmtCompact(sev[k] ?? 0)}</div></div>)}
      </div>
    </div>
  );
}
