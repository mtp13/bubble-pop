import * as THREE from "../vendor/three.module.min.js";
import { CLOUD_GLSL } from "./environment.js";
import { createPass, FULLSCREEN_VERTEX, fullscreenTriangle } from "./passes.js";
import { seededRandom } from "./random.js";

const PUFFS = 90;
const CLOUD_SPAN = 3;

const CLOUDS_FRAGMENT = `
  varying vec2 vUv;
  uniform vec4 uPuffs[${PUFFS}];
  ${CLOUD_GLSL}

  float height(vec2 p) {
    float h = 0.0;
    for (int i = 0; i < ${PUFFS}; i++) {
      vec2 d = p - uPuffs[i].xy;
      d.x -= ${CLOUD_SPAN.toFixed(1)} * floor(d.x / ${CLOUD_SPAN.toFixed(1)} + 0.5);
      if (d.y < 0.0) d.y *= uPuffs[i].w;
      float r = uPuffs[i].z;
      float s = max(0.0, 1.0 - dot(d, d) / (r * r));
      float b = sqrt(s) * r;
      h = max(h, b) + min(h, b) * 0.22;
    }
    float wrap = smoothstep(0.0, 0.25, p.x);
    float a = fbm(p * 9.0);
    float b = fbm((p + vec2(${CLOUD_SPAN.toFixed(1)}, 0.0)) * 9.0);
    float billow = 1.0 - abs(mix(b, a, wrap) - 0.5) * 2.6;
    return h + (billow - 0.62) * 0.03 * smoothstep(0.0, 0.04, h);
  }

  void main() {
    vec2 p = vec2(vUv.x * ${CLOUD_SPAN.toFixed(1)}, vUv.y);
    float e = 0.012;
    float h = height(p);
    vec3 n = normalize(vec3(
      height(p - vec2(e, 0.0)) - height(p + vec2(e, 0.0)),
      height(p - vec2(0.0, e)) - height(p + vec2(0.0, e)),
      e * 2.0
    ));
    float sun = clamp(dot(n, normalize(vec3(-0.55, 0.72, 0.42))) * 0.6 + 0.4, 0.0, 1.0);
    gl_FragColor = vec4(sun, smoothstep(0.004, 0.042, h), n.y * 0.5 + 0.5, 1.0);
  }
`;

const SKY_FRAGMENT = `
  varying vec2 vUv;
  uniform sampler2D uClouds;
  uniform sampler2D uNoise;
  uniform vec2 uView;
  uniform float uHorizon;
  uniform float uTime;
  uniform float uDrift;
  uniform float uRainbow;

  float hump(float x) {
    return exp(-x * x);
  }

  vec3 spectrum(float t) {
    vec3 c = vec3(
      hump((t - 0.12) / 0.2) + 0.55 * hump((t - 1.0) / 0.13),
      hump((t - 0.45) / 0.2),
      hump((t - 0.78) / 0.19)
    );
    c.r += 0.75 * hump((t - 0.32) / 0.14);
    return c;
  }

  void main() {
    float up = clamp((vUv.y - uHorizon) / (1.0 - uHorizon), 0.0, 1.0);
    vec3 color = mix(vec3(0.3, 0.62, 0.9), vec3(0.045, 0.22, 0.68), pow(up, 0.75));
    color = mix(color, vec3(0.85, 0.84, 0.76), exp(-up * 8.0) * 0.4);

    vec2 p = vec2(vUv.x * uView.x / uView.y, vUv.y);
    vec2 cloudUv = vec2(p.x / ${CLOUD_SPAN.toFixed(1)} + uDrift, (vUv.y - uHorizon) / (1.0 - uHorizon) * 0.86);
    vec4 cloud = textureLod(uClouds, cloudUv, 2.2);
    vec3 cloudColor = mix(vec3(0.42, 0.55, 0.8), vec3(1.12, 1.07, 0.99), smoothstep(0.15, 0.85, cloud.r * 0.75 + cloud.b * 0.25));
    cloudColor = mix(color, cloudColor, 0.72 + 0.28 * up);
    color = mix(color, cloudColor, cloud.g * 0.94);

    vec2 toSun = p - vec2(0.03 * uView.x / uView.y, 1.06);
    float r = length(toSun);
    float angle = atan(toSun.x, -toSun.y);
    float beams = texture2D(uNoise, vec2(angle * 0.16 + uTime * 0.0016, 0.3)).a
      * texture2D(uNoise, vec2(angle * 0.31 - uTime * 0.0023, 0.7)).a;
    color += vec3(1.0, 0.86, 0.6) * (exp(-r * 3.6) * 0.42 + beams * exp(-r * 1.8) * 0.24);

    float aspect = uView.x / uView.y;
    vec2 arc = p - vec2(aspect * 0.5, uHorizon - 0.16);
    float radius = 0.64 * clamp(aspect * 0.92, 0.55, 1.0);
    float band = (length(arc) - radius) / (0.13 * radius);
    float along = atan(arc.x, arc.y) / 1.5708;
    float reveal = smoothstep(-0.25, 0.0, uRainbow * 2.3 - 1.15 - along);
    float soft = smoothstep(0.0, 0.16, band) * (1.0 - smoothstep(0.86, 1.04, band));
    float strength = soft * reveal * smoothstep(0.0, 0.25, uRainbow);
    vec3 bow = spectrum(1.0 - clamp(band, 0.0, 1.0));
    color = mix(color, bow * 0.95 + color * 0.28, strength * 0.72);
    gl_FragColor = vec4(color, 1.0);
  }
`;

export function createSky(scene, noise) {
  const target = new THREE.WebGLRenderTarget(3072, 1024, {
    depthBuffer: false,
    generateMipmaps: true,
    minFilter: THREE.LinearMipmapLinearFilter,
    wrapS: THREE.RepeatWrapping,
  });
  const random = seededRandom(11);
  const puffs = [];
  const clouds = 8;
  for (let c = 0; c < clouds; c++) {
    const low = c % 2 === 0;
    const size = low ? 0.075 : 0.105;
    const cx = ((c + 0.2 + random() * 0.45) / clouds) * CLOUD_SPAN;
    const cy = low ? 0.2 + random() * 0.14 : 0.52 + random() * 0.26;
    const count = c < PUFFS % clouds ? 12 : 11;
    for (let i = 0; i < count; i++) {
      const across = (i / (count - 1)) * 2 - 1;
      const crown = 1 - across * across;
      const r = size * (0.42 + crown * 0.62 * (0.55 + random() * 0.6));
      puffs.push(
        new THREE.Vector4(
          cx + across * size * 2.1,
          cy + r * 0.4 + crown * random() * size * 1.15,
          r,
          2.4,
        ),
      );
    }
  }
  while (puffs.length < PUFFS) puffs.push(new THREE.Vector4(0, -9, 0.01, 1));
  const cloudPass = createPass(CLOUDS_FRAGMENT, { uPuffs: { value: puffs } });

  const uniforms = {
    uClouds: { value: target.texture },
    uNoise: { value: noise.texture },
    uView: { value: new THREE.Vector2(1, 1) },
    uHorizon: { value: 0.3 },
    uTime: { value: 0 },
    uDrift: { value: 0 },
    uRainbow: { value: 0 },
  };
  const backdrop = new THREE.Mesh(
    fullscreenTriangle(),
    new THREE.ShaderMaterial({
      vertexShader: FULLSCREEN_VERTEX,
      fragmentShader: SKY_FRAGMENT,
      uniforms,
      depthTest: false,
      depthWrite: false,
    }),
  );
  backdrop.frustumCulled = false;
  backdrop.renderOrder = -100;
  scene.add(backdrop);

  return {
    bake(renderer) {
      cloudPass.render(renderer, target);
      renderer.setRenderTarget(null);
    },
    resize(width, height, horizon) {
      uniforms.uView.value.set(width, height);
      uniforms.uHorizon.value = horizon;
    },
    update(time, rainbow) {
      uniforms.uTime.value = time;
      uniforms.uDrift.value = -time * 0.0016;
      uniforms.uRainbow.value = rainbow;
    },
  };
}
