export const FLAME_VERT = `
varying vec2 vUv;
uniform float uTime;
uniform float uThrottle;
void main() {
  vUv = uv;
  vec3 pos = position;
  float tip = 1.0 - uv.y;
  pos.x += sin(pos.y * 11.0 - uTime * 34.0) * 0.08 * tip * uThrottle;
  pos.z += cos(pos.y * 7.0 - uTime * 22.0) * 0.05 * tip * uThrottle;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(pos, 1.0);
}`;

export const FLAME_FRAG = `
varying vec2 vUv;
uniform float uTime;
uniform float uThrottle;
uniform float uStage2;
void main() {
  float fade = pow(clamp(vUv.y, 0.0, 1.0), 0.72);
  float diamonds = 0.55 + 0.45 * sin(vUv.y * 28.0 + uTime * 38.0);
  float flicker = 0.8 + 0.2 * sin(uTime * 52.0 + vUv.x * 16.0);
  vec3 core = mix(vec3(1.0, 0.96, 0.78), vec3(0.75, 0.96, 1.0), uStage2);
  vec3 mid = mix(vec3(1.0, 0.44, 0.06), vec3(0.18, 0.72, 1.0), uStage2);
  vec3 outer = mix(vec3(0.85, 0.14, 0.05), vec3(0.16, 0.28, 0.98), uStage2);
  vec3 col = mix(outer, mix(mid, core, smoothstep(0.45, 0.92, vUv.y)), fade * 0.85 + diamonds * 0.25);
  float alpha = fade * uThrottle * flicker * (0.65 + 0.35 * diamonds);
  gl_FragColor = vec4(col * (2.2 + diamonds * 0.9), alpha);
}`;

export function createSmokeSeed(count: number) {
  const arr = new Float32Array(count * 3);
  const dirs = new Float32Array(count * 2);
  for (let i = 0; i < count; i++) {
    const a = (i * 2.39996) % (Math.PI * 2);
    const r = 0.5 + ((i * 37) % 100) / 55;
    arr[i * 3] = Math.cos(a) * r;
    arr[i * 3 + 1] = -((i * 19) % 100) * 0.1;
    arr[i * 3 + 2] = Math.sin(a) * r;
    dirs[i * 2] = Math.cos(a);
    dirs[i * 2 + 1] = Math.sin(a);
  }
  return { arr, dirs };
}
