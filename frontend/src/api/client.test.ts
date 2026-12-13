import { afterEach, describe, expect, it, vi } from "vitest";
import { ApiError, api, messageFromDetail } from "./client";

afterEach(() => vi.restoreAllMocks());

const ok = (body: unknown) => Promise.resolve(new Response(JSON.stringify(body), { status: 200 }));

describe("api client", () => {
  it("builds query strings and parses JSON", async () => {
    const f = vi.spyOn(globalThis, "fetch").mockImplementation(() => ok({ items: [], total: 0 }));
    await api.detections({ anomaly_only: true, severity: "high,critical", q: "", limit: 25 });
    const url = String(f.mock.calls[0][0]);
    expect(url.endsWith("/api/detections?anomaly_only=true&severity=high%2Ccritical&limit=25")).toBe(true);
  });
  it("turns structured backend errors into readable messages", async () => {
    vi.spyOn(globalThis, "fetch").mockImplementation(() =>
      Promise.resolve(new Response(JSON.stringify({ detail: { message: "Request validation failed.", errors: [{ field: "duration", message: "must be >= 0" }] } }), { status: 422 })));
    await expect(api.overview()).rejects.toMatchObject({ status: 422, message: expect.stringContaining("duration: must be >= 0") });
  });
  it("reports an unreachable backend", async () => {
    vi.spyOn(globalThis, "fetch").mockRejectedValue(new TypeError("fetch failed"));
    const e = await api.health().catch((x) => x);
    expect(e).toBeInstanceOf(ApiError);
    expect(e.status).toBe(0);
    expect(e.message).toMatch(/Cannot reach/);
  });
  it("extracts messages from validation reports", () => {
    expect(messageFromDetail({ message: "Dataset validation failed.", report: { errors: ["Missing required feature columns: duration."] } }, "x"))
      .toBe("Dataset validation failed. — Missing required feature columns: duration.");
    expect(messageFromDetail("plain", "x")).toBe("plain");
    expect(messageFromDetail(undefined, "fallback")).toBe("fallback");
  });
  it("posts JSON bodies", async () => {
    const f = vi.spyOn(globalThis, "fetch").mockImplementation(() => ok({ id: 1 }));
    await api.createIncident({ title: "x y z", severity: "high" });
    const init = f.mock.calls[0][1]!;
    expect(init.method).toBe("POST");
    expect(JSON.parse(init.body as string)).toEqual({ title: "x y z", severity: "high" });
  });
});
