import type { Severity } from "../api/types";

export const nf = new Intl.NumberFormat("en-US");
export const fmtInt = (n: number | null | undefined) => (n == null ? "—" : nf.format(Math.round(n)));
export function fmtCompact(n: number | null | undefined): string {
  if (n == null || !isFinite(n)) return "—";
  const a = Math.abs(n);
  if (a >= 1e9) return (n / 1e9).toFixed(1) + "G";
  if (a >= 1e6) return (n / 1e6).toFixed(1) + "M";
  if (a >= 1e3) return (n / 1e3).toFixed(1) + "k";
  return a >= 100 ? n.toFixed(0) : n.toFixed(a >= 10 ? 1 : 2).replace(/\.?0+$/, "");
}
export function fmtBytes(n: number | null | undefined): string {
  if (n == null || !isFinite(n)) return "—";
  const u = ["B", "KB", "MB", "GB", "TB"];
  let i = 0, v = n;
  while (v >= 1024 && i < u.length - 1) { v /= 1024; i++; }
  return `${v >= 100 || i === 0 ? v.toFixed(0) : v.toFixed(1)} ${u[i]}`;
}
export const fmtPct = (x: number | null | undefined, d = 1) => (x == null ? "—" : `${(x * 100).toFixed(d)}%`);
export function fmtTime(iso: string | null | undefined, withDate = false): string {
  if (!iso) return "—";
  const d = new Date(iso);
  if (isNaN(d.getTime())) return "—";
  const t = d.toISOString().slice(11, 19);
  return withDate ? `${d.toISOString().slice(0, 10)} ${t}` : t;
}

export const SEV_COLOR: Record<Severity, string> = {
  none: "#5b6b8c", low: "#38bdf8", medium: "#ffb020", high: "#ff7a45", critical: "#ff3b5c",
};
export const SEV_RANK: Record<Severity, number> = { none: 0, low: 1, medium: 2, high: 3, critical: 4 };
export const STATUS_COLOR = { normal: "#22e5ff", suspicious: "#ffb020", threat: "#ff3b5c", targeted: "#fb923c" } as const;
export const FORECAST_VIOLET = "#8b5cf6";

export const ATTACK_LABEL: Record<string, string> = {
  port_scan: "Port scan", syn_flood: "SYN flood", brute_force: "Brute force", data_exfiltration: "Data exfiltration",
  unclassified: "Unclassified", attack: "Attack",
};
export const attackLabel = (s: string | null | undefined) =>
  !s ? "—" : ATTACK_LABEL[s] ?? s.replace(/_/g, " ").replace(/^./, (c) => c.toUpperCase());
