// Build-time helper: samples a Fibonacci sphere and keeps points that fall on land (Natural Earth 110m via world-atlas).
// Output: src/assets/landDots.json  -> flat [lat, lon, lat, lon, ...]. Run once: npm run gen:land
import { readFileSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { geoContains } from "d3-geo";
import { feature } from "topojson-client";

const require = createRequire(import.meta.url);
const topo = JSON.parse(readFileSync(require.resolve("world-atlas/land-110m.json"), "utf8"));
const land = feature(topo, topo.objects.land);
const N = 22000;
const golden = Math.PI * (3 - Math.sqrt(5));
const out = [];
for (let i = 0; i < N; i++) {
  const y = 1 - (i / (N - 1)) * 2;
  const lat = (Math.asin(y) * 180) / Math.PI;
  const lon = ((((i * golden) % (2 * Math.PI)) * 180) / Math.PI + 540) % 360 - 180;
  if (geoContains(land, [lon, lat])) out.push(+lat.toFixed(2), +lon.toFixed(2));
}
writeFileSync(new URL("../src/assets/landDots.json", import.meta.url), JSON.stringify(out));
console.log(`land dots: ${out.length / 2} of ${N}`);
