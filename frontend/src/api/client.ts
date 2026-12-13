import type {
  AppSettings, DatasetInfo, Detection, DetectionPage, Globe, Incident, IncidentStatus, IpDossier, Metrics, ModelStatus,
  Overview, ReportMeta, Replay, Run, Timeline, Topology, ValidationReport,
} from "./types";

const BASE = (import.meta.env.VITE_API_BASE as string | undefined) ?? "";

export class ApiError extends Error {
  constructor(public status: number, message: string, public detail?: unknown) {
    super(message);
  }
}

export function messageFromDetail(detail: unknown, fallback: string): string {
  if (typeof detail === "string") return detail;
  if (detail && typeof detail === "object") {
    const d = detail as { message?: string; errors?: { field: string; message: string }[]; report?: ValidationReport };
    const extra = d.errors?.map((e) => `${e.field}: ${e.message}`).join("; ") ?? d.report?.errors?.join(" ");
    return [d.message, extra].filter(Boolean).join(" — ") || fallback;
  }
  return fallback;
}

export async function request<T>(path: string, init?: RequestInit): Promise<T> {
  let res: Response;
  try {
    res = await fetch(`${BASE}/api${path}`, init);
  } catch {
    throw new ApiError(0, "Cannot reach the CYBERNEXUS backend. Is it running on port 8000?");
  }
  if (!res.ok) {
    let detail: unknown;
    try { detail = (await res.json()).detail; } catch { /* non-JSON error */ }
    throw new ApiError(res.status, messageFromDetail(detail, `Request failed (${res.status})`), detail);
  }
  return (await res.json()) as T;
}

const json = (method: string, body?: unknown): RequestInit => ({
  method, headers: { "Content-Type": "application/json" }, body: body === undefined ? undefined : JSON.stringify(body),
});
const qs = (o: Record<string, string | number | boolean | undefined | null>) => {
  const p = new URLSearchParams();
  Object.entries(o).forEach(([k, v]) => v !== undefined && v !== null && v !== "" && p.set(k, String(v)));
  const s = p.toString();
  return s ? `?${s}` : "";
};

export interface DetectionQuery {
  run_id?: string; anomaly_only?: boolean; severity?: string; attack_type?: string; q?: string; src_ip?: string;
  sort?: string; order?: string; limit?: number; offset?: number; from_ts?: string; to_ts?: string;
}

export const api = {
  health: () => request<{ status: string; model: ModelStatus }>("/health"),
  bootstrap: (force = false) => request<Run>("/demo/bootstrap", json("POST", { force })),
  runs: () => request<Run[]>("/analysis/runs"),
  overview: (run_id?: string) => request<Overview>(`/stats/overview${qs({ run_id })}`),
  timeline: (run_id?: string, from_ts?: string, to_ts?: string) => request<Timeline>(`/stats/timeline${qs({ run_id, from_ts, to_ts })}`),
  detections: (q: DetectionQuery) => request<DetectionPage>(`/detections${qs({ ...q })}`),
  replay: (run_id: string | undefined, cursor: number, limit: number) => request<Replay>(`/stream/replay${qs({ run_id, cursor, limit })}`),
  globe: (run_id?: string) => request<Globe>(`/globe${qs({ run_id })}`),
  topology: (run_id?: string, max_nodes = 120) => request<Topology>(`/topology${qs({ run_id, max_nodes })}`),
  investigateIp: (ip: string, run_id?: string) => request<IpDossier>(`/investigate/ip/${encodeURIComponent(ip)}${qs({ run_id })}`),
  flow: (id: string, run_id?: string) => request<Detection>(`/investigate/flow/${encodeURIComponent(id)}${qs({ run_id })}`),
  incidents: () => request<Incident[]>("/incidents"),
  incident: (id: number) => request<Incident>(`/incidents/${id}`),
  createIncident: (b: Partial<Incident> & { title: string }) => request<Incident>("/incidents", json("POST", b)),
  patchIncident: (id: number, b: { status?: IncidentStatus; severity?: string; assignee?: string }) => request<Incident>(`/incidents/${id}`, json("PATCH", b)),
  addNote: (id: number, text: string) => request<Incident>(`/incidents/${id}/notes`, json("POST", { text })),
  modelStatus: () => request<ModelStatus>("/model/status"),
  metrics: () => request<Metrics>("/model/metrics"),
  train: (b: Record<string, unknown>) => request<{ status: ModelStatus; metrics: Metrics }>("/model/train", json("POST", b)),
  analyse: (dataset_id: string) => request<Run>("/analysis/batch", json("POST", { dataset_id })),
  datasets: () => request<DatasetInfo[]>("/datasets"),
  upload: (file: File) => { const f = new FormData(); f.append("file", file); return request<DatasetInfo>("/datasets/upload", { method: "POST", body: f }); },
  validate: (file: File) => { const f = new FormData(); f.append("file", file); return request<ValidationReport>("/datasets/validate", { method: "POST", body: f }); },
  reports: () => request<ReportMeta[]>("/reports"),
  createReport: (b: { run_id?: string; format: string; title: string }) => request<ReportMeta>("/reports", json("POST", b)),
  reportUrl: (id: string) => `${BASE}/api/reports/${id}/download`,
  settings: () => request<AppSettings>("/settings"),
  putSettings: (b: Record<string, unknown>) => request<AppSettings>("/settings", json("PUT", b)),
};
