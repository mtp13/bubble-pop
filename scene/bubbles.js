import * as THREE from "../vendor/three.module.min.js";
import { SUN } from "./light.js";

export const MAX_FILMS = 90;
const FILM_REACH = 2600;

function filmTexture() {
  const size = 512;
  const data = new Uint8Array(size * 4);
  const bump = (x, center, low, high) => {
    const t = (x - center) / (x < center ? low : high);
    return Math.exp(-0.5 * t * t);
  };
  const add = (sum, wave, amount) => {
    const x =
      1.056 * bump(wave, 599.8, 37.9, 31) +
      0.362 * bump(wave, 442, 16, 26.7) -
      0.065 * bump(wave, 501.1, 20.4, 26.2);
    const y =
      0.821 * bump(wave, 568.8, 46.9, 40.5) +
      0.286 * bump(wave, 530.9, 16.3, 31.1);
    const z =
      1.217 * bump(wave, 437, 11.8, 36) + 0.681 * bump(wave, 459, 26, 13.8);
    sum[0] += (3.2406 * x - 1.5372 * y - 0.4986 * z) * amount;
    sum[1] += (-0.9689 * x + 1.8758 * y + 0.0415 * z) * amount;
    sum[2] += (0.0557 * x - 0.204 * y + 1.057 * z) * amount;
  };
  const white = [0, 0, 0];
  for (let wave = 390; wave <= 700; wave += 5) add(white, wave, 1);
  for (let i = 0; i < size; i++) {
    const path = (i / (size - 1)) * FILM_REACH;
    const sum = [0, 0, 0];
    for (let wave = 390; wave <= 700; wave += 5) {
      add(sum, wave, Math.sin((Math.PI * path) / wave) ** 2);
    }
    const color = sum.map((v, c) => v / white[c]);
    const gray = (color[0] + color[1] + color[2]) / 3;
    color.forEach((v, c) => {
      const vivid = gray + (v - gray) * 1.55;
      data[i * 4 + c] = Math.min(255, Math.max(0, vivid * 170));
    });
    data[i * 4 + 3] = 255;
  }
  const texture = new THREE.DataTexture(data, size, 1);
  texture.minFilter = THREE.LinearFilter;
  texture.magFilter = THREE.LinearFilter;
  texture.needsUpdate = true;
  return texture;
}

const VERTEX = `
  attribute vec4 iPlace;
  attribute vec4 iTint;
  attribute vec4 iHole;
  attribute float iWobble;
  uniform float uTime;
  varying vec3 vP;
  varying vec3 vN;
  varying vec3 vWorld;
  varying vec4 vTint;
  varying vec4 vHole;
  void main() {
    vec3 p = position;
    float seed = iTint.w * 6.2831;
    float size = iPlace.w;
    float amp = iWobble;
    float a = sin(uTime * 2.6 + seed) * amp;
    float b = cos(uTime * 3.4 + seed * 2.0) * amp;
    float c = sin(uTime * 4.1 + seed * 3.0) * amp * 0.8;
    float lift = a * (p.y * p.y - 0.333) + b * p.x * p.y + c * (p.x * p.x - p.z * p.z) * 0.6;
    vec3 grad = vec3(b * p.y + c * 1.2 * p.x, 2.0 * a * p.y + b * p.x, -c * 1.2 * p.z);
    vec3 n = normalize(p - (grad - dot(grad, p) * p));
    vec4 world = vec4(iPlace.xyz + p * (1.0 + lift) * size, 1.0);
    vP = p;
    vN = n;
    vWorld = world.xyz;
    vTint = iTint;
    vHole = iHole;
    gl_Position = projectionMatrix * viewMatrix * world;
  }
`;

const FRAGMENT = `
  varying vec3 vP;
  varying vec3 vN;
  varying vec3 vWorld;
  varying vec4 vTint;
  varying vec4 vHole;
  uniform samplerCube uEnv;
  uniform sampler2D uFilm;
  uniform sampler2D uNoise;
  uniform float uTime;
  uniform float uBack;
  uniform vec3 uSun;

  void main() {
    vec3 p = normalize(vP);
    float gone = vHole.w;
    float torn = 0.0;
    if (gone > 0.0) {
      float around = acos(clamp(dot(p, vHole.xyz), -1.0, 1.0));
      float ragged = texture2D(uNoise, p.xy * 0.6 + vTint.w).a - 0.5;
      float edge = around - gone * 3.5 + ragged * 0.5;
      if (edge < 0.0) discard;
      torn = 1.0 - smoothstep(0.0, 0.22, edge);
    }

    vec3 v = normalize(cameraPosition - vWorld);
    vec3 n = normalize(vN) * mix(1.0, -1.0, uBack);
    float facing = clamp(dot(n, v), 0.0, 1.0);
    float bend = sqrt(max(0.0, 1.0 - (1.0 - facing * facing) / 1.769));

    float seed = vTint.w * 17.0 + uBack * 3.7;
    float t = uTime * 0.035;
    vec2 q = p.xy * (1.0 + 0.3 * dot(p.xy, p.xy));
    vec2 swirl = textureLod(uNoise, q * 0.13 + seed + vec2(t * 0.35, -t * 0.2), 4.0).gb - 0.5;
    vec4 slow = textureLod(uNoise, q * 0.17 + seed * 1.7 + swirl * 0.5 + vec2(-t * 0.3, t * 0.55), 3.0);
    vec4 fine = textureLod(uNoise, q * vec2(0.13, 0.21) + slow.aa * vec2(0.3, 0.22) + seed + vec2(t * 0.7, t * 0.3), 3.0);
    float drain = smoothstep(-1.15, 1.2, p.y + (slow.a - 0.5) * 1.5);
    float thick = mix(760.0, 215.0, drain) + (fine.a - 0.5) * 760.0;
    thick = max(thick, 60.0);
    vec3 film = texture2D(uFilm, vec2(2.66 * thick * bend / ${FILM_REACH.toFixed(1)}, 0.5)).rgb * 1.5;
    film = mix(film, film * (0.55 + vTint.rgb * 0.95), 0.4);

    vec3 mirror = reflect(-v, n);
    vec3 sharp = textureLod(uEnv, mirror, 0.6).rgb;
    vec3 glow = textureLod(uEnv, mirror, 5.0).rgb;
    float edge = pow(1.0 - facing, 2.2);
    float rim = smoothstep(0.55, 0.98, 1.0 - facing);
    float strength = mix(mix(0.03, 0.15, uBack), 0.95, edge);
    vec3 color = film * (sharp * 0.72 + glow * 0.5) * strength;
    color += film * vec3(0.9, 1.0, 1.1) * rim * 0.42;

    vec3 toSun = normalize(uSun + vec3(0.0, 0.0, 0.16));
    float spark = max(dot(mirror, toSun), 0.0);
    color += vec3(1.0, 0.96, 0.88) * (pow(spark, 420.0) * 7.0 + pow(spark, 60.0) * 0.3);
    float cover = clamp(0.05 + edge * 0.5 + rim * 0.12, 0.0, 0.72);
    color *= mix(1.0, 0.62, uBack);
    cover *= mix(1.0, 0.5, uBack);
    color += vec3(1.0, 0.98, 1.0) * torn * 0.85;
    gl_FragColor = vec4(color, cover);
  }
`;

export function createBubbles(scene, noise, environment) {
  const sphere = new THREE.SphereGeometry(1, 56, 36);
  const geometry = new THREE.InstancedBufferGeometry();
  geometry.index = sphere.index;
  geometry.setAttribute("position", sphere.attributes.position);
  const attribute = (name, size = 4) => {
    const buffer = new THREE.InstancedBufferAttribute(
      new Float32Array(MAX_FILMS * size),
      size,
    );
    buffer.setUsage(THREE.DynamicDrawUsage);
    geometry.setAttribute(name, buffer);
    return buffer;
  };
  const iPlace = attribute("iPlace");
  const iTint = attribute("iTint");
  const iHole = attribute("iHole");
  const iWobble = attribute("iWobble", 1);
  const shared = {
    uEnv: { value: environment },
    uFilm: { value: filmTexture() },
    uNoise: { value: noise.texture },
    uTime: { value: 0 },
    uSun: { value: SUN },
  };
  [1, 0].forEach((back, i) => {
    const mesh = new THREE.Mesh(
      geometry,
      new THREE.ShaderMaterial({
        vertexShader: VERTEX,
        fragmentShader: FRAGMENT,
        uniforms: { ...shared, uBack: { value: back } },
        side: back ? THREE.BackSide : THREE.FrontSide,
        transparent: true,
        depthWrite: false,
        blending: THREE.CustomBlending,
        blendSrc: THREE.OneFactor,
        blendDst: THREE.OneMinusSrcAlphaFactor,
      }),
    );
    mesh.frustumCulled = false;
    mesh.renderOrder = 5 + i;
    scene.add(mesh);
  });

  return {
    draw(films, time) {
      shared.uTime.value = time;
      films.sort((a, b) => a.z - b.z);
      const count = Math.min(MAX_FILMS, films.length);
      for (let i = 0; i < count; i++) {
        const f = films[i];
        iPlace.setXYZW(i, f.x, f.y, f.z, f.r);
        iTint.setXYZW(i, f.tint.r, f.tint.g, f.tint.b, f.seed);
        iHole.setXYZW(i, f.hole.x, f.hole.y, f.hole.z, f.gone);
        iWobble.setX(i, f.wobble);
      }
      geometry.instanceCount = count;
      for (const buffer of [iPlace, iTint, iHole, iWobble])
        buffer.needsUpdate = true;
    },
  };
}
