import * as THREE from "../vendor/three.module.min.js";
import { LIGHT_GLSL } from "./light.js";

const FUR_LAYERS = 14;

const POSE_GLSL = `
  attribute vec3 aColor;
  attribute vec4 aLook;
  attribute vec3 aPivot;
  uniform vec4 uLimbs;
  uniform vec3 uHead;
  uniform float uNeck;
  uniform float uBlink;
  uniform float uFlap;

  mat3 turnX(float a) {
    float c = cos(a), s = sin(a);
    return mat3(1.0, 0.0, 0.0, 0.0, c, s, 0.0, -s, c);
  }
  mat3 turnY(float a) {
    float c = cos(a), s = sin(a);
    return mat3(c, 0.0, -s, 0.0, 1.0, 0.0, s, 0.0, c);
  }
  mat3 turnZ(float a) {
    float c = cos(a), s = sin(a);
    return mat3(c, s, 0.0, -s, c, 0.0, 0.0, 0.0, 1.0);
  }

  void pose(inout vec3 p, inout vec3 n) {
    float bone = floor(aLook.z + 0.5);
    float pull = aLook.w;
    vec3 rest = p;
    mat3 turn = mat3(1.0);
    if (bone == 1.0) turn = turnZ(uLimbs.x * pull);
    else if (bone == 2.0) turn = turnX(uLimbs.y * pull * sign(aPivot.x + 0.0001));
    else if (bone == 3.0) turn = turnZ(uLimbs.z * pull);
    else if (bone == 4.0) turn = turnY(uLimbs.w * pull) * turnZ(uLimbs.w * pull * 0.3);
    else if (bone == 6.0) turn = turnY(uFlap * pull);
    if (bone == 5.0) p.y = aPivot.y + (p.y - aPivot.y) * (1.0 - uBlink * 0.9);
    else if (bone > 0.0) {
      p = aPivot + turn * (p - aPivot);
      n = turn * n;
    }
    float nod = smoothstep(uNeck - 0.12, uNeck + 0.12, rest.y);
    mat3 head = turnZ(uHead.z * nod) * turnY(uHead.y * nod) * turnX(uHead.x * nod);
    vec3 neck = vec3(0.0, uNeck, 0.0);
    p = neck + head * (p - neck);
    n = head * n;
  }
`;

const BODY_VERTEX = `
  attribute float aLayer;
  uniform float uFur;
  varying vec3 vColor;
  varying vec3 vRest;
  varying vec3 vN;
  varying vec3 vWorld;
  varying vec3 vShade;
  ${POSE_GLSL}
  void main() {
    vec3 p = position;
    vec3 n = normal;
    pose(p, n);
    float reach = uFur * aLook.x * aLayer;
    p += n * reach + vec3(0.0, -0.55, 0.0) * reach * aLayer;
    vColor = aColor;
    vRest = position;
    vShade = vec3(aLook.y, aLayer, aLook.x);
    vN = normalize(mat3(modelMatrix) * n);
    vec4 world = modelMatrix * vec4(p, 1.0);
    vWorld = world.xyz;
    gl_Position = projectionMatrix * viewMatrix * world;
  }
`;

const BODY_FRAGMENT = `
  varying vec3 vColor;
  varying vec3 vRest;
  varying vec3 vN;
  varying vec3 vWorld;
  varying vec3 vShade;
  uniform float uFur;
  uniform float uStrands;
  uniform float uFade;
  ${LIGHT_GLSL}

  const mat3 LATTICE = mat3(
    0.36, 0.48, -0.8, -0.8, 0.6, 0.0, 0.48, 0.64, 0.6
  );

  vec3 hash3(vec3 p) {
    p = fract(p * vec3(0.1031, 0.103, 0.0973));
    p += dot(p, p.yxz + 33.33);
    return fract((p.xxy + p.yxx) * p.zyx);
  }

  void main() {
    vec3 n = normalize(vN);
    vec3 v = normalize(cameraPosition - vWorld);
    vec3 albedo = vColor;
    float open = vShade.x;
    float layer = vShade.y;
    float alpha = 1.0;
    float furry = step(0.0001, uFur) * smoothstep(0.02, 0.12, vShade.z);
    if (uFur > 0.0) {
      vec3 q = LATTICE * vRest * uStrands;
      q += 1.3 * sin(q.zxy * 0.43) + 0.45 * sin(q.yzx * 1.27);
      vec3 cell = floor(q);
      vec3 pick = hash3(cell + 100.0);
      vec3 offset = fract(q) - 0.5 - (pick - 0.5) * 0.35;
      float tall = 0.45 + 0.55 * pick.x;
      float width = 0.62 * (1.0 - layer / tall);
      if (layer > 0.0) {
        float d = length(offset);
        float edge = fwidth(d) + 0.03;
        alpha = 1.0 - smoothstep(width - edge, width + edge, d);
        if (alpha < 0.25 || vShade.z < 0.02) discard;
      }
      float vary = layer > 0.0 ? 0.88 + 0.24 * pick.y : 0.94;
      albedo *= mix(1.0, vary, furry);
      open *= mix(1.0, mix(0.6, 1.08, sqrt(layer)), furry);
    }
    vec3 color = softLight(albedo, n, open);
    float facing = clamp(dot(n, v), 0.0, 1.0);
    float rim = pow(1.0 - facing, 2.6);
    color += albedo * around(n) * rim * mix(0.25, 0.75, furry) * open;
    vec3 h = normalize(SUN + v);
    float gloss = max(dot(n, h), 0.0);
    vec3 mirror = reflect(-v, n);
    float smoothSkin = 1.0 - furry;
    float fresnel = 0.035 + 0.5 * pow(1.0 - facing, 5.0);
    color += smoothSkin * open * (
      textureLod(uEnv, mirror, 4.5).rgb * fresnel * 0.9
      + vec3(1.0, 0.94, 0.82) * (pow(gloss, 60.0) * 0.32 + pow(gloss, 14.0) * 0.07)
    );
    color += furry * albedo * SUN_COLOR * pow(gloss, 9.0) * 0.1 * layer;
    gl_FragColor = vec4(color, alpha * uFade);
  }
`;

const DETAIL_VERTEX = `
  varying vec3 vColor;
  varying vec3 vN;
  varying vec3 vWorld;
  varying float vGloss;
  ${POSE_GLSL}
  void main() {
    vec3 p = position;
    vec3 n = normal;
    pose(p, n);
    vColor = aColor;
    vGloss = aLook.x;
    vN = normalize(mat3(modelMatrix) * n);
    vec4 world = modelMatrix * vec4(p, 1.0);
    vWorld = world.xyz;
    gl_Position = projectionMatrix * viewMatrix * world;
  }
`;

const DETAIL_FRAGMENT = `
  varying vec3 vColor;
  varying vec3 vN;
  varying vec3 vWorld;
  varying float vGloss;
  ${LIGHT_GLSL}
  void main() {
    if (vGloss < 0.0) {
      gl_FragColor = vec4(vColor * 1.25, 1.0);
      return;
    }
    vec3 n = normalize(vN);
    vec3 v = normalize(cameraPosition - vWorld);
    if (dot(n, v) < 0.0) n = -n;
    float facing = clamp(dot(n, v), 0.0, 1.0);
    vec3 color = softLight(vColor, n, 1.0);
    vec3 mirror = textureLod(uEnv, reflect(-v, n), mix(5.5, 3.2, vGloss)).rgb;
    float fresnel = 0.04 + 0.6 * pow(1.0 - facing, 4.0);
    float gloss = max(dot(n, normalize(SUN + v)), 0.0);
    color += vGloss * (mirror * fresnel + vec3(1.0, 0.95, 0.85) * pow(gloss, 180.0) * 1.2);
    gl_FragColor = vec4(color, 1.0);
  }
`;

function layered(geometry, layers) {
  const instanced = new THREE.InstancedBufferGeometry();
  instanced.index = geometry.index;
  Object.assign(instanced.attributes, geometry.attributes);
  const steps = Float32Array.from({ length: layers }, (_, i) =>
    layers > 1 ? i / layers : 0,
  );
  instanced.setAttribute(
    "aLayer",
    new THREE.InstancedBufferAttribute(steps, 1),
  );
  instanced.instanceCount = layers;
  return instanced;
}

export function createCritterKind(model, environment) {
  const body = layered(model.body, model.fur > 0 ? FUR_LAYERS : 1);
  return {
    model,
    create() {
      const uniforms = {
        uEnv: { value: environment },
        uLimbs: { value: new THREE.Vector4() },
        uHead: { value: new THREE.Vector3() },
        uNeck: { value: -0.14 },
        uBlink: { value: 0 },
        uFlap: { value: 0 },
        uFur: { value: model.fur },
        uStrands: { value: 40 },
        uFade: { value: 1 },
      };
      const group = new THREE.Group();
      const meshes = [
        new THREE.Mesh(
          body,
          new THREE.ShaderMaterial({
            vertexShader: BODY_VERTEX,
            fragmentShader: BODY_FRAGMENT,
            uniforms,
            alphaToCoverage: model.fur > 0,
          }),
        ),
      ];
      if (model.details) {
        meshes.push(
          new THREE.Mesh(
            model.details,
            new THREE.ShaderMaterial({
              vertexShader: DETAIL_VERTEX,
              fragmentShader: DETAIL_FRAGMENT,
              uniforms,
              side: THREE.DoubleSide,
            }),
          ),
        );
      }

      for (const mesh of meshes) mesh.frustumCulled = false;
      group.add(...meshes);
      return { group, uniforms, model };
    },
  };
}
