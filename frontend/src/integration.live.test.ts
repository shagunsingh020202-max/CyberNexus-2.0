/**
 * Frontend <-> backend integration test. Runs the REAL api client against a RUNNING backend.
 * Skipped unless RUN_LIVE=1 (see README):  set RUN_LIVE=1 && set VITE_API_BASE=http://127.0.0.1:8000 && npm test
 */
import { describe, expect, it } from "vitest";
import { api } from "./api/client";

const live = process.env.RUN_LIVE === "1";

describe.skipIf(!live)("live backend contract used by the dashboard", () => {
  it("bootstraps the demo and serves every dashboard payload with the expected shape", async () => {
    const run = await api.bootstrap(false);
    expect(run.n_flows).toBeGreaterThan(100);
    expect(run.summary.data_origin).toContain("synthetic");

    const ov = await api.overview(run.id);
    expect(ov.totals.flows).toBe(run.n_flows);
    expect(ov.top_ips[0]).toHaveProperty("max_severity");

    const g = await api.globe(run.id);
    expect(g.available).toBe(true);
    expect(g.nodes[0]).toMatchObject({ lat: expect.any(Number), lon: expect.any(Number), status: expect.any(String) });
    expect(g.arcs.some((a) => a.kind === "anomalous")).toBe(true);

    const t = await api.topology(run.id, 40);
    expect(t.nodes.length).toBeLessThanOrEqual(40);
    expect(t.nodes[0].pos).toHaveLength(3);

    const d = await api.detections({ run_id: run.id, anomaly_only: true, limit: 3 });
    expect(d.items[0].reasons.length).toBeGreaterThan(0);

    const r = await api.replay(run.id, 0, 5);
    expect(r.items).toHaveLength(5);
    expect((await api.timeline(run.id)).points.length).toBeGreaterThan(0);
    expect((await api.metrics()).isolation_forest?.recall).toBeGreaterThan(0);
  });

  it("surfaces backend validation errors as readable ApiError messages", async () => {
    await expect(api.investigateIp("not-an-ip")).rejects.toMatchObject({ status: 422 });
    await expect(api.incident(999999)).rejects.toMatchObject({ status: 404 });
  });

  it("incident lifecycle works end to end", async () => {
    const inc = await api.createIncident({ title: "Integration test incident", severity: "low" });
    const upd = await api.patchIncident(inc.id, { status: "investigating" });
    expect(upd.status).toBe("investigating");
    const events = (await api.addNote(inc.id, "note")).events ?? [];
    expect(events[events.length - 1]?.kind).toBe("note");
  });
});
