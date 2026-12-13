import { AnimatePresence, motion } from "framer-motion";
import { useEffect, useMemo, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { Area, AreaChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { api } from "../api/client";
import type { ReplayItem } from "../api/types";
import { ChartTip, DataOrigin, Empty, Gauge, GlassPanel, PageHeader, SevBadge } from "../components/ui";
import { useApp } from "../lib/AppContext";
import { attackLabel, fmtCompact, fmtTime, SEV_COLOR } from "../lib/format";
import { useAsync } from "../lib/useAsync";

interface Tick { n: number; flows: number; flagged: number; pps: number }
const hash = (s: string) => { let h = 0; for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) >>> 0; return h; };

export default function Live() {
  const { runId } = useApp();
  const settings = useAsync(() => api.settings(), []);
  const [items, setItems] = useState<ReplayItem[]>([]);
  const [ticks, setTicks] = useState<Tick[]>([]);
  const [running, setRunning] = useState(true);
  const [meta, setMeta] = useState<{ total: number; cursor: number; loops: number; origin: string; source: string }>({ total: 0, cursor: 0, loops: 0, origin: "", source: "" });
  const cursor = useRef(0);
  const tickN = useRef(0);
  const busy = useRef(false);
  const batch = settings.data?.replay_batch ?? 12;
  const interval = settings.data?.replay_interval_ms ?? 2000;

  useEffect(() => { cursor.current = 0; tickN.current = 0; setItems([]); setTicks([]); setMeta((m) => ({ ...m, cursor: 0, loops: 0 })); }, [runId]);
  useEffect(() => {
    if (!running || !runId) return;
    const step = async () => {
      if (busy.current) return;
      busy.current = true;
      try {
        const r = await api.replay(runId, cursor.current, batch);
        const wrapped = r.done;
        cursor.current = wrapped ? 0 : r.next_cursor;
        setItems((prev) => [...r.items.slice().reverse(), ...prev].slice(0, 120));
        const flagged = r.items.filter((i) => i.is_anomaly).length;
        const pps = r.items.length ? r.items.reduce((s, i) => s + i.flow_packets_per_s, 0) / r.items.length : 0;
        setTicks((prev) => [...prev, { n: tickN.current++, flows: r.items.length, flagged, pps }].slice(-40));
        setMeta((m) => ({ total: r.total, cursor: r.next_cursor, loops: m.loops + (wrapped ? 1 : 0), origin: r.data_origin, source: r.source }));
      } catch { /* shown through stale UI; next tick retries */ } finally { busy.current = false; }
    };
    void step();
    const h = setInterval(step, interval);
    return () => clearInterval(h);
  }, [running, runId, batch, interval]);

  const win = items.slice(0, 60);
  const flaggedWin = win.filter((i) => i.is_anomaly).length;
  const severe = win.filter((i) => i.severity === "high" || i.severity === "critical").length;
  const radar = useMemo(() => win.slice(0, 40).map((i) => {
    const a = ((hash(i.src_ip ?? i.flow_id) % 360) * Math.PI) / 180;
    const r = 18 + Math.min(1, Math.max(0, (i.anomaly_score - 0.35) / 0.35)) * 72;
    return { id: i.seq, x: 100 + Math.cos(a) * r, y: 100 + Math.sin(a) * r, c: i.is_anomaly ? SEV_COLOR[i.severity] : "#22e5ff", a: i.is_anomaly };
  }), [win]);

  return (
    <div>
      <PageHeader kicker="Live network monitoring" title="Traffic Stream" sub="Flows are replayed from the stored analysis run so every row has a real model score and explanation."
        right={<div className="flex items-center gap-3"><DataOrigin origin={meta.origin} />
          <button className="btn" onClick={() => setRunning((r) => !r)}>{running ? "❚❚ Pause" : "▶ Resume"}</button></div>} />
      <div className="mb-4 rounded-lg border border-amber/30 bg-amber/5 px-3 py-2 font-mono text-[11px] text-amber">
        REPLAY · {meta.source || "replay of a stored analysis run (not a live network feed)"} · position {fmtCompact(meta.cursor)} / {fmtCompact(meta.total)} · loop {meta.loops + 1}
      </div>
      <div className="grid grid-cols-1 gap-4 xl:grid-cols-3">
        <GlassPanel className="xl:col-span-2" kicker="Throughput" title="Flows and mean packet rate per refresh">
          <div className="h-[250px]">
            {ticks.length ? <ResponsiveContainer><AreaChart data={ticks}>
              <defs><linearGradient id="lg1" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stopColor="#22e5ff" stopOpacity={0.45} /><stop offset="100%" stopColor="#22e5ff" stopOpacity={0} /></linearGradient>
                <linearGradient id="lg2" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stopColor="#ff3b5c" stopOpacity={0.8} /><stop offset="100%" stopColor="#ff3b5c" stopOpacity={0} /></linearGradient></defs>
              <CartesianGrid vertical={false} /><XAxis dataKey="n" hide /><YAxis yAxisId="l" width={36} tickLine={false} axisLine={false} />
              <YAxis yAxisId="r" orientation="right" width={44} tickLine={false} axisLine={false} tickFormatter={(v) => fmtCompact(v as number)} />
              <Tooltip content={<ChartTip />} />
              <Area yAxisId="l" type="monotone" dataKey="flows" name="flows" stroke="#22e5ff" fill="url(#lg1)" isAnimationActive={false} />
              <Area yAxisId="l" type="monotone" dataKey="flagged" name="flagged" stroke="#ff3b5c" fill="url(#lg2)" isAnimationActive={false} />
              <Area yAxisId="r" type="monotone" dataKey="pps" name="mean pkt/s" stroke="#8b5cf6" fill="none" strokeDasharray="4 3" isAnimationActive={false} />
            </AreaChart></ResponsiveContainer> : <Empty>Waiting for the first batch…</Empty>}
          </div>
        </GlassPanel>
        <GlassPanel kicker="Flow radar" title="Recent flows by anomaly score">
          <div className="relative mx-auto aspect-square max-w-[250px]">
            <svg viewBox="0 0 200 200" className="h-full w-full">
              {[30, 60, 90].map((r) => <circle key={r} cx="100" cy="100" r={r} fill="none" stroke="rgba(34,229,255,.18)" />)}
              <line x1="100" y1="10" x2="100" y2="190" stroke="rgba(34,229,255,.12)" /><line x1="10" y1="100" x2="190" y2="100" stroke="rgba(34,229,255,.12)" />
              {radar.map((d) => <circle key={d.id} cx={d.x} cy={d.y} r={d.a ? 3.2 : 1.8} fill={d.c} style={{ filter: `drop-shadow(0 0 4px ${d.c})` }} />)}
            </svg>
            <div className="spin-slow pointer-events-none absolute inset-0 rounded-full" style={{ background: "conic-gradient(from 0deg, rgba(34,229,255,.28), transparent 25%)", animationDuration: "5s" }} />
          </div>
          <div className="mt-3 flex justify-around">
            <Gauge value={win.length ? flaggedWin / win.length : 0} label="Flagged" color="#ffb020" size={82} />
            <Gauge value={win.length ? severe / win.length : 0} label="High+" color="#ff3b5c" size={82} />
          </div>
        </GlassPanel>
      </div>
      <GlassPanel className="mt-4" kicker="Event feed" title="Latest scored flows">
        <div className="max-h-[420px] overflow-y-auto">
          <AnimatePresence initial={false}>
            {items.slice(0, 30).map((i) => (
              <motion.div key={i.seq + ":" + i.flow_id} layout initial={{ opacity: 0, x: -20, height: 0 }} animate={{ opacity: 1, x: 0, height: "auto" }} exit={{ opacity: 0 }} transition={{ duration: 0.3 }}
                className="flex items-center gap-3 border-b border-white/5 py-1.5 text-[12px]" style={{ borderLeft: `3px solid ${i.is_anomaly ? SEV_COLOR[i.severity] : "transparent"}`, paddingLeft: 8 }}>
                <span className="num w-[62px] shrink-0 text-slate-500">{fmtTime(i.timestamp)}</span>
                <Link to={i.src_ip ? `/investigate?ip=${i.src_ip}` : "#"} className="num w-[130px] shrink-0 text-white hover:text-cyan">{i.src_ip ?? "—"}</Link>
                <span className="num w-[80px] shrink-0 text-slate-400">→ :{i.dst_port}</span>
                <span className="w-[54px] shrink-0 text-slate-500">{i.protocol}</span>
                <span className="min-w-0 flex-1 truncate text-slate-400">{i.is_anomaly ? (i.attack_type ? attackLabel(i.attack_type) + " · " : "") + (i.reasons[0]?.text ?? "") : "within learned baseline"}</span>
                {i.is_anomaly ? <SevBadge severity={i.severity} /> : <span className="font-mono text-[10px] text-slate-600">normal</span>}
              </motion.div>
            ))}
          </AnimatePresence>
          {!items.length && <Empty>Waiting for flows…</Empty>}
        </div>
      </GlassPanel>
    </div>
  );
}
