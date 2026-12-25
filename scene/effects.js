import * as THREE from "../vendor/three.module.min.js";
import { LIGHT_GLSL } from "./light.js";
import { pick, range } from "./random.js";

const SPRITES = 700;
const DROPS = 480;
const PETALS = 260;
const KIND = { glow: 0, star: 1, heart: 2, mist: 3, shadow: 4 };
const CANDY = [0xff6f9f, 0xffa33a, 0xffdf3d, 0x6fdc7a, 0x58c3ff, 0xb18bff].map(
  (hex) => new THREE.Color(hex),
);

const SPRITE_VERTEX = `
  attribute vec3 iPosition;
  attribute vec4 iShape;
  attribute vec4 iColor;
  varying vec2 vUv;
  varying vec4 vColor;
  varying float vKind;
  void main() {
    vUv = position.xy * 2.0;
    vColor = iColor;
    vKind = iShape.w;
    vec2 p = position.xy * iShape.xy;
    float c = cos(iShape.z);
    float s = sin(iShape.z);
    vec3 world = iPosition + vec3(p.x * c - p.y * s, p.x * s + p.y * c, 0.0);
    gl_Position = projectionMatrix * viewMatrix * vec4(world, 1.0);
  }
`;

const SPRITE_FRAGMENT = `
  varying vec2 vUv;
  varying vec4 vColor;
  varying float vKind;

  float star(vec2 p) {
    float a = atan(p.x, p.y);
    float k = 6.2831853 / 5.0;
    a = mod(a + k * 0.5, k) - k * 0.5;
    vec2 q = length(p) * vec2(cos(a), abs(sin(a)));
    vec2 tip = vec2(0.86, 0.0);
    vec2 dip = 0.45 * vec2(cos(k * 0.5), sin(k * 0.5));
    vec2 e = dip - tip;
    vec2 d = q - tip;
    float side = e.x * d.y - e.y * d.x;
    vec2 near = d - e * clamp(dot(d, e) / dot(e, e), 0.0, 1.0);
    return length(near) * (side > 0.0 ? -1.0 : 1.0);
  }

  float heart(vec2 p) {
    p.y += 0.52;
    p.x = abs(p.x);
    p /= 0.86;
    if (p.y + p.x > 1.0) return (length(p - vec2(0.25, 0.75)) - 0.35355) * 0.86;
    vec2 a = p - vec2(0.0, 1.0);
    vec2 b = p - 0.5 * max(p.x + p.y, 0.0);
    return sqrt(min(dot(a, a), dot(b, b))) * sign(p.x - p.y) * 0.86;
  }

  void main() {
    float r = length(vUv);
    float fade = 1.0 - smoothstep(0.75, 1.0, r);
    vec3 color = vColor.rgb;
    float cover = 0.0;
    if (vKind < 0.5) {
      color *= exp(-r * r * 5.0) * fade * vColor.a;
    } else if (vKind < 2.5) {
      float d = vKind < 1.5 ? star(vUv) : heart(vUv);
      float w = fwidth(d) + 0.015;
      cover = (1.0 - smoothstep(-w, w, d - 0.06)) * vColor.a;
      float puff = 1.0 - smoothstep(-0.32, 0.02, d);
      float shine = exp(-dot(vUv - vec2(-0.2, 0.26), vUv - vec2(-0.2, 0.26)) * 22.0);
      color = (color * (0.72 + puff * 0.5) + shine * 0.7) * cover;
      color += vColor.rgb * exp(-r * r * 3.5) * fade * vColor.a * 0.22;
    } else if (vKind < 3.5) {
      cover = exp(-r * r * 3.2) * fade * vColor.a;
      color *= cover;
    } else {
      cover = exp(-r * r * 3.0) * fade * vColor.a;
      color = vec3(0.01, 0.04, 0.0) * cover;
    }
    gl_FragColor = vec4(color, cover);
  }
`;

const DROP_VERTEX = `
  varying vec3 vN;
  varying vec3 vWorld;
  varying vec3 vTint;
  void main() {
    vec4 world = instanceMatrix * vec4(position, 1.0);
    vN = normalize(mat3(instanceMatrix) * normal);
    vWorld = world.xyz;
    vTint = instanceColor;
    gl_Position = projectionMatrix * viewMatrix * world;
  }
`;

const DROP_FRAGMENT = `
  varying vec3 vN;
  varying vec3 vWorld;
  varying vec3 vTint;
  ${LIGHT_GLSL}
  void main() {
    vec3 n = normalize(vN);
    vec3 v = normalize(cameraPosition - vWorld);
    float facing = clamp(dot(n, v), 0.0, 1.0);
    vec3 through = textureLod(uEnv, refract(-v, n, 0.72) * vec3(1.0, -1.0, 1.0), 4.0).rgb;
    vec3 mirror = textureLod(uEnv, reflect(-v, n), 1.0).rgb;
    float fresnel = 0.06 + 0.94 * pow(1.0 - facing, 4.0);
    vec3 color = mix(mix(through, vec3(0.75, 0.95, 1.15), 0.55) * mix(vec3(1.0), vTint, 0.3), mirror, fresnel);
    color += vec3(1.0, 0.97, 0.9) * pow(max(dot(reflect(-v, n), SUN), 0.0), 60.0) * 4.0;
    gl_FragColor = vec4(color, 0.86);
  }
`;

const PETAL_VERTEX = `
  varying vec3 vN;
  varying vec3 vTint;
  varying vec2 vUv;
  void main() {
    vec3 p = position;
    p.z += 0.35 * (p.x * p.x * 1.6 - p.y * 0.35 + p.y * p.y);
    vec3 n = normalize(vec3(-1.12 * p.x, 0.12 - 0.7 * p.y, 1.0));
    vUv = position.xy * 2.0;
    vN = normalize(mat3(instanceMatrix) * n);
    vTint = instanceColor;
    gl_Position = projectionMatrix * viewMatrix * instanceMatrix * vec4(p, 1.0);
  }
`;

const PETAL_FRAGMENT = `
  varying vec3 vN;
  varying vec3 vTint;
  varying vec2 vUv;
  ${LIGHT_GLSL}
  void main() {
    float notch = 0.16 * exp(-vUv.x * vUv.x * 30.0) * step(0.0, vUv.y);
    float width = mix(0.36, 0.92, smoothstep(-1.0, 0.45, vUv.y));
    if (length(vec2(vUv.x / width, vUv.y + notch)) > 0.97) discard;
    vec3 n = normalize(vN);
    if (!gl_FrontFacing) n = -n;
    vec3 color = mix(softLight(vTint, n, 1.0), vTint * 1.2, 0.6) * mix(1.25, 0.92, smoothstep(-1.0, 0.5, vUv.y));
    color += vTint * pow(max(n.z, 0.0), 8.0) * 0.12;
    gl_FragColor = vec4(color, 1.0);
  }
`;

export function createEffects(scene, environment) {
  const geometry = new THREE.InstancedBufferGeometry();
  geometry.setAttribute(
    "position",
    new THREE.Float32BufferAttribute(
      [-0.5, -0.5, 0, 0.5, -0.5, 0, 0.5, 0.5, 0, -0.5, 0.5, 0],
      3,
    ),
  );
  geometry.setIndex([0, 1, 2, 0, 2, 3]);
  const attribute = (name, size) => {
    const buffer = new THREE.InstancedBufferAttribute(
      new Float32Array(SPRITES * size),
      size,
    );
    buffer.setUsage(THREE.DynamicDrawUsage);
    geometry.setAttribute(name, buffer);
    return buffer;
  };
  const iPosition = attribute("iPosition", 3);
  const iShape = attribute("iShape", 4);
  const iColor = attribute("iColor", 4);
  const premultiplied = {
    transparent: true,
    depthWrite: false,
    blending: THREE.CustomBlending,
    blendSrc: THREE.OneFactor,
    blendDst: THREE.OneMinusSrcAlphaFactor,
  };
  const sprites = new THREE.Mesh(
    geometry,
    new THREE.ShaderMaterial({
      vertexShader: SPRITE_VERTEX,
      fragmentShader: SPRITE_FRAGMENT,
      ...premultiplied,
    }),
  );
  sprites.frustumCulled = false;
  sprites.renderOrder = 10;
  scene.add(sprites);

  const uniforms = { uEnv: { value: environment } };
  const many = (base, count, order, options) => {
    const mesh = new THREE.InstancedMesh(
      base,
      new THREE.ShaderMaterial({ uniforms, ...options }),
      count,
    );
    mesh.frustumCulled = false;
    mesh.renderOrder = order;
    mesh.setColorAt(0, CANDY[0]);
    mesh.count = 0;
    scene.add(mesh);
    return mesh;
  };
  const dropMesh = many(new THREE.IcosahedronGeometry(1, 2), DROPS, 8, {
    vertexShader: DROP_VERTEX,
    fragmentShader: DROP_FRAGMENT,
    transparent: true,
  });
  const petalMesh = many(new THREE.PlaneGeometry(1, 1, 5, 5), PETALS, 9, {
    vertexShader: PETAL_VERTEX,
    fragmentShader: PETAL_FRAGMENT,
    side: THREE.DoubleSide,
  });

  let particles = [];
  let drops = [];
  let petals = [];
  const matrix = new THREE.Matrix4();
  const quaternion = new THREE.Quaternion();
  const euler = new THREE.Euler();
  const scale = new THREE.Vector3();
  const position = new THREE.Vector3();

  function emit(options) {
    if (particles.length >= SPRITES) return;
    particles.push({
      kind: KIND.glow,
      vx: 0,
      vy: 0,
      drag: 0,
      fall: 0,
      age: 0,
      grow: 0,
      angle: 0,
      turn: 0,
      alpha: 1,
      delay: 0,
      ...options,
    });
  }

  function confetti(x, y, z, count, size, speed) {
    for (let i = 0; i < count; i++) {
      const a = (i / count) * Math.PI * 2 + range(-0.2, 0.2);
      emit({
        kind: pick([KIND.star, KIND.star, KIND.heart]),
        x,
        y,
        z,
        vx: Math.cos(a) * speed * range(0.6, 1.1),
        vy: Math.sin(a) * speed * range(0.6, 1.1),
        drag: 2.4,
        fall: speed * 0.35,
        size: size * range(0.75, 1.3),
        angle: range(-0.4, 0.4),
        turn: range(-1.4, 1.4),
        life: range(0.8, 1.25),
        color: pick(CANDY),
      });
    }
  }

  return {
    burst(x, y, z, r, tint, still) {
      const share = still ? 0.35 : 1;
      const count = Math.round(64 * share);
      for (let i = 0; i < count && drops.length < DROPS; i++) {
        const up = range(-1, 1);
        const a = range(0, Math.PI * 2);
        const flat = Math.sqrt(1 - up * up);
        const d = [Math.cos(a) * flat, up, Math.sin(a) * flat];
        const v = r * range(0.7, 3.1);
        drops.push({
          x: x + d[0] * r,
          y: y + d[1] * r,
          z: z + d[2] * r * 0.8,
          vx: d[0] * v,
          vy: d[1] * v + r * range(0.2, 1.4),
          vz: d[2] * v * 0.6,
          size: r * range(0.02, 0.052) * (i % 6 === 0 ? 1.8 : 1),
          fall: r * 6.5,
          age: 0,
          life: range(0.65, 1.15),
          tint,
        });
      }
      for (let i = 0; i < 10 * share; i++) {
        const a = range(0, Math.PI * 2);
        emit({
          kind: KIND.mist,
          x: x + Math.cos(a) * r * 0.85,
          y: y + Math.sin(a) * r * 0.85,
          z,
          vx: Math.cos(a) * r * 0.9,
          vy: Math.sin(a) * r * 0.9,
          drag: 2,
          size: r * range(0.35, 0.7),
          grow: r * 0.7,
          life: range(0.35, 0.6),
          color: new THREE.Color(0.95, 1, 1.08),
          alpha: 0.16,
        });
      }
      confetti(x, y, z + r * 0.3, still ? 4 : 11, r * 0.34, r * 5.2);
    },
    sparkle(x, y, z, size, still) {
      confetti(x, y, z, still ? 5 : 9, size * 0.3, size * 3.4);
      emit({
        x,
        y,
        z,
        size: size * 1.4,
        life: 0.5,
        color: new THREE.Color(0.55, 0.48, 0.3),
      });
    },
    glitter(x, y, z, size, delay = 0) {
      emit({
        kind: KIND.star,
        x,
        y,
        z,
        vx: range(-0.4, 0.4) * size,
        vy: range(-0.6, 0.3) * size,
        size: size * range(0.4, 1),
        angle: range(-0.5, 0.5),
        turn: range(-1, 1),
        life: range(0.7, 1.4),
        color: pick(CANDY),
        delay,
      });
    },
    shadow(x, y, z, size, alpha) {
      emit({
        kind: KIND.shadow,
        x,
        y,
        z,
        size,
        flat: 0.26,
        life: 0,
        color: CANDY[0],
        alpha,
      });
    },
    shower(width, height, eye, unit, still) {
      const count = still ? 40 : 230;
      for (let i = 0; i < count && petals.length < PETALS; i++) {
        petals.push({
          x: range(-0.6, 0.6) * width,
          y: height * range(0.55, 1.75),
          z: range(-0.2, 0.32) * height,
          eye,
          floor: -height * 0.58,
          vy: -height * range(0.13, 0.22),
          size: unit * range(0.024, 0.042),
          phase: range(0, 7),
          sway: unit * range(0.03, 0.09),
          rate: range(1.2, 2.4),
          spin: [range(-2, 2), range(-2, 2), range(-1.5, 1.5)],
          tint: pick(CANDY),
          time: 0,
        });
      }
    },
    update(dt) {
      let count = 0;
      const next = [];
      for (const p of particles) {
        if (p.delay > 0) {
          p.delay -= dt;
          next.push(p);
          continue;
        }
        if (p.life) {
          p.age += dt / p.life;
          if (p.age >= 1) continue;
          next.push(p);
        }
        const slow = Math.exp(-p.drag * dt);
        p.vx *= slow;
        p.vy = p.vy * slow - p.fall * dt;
        p.x += p.vx * dt;
        p.y += p.vy * dt;
        p.size += p.grow * dt;
        p.angle += p.turn * dt;
        const solid = p.kind === KIND.star || p.kind === KIND.heart;
        const born = solid ? Math.min(1, p.age * 9) : 1;
        const size = p.size * (solid ? born * (1 - p.age ** 4) : 1);
        const fade = solid
          ? Math.min(1, (1 - p.age) * 4)
          : p.life
            ? (1 - p.age) ** 1.5
            : 1;
        iPosition.setXYZ(count, p.x, p.y, p.z);
        iShape.setXYZW(count, size, size * (p.flat ?? 1), p.angle, p.kind);
        iColor.setXYZW(count, p.color.r, p.color.g, p.color.b, p.alpha * fade);
        count += 1;
      }
      particles = next;
      geometry.instanceCount = count;
      for (const buffer of [iPosition, iShape, iColor]) {
        buffer.needsUpdate = true;
      }

      drops = drops.filter((d) => (d.age += dt / d.life) < 1);
      drops.forEach((d, i) => {
        const slow = Math.exp(-1.3 * dt);
        d.vx *= slow;
        d.vz *= slow;
        d.vy = d.vy * slow - d.fall * dt;
        d.x += d.vx * dt;
        d.y += d.vy * dt;
        d.z += d.vz * dt;
        const s = d.size * Math.min(1, (1 - d.age) * 3);
        matrix.compose(
          position.set(d.x, d.y, d.z),
          quaternion.identity(),
          scale.setScalar(s),
        );
        dropMesh.setMatrixAt(i, matrix);
        dropMesh.setColorAt(i, d.tint);
      });

      petals = petals.filter((p) => p.y > p.floor);
      petals.forEach((p, i) => {
        p.time += dt;
        p.y +=
          p.vy * dt * (0.8 + 0.3 * Math.sin(p.time * p.rate * 2 + p.phase));
        const swing = Math.sin(p.time * p.rate + p.phase);
        matrix.compose(
          position.set(p.x + swing * p.sway, p.y, p.z),
          quaternion.setFromEuler(
            euler.set(
              p.time * p.spin[0] + p.phase,
              p.time * p.spin[1],
              swing * 0.7 + p.time * p.spin[2],
            ),
          ),
          scale.setScalar(p.size),
        );
        petalMesh.setMatrixAt(i, matrix);
        petalMesh.setColorAt(i, p.tint);
      });
      for (const [mesh, list] of [
        [dropMesh, drops],
        [petalMesh, petals],
      ]) {
        mesh.count = list.length;
        mesh.instanceMatrix.needsUpdate = true;
        mesh.instanceColor.needsUpdate = true;
      }
    },
  };
}
