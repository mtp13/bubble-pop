import * as THREE from "../vendor/three.module.min.js";
import { CLOUD_GLSL } from "./environment.js";
import { SUN } from "./light.js";
import { createPass, FULLSCREEN_VERTEX, fullscreenTriangle } from "./passes.js";
import { seededRandom } from "./random.js";

const NEAR = 0.97;
const LIVE = 1.5;
const FIELD_END = 9;
const HAZE = "vec3(0.56, 0.78, 0.92)";

const SWAY_GLSL = `
  uniform float uTime;
  uniform float uWind;
  uniform float uSize;
  vec3 sway(vec3 root, vec4 shape, float t) {
    float gust = sin(root.x / uSize * 2.1 + uTime * 0.9 + root.z / uSize * 1.3);
    float flutter = sin(uTime * (1.6 + shape.w * 0.12) + shape.w * 5.0);
    float push = (gust * 0.13 + flutter * 0.06 + 0.05) * uWind;
    float bend = (shape.z + push) * t * t;
    return root + vec3(bend * shape.x, shape.x * t * (1.0 - 0.32 * bend * bend), 0.0);
  }
`;

const BLADE_VERTEX = `
  attribute vec3 iRoot;
  attribute vec4 iShape;
  attribute vec3 iTint;
  uniform float uDepth;
  varying vec3 vTint;
  varying vec3 vInfo;
  ${SWAY_GLSL}
  void main() {
    float t = position.y;
    vec3 p = sway(iRoot, iShape, t);
    p.x += position.x * iShape.y * (1.0 - t * t * 0.96);
    vTint = iTint;
    float q = (cameraPosition.z - iRoot.z) / uDepth;
    vInfo = vec3(t, position.x, q);
    gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
  }
`;

const BLADE_FRAGMENT = `
  varying vec3 vTint;
  varying vec3 vInfo;
  void main() {
    float t = vInfo.x;
    vec3 color = vTint * mix(0.2, 1.0, smoothstep(0.0, 0.75, t));
    color += vTint * vec3(1.1, 1.0, 0.35) * t * t * 0.55;
    color *= 0.86 + 0.28 * smoothstep(-0.5, 0.5, -vInfo.y);
    color = mix(color, ${HAZE}, 1.0 - exp(-(max(vInfo.z, 1.0) - 1.0) * 0.045));
    gl_FragColor = vec4(color, 1.0);
  }
`;

const BLOOM_VERTEX = `
  attribute vec3 aPaint;
  attribute vec3 iRoot;
  attribute vec4 iShape;
  attribute vec4 iTint;
  uniform float uDepth;
  uniform float uJoy;
  varying vec3 vPaint;
  varying vec3 vTint;
  varying vec3 vN;
  varying float vFar;
  ${SWAY_GLSL}
  void main() {
    vec3 tip = sway(iRoot, iShape, 1.0);
    float spin = iShape.w * 3.0;
    float c = cos(spin), s = sin(spin);
    mat3 face = mat3(c, s, 0.0, -s, c, 0.0, 0.0, 0.0, 1.0);
    float lean = -0.55 + 0.25 * sin(iShape.w * 7.0);
    float side = iShape.z * 0.9 + 0.35 * sin(iShape.w * 4.0);
    mat3 tilt = mat3(1.0, 0.0, 0.0, 0.0, cos(lean), sin(lean), 0.0, -sin(lean), cos(lean));
    mat3 roll = mat3(cos(side), 0.0, -sin(side), 0.0, 1.0, 0.0, sin(side), 0.0, cos(side));
    mat3 turn = roll * tilt * face;
    float wave = uJoy * (0.5 + 0.5 * sin(uTime * 5.0 - iRoot.x / uSize * 5.0));
    vec3 p = tip + turn * position * iTint.w * (1.0 + 0.45 * wave);
    vN = turn * normal;
    vPaint = aPaint;
    vTint = iTint.rgb;
    vFar = (cameraPosition.z - iRoot.z) / uDepth;
    gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
  }
`;

const BLOOM_FRAGMENT = `
  varying vec3 vPaint;
  varying vec3 vTint;
  varying vec3 vN;
  varying float vFar;
  uniform vec3 uSun;
  void main() {
    vec3 n = normalize(vN);
    if (!gl_FrontFacing) n = -n;
    float sun = clamp(dot(n, uSun) * 0.6 + 0.4, 0.0, 1.0);
    vec3 petal = vTint * mix(0.55, 1.0, vPaint.y);
    vec3 color = mix(petal, vec3(0.95, 0.5, 0.04), vPaint.x);
    color *= 0.42 + sun * 0.92 * vPaint.z;
    color = mix(color, ${HAZE}, 1.0 - exp(-(max(vFar, 1.0) - 1.0) * 0.035));
    gl_FragColor = vec4(color, 1.0);
  }
`;

const LAND_VERTEX = `
  attribute vec3 aSpot;
  varying vec3 vSpot;
  void main() {
    vSpot = aSpot;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

const LAND_FRAGMENT = `
  varying vec3 vSpot;
  uniform float uKind;
  ${CLOUD_GLSL}
  void main() {
    float q = vSpot.y;
    vec2 p = vec2(vSpot.x, q) * vec2(1.0, 1.6);
    float broad = fbm(p * 0.9 + uKind * 9.0);
    float fine = fbm(p * vec2(9.0, 7.0));
    vec3 color = mix(vec3(0.1, 0.25, 0.035), vec3(0.36, 0.52, 0.1), smoothstep(0.25, 0.75, broad));
    color = mix(color, vec3(0.62, 0.62, 0.2), smoothstep(0.55, 0.8, fbm(p * 1.7 + 31.0)) * 0.45);
    color *= 0.62 + fine * 0.75;
    if (uKind > 0.5) {
      vec2 field = vec2(vSpot.x * 3.2 + vSpot.z * 1.5, vSpot.z * 5.0);
      vec2 cell = floor(field + fbm(field * 0.7) * 0.5);
      float tone = hash(cell + uKind * 7.0);
      color = mix(color, vec3(0.5, 0.62, 0.14), step(0.6, tone) * 0.55);
      color = mix(color, vec3(0.16, 0.36, 0.06), step(tone, 0.3) * 0.5);
      float woods = smoothstep(0.5, 0.6, fbm(vec2(vSpot.x * 4.0, vSpot.z * 3.0) + uKind * 5.0));
      color = mix(color, vec3(0.055, 0.17, 0.045) * (0.6 + fine), woods * 0.85);
      color *= 0.8 + 0.42 * smoothstep(0.3, 0.7, fbm(vec2(vSpot.x * 1.4 - 0.35, 3.0 + uKind)));
    }
    color *= mix(0.45, 1.12, smoothstep(1.05, 2.4, q));
    color = mix(color, ${HAZE}, 1.0 - exp(-(q - 1.0) * 0.024));
    gl_FragColor = vec4(color, 1.0);
  }
`;

const LEAF_VERTEX = `
  attribute vec3 iPlace;
  attribute vec3 iOut;
  attribute vec4 iTint;
  uniform float uDepth;
  varying vec3 vColor;
  varying vec2 vLeaf;
  varying float vFar;
  uniform vec3 uSun;
  void main() {
    float a = iTint.w * 40.0;
    vec2 p = mat2(cos(a), sin(a), -sin(a), cos(a)) * position.xy;
    vec3 world = iPlace + vec3(p, 0.0) * iOut.z;
    float sun = clamp(iOut.x, 0.0, 1.0);
    vColor = iTint.rgb * (0.2 + sun * 1.15) * mix(0.55, 1.0, iOut.y);
    vColor += iTint.rgb * vec3(0.5, 0.45, 0.05) * sun * sun * 0.6;
    vLeaf = position.xy * 2.0;
    vFar = (cameraPosition.z - iPlace.z) / uDepth;
    gl_Position = projectionMatrix * viewMatrix * vec4(world, 1.0);
  }
`;

const LEAF_FRAGMENT = `
  varying vec3 vColor;
  varying vec2 vLeaf;
  varying float vFar;
  void main() {
    if (length(vLeaf * vec2(1.0, 1.7)) > 1.0) discard;
    gl_FragColor = vec4(mix(vColor, ${HAZE}, 1.0 - exp(-(vFar - 1.0) * 0.02)), 1.0);
  }
`;

const BLUR_FRAGMENT = `
  varying vec2 vUv;
  uniform sampler2D uMap;
  uniform vec2 uReach;
  void main() {
    vec4 sum = vec4(0.0);
    for (int i = 0; i < 56; i++) {
      float r = sqrt((float(i) + 0.5) / 56.0);
      float a = float(i) * 2.399963;
      sum += texture2D(uMap, vUv + vec2(cos(a), sin(a)) * r * uReach);
    }
    gl_FragColor = sum / 56.0;
  }
`;

const SHOW_FRAGMENT = `
  varying vec2 vUv;
  uniform sampler2D uMap;
  void main() {
    gl_FragColor = texture2D(uMap, vUv);
  }
`;

function bladeGeometry() {
  const position = [];
  const index = [];
  const steps = 5;
  for (let i = 0; i <= steps; i++) {
    position.push(-0.5, i / steps, 0, 0.5, i / steps, 0);
    if (i < steps) {
      const a = i * 2;
      index.push(a, a + 1, a + 2, a + 2, a + 1, a + 3);
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute(
    "position",
    new THREE.Float32BufferAttribute(position, 3),
  );
  geometry.setIndex(index);
  return geometry;
}

function bloomGeometry({ petals, wide, cup, layers = 1, eye }) {
  const position = [];
  const paint = [];
  const index = [];
  const across = 6;
  const along = 8;
  for (let layer = 0; layer < layers; layer++) {
    const size = 1 - layer * 0.28;
    for (let p = 0; p < petals; p++) {
      const turn = ((p + layer * 0.5) / petals) * Math.PI * 2;
      const start = position.length / 3;
      for (let i = 0; i <= along; i++) {
        const t = i / along;
        const half = wide * (0.3 + 0.7 * t ** 0.7) * Math.sqrt(1.02 - t ** 5);
        for (let j = 0; j <= across; j++) {
          const s = (j / across) * 2 - 1;
          const r = (0.14 + t * 0.86 - s * s * t * 0.1) * size;
          const x = half * s * size;
          const lift =
            cup * t * t + layer * 0.12 + s * s * 0.1 * wide - t * t * t * 0.12;
          position.push(
            Math.cos(turn) * r - Math.sin(turn) * x,
            Math.sin(turn) * r + Math.cos(turn) * x,
            lift,
          );
          paint.push(0, t, 1 - (1 - Math.abs(s)) * 0.12);
        }
      }
      for (let i = 0; i < along; i++) {
        for (let j = 0; j < across; j++) {
          const a = start + i * (across + 1) + j;
          const b = a + across + 1;
          index.push(a, b, a + 1, a + 1, b, b + 1);
        }
      }
    }
  }
  const dome = new THREE.SphereGeometry(eye, 12, 8);
  dome.scale(1, 1, 0.6);
  dome.translate(0, 0, 0.05 + layers * 0.04);
  const start = position.length / 3;
  position.push(...dome.attributes.position.array);
  for (let i = 0; i < dome.attributes.position.count; i++) paint.push(1, 1, 1);
  for (const i of dome.index.array) index.push(start + i);
  dome.dispose();
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute(
    "position",
    new THREE.Float32BufferAttribute(position, 3),
  );
  geometry.setAttribute("aPaint", new THREE.Float32BufferAttribute(paint, 3));
  geometry.setIndex(index);
  geometry.computeVertexNormals();
  return geometry;
}

const BLOOMS = [
  {
    shape: { petals: 14, wide: 0.15, cup: 0.1, eye: 0.27 },
    tints: [0xffffff, 0xffffff, 0xffe9f2],
    size: 0.021,
  },
  {
    shape: { petals: 5, wide: 0.6, cup: 0.5, eye: 0.17 },
    tints: [0xf0341f, 0xff5a36, 0xff7d9c],
    size: 0.0205,
  },
  {
    shape: { petals: 8, wide: 0.3, cup: 0.18, eye: 0.2, layers: 2 },
    tints: [0xff7fc0, 0xb98cff, 0xffa6d5],
    size: 0.019,
  },
  {
    shape: { petals: 9, wide: 0.22, cup: 0.3, eye: 0.14, layers: 2 },
    tints: [0x4d7dff, 0x6a9bff],
    size: 0.016,
  },
  {
    shape: { petals: 5, wide: 0.5, cup: 0.5, eye: 0.16 },
    tints: [0xffd21f, 0xffe04a],
    size: 0.014,
  },
];

function instanced(base, lists) {
  const geometry = new THREE.InstancedBufferGeometry();
  geometry.index = base.index;
  Object.assign(geometry.attributes, base.attributes);
  let count = 0;
  for (const [name, [list, size]] of Object.entries(lists)) {
    geometry.setAttribute(
      name,
      new THREE.InstancedBufferAttribute(new Float32Array(list), size),
    );
    count = list.length / size;
  }
  geometry.instanceCount = count;
  return geometry;
}

export function createMeadow(scene) {
  const blade = bladeGeometry();
  const blooms = BLOOMS.map(({ shape }) => bloomGeometry(shape));
  const shared = {
    uTime: { value: 0 },
    uWind: { value: 1 },
    uSize: { value: 1 },
    uDepth: { value: 1 },
    uJoy: { value: 0 },
    uSun: { value: SUN },
  };
  const material = (vertexShader, fragmentShader, extra = {}) =>
    new THREE.ShaderMaterial({
      vertexShader,
      fragmentShader,
      uniforms: { ...shared, ...extra },
      side: THREE.DoubleSide,
    });
  const bladeMaterial = material(BLADE_VERTEX, BLADE_FRAGMENT);
  const bloomMaterial = material(BLOOM_VERTEX, BLOOM_FRAGMENT);
  const leafMaterial = material(LEAF_VERTEX, LEAF_FRAGMENT);
  const landMaterials = [0, 1, 2].map((kind) =>
    material(LAND_VERTEX, LAND_FRAGMENT, { uKind: { value: kind } }),
  );
  const leafQuad = new THREE.PlaneGeometry(1, 1);

  const target = new THREE.WebGLRenderTarget(4, 4, {
    type: THREE.HalfFloatType,
    samples: 4,
  });
  const soft = new THREE.WebGLRenderTarget(4, 4, {
    type: THREE.HalfFloatType,
    depthBuffer: false,
  });
  const blur = createPass(BLUR_FRAGMENT, {
    uMap: { value: target.texture },
    uReach: { value: new THREE.Vector2() },
  });
  const backdrop = new THREE.Mesh(
    fullscreenTriangle(),
    new THREE.ShaderMaterial({
      vertexShader: FULLSCREEN_VERTEX,
      fragmentShader: SHOW_FRAGMENT,
      uniforms: { uMap: { value: soft.texture } },
      depthTest: false,
      depthWrite: false,
      blending: THREE.CustomBlending,
      blendSrc: THREE.OneFactor,
      blendDst: THREE.OneMinusSrcAlphaFactor,
    }),
  );
  backdrop.frustumCulled = false;
  backdrop.renderOrder = -99;
  scene.add(backdrop);

  const live = new THREE.Group();
  scene.add(live);
  let view = null;

  const clear = (group) => {
    for (const mesh of group.children) mesh.geometry.dispose();
    group.clear();
  };
  const show = (group, geometry, look) => {
    const mesh = new THREE.Mesh(geometry, look);
    mesh.frustumCulled = false;
    group.add(mesh);
  };

  const groundAt = (x, q) => {
    const { eye, drop, height } = view;
    const roll =
      Math.sin(x / height / 1.7 + q * 1.1) * 0.012 * (q - 1) +
      Math.sin(x / height / 0.6 + q * 2.3) * 0.005 * (q - 1);
    return eye - drop + roll * height;
  };

  function plant(group, random, from, to, bladeCount, flowerCount) {
    const { width, depth, unit } = view;
    const roots = [];
    const shapes = [];
    const tints = [];
    const tint = new THREE.Color();
    const drifts = Array.from({ length: 16 }, () => [random() - 0.5, random()]);
    const spot = (gather = 0) => {
      let across = random() - 0.5;
      let away = random();
      if (random() < gather) {
        const [u, v] = drifts[Math.floor(random() * drifts.length)];
        across = u + (random() + random() - 1) * 0.13;
        away = Math.min(1, Math.max(0, v + (random() + random() - 1) * 0.16));
      }
      const q = from * (to / from) ** away;
      const x = across * width * q * 1.12;
      return [x, groundAt(x, q), depth - q * depth];
    };
    const addBlade = (root, height, wide, lean, phase) => {
      roots.push(...root);
      shapes.push(height, wide, lean, phase);
    };
    for (let i = 0; i < bladeCount; i++) {
      const root = spot();
      const tall = unit * (0.045 + random() * 0.065);
      addBlade(
        root,
        tall,
        unit * (0.0032 + random() * 0.0036),
        (random() - 0.5) * 0.9,
        random() * 6,
      );
      tint.setHSL(
        0.2 + random() * 0.11,
        0.55 + random() * 0.25,
        0.17 + random() * 0.17,
      );
      tints.push(tint.r, tint.g, tint.b);
    }
    const heads = BLOOMS.map(() => ({ root: [], shape: [], tint: [] }));
    for (let i = 0; i < flowerCount; i++) {
      const kind = Math.floor(random() ** 1.25 * BLOOMS.length);
      const root = spot(0.75);
      const tall = unit * (0.055 + random() * 0.065);
      const lean = (random() - 0.5) * 0.5;
      const phase = random() * 6;
      addBlade(root, tall, unit * 0.004, lean, phase);
      tints.push(0.1, 0.27, 0.05);
      const { root: r, shape, tint: t } = heads[kind];
      const { tints: colors, size } = BLOOMS[kind];
      tint.set(colors[Math.floor(random() * colors.length)]);
      r.push(...root);
      shape.push(tall, 0, lean, phase);
      t.push(tint.r, tint.g, tint.b, unit * size * (0.8 + random() * 0.5));
    }
    show(
      group,
      instanced(blade, {
        iRoot: [roots, 3],
        iShape: [shapes, 4],
        iTint: [tints, 3],
      }),
      bladeMaterial,
    );
    heads.forEach((head, kind) => {
      show(
        group,
        instanced(blooms[kind], {
          iRoot: [head.root, 3],
          iShape: [head.shape, 4],
          iTint: [head.tint, 4],
        }),
        bloomMaterial,
      );
    });
  }

  function landSheet(kind, place) {
    const columns = 160;
    const rows = 60;
    const position = [];
    const spots = [];
    const index = [];
    for (let i = 0; i <= rows; i++) {
      for (let j = 0; j <= columns; j++) {
        const { point, spot } = place(j / columns - 0.5, i / rows);
        position.push(...point);
        spots.push(...spot);
        if (i < rows && j < columns) {
          const a = i * (columns + 1) + j;
          const b = a + columns + 1;
          index.push(a, a + 1, b, b, a + 1, b + 1);
        }
      }
    }
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute(
      "position",
      new THREE.Float32BufferAttribute(position, 3),
    );
    geometry.setAttribute("aSpot", new THREE.Float32BufferAttribute(spots, 3));
    geometry.setIndex(index);
    return [geometry, landMaterials[kind]];
  }

  function growTrees(group, random) {
    const { width, height, depth, unit } = view;
    const places = [];
    const outs = [];
    const tints = [];
    const trunks = [];
    const sun = SUN;
    const aspect = width / height;
    const leaf = (x, y, z, light, open, size, hue, shade) => {
      const color = new THREE.Color().setHSL(hue, 0.6, shade);
      places.push(x, y, z);
      outs.push(light, open, size);
      tints.push(color.r, color.g, color.b, random());
    };
    const tree = (across, q, size, hue) => {
      const x = across * height * q;
      const base = groundAt(x, Math.min(q, FIELD_END));
      const z = depth - q * depth;
      trunks.push([x, base, z, size]);
      const lobes = Array.from({ length: 11 }, (_, i) => {
        const a = (i / 11) * Math.PI * 2 + random();
        const level = random();
        return [
          x + Math.cos(a) * size * 0.3 * (1.15 - level * 0.6),
          base + size * (0.5 + level * 0.42),
          z + Math.sin(a) * size * 0.2,
          size * (0.17 + random() * 0.1),
        ];
      });
      for (let i = 0; i < 2600; i++) {
        const [lx, ly, lz, r] = lobes[i % lobes.length];
        const up = random() * 2 - 1;
        const a = random() * Math.PI * 2;
        const flat = Math.sqrt(1 - up * up);
        const n = [Math.cos(a) * flat, up, Math.sin(a) * flat];
        const light =
          n[0] * sun.x + n[1] * sun.y + n[2] * sun.z * 0.8 + random() * 0.3;
        leaf(
          lx + n[0] * r,
          ly + n[1] * r,
          lz + n[2] * r,
          light * 0.7 + 0.2,
          Math.min(1, Math.max(0, (ly + n[1] * r - base) / size)),
          size * 0.055,
          hue + (random() - 0.5) * 0.04,
          0.2 + random() * 0.09,
        );
      }
    };
    const edge = aspect / 2;
    tree(-edge * 0.98, 5.2, unit * 1.75, 0.27);
    tree(-edge * 0.74, 6.6, unit * 1.45, 0.24);
    tree(-edge * 0.5, 8.4, unit * 1.1, 0.29);
    tree(edge * 0.94, 5.8, unit * 1.6, 0.25);
    tree(edge * 0.66, 7.6, unit * 1.3, 0.28);
    for (let i = 0; i < 9; i++) {
      tree(
        (random() - 0.5) * aspect,
        8.6 + random() * 0.4,
        unit * (0.5 + random() * 0.45),
        0.24 + random() * 0.06,
      );
    }
    for (const [x, y, z, size] of trunks) {
      for (let i = 0; i < 260; i++) {
        const t = random();
        leaf(
          x + (random() - 0.5) * size * 0.075 * (1.4 - t),
          y + t * size * 0.55,
          z - size * 0.05,
          0.35 + random() * 0.2,
          0.6,
          size * 0.035,
          0.08,
          0.16,
        );
      }
    }
    show(
      group,
      instanced(leafQuad, {
        iPlace: [places, 3],
        iOut: [outs, 3],
        iTint: [tints, 4],
      }),
      leafMaterial,
    );
  }

  function buildFar(random) {
    const { width, height, depth, eye, drop } = view;
    const far = new THREE.Scene();
    const wide = width / height;
    show(
      far,
      ...landSheet(0, (u, v) => {
        const q = (NEAR - 0.08) * (FIELD_END / (NEAR - 0.08)) ** v;
        const x = u * width * q * 1.15;
        return {
          point: [x, groundAt(x, q), depth - q * depth],
          spot: [x / height, q, 0],
        };
      }),
    );
    const ridge = (kind, q, base, tall, bumps) =>
      show(
        far,
        ...landSheet(kind, (u, v) => {
          const s = u * wide * 1.1;
          const crest =
            tall *
            (0.55 +
              0.45 *
                (Math.sin(s * bumps + kind * 2.1) * 0.6 +
                  Math.sin(s * bumps * 2.3 + kind) * 0.4));
          const rise = Math.sin((v * Math.PI) / 2);
          const y =
            eye - drop * 2.2 * (1 - v) + (base + crest) * rise * height * q;
          return {
            point: [s * height * q, y, depth - (q + v * 1.5) * depth],
            spot: [s, q, v * (1 + kind * 0.3)],
          };
        }),
      );
    ridge(2, 26, 0.03, 0.1, 2.6);
    ridge(1, 13, 0.005, 0.06, 3.4);
    growTrees(far, random);
    plant(
      far,
      random,
      1.22,
      6.5,
      Math.round(26000 * Math.min(2, wide + 0.4)),
      620,
    );
    return far;
  }

  return {
    resize(renderer, camera, size, nextView) {
      view = nextView;
      shared.uSize.value = view.unit;
      shared.uDepth.value = view.depth;
      const random = seededRandom(3);
      const wide = Math.min(2.2, view.width / view.unit);
      clear(live);
      plant(
        live,
        random,
        NEAR,
        LIVE,
        Math.round(3400 * wide),
        Math.round(62 * wide),
      );
      this.bake(renderer, camera, size);
    },
    bake(renderer, camera, size) {
      const far = buildFar(seededRandom(8));
      target.setSize(size.x, size.y);
      soft.setSize(size.x, size.y);
      shared.uWind.value = 0;
      renderer.setRenderTarget(target);
      renderer.setClearColor(0x000000, 0);
      renderer.clear();
      renderer.render(far, camera);
      shared.uWind.value = 1;
      const reach = 0.0052;
      blur.uniforms.uReach.value.set((reach * size.y) / size.x, reach);
      blur.render(renderer, soft);
      renderer.setRenderTarget(null);
      renderer.setClearColor(0x000000, 1);
      clear(far);
      target.dispose();
    },
    update(time, joy, still) {
      shared.uTime.value = time;
      shared.uJoy.value = joy;
      shared.uWind.value = still ? 0.25 : 1;
    },
  };
}
