import { Html, OrbitControls } from "@react-three/drei";
import { Canvas, useFrame, useThree } from "@react-three/fiber";
import { useEffect, useMemo, useRef } from "react";
import * as THREE from "three";
import type { GlobeArc, GlobeNode } from "../api/types";
import landDots from "../assets/landDots.json";
import { SEV_COLOR, STATUS_COLOR } from "../lib/format";
import { arcPoints, latLonToVec3 } from "../lib/geo";
import { PulseRing, Starfield, useGlowMaterial } from "./glow";

const SEGMENTS = 56;
const earthVertex = /* glsl */ `
varying vec3 vN; varying vec3 vV; varying vec2 vUv;
void main(){ vUv = uv; vN = normalize(normalMatrix * normal); vec4 mv = modelViewMatrix * vec4(position,1.0); vV = -mv.xyz; gl_Position = projectionMatrix * mv; }`;
const earthFragment = /* glsl */ `
uniform float uTime; varying vec3 vN; varying vec3 vV; varying vec2 vUv;
void main(){
  float fres = pow(1.0 - max(dot(normalize(vN), normalize(vV)), 0.0), 2.4);
  vec3 base = mix(vec3(0.008,0.02,0.06), vec3(0.02,0.07,0.17), vUv.y * 0.7 + 0.15);
  float gx = abs(fract(vUv.x * 36.0) - 0.5), gy = abs(fract(vUv.y * 18.0) - 0.5);
  float grid = 1.0 - smoothstep(0.0, 0.022, 0.5 - max(gx, gy) * 1.0);
  float sweep = smoothstep(0.04, 0.0, abs(vUv.y - fract(uTime * 0.07))) * 0.22;
  vec3 col = base + vec3(0.05,0.55,0.75) * grid * 0.11 + vec3(0.1,0.85,1.0) * fres * 0.85 + vec3(0.55,0.36,0.98) * sweep;
  gl_FragColor = vec4(col, 1.0);
}`;
const atmoVertex = /* glsl */ `varying vec3 vN; void main(){ vN = normalize(normalMatrix * normal); gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }`;
const atmoFragment = /* glsl */ `varying vec3 vN; void main(){ float i = pow(max(0.72 - dot(vN, vec3(0.0,0.0,1.0)), 0.0), 3.0); gl_FragColor = vec4(0.1,0.78,1.0,1.0) * i * 1.4; }`;

function Earth() {
  const mat = useMemo(() => new THREE.ShaderMaterial({ uniforms: { uTime: { value: 0 } }, vertexShader: earthVertex, fragmentShader: earthFragment }), []);
  useFrame((s) => { mat.uniforms.uTime.value = s.clock.elapsedTime; });
  const stop = (e: { stopPropagation: () => void }) => e.stopPropagation(); // hide far-side nodes from pointer events
  return (
    <group>
      <mesh material={mat} onPointerOver={stop} onPointerMove={stop} onClick={stop}><sphereGeometry args={[1, 72, 72]} /></mesh>
      <mesh scale={1.14}>
        <sphereGeometry args={[1, 48, 48]} />
        <shaderMaterial vertexShader={atmoVertex} fragmentShader={atmoFragment} side={THREE.BackSide} transparent depthWrite={false} blending={THREE.AdditiveBlending} />
      </mesh>
    </group>
  );
}

function Land() {
  const positions = useMemo(() => {
    const d = landDots as number[];
    const a = new Float32Array((d.length / 2) * 3);
    for (let i = 0; i < d.length / 2; i++) { latLonToVec3(d[i * 2], d[i * 2 + 1], 1.003).toArray(a, i * 3) }
    return a;
  }, []);
  return (
    <points>
      <bufferGeometry><bufferAttribute attach="attributes-position" array={positions} count={positions.length / 3} itemSize={3} /></bufferGeometry>
      <pointsMaterial size={0.0105} color="#27d3f0" transparent opacity={0.62} sizeAttenuation depthWrite={false} blending={THREE.AdditiveBlending} />
    </points>
  );
}

const nodeColor = (n: GlobeNode) => new THREE.Color(STATUS_COLOR[n.status]);
const arcColor = (a: GlobeArc) => new THREE.Color(a.kind === "anomalous" ? SEV_COLOR[a.max_severity] : "#1b8cff");

function Network({ nodes, arcs, selectedId, hoveredId, onHover, onSelect }: {
  nodes: GlobeNode[]; arcs: GlobeArc[]; selectedId: string | null; hoveredId: string | null;
  onHover: (n: GlobeNode | null) => void; onSelect: (n: GlobeNode | null) => void;
}) {
  const glow = useGlowMaterial();
  const byId = useMemo(() => new Map(nodes.map((n) => [n.id, n])), [nodes]);

  const nodeGeo = useMemo(() => {
    const pos = new Float32Array(nodes.length * 3), col = new Float32Array(nodes.length * 3);
    const size = new Float32Array(nodes.length), pulse = new Float32Array(nodes.length);
    nodes.forEach((n, i) => {
      latLonToVec3(n.lat, n.lon, 1.008).toArray(pos, i * 3);
      nodeColor(n).toArray(col, i * 3);
      size[i] = (0.05 + Math.log10(n.flows + 1) * 0.014) * (n.status === "threat" ? 1.35 : 1) * (n.id === selectedId ? 1.5 : 1);
      pulse[i] = n.status === "threat" ? 1 : n.status === "suspicious" || n.status === "targeted" ? 0.6 : 0;
    });
    return { pos, col, size, pulse };
  }, [nodes, selectedId]);

  const arcData = useMemo(() => {
    const lines: number[] = [], colors: number[] = [], curves: Float32Array[] = [];
    const parts: { arc: number; phase: number; speed: number; color: THREE.Color; size: number }[] = [];
    arcs.forEach((a) => {
      const f = byId.get(a.from), t = byId.get(a.to);
      if (!f || !t) return;
      const pts = arcPoints(latLonToVec3(f.lat, f.lon, 1.006), latLonToVec3(t.lat, t.lon, 1.006), SEGMENTS, a.kind === "anomalous" ? 0.24 : 0.14);
      const c = arcColor(a);
      const flat = new Float32Array(pts.length * 3);
      pts.forEach((p, i) => p.toArray(flat, i * 3));
      curves.push(flat);
      const idx = curves.length - 1;
      for (let i = 0; i < pts.length - 1; i++) {
        lines.push(...pts[i].toArray(), ...pts[i + 1].toArray());
        const fade = (k: number) => (0.25 + 0.75 * Math.sin((Math.PI * k) / SEGMENTS)) * (a.kind === "anomalous" ? 1 : 0.55);
        const c1 = c.clone().multiplyScalar(fade(i)), c2 = c.clone().multiplyScalar(fade(i + 1));
        colors.push(c1.r, c1.g, c1.b, c2.r, c2.g, c2.b);
      }
      const n = a.kind === "anomalous" ? Math.min(8, 3 + Math.round(Math.log2(a.flows + 1))) : Math.min(4, 1 + Math.round(Math.log2(a.flows + 1) / 3));
      for (let k = 0; k < n; k++) {
        parts.push({ arc: idx, phase: (k + Math.random() * 0.6) / n, speed: (a.kind === "anomalous" ? 0.32 : 0.16) * (0.8 + Math.random() * 0.4),
          color: a.kind === "anomalous" ? c.clone().lerp(new THREE.Color("#ffffff"), 0.25) : new THREE.Color("#56d4ff"), size: a.kind === "anomalous" ? 0.036 : 0.024 });
      }
    });
    return { lines: new Float32Array(lines), colors: new Float32Array(colors), curves, parts };
  }, [arcs, byId]);

  const partGeo = useMemo(() => {
    const n = arcData.parts.length;
    const col = new Float32Array(n * 3), size = new Float32Array(n);
    arcData.parts.forEach((p, i) => { p.color.toArray(col, i * 3); size[i] = p.size; });
    return { pos: new Float32Array(n * 3), col, size, pulse: new Float32Array(n) };
  }, [arcData]);
  const partRef = useRef<THREE.BufferAttribute>(null);

  useFrame((s) => {
    const a = partRef.current;
    if (!a) return;
    const arr = a.array as Float32Array;
    const t0 = s.clock.elapsedTime;
    arcData.parts.forEach((p, i) => {
      const t = (p.phase + t0 * p.speed) % 1, f = t * SEGMENTS, i0 = Math.floor(f), i1 = Math.min(i0 + 1, SEGMENTS), w = f - i0;
      const c = arcData.curves[p.arc];
      for (let k = 0; k < 3; k++) arr[i * 3 + k] = c[i0 * 3 + k] * (1 - w) + c[i1 * 3 + k] * w;
    });
    a.needsUpdate = true;
  });

  const beams = useMemo(() => {
    const v: number[] = [];
    nodes.filter((n) => n.status === "threat").forEach((n) => v.push(...latLonToVec3(n.lat, n.lon, 1.0).toArray(), ...latLonToVec3(n.lat, n.lon, 1.17).toArray()));
    return new Float32Array(v);
  }, [nodes]);

  const labelled = useMemo(() => new Set([...nodes].filter((n) => n.status === "threat").slice(0, 6).map((n) => n.id)), [nodes]);

  return (
    <group>
      {arcData.lines.length > 0 && (
        <lineSegments>
          <bufferGeometry>
            <bufferAttribute attach="attributes-position" array={arcData.lines} count={arcData.lines.length / 3} itemSize={3} />
            <bufferAttribute attach="attributes-color" array={arcData.colors} count={arcData.colors.length / 3} itemSize={3} />
          </bufferGeometry>
          <lineBasicMaterial vertexColors transparent opacity={0.85} blending={THREE.AdditiveBlending} depthWrite={false} />
        </lineSegments>
      )}
      {partGeo.size.length > 0 && (
        <points material={glow} frustumCulled={false}>
          <bufferGeometry>
            <bufferAttribute ref={partRef} attach="attributes-position" array={partGeo.pos} count={partGeo.size.length} itemSize={3} usage={THREE.DynamicDrawUsage} />
            <bufferAttribute attach="attributes-aColor" array={partGeo.col} count={partGeo.size.length} itemSize={3} />
            <bufferAttribute attach="attributes-aSize" array={partGeo.size} count={partGeo.size.length} itemSize={1} />
            <bufferAttribute attach="attributes-aPulse" array={partGeo.pulse} count={partGeo.size.length} itemSize={1} />
          </bufferGeometry>
        </points>
      )}
      {nodes.length > 0 && (
        <points material={glow} frustumCulled={false}>
          <bufferGeometry>
            <bufferAttribute attach="attributes-position" array={nodeGeo.pos} count={nodes.length} itemSize={3} />
            <bufferAttribute attach="attributes-aColor" array={nodeGeo.col} count={nodes.length} itemSize={3} />
            <bufferAttribute attach="attributes-aSize" array={nodeGeo.size} count={nodes.length} itemSize={1} />
            <bufferAttribute attach="attributes-aPulse" array={nodeGeo.pulse} count={nodes.length} itemSize={1} />
          </bufferGeometry>
        </points>
      )}
      {beams.length > 0 && (
        <lineSegments>
          <bufferGeometry><bufferAttribute attach="attributes-position" array={beams} count={beams.length / 3} itemSize={3} /></bufferGeometry>
          <lineBasicMaterial color="#ff3b5c" transparent opacity={0.7} blending={THREE.AdditiveBlending} depthWrite={false} />
        </lineSegments>
      )}
      {nodes.map((n, i) => {
        const p = latLonToVec3(n.lat, n.lon, 1.008);
        const isSel = n.id === selectedId;
        return (
          <group key={n.id}>
            {(n.status !== "normal" || isSel) && (
              <PulseRing position={p} normal={p} color={isSel ? "#8b5cf6" : STATUS_COLOR[n.status]} size={0.02} offset={i * 0.37} speed={n.status === "threat" ? 0.9 : 0.55} />
            )}
            <mesh position={p} onPointerOver={(e) => { e.stopPropagation(); document.body.style.cursor = "pointer"; onHover(n); }}
              onPointerOut={() => { document.body.style.cursor = ""; onHover(null); }}
              onClick={(e) => { e.stopPropagation(); onSelect(n.id === selectedId ? null : n); }}>
              <sphereGeometry args={[0.04, 12, 12]} />
              <meshBasicMaterial transparent opacity={0} depthWrite={false} />
            </mesh>
            {(labelled.has(n.id) || n.id === hoveredId || isSel) && (
              <Html position={latLonToVec3(n.lat, n.lon, 1.12)} center style={{ pointerEvents: "none" }} zIndexRange={[20, 0]}>
                <div className={`whitespace-nowrap rounded border px-1.5 py-0.5 font-mono text-[10px] backdrop-blur ${n.status === "threat" ? "border-threat/60 bg-black/60 text-threat" : "border-cyan/40 bg-black/60 text-cyan"}`}>
                  {n.name}
                </div>
              </Html>
            )}
          </group>
        );
      })}
    </group>
  );
}

/** Smoothly flies the camera toward a selected node, then hands control back to the user. */
function CameraRig({ target, token }: { target: THREE.Vector3 | null; token: number }) {
  const { camera } = useThree();
  const until = useRef(0);
  useEffect(() => { if (target) until.current = performance.now() + 1400; }, [token, target]);
  useFrame((_, dt) => {
    if (!target || performance.now() > until.current) return;
    camera.position.lerp(target, Math.min(1, dt * 3.2));
  });
  return null;
}

export interface GlobeSceneProps {
  nodes: GlobeNode[]; arcs: GlobeArc[]; selectedId: string | null; hoveredId: string | null;
  onHover: (n: GlobeNode | null) => void; onSelect: (n: GlobeNode | null) => void; focusToken: number;
}

export default function GlobeScene({ nodes, arcs, selectedId, hoveredId, onHover, onSelect, focusToken }: GlobeSceneProps) {
  const sel = nodes.find((n) => n.id === selectedId) ?? null;
  const focus = useMemo(() => (sel ? latLonToVec3(sel.lat, sel.lon, 2.35) : null), [sel]);
  const home = useMemo(() => latLonToVec3(22, 58, 3.5), []);
  return (
    <Canvas dpr={[1, 1.6]} camera={{ position: home.toArray(), fov: 42, near: 0.1, far: 120 }}
      gl={{ antialias: true, powerPreference: "high-performance", alpha: true }} onPointerMissed={() => onSelect(null)}>
      <fog attach="fog" args={["#02040b", 7, 30]} />
      <Starfield />
      <Earth />
      <Land />
      <Network nodes={nodes} arcs={arcs} selectedId={selectedId} hoveredId={hoveredId} onHover={onHover} onSelect={onSelect} />
      <CameraRig target={focus} token={focusToken} />
      <OrbitControls enableDamping dampingFactor={0.08} enablePan panSpeed={0.5} minDistance={1.5} maxDistance={7}
        autoRotate={!selectedId && !hoveredId} autoRotateSpeed={0.45} rotateSpeed={0.6} zoomSpeed={0.7} />
    </Canvas>
  );
}
