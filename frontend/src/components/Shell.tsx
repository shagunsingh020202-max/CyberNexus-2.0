import { AnimatePresence, motion } from "framer-motion";
import { useEffect, useState } from "react";
import { NavLink, Route, Routes, useLocation } from "react-router-dom";
import { useApp } from "../lib/AppContext";
import { fmtTime } from "../lib/format";
import Analytics from "../pages/Analytics";
import Detection from "../pages/Detection";
import Incidents from "../pages/Incidents";
import Investigation from "../pages/Investigation";
import Live from "../pages/Live";
import ModelPerformance from "../pages/ModelPerformance";
import InitPanel from "../pages/Init";
import Overview from "../pages/Overview";
import Reports from "../pages/Reports";
import Settings from "../pages/Settings";
import Topology from "../pages/Topology";
import { DataOrigin, Icon, Loader, useFullscreen } from "./ui";

export const NAV = [
  { to: "/", label: "Command Center", icon: "globe" }, { to: "/live", label: "Live Monitoring", icon: "pulse" },
  { to: "/detection", label: "AI Threat Detection", icon: "brain" }, { to: "/topology", label: "Network Topology", icon: "net" },
  { to: "/investigate", label: "Investigation", icon: "search" }, { to: "/incidents", label: "Incidents", icon: "shield" },
  { to: "/analytics", label: "Attack Analytics", icon: "chart" }, { to: "/reports", label: "Reports & Export", icon: "file" },
  { to: "/model", label: "Model Performance", icon: "gauge" }, { to: "/settings", label: "System Settings", icon: "cog" },
];

function Clock() {
  const [t, setT] = useState(() => new Date().toISOString());
  useEffect(() => { const h = setInterval(() => setT(new Date().toISOString()), 1000); return () => clearInterval(h); }, []);
  return <span className="num text-xs text-slate-400">{fmtTime(t)} UTC</span>;
}

export default function Shell() {
  const loc = useLocation();
  const { runs, runId, setRunId, run, ready, backendError } = useApp();
  const fs = useFullscreen<HTMLDivElement>();
  const wide = loc.pathname === "/" || loc.pathname === "/topology";
  const needsRun = runs.length === 0 && !["/model", "/settings"].includes(loc.pathname);
  return (
    <div ref={fs.ref} className="relative flex h-full w-full overflow-hidden bg-ink">
      <div className="pointer-events-none absolute inset-0">
        <div className="absolute inset-0 bg-[radial-gradient(ellipse_at_20%_10%,rgba(34,100,255,.16),transparent_55%),radial-gradient(ellipse_at_85%_85%,rgba(139,92,246,.14),transparent_50%)]" />
        <div className="bg-grid absolute inset-0" />
      </div>
      <nav className="group relative z-30 flex w-[64px] shrink-0 flex-col border-r border-white/5 bg-black/40 py-3 backdrop-blur-xl transition-[width] duration-300 hover:w-[216px]">
        <div className="mb-3 flex items-center gap-3 overflow-hidden px-[18px]">
          <div className="relative h-7 w-7 shrink-0"><div className="spin-slow absolute inset-0 rounded-full border-2 border-cyan/80 border-t-transparent" /><div className="absolute inset-[9px] rounded-full bg-violet shadow-violet" /></div>
          <span className="hero-title whitespace-nowrap text-sm font-bold tracking-[.2em] opacity-0 transition-opacity group-hover:opacity-100">CYBERNEXUS</span>
        </div>
        {NAV.map((n) => (
          <NavLink key={n.to} to={n.to} end={n.to === "/"} title={n.label}
            className={({ isActive }) => `relative mx-2 my-0.5 flex items-center gap-3 overflow-hidden rounded-lg px-[14px] py-2.5 text-[13px] transition-colors ${isActive ? "bg-cyan/10 text-cyan" : "text-slate-400 hover:bg-white/5 hover:text-white"}`}>
            {({ isActive }) => (<>
              {isActive && <motion.i layoutId="navglow" className="absolute inset-y-1.5 left-0 w-[3px] rounded bg-cyan shadow-glow" />}
              <Icon name={n.icon} className="h-[18px] w-[18px] shrink-0" />
              <span className="whitespace-nowrap opacity-0 transition-opacity group-hover:opacity-100">{n.label}</span>
            </>)}
          </NavLink>
        ))}
        <div className="mt-auto px-3 text-center font-mono text-[9px] tracking-widest text-slate-600">v2.0</div>
      </nav>

      <div className="relative z-10 flex min-w-0 flex-1 flex-col">
        <header className="flex h-12 shrink-0 items-center justify-between gap-3 border-b border-white/5 bg-black/30 px-4 backdrop-blur-xl">
          <div className="flex items-center gap-3">
            <span className="kicker !text-slate-400">Cyber Threat Intelligence</span>
            <DataOrigin origin={run?.summary.data_origin} />
          </div>
          <div className="flex items-center gap-3">
            {runs.length > 0 && (
              <select className="input !w-auto !py-1 font-mono !text-[11px]" value={runId} onChange={(e) => setRunId(e.target.value)} aria-label="Analysis run">
                {runs.map((r) => <option key={r.id} value={r.id}>{r.id} · {r.source_name}</option>)}
              </select>
            )}
            <Clock />
            <button className="btn btn-ghost !px-2 !py-1" onClick={fs.toggle} title="Toggle fullscreen"><Icon name="full" className="h-4 w-4" /></button>
          </div>
        </header>
        <main className={`relative min-h-0 flex-1 ${wide ? "overflow-hidden" : "overflow-y-auto"}`} style={{ perspective: 1400 }}>
          {!ready ? <Loader /> : backendError ? (
            <div className="flex h-full items-center justify-center p-6"><div className="glass max-w-lg p-6">
              <div className="kicker !text-threat">Backend unreachable</div>
              <p className="mt-2 text-sm text-slate-300">{backendError}</p>
              <p className="mt-3 font-mono text-xs text-slate-500">uvicorn backend.app.main:app --port 8000</p>
            </div></div>
          ) : (
            <AnimatePresence mode="wait">
              <motion.div key={loc.pathname} className={wide ? "h-full" : "min-h-full p-5 md:p-6"}
                initial={{ opacity: 0, scale: 0.97, rotateX: 2.5, filter: "blur(6px)" }} animate={{ opacity: 1, scale: 1, rotateX: 0, filter: "blur(0px)" }}
                exit={{ opacity: 0, scale: 1.02, filter: "blur(6px)" }} transition={{ duration: 0.32, ease: [0.2, 0.8, 0.2, 1] }}>
                {needsRun ? <InitPanel /> : <Routes location={loc}>
                  <Route path="/" element={<Overview />} /><Route path="/live" element={<Live />} />
                  <Route path="/detection" element={<Detection />} /><Route path="/topology" element={<Topology />} />
                  <Route path="/investigate" element={<Investigation />} /><Route path="/incidents" element={<Incidents />} />
                  <Route path="/analytics" element={<Analytics />} /><Route path="/reports" element={<Reports />} />
                  <Route path="/model" element={<ModelPerformance />} /><Route path="/settings" element={<Settings />} />
                  <Route path="*" element={<Overview />} />
                </Routes>}
              </motion.div>
            </AnimatePresence>
          )}
        </main>
      </div>
    </div>
  );
}
