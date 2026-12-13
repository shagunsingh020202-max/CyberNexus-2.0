import { AnimatePresence, motion } from "framer-motion";
import { lazy, Suspense, useState } from "react";
import { Link } from "react-router-dom";
import { api } from "../api/client";
import type { TopoNode, TopoPath } from "../api/types";
import { DataOrigin, Empty, ErrorBox, GlassPanel, Loader, SceneBoundary } from "../components/ui";
import { useApp } from "../lib/AppContext";
import { attackLabel, fmtBytes, fmtCompact, FORECAST_VIOLET, STATUS_COLOR } from "../lib/format";
import { useAsync } from "../lib/useAsync";

const Scene = lazy(() => import("../three/TopologyScene"));
const ROLE_ICON: Record<string, string> = { external: "⬡ external host", gateway: "◆ gateway", server: "■ server", device: "● device" };

export default function Topology() {
  const { runId } = useApp();
  const [maxNodes, setMaxNodes] = useState(90);
  const topo = useAsync(() => api.topology(runId, maxNodes), [runId, maxNodes]);
  const [hovered, setHovered] = useState<TopoNode | null>(null);
  const [selected, setSelected] = useState<TopoNode | null>(null);
  const [path, setPath] = useState<TopoPath | null>(null);
  const d = topo.data;
  const sel = selected ? d?.nodes.find((n) => n.id === selected.id) ?? selected : null;

  return (
    <div className="relative h-full w-full overflow-hidden">
      <div className="absolute inset-0">
        <SceneBoundary>
          <Suspense fallback={<Loader label="Building 3D topology" />}>
            {d?.available ? <Scene nodes={d.nodes} edges={d.edges} paths={d.paths} selectedId={sel?.id ?? null} hoveredId={hovered?.id ?? null} activePath={path}
              onHover={setHovered} onSelect={setSelected} />
              : topo.loading ? <Loader label="Computing graph layout" /> : topo.error ? <ErrorBox message={topo.error} onRetry={topo.reload} /> : <Empty>{d?.note ?? "No topology available."}</Empty>}
          </Suspense>
        </SceneBoundary>
      </div>
      <div className="pointer-events-none absolute inset-0 flex justify-between gap-4 p-4 md:p-6">
        <div className="pointer-events-auto flex w-[290px] flex-col gap-3 overflow-y-auto">
          <div><div className="kicker">Network topology intelligence</div><h1 className="hero-title text-3xl">3D Topology</h1><div className="mt-2"><DataOrigin origin={d?.data_origin} /></div></div>
          <GlassPanel kicker="Graph" title="NetworkX analysis">
            {d?.metrics.nodes != null ? (
              <div className="grid grid-cols-2 gap-2 font-mono text-[11px]">
                <Stat k="nodes shown" v={`${d.metrics.nodes}${d.metrics.truncated ? ` / ${d.metrics.total_nodes_in_data}` : ""}`} /><Stat k="edges" v={String(d.metrics.edges)} />
                <Stat k="anomalous edges" v={String(d.metrics.anomalous_edges)} /><Stat k="density" v={String(d.metrics.density)} />
              </div>) : <Empty>—</Empty>}
            <label className="mt-3 block font-mono text-[10px] text-slate-500">max nodes: {maxNodes}
              <input type="range" min={20} max={200} step={10} value={maxNodes} onChange={(e) => setMaxNodes(+e.target.value)} className="mt-1 w-full accent-cyan" /></label>
            {d?.metrics.truncated && <p className="mt-2 text-[11px] text-slate-500">Showing the nodes most involved in anomalies, then by connectivity.</p>}
          </GlassPanel>
          <GlassPanel kicker="Legend">
            <div className="space-y-1 font-mono text-[11px] text-slate-300">
              {Object.values(ROLE_ICON).map((r) => <div key={r}>{r}</div>)}
              <div className="mt-2 flex flex-wrap gap-2">{(["normal", "suspicious", "threat"] as const).map((s) => <span key={s} className="flex items-center gap-1"><i className="h-2 w-2 rounded-full" style={{ background: STATUS_COLOR[s], boxShadow: `0 0 8px ${STATUS_COLOR[s]}` }} />{s}</span>)}
                <span className="flex items-center gap-1"><i className="h-2 w-2 rounded-full" style={{ background: FORECAST_VIOLET }} />selected path</span></div>
              <div className="text-slate-500">pulsing ring = receiving anomalous traffic</div>
            </div>
          </GlassPanel>
        </div>
        <div className="pointer-events-auto flex w-[310px] flex-col gap-3 overflow-y-auto">
          <GlassPanel kicker="Anomaly paths" title="Connected suspicious activity">
            {d?.paths.length ? d.paths.map((p) => (
              <button key={p.id} onClick={() => setPath(path?.id === p.id ? null : p)} className={`mb-2 w-full rounded-lg border p-2 text-left transition ${path?.id === p.id ? "border-violet bg-violet/15 shadow-violet" : "border-white/10 hover:border-cyan/40"}`}>
                <div className="flex justify-between font-mono text-[11px]"><span className="text-white">{p.id}</span><span className="text-slate-400">{p.nodes.length} nodes · {fmtCompact(p.flows)} flows</span></div>
                <div className="mt-1 text-[11px] text-slate-400">{p.attack_types.map(attackLabel).join(", ") || "unclassified"}</div>
              </button>)) : <Empty>No anomalous edges.</Empty>}
            {path && <button className="btn btn-ghost mt-1 w-full" onClick={() => setPath(null)}>Clear highlight</button>}
          </GlassPanel>
          <AnimatePresence>
            {(sel ?? hovered) && (() => { const n = (sel ?? hovered)!; return (
              <motion.div key={n.id} initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }}>
                <GlassPanel kicker={ROLE_ICON[n.role]} title={n.id}>
                  <div className="grid grid-cols-2 gap-2 font-mono text-[11px]">
                    <Stat k="status" v={n.status} c={STATUS_COLOR[n.status]} /><Stat k="peers" v={String(n.peers)} />
                    <Stat k="flows out" v={fmtCompact(n.flows_out)} /><Stat k="flows in" v={fmtCompact(n.flows_in)} />
                    <Stat k="anomalies out" v={fmtCompact(n.anomalies_out)} /><Stat k="anomalies in" v={fmtCompact(n.anomalies_in)} />
                    <Stat k="betweenness" v={n.betweenness.toFixed(3)} /><Stat k="degree c." v={n.degree_centrality.toFixed(3)} />
                  </div>
                  {n.under_attack && <p className="mt-2 text-[11px] text-orange-300">Receives flows flagged as anomalous.</p>}
                  <Link className="btn mt-3" to={`/investigate?ip=${n.id}`}>Open dossier</Link>
                  <EdgeList id={n.id} edges={d?.edges ?? []} />
                </GlassPanel></motion.div>); })()}
          </AnimatePresence>
          {d?.metrics.most_central?.length ? (
            <GlassPanel kicker="Most central nodes">
              {d.metrics.most_central.map((m) => <div key={m.id} className="flex justify-between border-b border-white/5 py-1 font-mono text-[11px] last:border-0"><span className="text-white">{m.id}</span><span className="text-slate-400">{m.betweenness.toFixed(3)}</span></div>)}
            </GlassPanel>) : null}
        </div>
      </div>
    </div>
  );
}

function Stat({ k, v, c }: { k: string; v: string; c?: string }) {
  return <div><div className="text-slate-600">{k}</div><div style={{ color: c ?? "#fff" }}>{v}</div></div>;
}
function EdgeList({ id, edges }: { id: string; edges: { source: string; target: string; flows: number; anomalies: number; bytes: number; attack_type: string | null }[] }) {
  const mine = edges.filter((e) => e.source === id || e.target === id).sort((a, b) => b.anomalies - a.anomalies).slice(0, 5);
  if (!mine.length) return null;
  return (
    <div className="mt-3 border-t border-white/5 pt-2">
      <div className="kicker mb-1 !text-slate-500">Strongest links</div>
      {mine.map((e) => <div key={e.source + e.target} className="flex justify-between py-0.5 font-mono text-[10.5px]">
        <span className="truncate text-slate-300">{e.source === id ? "→ " + e.target : "← " + e.source}</span><span className={e.anomalies ? "text-threat" : "text-slate-500"}>{e.anomalies ? `${e.anomalies} flagged` : fmtBytes(e.bytes)}</span></div>)}
    </div>
  );
}
