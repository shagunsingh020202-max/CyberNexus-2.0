import { animate, motion } from "framer-motion";
import { Component, useEffect, useRef, useState, type ReactNode } from "react";
import type { Severity } from "../api/types";
import { SEV_COLOR } from "../lib/format";

export function GlassPanel({ children, className = "", title, kicker, right, delay = 0 }: {
  children: ReactNode; className?: string; title?: string; kicker?: string; right?: ReactNode; delay?: number;
}) {
  return (
    <motion.section initial={{ opacity: 0, y: 18, scale: 0.985 }} animate={{ opacity: 1, y: 0, scale: 1 }}
      transition={{ duration: 0.5, delay, ease: [0.2, 0.8, 0.2, 1] }} className={`glass ${className}`}>
      {(title || kicker || right) && (
        <header className="flex items-start justify-between gap-3 px-4 pt-3.5">
          <div>
            {kicker && <div className="kicker">{kicker}</div>}
            {title && <h3 className="mt-0.5 text-[15px] font-semibold tracking-tight text-white">{title}</h3>}
          </div>
          {right}
        </header>
      )}
      <div className="p-4 pt-3">{children}</div>
    </motion.section>
  );
}

export function AnimatedNumber({ value, format = (n: number) => Math.round(n).toLocaleString("en-US"), className = "", duration = 1.3 }: {
  value: number; format?: (n: number) => string; className?: string; duration?: number;
}) {
  const [shown, setShown] = useState(0);
  const prev = useRef(0);
  useEffect(() => {
    const c = animate(prev.current, value, { duration, ease: "easeOut", onUpdate: (v) => setShown(v) });
    prev.current = value;
    return () => c.stop();
  }, [value, duration]);
  return <span className={`num ${className}`}>{format(shown)}</span>;
}

export function SevBadge({ severity }: { severity: Severity | string }) {
  const c = SEV_COLOR[severity as Severity] ?? "#5b6b8c";
  return (
    <span className="inline-flex items-center gap-1.5 rounded-full border px-2 py-0.5 font-mono text-[10px] uppercase tracking-wider"
      style={{ color: c, borderColor: c + "66", background: c + "18" }}>
      <i className="h-1.5 w-1.5 rounded-full" style={{ background: c, boxShadow: `0 0 8px ${c}` }} />{severity}
    </span>
  );
}

export function PageHeader({ kicker, title, sub, right }: { kicker: string; title: string; sub?: string; right?: ReactNode }) {
  return (
    <div className="mb-5 flex flex-wrap items-end justify-between gap-3">
      <div>
        <div className="kicker">{kicker}</div>
        <h1 className="hero-title mt-1 text-3xl md:text-4xl">{title}</h1>
        {sub && <p className="mt-1 max-w-2xl text-sm text-slate-400">{sub}</p>}
      </div>
      {right}
    </div>
  );
}

export function Loader({ label = "Establishing secure uplink" }: { label?: string }) {
  return (
    <div className="flex h-full min-h-[240px] w-full flex-col items-center justify-center gap-5">
      <div className="relative h-20 w-20">
        <div className="spin-slow absolute inset-0 rounded-full border-2 border-transparent border-t-cyan border-r-cyan/40" />
        <div className="spin-rev absolute inset-3 rounded-full border-2 border-transparent border-b-violet border-l-violet/40" />
        <div className="absolute inset-[30px] rounded-full bg-cyan shadow-glow" />
      </div>
      <div className="kicker">{label}<span className="blink">_</span></div>
    </div>
  );
}

export function ErrorBox({ message, onRetry }: { message: string; onRetry?: () => void }) {
  return (
    <div className="glass-flat m-2 flex items-center justify-between gap-4 border-threat/40 p-4 text-sm text-red-200">
      <span><b className="text-threat">Error · </b>{message}</span>
      {onRetry && <button className="btn btn-ghost" onClick={onRetry}>Retry</button>}
    </div>
  );
}

export function Empty({ children }: { children: ReactNode }) {
  return <div className="flex min-h-[120px] items-center justify-center p-6 text-center text-sm text-slate-500">{children}</div>;
}

export function DataOrigin({ origin }: { origin?: string }) {
  if (!origin) return null;
  const synthetic = origin.includes("synthetic");
  return (
    <span className={`inline-flex items-center gap-2 rounded border px-2.5 py-1 font-mono text-[10px] uppercase tracking-[.16em] ${synthetic ? "border-amber/50 bg-amber/10 text-amber" : "border-ok/50 bg-ok/10 text-ok"}`}
      title={synthetic ? "All values come from generated demonstration traffic, not a real network." : "Values come from the uploaded dataset."}>
      <i className="h-1.5 w-1.5 animate-pulse rounded-full bg-current" />{synthetic ? "Synthetic demo data" : "Uploaded data"}
    </span>
  );
}

export function Gauge({ value, label, color = "#22e5ff", size = 96 }: { value: number; label: string; color?: string; size?: number }) {
  const r = size / 2 - 7, c = 2 * Math.PI * r, v = Math.max(0, Math.min(1, value));
  return (
    <div className="flex flex-col items-center">
      <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`}>
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="rgba(120,160,255,.12)" strokeWidth="6" />
        <motion.circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke={color} strokeWidth="6" strokeLinecap="round" strokeDasharray={c}
          initial={{ strokeDashoffset: c }} animate={{ strokeDashoffset: c * (1 - v) }} transition={{ duration: 1.2, ease: "easeOut" }}
          transform={`rotate(-90 ${size / 2} ${size / 2})`} style={{ filter: `drop-shadow(0 0 6px ${color})` }} />
        <text x="50%" y="52%" textAnchor="middle" dominantBaseline="middle" fill="#fff" className="num" fontSize={size * 0.22} fontWeight="600">{(v * 100).toFixed(1)}%</text>
      </svg>
      <div className="kicker mt-1 !text-slate-400">{label}</div>
    </div>
  );
}

export function ChartTip({ active, payload, label }: { active?: boolean; payload?: { name: string; value: number; color?: string }[]; label?: string | number }) {
  if (!active || !payload?.length) return null;
  return (
    <div className="glass-flat border-cyan/30 bg-black/80 px-3 py-2 font-mono text-[11px] backdrop-blur">
      <div className="mb-1 text-slate-400">{label}</div>
      {payload.map((p) => (
        <div key={p.name} className="flex items-center gap-2"><i className="h-2 w-2 rounded-sm" style={{ background: p.color }} /><span className="text-slate-300">{p.name}</span><b className="ml-auto text-white">{typeof p.value === "number" ? p.value.toLocaleString("en-US") : p.value}</b></div>
      ))}
    </div>
  );
}

export function webglAvailable(): boolean {
  try {
    const c = document.createElement("canvas");
    return !!(window.WebGLRenderingContext && (c.getContext("webgl2") || c.getContext("webgl")));
  } catch { return false; }
}

export class SceneBoundary extends Component<{ children: ReactNode; fallback?: ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() { return { failed: true }; }
  render() {
    if (this.state.failed || !webglAvailable()) {
      return this.props.fallback ?? (
        <div className="flex h-full items-center justify-center p-8 text-center">
          <div className="glass-flat max-w-md p-5 text-sm text-slate-300"><div className="kicker mb-2 !text-amber">WebGL unavailable</div>
            The 3D view needs WebGL. Enable hardware acceleration in your browser (or try Chrome/Edge). All data panels still work.</div>
        </div>
      );
    }
    return this.props.children;
  }
}

export function useFullscreen<T extends HTMLElement>() {
  const ref = useRef<T>(null);
  const [on, setOn] = useState(false);
  useEffect(() => {
    const h = () => setOn(document.fullscreenElement === ref.current);
    document.addEventListener("fullscreenchange", h);
    return () => document.removeEventListener("fullscreenchange", h);
  }, []);
  const toggle = () => { if (document.fullscreenElement) void document.exitFullscreen(); else void ref.current?.requestFullscreen?.(); };
  return { ref, on, toggle };
}

export function Icon({ name, className = "h-5 w-5" }: { name: string; className?: string }) {
  const d: Record<string, string> = {
    globe: "M12 3a9 9 0 100 18 9 9 0 000-18zm0 0c2.5 2.4 3.8 5.4 3.8 9s-1.3 6.6-3.8 9m0-18C9.5 5.4 8.2 8.4 8.2 12s1.3 6.6 3.8 9M3.5 9h17M3.5 15h17",
    pulse: "M3 12h4l2.5-6 4 12 2.5-6H21",
    brain: "M9 4a3 3 0 00-3 3 3 3 0 00-2 5 3 3 0 002 5 3 3 0 006 0V4a3 3 0 00-3 0zm6 0a3 3 0 013 3 3 3 0 012 5 3 3 0 01-2 5 3 3 0 01-6 0",
    net: "M12 5a2 2 0 100 .01M5 18a2 2 0 100 .01M19 18a2 2 0 100 .01M12 7v5m0 0l-6 4.5M12 12l6 4.5",
    search: "M11 4a7 7 0 100 14 7 7 0 000-14zm9 16l-4-4",
    shield: "M12 3l8 3v6c0 4.5-3.2 8-8 9-4.8-1-8-4.5-8-9V6l8-3z",
    chart: "M4 20V10m6 10V4m6 16v-7m4 7H3",
    file: "M7 3h7l5 5v13H7V3zm7 0v5h5",
    gauge: "M4 17a8 8 0 1116 0M12 17l4-5",
    cog: "M12 9a3 3 0 100 6 3 3 0 000-6zm7.4 3a7.4 7.4 0 00-.1-1.2l2-1.5-2-3.4-2.3 1a7.600 7.600 0 00-2-1.200L14.600 3h-4l-.4 2.700a7.600 7.600 0 00-2 1.200l-2.300-1-2 3.400 2 1.500a7.400 7.400 0 000 2.400l-2 1.500 2 3.400 2.300-1a7.600 7.600 0 002 1.200l.4 2.700h4l.4-2.700a7.600 7.600 0 002-1.200l2.300 1 2-3.400-2-1.500c.1-.4.1-.8.1-1.200z",
    full: "M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5",
  };
  return <svg viewBox="0 0 24 24" className={className} fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round"><path d={d[name] ?? d.globe} /></svg>;
}
