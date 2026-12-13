import { useCallback, useEffect, useRef, useState } from "react";

export interface AsyncState<T> { data: T | null; error: string | null; loading: boolean; reload: () => void }

/** Minimal data hook: runs `fn` when deps change, ignores stale responses, optional polling. */
export function useAsync<T>(fn: () => Promise<T>, deps: unknown[], pollMs?: number): AsyncState<T> {
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const tick = useRef(0);
  const fnRef = useRef(fn);
  fnRef.current = fn;
  const [nonce, setNonce] = useState(0);
  const reload = useCallback(() => setNonce((n) => n + 1), []);

  useEffect(() => {
    const id = ++tick.current;
    setLoading(true);
    fnRef.current()
      .then((d) => { if (id === tick.current) { setData(d); setError(null); } })
      .catch((e: Error) => { if (id === tick.current) setError(e.message); })
      .finally(() => { if (id === tick.current) setLoading(false); });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [...deps, nonce]);

  useEffect(() => {
    if (!pollMs) return;
    const h = setInterval(reload, pollMs);
    return () => clearInterval(h);
  }, [pollMs, reload]);
  return { data, error, loading, reload };
}
