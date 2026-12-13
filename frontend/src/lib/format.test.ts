import { describe, expect, it } from "vitest";
import { attackLabel, fmtBytes, fmtCompact, fmtPct, fmtTime } from "./format";
import { arcPoints, latLonToVec3 } from "./geo";

describe("format", () => {
  it("formats numbers and bytes", () => {
    expect(fmtCompact(1234)).toBe("1.2k");
    expect(fmtCompact(2_500_000)).toBe("2.5M");
    expect(fmtCompact(null)).toBe("—");
    expect(fmtBytes(1536)).toBe("1.5 KB");
    expect(fmtBytes(12)).toBe("12 B");
    expect(fmtPct(0.1234)).toBe("12.3%");
  });
  it("handles times and labels", () => {
    expect(fmtTime("2026-03-01T10:20:30Z")).toBe("10:20:30");
    expect(fmtTime("garbage")).toBe("—");
    expect(attackLabel("syn_flood")).toBe("SYN flood");
    expect(attackLabel("some_new_type")).toBe("Some new type");
    expect(attackLabel(null)).toBe("—");
  });
});

describe("geo", () => {
  it("maps lat/lon onto a sphere of the requested radius", () => {
    expect(latLonToVec3(0, 0, 2).length()).toBeCloseTo(2);
    expect(latLonToVec3(90, 0).y).toBeCloseTo(1);
    expect(latLonToVec3(40, -74, 1.5).length()).toBeCloseTo(1.5);
  });
  it("builds arcs that start/end on the surface and rise in between", () => {
    const a = latLonToVec3(40.7, -74), b = latLonToVec3(51.5, 0);
    const pts = arcPoints(a, b, 32);
    expect(pts).toHaveLength(33);
    expect(pts[0].length()).toBeCloseTo(1, 3);
    expect(pts[32].length()).toBeCloseTo(1, 3);
    expect(pts[16].length()).toBeGreaterThan(1.02);
  });
});
