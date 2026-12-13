import { Grid, Html, OrbitControls } from "@react-three/drei";
import { Canvas, useFrame } from "@react-three/fiber";
import { useMemo, useRef } from "react";
import * as THREE from "three";
import type { TopoEdge, TopoNode, TopoPath } from "../api/types";
import { FORECAST_VIOLET, SEV_COLOR, STATUS_COLOR } from "../lib/format";
import { PulseRing, Starfield, useGlowMaterial } from "./glow";

const ROLE_SCALE = { external: 0.3, gateway: 0.46, server: 0.42, device: 0.2 } as const;

function NodeShape({ role }: { role: TopoNode["role"] }) {
  switch (role) {
    case "server": return <boxGeometry args={[1, 1, 1]} />;
    case "gateway": return <octahedronGeometry args={[0.9, 0]} />;
    case "external": return <icosahedronGeometry args={[0.8, 0]} />;
    default: return <sphereGeometry args={[0.7, 16, 16]} />;
  }
}

interface SceneProps {
  nodes: TopoNode[]; edges: TopoEdge[]; paths: TopoPath[]; selectedId: string | null; hoveredId: string | null;
  activePath: TopoPath | null; onHover: (n: TopoNode | null) => void; onSelect: (n: TopoNode | null) => void;
}

function Graph({ nodes, edges, activePath, selectedId, hoveredId, onHover, onSelect }: SceneProps) {
  const glow = useGlowMaterial();
  const posOf = useMemo(() => new Map(nodes.map((n) => [n.id, new THREE.Vector3(...n.pos)])), [nodes]);
  const pathNodes = useMemo(() => new Set(activePath?.nodes ?? []), [activePath]);
  const pathEdges = useMemo(() => new Set((activePath?.edges ?? []).flatMap(([a, b]) => [`${a}>${b}`, `${b}>${a}`])), [activePath]);

  const lines = useMemo(() => {
    const norm: number[] = [], anom: number[] = [], anomCol: number[] = [], path: number[] = [];
    edges.forEach((e) => {
      const a = posOf.get(e.source), b = posOf.get(e.target);
      if (!a || !b) return;
      const inPath = pathEdges.has(`${e.source}>${e.target}`);
      if (inPath) path.push(...a.toArray(), ...b.toArray());
      else if (e.anomalous) {
        anom.push(...a.toArray(), ...b.toArray());
        const c = new THREE.Color(SEV_COLOR[e.max_severity]);
        if (activePath) c.multiplyScalar(0.25);
        anomCol.push(c.r, c.g, c.b, c.r, c.g, c.b);
      } else norm.push(...a.toArray(), ...b.toArray());
    });
    return { norm: new Float32Array(norm), anom: new Float32Array(anom), anomCol: new Float32Array(anomCol), path: new Float32Array(path) };
  }, [edges, posOf, pathEdges, activePath]);

  const flowEdges = useMemo(() => edges.filter((e) => e.anomalous && posOf.has(e.source) && posOf.has(e.target)).slice(0, 160), [edges, posOf]);
  const partGeo = useMemo(() => {
    const n = flowEdges.length * 2;
    const col = new Float32Array(n * 3), size = new Float32Array(n).fill(0.28);
    flowEdges.forEach((e, i) => {
      const c = new THREE.Color(pathEdges.has(`${e.source}>${e.target}`) ? FORECAST_VIOLET : SEV_COLOR[e.max_severity]).lerp(new THREE.Color("#fff"), 0.2);
      for (let k = 0; k < 2; k++) c.toArray(col, (i * 2 + k) * 3);
    });
    return { pos: new Float32Array(n * 3), col, size, pulse: new Float32Array(n) };
  }, [flowEdges, pathEdges]);
  const partRef = useRef<THREE.BufferAttribute>(null);
  useFrame((s) => {
    const a = partRef.current;
    if (!a) return;
    const arr = a.array as Float32Array, t0 = s.clock.elapsedTime;
    flowEdges.forEach((e, i) => {
      const p = posOf.get(e.source)!, q = posOf.get(e.target)!;
      for (let k = 0; k < 2; k++) {
        const t = (t0 * 0.45 + k * 0.5 + i * 0.137) % 1;
        const j = (i * 2 + k) * 3;
        arr[j] = p.x + (q.x - p.x) * t; arr[j + 1] = p.y + (q.y - p.y) * t; arr[j + 2] = p.z + (q.z - p.z) * t;
      }
    });
    a.needsUpdate = true;
  });

  const mats = useMemo(() => {
    const m: Record<string, THREE.MeshStandardMaterial> = {};
    (["normal", "suspicious", "threat"] as const).forEach((st) => {
      const c = new THREE.Color(STATUS_COLOR[st]);
      m[st] = new THREE.MeshStandardMaterial({ color: c.clone().multiplyScalar(0.35), emissive: c, emissiveIntensity: st === "normal" ? 0.7 : 1.3, metalness: 0.4, roughness: 0.35 });
    });
    m.dim = new THREE.MeshStandardMaterial({ color: "#16213a", emissive: new THREE.Color("#22e5ff"), emissiveIntensity: 0.12, metalness: 0.3, roughness: 0.6 });
    m.path = new THREE.MeshStandardMaterial({ color: "#2a1a5c", emissive: new THREE.Color(FORECAST_VIOLET), emissiveIntensity: 1.6, metalness: 0.4, roughness: 0.3 });
    return m;
  }, []);

  const hovered = nodes.find((n) => n.id === hoveredId);
  return (
    <group>
      {lines.norm.length > 0 && (
        <lineSegments>
          <bufferGeometry><bufferAttribute attach="attributes-position" array={lines.norm} count={lines.norm.length / 3} itemSize={3} /></bufferGeometry>
          <lineBasicMaterial color="#2aa8d8" transparent opacity={activePath ? 0.05 : 0.2} blending={THREE.AdditiveBlending} depthWrite={false} />
        </lineSegments>
      )}
      {lines.anom.length > 0 && (
        <lineSegments>
          <bufferGeometry>
            <bufferAttribute attach="attributes-position" array={lines.anom} count={lines.anom.length / 3} itemSize={3} />
            <bufferAttribute attach="attributes-color" array={lines.anomCol} count={lines.anomCol.length / 3} itemSize={3} />
          </bufferGeometry>
          <lineBasicMaterial vertexColors transparent opacity={0.85} blending={THREE.AdditiveBlending} depthWrite={false} />
        </lineSegments>
      )}
      {lines.path.length > 0 && (
        <lineSegments>
          <bufferGeometry><bufferAttribute attach="attributes-position" array={lines.path} count={lines.path.length / 3} itemSize={3} /></bufferGeometry>
          <lineBasicMaterial color={FORECAST_VIOLET} transparent opacity={1} blending={THREE.AdditiveBlending} depthWrite={false} />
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
      {nodes.map((n, i) => {
        const p = posOf.get(n.id)!;
        const sel = n.id === selectedId;
        const dim = !!activePath && !pathNodes.has(n.id);
        const mat = dim ? mats.dim : pathNodes.has(n.id) ? mats.path : mats[n.status];
        const s = ROLE_SCALE[n.role] * (1 + n.betweenness * 2.4) * (sel ? 1.5 : 1);
        return (
          <group key={n.id} position={p}>
            <mesh material={mat} scale={s}
              onPointerOver={(e) => { e.stopPropagation(); document.body.style.cursor = "pointer"; onHover(n); }}
              onPointerOut={() => { document.body.style.cursor = ""; onHover(null); }}
              onClick={(e) => { e.stopPropagation(); onSelect(sel ? null : n); }}>
              <NodeShape role={n.role} />
            </mesh>
            {(n.under_attack || n.status === "threat" || sel) && !dim && (
              <PulseRing position={new THREE.Vector3()} color={sel ? FORECAST_VIOLET : n.status === "threat" ? STATUS_COLOR.threat : "#fb923c"} size={0.45 + s * 0.45} offset={i * 0.23} speed={0.6} />
            )}
          </group>
        );
      })}
      {hovered && (
        <Html position={posOf.get(hovered.id)!.clone().add(new THREE.Vector3(0, 0.9, 0))} center style={{ pointerEvents: "none" }}>
          <div className="whitespace-nowrap rounded border border-cyan/40 bg-black/70 px-2 py-1 font-mono text-[10px] text-cyan backdrop-blur">
            {hovered.id} · {hovered.role}
          </div>
        </Html>
      )}
    </group>
  );
}

export default function TopologyScene(props: SceneProps) {
  return (
    <Canvas dpr={[1, 1.6]} camera={{ position: [0, 6, 36], fov: 50, near: 0.1, far: 200 }} gl={{ antialias: true, powerPreference: "high-performance" }}
      onPointerMissed={() => props.onSelect(null)}>
      <fog attach="fog" args={["#02040b", 30, 90]} />
      <ambientLight intensity={0.55} />
      <pointLight position={[12, 14, 12]} intensity={420} color="#22e5ff" />
      <pointLight position={[-14, -8, -10]} intensity={300} color="#8b5cf6" />
      <Starfield count={700} radius={80} />
      <Grid position={[0, -15, 0]} args={[80, 80]} cellSize={2} cellThickness={0.6} cellColor="#0e4a66" sectionSize={10} sectionThickness={1} sectionColor="#1b7aa0" fadeDistance={55} fadeStrength={1.6} infiniteGrid />
      <Graph {...props} />
      <OrbitControls enableDamping dampingFactor={0.08} autoRotate={!props.selectedId && !props.hoveredId && !props.activePath} autoRotateSpeed={0.35} minDistance={6} maxDistance={90} />
    </Canvas>
  );
}
