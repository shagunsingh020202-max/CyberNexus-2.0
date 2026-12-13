import { useFrame } from "@react-three/fiber";
import { useMemo } from "react";
import * as THREE from "three";

const vertex = /* glsl */ `
attribute vec3 aColor; attribute float aSize; attribute float aPulse;
uniform float uTime; uniform float uScale;
varying vec3 vColor;
void main() {
  vColor = aColor;
  float pulse = 1.0 + aPulse * 0.45 * sin(uTime * 3.0 + position.x * 7.0 + position.y * 5.0);
  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  gl_PointSize = aSize * pulse * uScale / -mv.z;
  gl_Position = projectionMatrix * mv;
}`;
const fragment = /* glsl */ `
varying vec3 vColor;
void main() {
  float d = length(gl_PointCoord - 0.5);
  float core = smoothstep(0.2, 0.0, d);
  float halo = smoothstep(0.5, 0.0, d) * 0.5;
  float a = core + halo;
  if (a < 0.01) discard;
  gl_FragColor = vec4(vColor * (core * 1.5 + halo), a);
}`;

/** One shared additive "glow sprite" point material; keeps node/particle rendering to a few draw calls. */
export function useGlowMaterial(): THREE.ShaderMaterial {
  const mat = useMemo(
    () => new THREE.ShaderMaterial({
      uniforms: { uTime: { value: 0 }, uScale: { value: 600 } },
      vertexShader: vertex, fragmentShader: fragment, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    }), []);
  useFrame((state) => {
    mat.uniforms.uTime.value = state.clock.elapsedTime;
    const cam = state.camera as THREE.PerspectiveCamera;
    mat.uniforms.uScale.value = (state.size.height * state.gl.getPixelRatio()) / (2 * Math.tan((cam.fov * Math.PI) / 360));
  });
  return mat;
}

export function Starfield({ count = 900, radius = 40 }: { count?: number; radius?: number }) {
  const positions = useMemo(() => {
    const a = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) {
      const u = Math.random() * 2 - 1, t = Math.random() * Math.PI * 2, r = radius * (0.7 + Math.random() * 0.3);
      const s = Math.sqrt(1 - u * u);
      a.set([r * s * Math.cos(t), r * u, r * s * Math.sin(t)], i * 3);
    }
    return a;
  }, [count, radius]);
  return (
    <points>
      <bufferGeometry><bufferAttribute attach="attributes-position" array={positions} count={count} itemSize={3} /></bufferGeometry>
      <pointsMaterial size={0.09} color="#7aa7ff" transparent opacity={0.55} sizeAttenuation depthWrite={false} />
    </points>
  );
}

/** Pulsing ring that expands away from a node (used for suspicious / threat markers). */
export function PulseRing({ position, normal, color, size = 0.05, offset = 0, speed = 0.7 }:
  { position: THREE.Vector3; normal?: THREE.Vector3; color: string; size?: number; offset?: number; speed?: number }) {
  const ref = useMemo(() => ({ mesh: null as THREE.Mesh | null }), []);
  useFrame((s) => {
    const m = ref.mesh;
    if (!m) return;
    const f = (s.clock.elapsedTime * speed + offset) % 1;
    m.scale.setScalar(0.6 + f * 1.7);
    (m.material as THREE.MeshBasicMaterial).opacity = (1 - f) * 0.85;
  });
  return (
    <mesh
      ref={(m) => {
        ref.mesh = m;
        if (m && normal) m.lookAt(position.clone().add(normal));
      }}
      position={position}
    >
      <ringGeometry args={[size * 0.8, size, 40]} />
      <meshBasicMaterial color={color} transparent depthWrite={false} blending={THREE.AdditiveBlending} side={THREE.DoubleSide} />
    </mesh>
  );
}
