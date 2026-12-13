import { AnimatePresence, motion } from "framer-motion";
import { useEffect, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { api } from "../api/client";
import type { Incident, IncidentStatus } from "../api/types";
import { Empty, ErrorBox, GlassPanel, Loader, PageHeader, SevBadge } from "../components/ui";
import { useApp } from "../lib/AppContext";
import { fmtTime, SEV_COLOR } from "../lib/format";
import { useAsync } from "../lib/useAsync";

const COLS: { key: IncidentStatus; label: string; color: string }[] = [
  { key: "open", label: "Open", color: "#ff3b5c" }, { key: "investigating", label: "Investigating", color: "#ffb020" },
  { key: "contained", label: "Contained", color: "#8b5cf6" }, { key: "resolved", label: "Resolved", color: "#34d399" }, { key: "false_positive", label: "False positive", color: "#5b6b8c" },
];

export default function Incidents() {
  const { runId } = useApp();
  const [params, setParams] = useSearchParams();
  const list = useAsync(() => api.incidents(), []);
  const [active, setActive] = useState<Incident | null>(null);
  const [note, setNote] = useState("");
  const [err, setErr] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);
  const [form, setForm] = useState({ title: "", severity: "medium", src_ip: "", description: "" });

  const openId = params.get("open");
  useEffect(() => { if (openId) api.incident(+openId).then(setActive).catch(() => undefined); }, [openId]);

  const act = async (fn: () => Promise<Incident>) => { try { const i = await fn(); setActive(i); list.reload(); setErr(null); } catch (e) { setErr((e as Error).message); } };
  const create = async () => {
    try {
      const i = await api.createIncident({ title: form.title, severity: form.severity as Incident["severity"], run_id: runId ?? null, src_ip: form.src_ip || null, description: form.description } as never);
      setCreating(false); setForm({ title: "", severity: "medium", src_ip: "", description: "" }); list.reload(); setActive(i); setErr(null);
    } catch (e) { setErr((e as Error).message); }
  };

  return (
    <div>
      <PageHeader kicker="Incident management" title="Incident Board" sub="Track investigations from detection to resolution. Every status change is recorded in the incident timeline."
        right={<button className="btn" onClick={() => setCreating((c) => !c)}>{creating ? "Cancel" : "+ New incident"}</button>} />
      {err && <ErrorBox message={err} />}
      <AnimatePresence>{creating && (
        <motion.div initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: "auto" }} exit={{ opacity: 0, height: 0 }} className="mb-4 overflow-hidden">
          <GlassPanel kicker="Manual incident"><div className="grid gap-3 md:grid-cols-4">
            <input className="input md:col-span-2" placeholder="Title (min 3 characters)" value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} />
            <select className="input" value={form.severity} onChange={(e) => setForm({ ...form, severity: e.target.value })}>{["low", "medium", "high", "critical"].map((s) => <option key={s}>{s}</option>)}</select>
            <input className="input font-mono" placeholder="Source IP (optional)" value={form.src_ip} onChange={(e) => setForm({ ...form, src_ip: e.target.value })} />
            <textarea className="input md:col-span-3" rows={2} placeholder="Description" value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} />
            <button className="btn" disabled={form.title.trim().length < 3} onClick={() => void create()}>Create</button></div></GlassPanel>
        </motion.div>)}</AnimatePresence>
      {list.loading && !list.data ? <Loader label="Loading incidents" /> : (
        <div className="grid gap-4 xl:grid-cols-[1fr_380px]">
          <div className="grid grid-flow-col auto-cols-[minmax(210px,1fr)] gap-3 overflow-x-auto pb-2">
            {COLS.map((c) => {
              const cards = (list.data ?? []).filter((i) => i.status === c.key);
              return (
                <div key={c.key} className="glass-flat flex min-h-[320px] flex-col p-2">
                  <div className="mb-2 flex items-center justify-between px-1"><span className="kicker" style={{ color: c.color }}>{c.label}</span><span className="num text-xs text-slate-500">{cards.length}</span></div>
                  <div className="space-y-2">
                    <AnimatePresence>{cards.map((i) => (
                      <motion.button layout key={i.id} initial={{ opacity: 0, scale: 0.95 }} animate={{ opacity: 1, scale: 1 }} exit={{ opacity: 0 }} onClick={() => { setActive(i); setParams({ open: String(i.id) }); }}
                        className={`w-full rounded-lg border bg-black/30 p-2.5 text-left transition hover:border-cyan/50 ${active?.id === i.id ? "border-cyan shadow-glow" : "border-white/10"}`} style={{ borderLeft: `3px solid ${SEV_COLOR[i.severity]}` }}>
                        <div className="flex justify-between"><span className="num text-[10px] text-slate-500">#{i.id}</span><SevBadge severity={i.severity} /></div>
                        <div className="mt-1 text-[13px] font-medium leading-snug text-white">{i.title}</div>
                        <div className="mt-1 truncate font-mono text-[10px] text-slate-500">{i.src_ip ?? "—"} · {i.assignee ?? "unassigned"}</div>
                      </motion.button>))}</AnimatePresence>
                    {!cards.length && <div className="py-6 text-center text-[11px] text-slate-600">empty</div>}
                  </div>
                </div>);
            })}
          </div>
          <GlassPanel kicker={active ? `Incident #${active.id}` : "Details"} title={active?.title}>
            {!active ? <Empty>Select an incident to see its timeline.</Empty> : (
              <div>
                <div className="flex flex-wrap gap-1.5">{COLS.map((c) => (
                  <button key={c.key} disabled={active.status === c.key} onClick={() => void act(() => api.patchIncident(active.id, { status: c.key }))}
                    className="rounded-full border px-2.5 py-1 font-mono text-[10px] uppercase transition disabled:opacity-100" style={{ color: active.status === c.key ? "#000" : c.color, background: active.status === c.key ? c.color : "transparent", borderColor: c.color + "88" }}>{c.label}</button>))}</div>
                <div className="mt-3 grid grid-cols-2 gap-2 font-mono text-[11px] text-slate-400">
                  <div>source<br /><b className="text-white">{active.src_ip ?? "—"}</b></div><div>flows linked<br /><b className="text-white">{active.flow_ids.length}</b></div>
                  <div>created<br /><b className="text-white">{fmtTime(active.created_at, true)}</b></div>
                  <label>assignee<input className="input mt-0.5 !py-1" defaultValue={active.assignee ?? ""} onBlur={(e) => { if (e.target.value && e.target.value !== active.assignee) void act(() => api.patchIncident(active.id, { assignee: e.target.value })); }} /></label></div>
                {active.description && <p className="mt-3 whitespace-pre-line rounded border border-white/5 bg-black/20 p-2 text-[12px] text-slate-300">{active.description}</p>}
                <div className="mt-3 max-h-[220px] space-y-2 overflow-y-auto border-l border-cyan/30 pl-3">
                  {active.events?.map((e, k) => <div key={k}><div className="font-mono text-[10px] text-slate-500">{fmtTime(e.ts, true)} · {e.kind}</div><div className="text-[12px] text-slate-200">{e.text}</div></div>)}</div>
                <form className="mt-3 flex gap-2" onSubmit={(e) => { e.preventDefault(); if (note.trim()) { void act(() => api.addNote(active.id, note.trim())); setNote(""); } }}>
                  <input className="input" placeholder="Add analyst note…" value={note} onChange={(e) => setNote(e.target.value)} /><button className="btn" type="submit">Add</button></form>
              </div>)}
          </GlassPanel>
        </div>)}
    </div>
  );
}
