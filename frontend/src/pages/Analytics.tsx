import { Area, AreaChart, Bar, BarChart, CartesianGrid, Cell, Pie, PieChart, ResponsiveContainer, Tooltip, Treemap, XAxis, YAxis } from "recharts";
import { api } from "../api/client";
import { ChartTip, Empty, ErrorBox, GlassPanel, Loader, PageHeader } from "../components/ui";
import { useApp } from "../lib/AppContext";
import { attackLabel, fmtBytes, fmtCompact, fmtTime, SEV_COLOR } from "../lib/format";
import { useAsync } from "../lib/useAsync";

const PALETTE = ["#22e5ff", "#8b5cf6", "#ff7a45", "#ffb020", "#34d399", "#ff3b5c", "#38bdf8"];

export default function Analytics() {
  const { runId } = useApp();
  const ov = useAsync(() => api.overview(runId), [runId]);
  const tl = useAsync(() => api.timeline(runId), [runId]);
  if (ov.loading && !ov.data) return <Loader label="Aggregating analytics" />;
  if (ov.error || !ov.data) return <ErrorBox message={ov.error ?? "No data"} onRetry={ov.reload} />;
  const o = ov.data;
  const sev = (["critical", "high", "medium", "low"] as const).map((k) => ({ name: k, value: o.severity[k] ?? 0 })).filter((s) => s.value > 0);
  const types = o.attack_types.map((a, i) => ({ name: attackLabel(a.name.replace(/^unclassified \(.*$/, "unclassified")), size: a.count, fill: PALETTE[i % PALETTE.length] }));
  const total = o.totals.anomalies || 1;

  return (
    <div>
      <PageHeader kicker="Attack pattern analytics" title="Pattern Intelligence" sub="Aggregations over the selected analysis run. Pattern names exist only if a classifier was trained on labelled data." />
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-6">
        <GlassPanel className="lg:col-span-4" kicker="Pattern landscape" title="Flagged flows by attack pattern">
          <div className="h-[290px]">{types.length ? <ResponsiveContainer><Treemap data={types} dataKey="size" stroke="#02040b" content={<TreeCell />} isAnimationActive={false} /></ResponsiveContainer> : <Empty>No flagged flows.</Empty>}</div>
        </GlassPanel>
        <GlassPanel className="lg:col-span-2" kicker="Severity" title="Distribution">
          <div className="h-[290px]"><ResponsiveContainer><PieChart>
            <Pie data={sev} dataKey="value" nameKey="name" innerRadius="58%" outerRadius="88%" paddingAngle={3} stroke="none">{sev.map((s) => <Cell key={s.name} fill={SEV_COLOR[s.name]} />)}</Pie>
            <Tooltip content={<ChartTip />} />
            <text x="50%" y="48%" textAnchor="middle" fill="#fff" fontSize="26" fontFamily="JetBrains Mono">{fmtCompact(o.totals.anomalies)}</text>
            <text x="50%" y="58%" textAnchor="middle" fill="#6f88b3" fontSize="10" fontFamily="JetBrains Mono">FLAGGED</text>
          </PieChart></ResponsiveContainer></div>
        </GlassPanel>

        <GlassPanel className="lg:col-span-4" kicker="Detection timeline" title="Severe detections and traffic volume">
          <div className="h-[250px]">{tl.data?.points.length ? <ResponsiveContainer><AreaChart data={tl.data.points.map((p) => ({ ...p, time: fmtTime(p.t) }))}>
            <defs><linearGradient id="a1" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stopColor="#ff3b5c" stopOpacity={0.7} /><stop offset="100%" stopColor="#ff3b5c" stopOpacity={0} /></linearGradient>
              <linearGradient id="a2" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stopColor="#8b5cf6" stopOpacity={0.5} /><stop offset="100%" stopColor="#8b5cf6" stopOpacity={0} /></linearGradient></defs>
            <CartesianGrid vertical={false} /><XAxis dataKey="time" minTickGap={40} tickLine={false} /><YAxis width={34} tickLine={false} axisLine={false} />
            <Tooltip content={<ChartTip />} />
            <Area type="monotone" dataKey="anomalies" name="flagged" stroke="#8b5cf6" fill="url(#a2)" /><Area type="monotone" dataKey="severe" name="high+critical" stroke="#ff3b5c" fill="url(#a1)" />
          </AreaChart></ResponsiveContainer> : <Empty>{tl.data?.note ?? "No timeline."}</Empty>}</div>
        </GlassPanel>
        <GlassPanel className="lg:col-span-2" kicker="Targeted services" title="Flagged flows by destination port">
          <div className="h-[250px]">{o.top_ports.length ? <ResponsiveContainer><BarChart data={o.top_ports.map((p) => ({ port: `:${p.port}`, anomalies: p.anomalies }))} layout="vertical" margin={{ left: 8 }}>
            <XAxis type="number" hide /><YAxis type="category" dataKey="port" width={52} tickLine={false} axisLine={false} /><Tooltip content={<ChartTip />} cursor={{ fill: "rgba(34,229,255,.06)" }} />
            <Bar dataKey="anomalies" fill="#22e5ff" radius={[0, 4, 4, 0]} /></BarChart></ResponsiveContainer> : <Empty>—</Empty>}</div>
        </GlassPanel>

        <GlassPanel className="lg:col-span-3" kicker="Breakdown" title="Pattern table">
          <table className="w-full"><thead><tr><th className="th">Pattern</th><th className="th">Flows</th><th className="th">Share of flagged</th></tr></thead>
            <tbody>{o.attack_types.map((a) => (<tr key={a.name}><td className="td text-white">{attackLabel(a.name)}</td><td className="td num">{a.count.toLocaleString("en-US")}</td>
              <td className="td"><div className="flex items-center gap-2"><div className="h-1.5 w-28 rounded bg-white/5"><div className="h-full rounded bg-gradient-to-r from-cyan to-violet" style={{ width: `${(a.count / total) * 100}%` }} /></div><span className="num text-[11px] text-slate-400">{((a.count / total) * 100).toFixed(1)}%</span></div></td></tr>))}</tbody></table>
        </GlassPanel>
        <GlassPanel className="lg:col-span-3" kicker="Sources" title="Top suspicious IPs">
          <table className="w-full"><thead><tr><th className="th">IP</th><th className="th">Where</th><th className="th">Flagged</th><th className="th">Bytes out</th></tr></thead>
            <tbody>{o.top_ips.map((i) => (<tr key={i.ip}><td className="td num text-white"><a className="hover:text-cyan" href={`/investigate?ip=${i.ip}`}>{i.ip}</a></td><td className="td">{i.city ?? "—"}</td><td className="td num">{i.anomalies}</td><td className="td num">{fmtBytes(i.bytes_out)}</td></tr>))}</tbody></table>
        </GlassPanel>
        <GlassPanel className="lg:col-span-6" kicker="Protocol mix" title="Flows by protocol">
          <div className="flex flex-wrap gap-6">{o.protocols.map((p, i) => <div key={p.name}><div className="kicker !text-slate-500">{p.name}</div><div className="num text-2xl" style={{ color: PALETTE[i % PALETTE.length] }}>{p.count.toLocaleString("en-US")}</div></div>)}</div>
        </GlassPanel>
      </div>
    </div>
  );
}

function TreeCell(p: { x?: number; y?: number; width?: number; height?: number; name?: string; size?: number; fill?: string }) {
  const { x = 0, y = 0, width = 0, height = 0, name, size, fill = "#22e5ff" } = p;
  if (width < 4 || height < 4) return null;
  return (
    <g><rect x={x} y={y} width={width} height={height} rx={6} fill={fill} fillOpacity={0.18} stroke={fill} strokeOpacity={0.7} />
      {width > 90 && height > 40 && <><text x={x + 12} y={y + 24} fill="#fff" fontSize={14} fontWeight={600}>{name}</text><text x={x + 12} y={y + 42} fill={fill} fontSize={12} fontFamily="JetBrains Mono">{size?.toLocaleString("en-US")} flows</text></>}</g>
  );
}
