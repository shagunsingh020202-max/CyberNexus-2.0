import { useApp } from "../lib/AppContext";
import { GlassPanel } from "../components/ui";

export default function InitPanel() {
  const { initDemo, bootstrapping, bootstrapError } = useApp();
  return (
    <div className="flex h-full items-center justify-center p-6">
      <GlassPanel className="max-w-xl" kicker="First launch" title="Initialise the demonstration environment">
        <p className="text-sm leading-relaxed text-slate-300">
          No analysis exists yet. This will load the bundled <b className="text-amber">synthetic</b> flow dataset, train the Isolation Forest
          (and the optional Random Forest), score every flow and prepare the globe, topology and reports. Nothing here is real network data.
          You can also open <b>Model Performance</b> to upload your own CSV.
        </p>
        {bootstrapError && <p className="mt-3 text-sm text-threat">{bootstrapError}</p>}
        <button className="btn mt-4" disabled={bootstrapping} onClick={() => void initDemo(false)}>
          {bootstrapping ? "Training and analysing… (≈10–30 s)" : "Initialise demo"}
        </button>
      </GlassPanel>
    </div>
  );
}
