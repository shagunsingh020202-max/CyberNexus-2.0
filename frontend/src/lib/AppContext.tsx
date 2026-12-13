import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { api } from "../api/client";
import type { Run } from "../api/types";

interface Ctx {
  runs: Run[]; run: Run | null; runId: string | undefined; setRunId: (id: string) => void;
  ready: boolean; backendError: string | null; bootstrapping: boolean;
  refresh: () => Promise<void>; initDemo: (force?: boolean) => Promise<void>; bootstrapError: string | null;
}
const C = createContext<Ctx | null>(null);

export function AppProvider({ children }: { children: ReactNode }) {
  const [runs, setRuns] = useState<Run[]>([]);
  const [runId, setRunId] = useState<string | undefined>();
  const [ready, setReady] = useState(false);
  const [backendError, setBackendError] = useState<string | null>(null);
  const [bootstrapping, setBootstrapping] = useState(false);
  const [bootstrapError, setBootstrapError] = useState<string | null>(null);

  const refresh = useCallback(async () => {
    try {
      const r = await api.runs();
      setRuns(r);
      setRunId((cur) => (cur && r.some((x) => x.id === cur) ? cur : r[0]?.id));
      setBackendError(null);
    } catch (e) {
      setBackendError((e as Error).message);
    } finally {
      setReady(true);
    }
  }, []);
  useEffect(() => { void refresh(); }, [refresh]);

  const initDemo = useCallback(async (force = false) => {
    setBootstrapping(true); setBootstrapError(null);
    try { await api.bootstrap(force); await refresh(); } catch (e) { setBootstrapError((e as Error).message); } finally { setBootstrapping(false); }
  }, [refresh]);

  const run = useMemo(() => runs.find((r) => r.id === runId) ?? null, [runs, runId]);
  return <C.Provider value={{ runs, run, runId, setRunId, ready, backendError, bootstrapping, refresh, initDemo, bootstrapError }}>{children}</C.Provider>;
}
export function useApp(): Ctx {
  const v = useContext(C);
  if (!v) throw new Error("useApp outside AppProvider");
  return v;
}
