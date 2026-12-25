import * as THREE from "../vendor/three.module.min.js";

export const SUN = new THREE.Vector3(-0.52, 0.66, 0.54).normalize();

export const LIGHT_GLSL = `
  uniform samplerCube uEnv;
  const vec3 SUN = vec3(${SUN.toArray()
    .map((v) => v.toFixed(5))
    .join(", ")});
  const vec3 SUN_COLOR = vec3(2.55, 2.2, 1.7);
  const vec3 SKY_LIGHT = vec3(0.62, 0.8, 1.08);
  const vec3 GROUND_LIGHT = vec3(0.5, 0.58, 0.26);

  vec3 around(vec3 n) {
    return mix(GROUND_LIGHT, SKY_LIGHT, smoothstep(-0.75, 0.8, n.y));
  }

  vec3 softLight(vec3 albedo, vec3 n, float open) {
    float facing = dot(n, SUN);
    float sun = clamp((facing + 0.28) / 1.28, 0.0, 1.0);
    vec3 warm = mix(vec3(1.0, 0.62, 0.45), vec3(1.0), smoothstep(0.0, 0.45, sun));
    vec3 light = SUN_COLOR * sun * warm * mix(0.45, 1.0, open);
    light += around(n) * open * 0.72;
    vec3 bounce = albedo * (1.0 - open) * 0.5;
    return albedo * (light + bounce) * 0.56;
  }
`;
