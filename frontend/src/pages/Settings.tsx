import { useEffect, useState } from "react";
import { api } from "../api/client";
import type { AppSettings } from "../api/types";
import { ErrorBox, GlassPanel, Loader, PageHeader } from "../components/ui";
import { useApp } from "../lib/AppContext";
import { useAsync } from "../lib/useAsync";

export default function Settings() {
  const { run, refresh, initDemo, bootstrapping } = useApp();
  const s = useAsync(() => api.settings(), []);
  const health = useAsync(() => api.health(), []);
  const [draft, setDraft] = useState<AppSettings | null>(null);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => { if (s.data) setDraft(structuredClone(s.data)); }, [s.data]);
  if (s.loading && !draft) return <Loader label="Loading settings" />;
  if (s.error || !draft) return <ErrorBox message={s.error ?? "Settings unavailable"} onRetry={s.reload} />;

  const setRule = (k: keyof AppSettings["rules"], v: number) => setDraft({ ...draft, rules: { ...draft.rules, [k]: v } });
  const save = async () => {
    setBusy(true);
    try { await api.putSettings({ rules: draft.rules, replay_batch: draft.replay_batch, replay_interval_ms: draft.replay_interval_ms }); setMsg({ ok: true, text: "Saved. New thresholds apply to future analyses." }); s.reload(); }
    catch (e) { setMsg({ ok: false, text: (e as Error).message }); } finally { setBusy(false); }
  };
  const reanalyse = async () => {
    if (!run) return;
    setBusy(true);
    try { await api.analyse(run.dataset_id); await refresh(); setMsg({ ok: true, text: "Created a new analysis run with the current thresholds." }); } catch (e) { setMsg({ ok: false, text: (e as Error).message }); } finally { setBusy(false); }
  };
  const R = draft.rules;
  const slider = (label: string, k: keyof AppSettings["rules"], min: number, max: number, step: number, hint: string) => (
    <label className="block"><div className="flex justify-between text-[12px]"><span className="text-slate-200">{label}</span><span className="num text-cyan">{R[k]}</span></div>
      <input type="range" min={min} max={max} step={step} value={R[k]} onChange={(e) => setRule(k, +e.target.value)} className="mt-1 w-full accent-cyan" /><div className="text-[10.5px] text-slate-500">{hint}</div></label>
  );

  return (
    <div>
      <PageHeader kicker="System settings" title="Configuration" sub="Severity thresholds are documented heuristics. Changing them never rewrites old runs; re-analyse to apply." />
      {msg && <div className={`mb-4 rounded-lg border px-3 py-2 text-sm ${msg.ok ? "border-ok/40 bg-ok/10 text-ok" : "border-threat/40 bg-threat/10 text-red-200"}`}>{msg.text}</div>}
      <div className="grid gap-4 lg:grid-cols-2">
        <GlassPanel kicker="Severity rules" title="Anomaly margin thresholds">
          <div className="space-y-4">
            {slider("low → medium at margin", "low_max", 0.005, 0.3, 0.005, "Margin = anomaly score minus the model's decision threshold.")}
            {slider("medium → high at margin", "medium_max", 0.01, 0.4, 0.005, "Must exceed the low threshold.")}
            {slider("high → critical at margin", "high_max", 0.02, 0.6, 0.005, "Must exceed the medium threshold.")}
            {slider("strong-deviation |z|", "strong_z", 2, 20, 0.5, "A feature this far from the training baseline counts as 'strong'.")}
            {slider("strong features to escalate", "escalate_min_strong", 1, 8, 1, "Severity rises one level when this many features are strong.")}
            {slider("reason threshold |z|", "reason_z_min", 1, 8, 0.5, "Minimum deviation for a feature to appear in an explanation.")}
          </div>
          <div className="mt-4 flex flex-wrap gap-2">
            <button className="btn" disabled={busy} onClick={() => void save()}>Save</button>
            <button className="btn btn-ghost" onClick={() => setDraft({ ...draft, rules: { ...draft.defaults } })}>Restore defaults</button>
            <button className="btn btn-violet" disabled={busy || !run} onClick={() => void reanalyse()}>Re-analyse current dataset</button>
          </div>
        </GlassPanel>
        <div className="space-y-4">
          <GlassPanel kicker="Live monitoring" title="Replay pacing">
            <div className="space-y-4">
              <label className="block"><div className="flex justify-between text-[12px]"><span>Flows per refresh</span><span className="num text-cyan">{draft.replay_batch}</span></div>
                <input type="range" min={1} max={60} value={draft.replay_batch} onChange={(e) => setDraft({ ...draft, replay_batch: +e.target.value })} className="w-full accent-cyan" /></label>
              <label className="block"><div className="flex justify-between text-[12px]"><span>Refresh interval (ms)</span><span className="num text-cyan">{draft.replay_interval_ms}</span></div>
                <input type="range" min={500} max={6000} step={250} value={draft.replay_interval_ms} onChange={(e) => setDraft({ ...draft, replay_interval_ms: +e.target.value })} className="w-full accent-cyan" /></label>
            </div>
          </GlassPanel>
          <GlassPanel kicker="System" title="Backend status">
            <pre className="max-h-48 overflow-auto rounded bg-black/40 p-3 font-mono text-[11px] text-slate-300">{health.data ? JSON.stringify(health.data, null, 2) : health.error ?? "…"}</pre>
            <div className="mt-3 flex flex-wrap gap-2"><button className="btn btn-ghost" disabled={bootstrapping} onClick={() => void initDemo(true)}>{bootstrapping ? "Rebuilding…" : "Rebuild demo (retrain + new run)"}</button>
              <a className="btn btn-ghost" href="/api/../docs" target="_blank" rel="noreferrer" onClick={(e) => { e.preventDefault(); window.open("http://127.0.0.1:8000/docs", "_blank"); }}>API docs ↗</a></div>
          </GlassPanel>
        </div>
      </div>
    </div>
  );
}
