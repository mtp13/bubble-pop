import * as THREE from "../vendor/three.module.min.js";
import { ANIMAL_NAMES, sculptAnimal } from "./animals.js";
import { createBubbles } from "./bubbles.js";
import { createCast } from "./cast.js";
import { createCritterKind } from "./critters.js";
import { createEffects } from "./effects.js";
import { createEnvironment } from "./environment.js";
import { sculptHooray } from "./letters.js";
import { createMeadow } from "./meadow.js";
import { createNoise } from "./passes.js";
import { createPost } from "./post.js";
import { range } from "./random.js";
import { createSky } from "./sky.js";

const FIELD_OF_VIEW = 20;
const HORIZON = 0.33;
const DROP = 0.355;
const LANDING = 1.3;
const LAYERS = 14;
const FRONT = 0.86;
const MIN_QUALITY = 0.5;
const POP_TIME = 0.17;
const CELEBRATION = 7;

const smooth = (low, high, v) => THREE.MathUtils.smoothstep(v, low, high);
const nextTask = () => new Promise((resolve) => setTimeout(resolve));

export async function createScene(canvas) {
  const renderer = new THREE.WebGLRenderer({
    canvas,
    antialias: false,
    alpha: false,
    powerPreference: "high-performance",
  });
  renderer.toneMapping = THREE.NoToneMapping;
  renderer.autoClear = false;
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(FIELD_OF_VIEW, 1, 50, 60000);
  const post = createPost();
  const noise = createNoise();
  const environment = createEnvironment();
  const sky = createSky(scene, noise);

  function bakeTextures() {
    noise.bake(renderer);
    environment.bake(renderer);
    sky.bake(renderer);
  }
  bakeTextures();

  const meadow = createMeadow(scene);
  const bubbles = createBubbles(scene, noise, environment.texture);
  const effects = createEffects(scene, environment.texture);
  const kinds = [];
  for (let i = 0; i < ANIMAL_NAMES.length; i++) {
    kinds.push(createCritterKind(sculptAnimal(i), environment.texture));
    await nextTask();
  }
  const cast = createCast(scene, kinds, effects);
  const hooray = sculptHooray();
  const letters = hooray.letters.map((letter) => {
    const actor = createCritterKind(letter, environment.texture).create();
    actor.group.visible = false;
    scene.add(actor.group);
    return { ...actor, x: letter.x - hooray.width / 2 };
  });

  const world = {
    width: 800,
    height: 600,
    unit: 600,
    depth: 1,
    eye: 0,
    ground: 0,
    landing: LANDING,
    front: FRONT,
  };
  let css = { width: 800, height: 600 };
  let dpr = 1;
  let quality = 1;
  let time = 0;
  let party = CELEBRATION;
  let foam = [];
  let torn = [];
  const films = new Map();
  const layerDepths = [];
  const speed = {
    skip: 6,
    frames: [],
    total: 0,
    before: 0,
    quality: 1,
    settled: false,
  };

  const lift = (x, y, k) => ({
    x: (x - world.width / 2) * k,
    y: world.eye + (world.height / 2 - y - world.eye) * k,
    z: world.depth * (1 - k),
    scale: k,
  });

  function filmFor(bubble) {
    let film = films.get(bubble);
    if (!film) {
      const taken = new Set([...films.values()].map((f) => f.layer));
      const open = layerDepths.map((_, i) => i).filter((i) => !taken.has(i));
      film = {
        layer: open.length ? open[Math.floor(Math.random() * open.length)] : 0,
        tint: new THREE.Color(bubble.color),
        seed: Math.random(),
        shake: 0.06,
        hole: new THREE.Vector3(0, 0, 1),
        gone: 0,
      };
      films.set(bubble, film);
    }
    return film;
  }
  const place = (bubble) =>
    lift(bubble.x, bubble.y, layerDepths[filmFor(bubble).layer]);

  function applySize() {
    renderer.setPixelRatio(dpr * quality);
    renderer.setSize(css.width, css.height, false);
    const size = renderer.getDrawingBufferSize(new THREE.Vector2());
    post.resize(size.x, size.y, quality < 0.7 ? 0 : 4);
    return size;
  }

  function growMeadow(size) {
    sky.resize(world.width, world.height, HORIZON);
    meadow.resize(renderer, camera, size, {
      ...world,
      drop: DROP * world.height,
    });
  }

  function setQuality(value) {
    quality = value;
    speed.skip = 6;
    speed.frames = [];
    speed.total = 0;
    applySize();
  }

  function watchSpeed(frameSeconds) {
    if (speed.settled) return;
    if (speed.skip > 0) {
      speed.skip -= 1;
      return;
    }
    speed.frames.push(frameSeconds);
    speed.total += Math.min(0.25, frameSeconds);
    if (speed.total < 1) return;
    speed.frames.sort((a, b) => a - b);
    const typical = speed.frames[speed.frames.length >> 1];
    speed.frames = [];
    speed.total = 0;
    if (speed.before && typical > speed.before * 0.92) {
      speed.settled = true;
      setQuality(speed.quality);
      return;
    }
    speed.before = 0;
    if (typical > 0.021 && quality > MIN_QUALITY) {
      speed.before = typical;
      speed.quality = quality;
      const step = THREE.MathUtils.clamp(Math.sqrt(0.016 / typical), 0.5, 0.85);
      setQuality(Math.max(MIN_QUALITY, quality * step));
    }
  }

  canvas.addEventListener("webglcontextrestored", () => {
    bakeTextures();
    meadow.bake(renderer, camera, applySize());
  });

  function updateLetters(still) {
    const { width, height } = world;
    const size = Math.min((width * 0.86) / hooray.width, height * 0.135);
    letters.forEach(({ group, uniforms, x }, i) => {
      const t = party - i * (still ? 0 : 0.11);
      const out = t - 3.6;
      group.visible = t > 0 && out < 1.4;
      if (!group.visible) return;
      const spring = still
        ? smooth(0, 0.5, t)
        : 1 - Math.exp(-t * 5) * Math.cos(t * 11);
      const gone = smooth(0, 1.4, out);
      const bounce = still
        ? 0
        : Math.abs(Math.sin(Math.max(0, t - 0.7) * 3.4)) * 0.16;
      const spot = lift(width / 2 + x * size, height * 0.3, 0.8);
      group.position.set(
        spot.x,
        spot.y +
          size * 0.8 * bounce +
          (still ? 0 : (1 - Math.min(1, t * 2.4)) ** 2 * -height * 0.5) +
          gone * gone * height * 0.62,
        spot.z,
      );
      const swell = Math.max(0.001, spring * (still ? 1 - gone : 1));
      group.scale.setScalar(size * 0.8 * swell);
      group.rotation.set(
        -0.08,
        still ? 0.18 : Math.sin(t * 2.2 + i) * 0.35,
        still ? 0 : Math.sin(t * 2.9 + i * 0.8) * 0.12,
      );
      uniforms.uNeck.value = -9;
    });
  }

  function updateFoam(dt) {
    foam = foam.filter((f) => f.y > -f.r * 2 && (f.delay > 0 || f.r > 0));
    for (const f of foam) {
      if (f.delay > 0) {
        f.delay -= dt;
        continue;
      }
      f.y -= f.speed * dt;
      f.x += Math.sin(time * 1.6 + f.seed * 20) * f.r * 0.9 * dt;
    }
  }

  return {
    names: ANIMAL_NAMES,
    resize(width, height, pixelRatio) {
      css = { width, height };
      dpr = pixelRatio;
      const depth =
        height / 2 / Math.tan(THREE.MathUtils.degToRad(FIELD_OF_VIEW / 2));
      const eye = (HORIZON - 0.5) * height;
      Object.assign(world, {
        width,
        height,
        depth,
        eye,
        unit: Math.min(width * 1.25, height),
        ground: eye - (DROP * height) / LANDING,
      });
      const biggest = Math.max(42, Math.min(width, height) * 0.11) * 1.2;
      layerDepths.length = 0;
      let k = FRONT;
      for (let i = 0; i < LAYERS; i++) {
        layerDepths.push(k);
        k *= 1 + (2.15 * biggest) / depth;
      }
      camera.aspect = width / height;
      camera.position.set(0, eye, depth);
      camera.near = depth * 0.2;
      camera.far = depth * 40;
      camera.updateProjectionMatrix();
      camera.projectionMatrix.elements[9] = -eye / (height / 2);
      camera.projectionMatrixInverse.copy(camera.projectionMatrix).invert();
      growMeadow(applySize());
    },
    pop(bubble, tapX, tapY, still) {
      const film = filmFor(bubble);
      const spot = place(bubble);
      const r = bubble.r * spot.scale;
      const hole = film.hole.set(
        (tapX - bubble.x) / bubble.r,
        (bubble.y - tapY) / bubble.r,
        0.9,
      );
      hole.normalize();
      films.delete(bubble);
      torn.push({ ...film, ...spot, r, wobble: 0.06, gone: 0.001 });
      effects.burst(spot.x, spot.y, spot.z, r, film.tint, still);
      cast.glance(spot.x, spot.y);
      cast.release(bubble, {
        x: bubble.x - world.width / 2,
        y: world.height / 2 - bubble.y,
        r: bubble.r,
        k0: spot.scale,
      });
      for (const [other, near] of films) {
        const gap = Math.hypot(other.x - bubble.x, other.y - bubble.y);
        near.shake += 0.13 * Math.exp(-gap / (bubble.r * 2.6));
      }
    },
    sparkle(x, y, still) {
      const spot = lift(x, y, 0.8);
      effects.sparkle(spot.x, spot.y, spot.z, world.unit * 0.075, still);
      cast.glance(spot.x, spot.y);
    },
    celebrate(still) {
      party = 0;
      const { width, height, eye, unit } = world;
      effects.shower(width, height, eye, unit, still);
      const count = still ? 14 : 52;
      for (let i = 0; i < count; i++) {
        foam.push({
          x: range(0, width),
          y: height * range(1.02, 1.12),
          k: range(0.9, 2.4),
          r: unit * range(0.009, 0.034),
          speed: height * range(0.13, 0.26),
          delay: range(0, 3.2),
          seed: Math.random(),
          shake: 0.05,
          tint: new THREE.Color().setHSL(Math.random(), 0.9, 0.65),
        });
      }
      for (let i = 0; i < (still ? 8 : 46); i++) {
        const spot = lift(
          width * range(0.06, 0.94),
          height * range(0.1, 0.6),
          0.8,
        );
        effects.glitter(spot.x, spot.y, spot.z, unit * 0.05, range(0.2, 3.4));
      }
      for (const film of films.values()) film.shake += 0.09;
    },
    render(list, frameSeconds, dt, still) {
      watchSpeed(frameSeconds);
      time += dt;
      party = Math.min(CELEBRATION, party + dt);
      const joy =
        smooth(0, 0.6, party) *
        (1 - smooth(CELEBRATION - 2.6, CELEBRATION, party));
      const dance = smooth(0.1, 0.6, party) * (1 - smooth(3, 4, party));
      sky.update(time, joy);
      meadow.update(time, still ? 0 : joy, still);

      for (const bubble of films.keys()) {
        if (!list.includes(bubble)) films.delete(bubble);
      }
      cast.update({
        bubbles: list,
        world,
        time,
        dt,
        dance,
        spin: still ? 0 : smooth(0.2, 1.9, party) * Math.PI * 2,
        still,
        place,
        strands: (r) =>
          THREE.MathUtils.clamp((r * dpr * quality * 0.8) / 4, 20, 42),
      });
      updateLetters(still);
      updateFoam(dt);

      const draw = [];
      for (const bubble of list) {
        const film = filmFor(bubble);
        film.shake += (0.03 - film.shake) * (1 - Math.exp(-dt * 1.5));
        const spot = place(bubble);
        draw.push({
          ...film,
          ...spot,
          r: bubble.r * spot.scale,
          wobble: Math.min(0.17, film.shake) * (still ? 0.4 : 1),
        });
      }
      torn = torn.filter((f) => (f.gone += dt / POP_TIME) < 1);
      draw.push(...torn);
      for (const f of foam) {
        if (f.delay > 0) continue;
        const spot = lift(f.x, f.y, f.k);
        draw.push({
          ...f,
          ...spot,
          r: f.r * spot.scale,
          wobble: 0.05,
          hole: camera.up,
          gone: 0,
        });
      }
      bubbles.draw(draw, time);
      effects.update(dt);

      renderer.setRenderTarget(post.target);
      renderer.clear();
      renderer.render(scene, camera);
      post.render(renderer, time);
    },
  };
}
