import * as THREE from "../vendor/three.module.min.js";
import { SUN } from "./light.js";

export const CLOUD_GLSL = `
  float hash(vec2 p) {
    vec3 q = fract(vec3(p.xyx) * 0.1031);
    q += dot(q, q.yzx + 33.33);
    return fract((q.x + q.y) * q.z);
  }

  float valueNoise(vec2 p) {
    vec2 i = floor(p);
    vec2 f = fract(p);
    vec2 u = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
    return mix(
      mix(hash(i), hash(i + vec2(1.0, 0.0)), u.x),
      mix(hash(i + vec2(0.0, 1.0)), hash(i + 1.0), u.x),
      u.y
    );
  }

  float fbm(vec2 p) {
    float sum = 0.0;
    float amp = 0.5;
    mat2 turn = mat2(0.8, 0.6, -0.6, 0.8);
    for (int i = 0; i < 6; i++) {
      sum += valueNoise(p) * amp;
      p = turn * p * 2.07 + 11.0;
      amp *= 0.5;
    }
    return sum;
  }
`;

const VERTEX = `
  varying vec3 vDirection;
  void main() {
    vDirection = position;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

const FRAGMENT = `
  varying vec3 vDirection;
  uniform vec3 uSun;
  ${CLOUD_GLSL}
  void main() {
    vec3 d = normalize(vDirection);
    float up = d.y;
    vec3 sky = mix(vec3(0.66, 0.9, 1.1), vec3(0.09, 0.33, 0.86), smoothstep(0.0, 0.75, up));
    vec2 p = d.xz / (max(up, 0.0) + 0.24);
    float cover = smoothstep(0.5, 0.74, fbm(p * 1.5 + 4.0));
    float lit = smoothstep(0.35, 0.8, fbm(p * 1.5 + 4.0 + uSun.xz * 0.22));
    vec3 cloud = mix(vec3(1.75, 1.72, 1.65), vec3(0.72, 0.82, 0.98), lit * 0.75);
    sky = mix(sky, cloud, cover * smoothstep(0.02, 0.2, up));
    float sun = max(dot(d, uSun), 0.0);
    sky += vec3(1.0, 0.82, 0.55) * (pow(sun, 40.0) * 1.4 + pow(sun, 6.0) * 0.28);

    float angle = atan(d.x, d.z);
    vec2 q = vec2(cos(angle), sin(angle)) * 3.0;
    float ridge = 0.05 + 0.13 * fbm(q * 1.6 + 7.0) + 0.05 * fbm(q * 9.0);
    vec2 g = d.xz / max(0.08, 0.18 - up);
    vec3 grass = mix(vec3(0.09, 0.25, 0.035), vec3(0.42, 0.62, 0.1), fbm(g * 3.0));
    grass *= 0.75 + 0.6 * smoothstep(-0.2, 0.9, dot(normalize(vec3(d.x, 0.0, d.z)), uSun));
    vec3 trees = mix(vec3(0.045, 0.15, 0.05), vec3(0.2, 0.4, 0.11), fbm(q * 14.0 + up * 22.0));
    vec3 land = mix(grass, trees, smoothstep(-0.03, 0.02, up));
    vec3 color = mix(land, sky, smoothstep(ridge - 0.012, ridge + 0.012, up));
    gl_FragColor = vec4(color, 1.0);
  }
`;

export function createEnvironment() {
  const target = new THREE.WebGLCubeRenderTarget(256, {
    type: THREE.HalfFloatType,
    generateMipmaps: true,
    minFilter: THREE.LinearMipmapLinearFilter,
  });
  const camera = new THREE.CubeCamera(0.1, 10, target);
  const scene = new THREE.Scene();
  scene.add(
    new THREE.Mesh(
      new THREE.SphereGeometry(5, 32, 16),
      new THREE.ShaderMaterial({
        vertexShader: VERTEX,
        fragmentShader: FRAGMENT,
        uniforms: { uSun: { value: SUN } },
        side: THREE.BackSide,
      }),
    ),
  );
  return {
    texture: target.texture,
    bake: (renderer) => camera.update(renderer, scene),
  };
}
