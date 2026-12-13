import * as THREE from "three";

/** Convert latitude/longitude (degrees) to a point on a sphere (Y-up, lon 0 faces +Z... matches the land dots). */
export function latLonToVec3(lat: number, lon: number, r = 1): THREE.Vector3 {
  const phi = (lat * Math.PI) / 180;
  const theta = (lon * Math.PI) / 180;
  return new THREE.Vector3(r * Math.cos(phi) * Math.sin(theta), r * Math.sin(phi), r * Math.cos(phi) * Math.cos(theta));
}

/** Great-circle arc lifted above the surface; returns `segments + 1` points. */
export function arcPoints(a: THREE.Vector3, b: THREE.Vector3, segments = 48, lift = 0.28): THREE.Vector3[] {
  const na = a.clone().normalize();
  const nb = b.clone().normalize();
  const angle = na.angleTo(nb);
  const pts: THREE.Vector3[] = [];
  const sin = Math.sin(angle) || 1e-6;
  for (let i = 0; i <= segments; i++) {
    const t = i / segments;
    const dir = na.clone().multiplyScalar(Math.sin((1 - t) * angle) / sin).add(nb.clone().multiplyScalar(Math.sin(t * angle) / sin));
    const h = 1 + Math.sin(Math.PI * t) * lift * Math.min(1, angle / 1.2 + 0.25);
    pts.push(dir.normalize().multiplyScalar(h));
  }
  return pts;
}
