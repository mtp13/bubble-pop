import * as THREE from "../vendor/three.module.min.js";
import { range } from "./random.js";

const MAX_FREE = 10;
const HOP_TIME = 0.46;
const HOPS = 2;
const WAVE_TIME = 1.1;
const DIVE_TIME = 0.55;
const FLIGHT_TIME = 3.6;

const smooth = (low, high, v) => THREE.MathUtils.smoothstep(v, low, high);

export function createCast(scene, kinds, effects) {
  const idle = new Map(kinds.map((kind) => [kind.model.name, []]));
  const byName = new Map(kinds.map((kind) => [kind.model.name, kind]));
  const inside = new Map();
  let free = [];
  const gaze = { x: 0, y: 0, heat: 0 };

  function hire(name) {
    let actor = idle.get(name).pop();
    if (!actor) {
      actor = byName.get(name).create();
      actor.group.rotation.order = "ZXY";
      scene.add(actor.group);
    }
    actor.group.visible = true;
    actor.phase = range(0, 7);
    actor.blinkAt = range(0.5, 4);
    actor.greet = range(0, 5);
    return actor;
  }

  function retire(actor) {
    actor.group.visible = false;
    idle.get(actor.model.name).push(actor);
  }

  function act(actor, x, y, time, dt, look) {
    const { uniforms, phase } = actor;
    actor.blinkAt -= dt;
    if (actor.blinkAt < -0.16) actor.blinkAt = range(1.6, 4.6);
    uniforms.uBlink.value =
      actor.blinkAt < 0 ? Math.sin((-actor.blinkAt / 0.16) * Math.PI) : 0;
    const dx = (gaze.x - x) / look;
    const dy = (gaze.y - y) / look;
    const calm = 1 - gaze.heat;
    const ease = 1 - Math.exp(-dt * 5);
    const head = uniforms.uHead.value;
    const toY =
      THREE.MathUtils.clamp(dx * 0.4, -0.5, 0.5) * gaze.heat +
      Math.sin(time * 0.6 + phase) * 0.16 * calm;
    const toX =
      THREE.MathUtils.clamp(-dy * 0.25, -0.24, 0.24) * gaze.heat +
      Math.sin(time * 0.8 + phase * 2) * 0.05 * calm;
    head.x += (toX - head.x) * ease;
    head.y += (toY - head.y) * ease;
    head.z = Math.sin(time * 1.1 + phase) * 0.09;
  }

  return {
    glance(x, y) {
      Object.assign(gaze, { x, y, heat: 1 });
    },
    release(bubble, spot) {
      const actor = inside.get(bubble);
      inside.delete(bubble);
      if (free.filter((f) => !f.leaving).length >= MAX_FREE) {
        free.find((f) => !f.leaving).leaving = true;
      }
      const side = spot.x > 0 ? -1 : 1;
      free.push({
        actor,
        ...spot,
        x0: spot.x,
        y0: spot.y,
        side,
        age: 0,
        nudge: 0,
        hop: 0,
      });
    },
    update({ bubbles, world, time, dt, dance, spin, still, place, strands }) {
      gaze.heat = Math.max(0, gaze.heat - dt * 0.55);
      const { height, unit, ground, landing, eye, depth, front } = world;
      const amount = still ? 0.35 : 1;

      for (const [bubble, actor] of inside) {
        if (!bubbles.includes(bubble)) {
          retire(actor);
          inside.delete(bubble);
        }
      }
      for (const bubble of bubbles) {
        let actor = inside.get(bubble);
        if (!actor) {
          actor = hire(bubble.name);
          inside.set(bubble, actor);
        }
        const { group, uniforms, model, phase } = actor;
        const { x, y, z, scale } = place(bubble);
        const r = bubble.r * scale;
        const bob = Math.sin(time * 1.7 + phase) * 0.035 * amount;
        group.position.set(x, y + bob * r, z);
        group.scale.setScalar(r * 0.84);
        group.rotation.set(
          model.pitch + Math.sin(time * 0.9 + phase) * 0.06 * amount,
          model.yaw + Math.sin(time * 0.55 + phase) * 0.26 * amount + spin,
          Math.sin(time * 0.8 + phase * 1.7) * 0.13 * amount,
        );
        const hello = Math.max(0, Math.sin(time * 0.7 + actor.greet)) ** 6;
        const wave = Math.max(hello, dance);
        uniforms.uLimbs.value.set(
          (0.18 +
            wave * (1.5 + Math.sin(time * 11) * 0.3) +
            Math.sin(time * 1.9 + phase) * 0.12) *
            amount,
          Math.sin(time * 2.3 + phase) * 0.22 * amount,
          Math.sin(time * 1.3 + phase) * 0.09 * amount,
          Math.sin(time * 2.6 + phase) * 0.22 * amount,
        );
        uniforms.uFlap.value =
          -0.35 + Math.sin(time * 5 + phase) * 0.45 * amount;
        uniforms.uStrands.value = strands(bubble.r);
        act(actor, x, y, time, dt, height * 0.3);
      }

      const settling = free.filter((f) => f.actor.model.exit === "hop");
      for (const f of settling) {
        for (const other of settling) {
          const room = (f.r + other.r) * 0.85;
          const gap = f.x - other.x || (f.age > other.age ? 1 : -1);
          if (other !== f && Math.abs(gap) < room) {
            f.nudge += Math.sign(gap) * (room - Math.abs(gap)) * dt * 2.5;
          }
        }
        const edge = world.width / 2 - f.r;
        f.nudge -= (f.x - THREE.MathUtils.clamp(f.x, -edge, edge)) * dt * 6;
      }

      const next = [];
      for (const f of free) {
        const { actor } = f;
        const { group, uniforms, model } = actor;
        f.age += dt;
        const r = f.r;
        let done = false;
        let squash = 1;
        let limbs = 0;
        let kick = 0;
        if (model.exit === "hop") {
          const floor = ground + r * 0.92;
          const drop = Math.max(0, f.y0 - floor);
          const lift = height * 0.42;
          const pull = height * 1.5;
          const air = (lift + Math.sqrt(lift * lift + 2 * pull * drop)) / pull;
          const t = f.age - air;
          let y;
          let roll = 0;
          if (t < 0) {
            y = f.y0 + lift * f.age - 0.5 * pull * f.age * f.age;
            const p = f.age / air;
            f.hop = f.side * unit * 0.12 * p;
            f.k = THREE.MathUtils.lerp(f.k0, landing, smooth(0.1, 0.9, p));
            if (!still) roll = -f.side * Math.PI * 2 * smooth(0.02, 0.88, p);
            squash = 1 + 0.12 * Math.sin(p * Math.PI);
            limbs = 1.9 + Math.sin(f.age * 16) * 0.25;
            kick = Math.sin(f.age * 13) * 0.5;
          } else if (t < HOPS * HOP_TIME) {
            const p = (t % HOP_TIME) / HOP_TIME;
            y = floor + Math.sin(p * Math.PI) * r * 0.55;
            f.hop += f.side * unit * 0.11 * dt;
            squash = 1 - 0.2 * Math.cos(p * Math.PI * 2) ** 5;
            limbs = 1.5 + Math.sin(p * Math.PI) * 0.6;
            kick = Math.sin(p * Math.PI) * 0.4;
          } else {
            const w = t - HOPS * HOP_TIME;
            if (w > WAVE_TIME) f.leaving = true;
            y = floor;
            squash = 1 - 0.14 * Math.exp(-w * 7) * Math.cos(w * 22);
            limbs = 1.5 + Math.sin(w * 15) * 0.35;
          }
          f.x = f.x0 + f.hop + f.nudge;
          if (f.leaving) {
            f.dive = (f.dive ?? 0) + dt / DIVE_TIME;
            y +=
              r *
              (0.5 * Math.sin(Math.min(1, f.dive) * Math.PI) - f.dive ** 2 * 3);
            done = f.dive >= 1;
          } else if (t > -0.2) {
            effects.shadow(
              f.x * f.k,
              eye + (floor - r * 0.8 - eye) * f.k,
              depth * (1 - f.k),
              r * f.k * 1.9 * (1 - 0.3 * Math.min(1, (y - floor) / r)),
              0.5,
            );
          }
          f.y = y;
          group.rotation.set(
            model.pitch * 0.4,
            model.yaw + Math.sin(f.age * 2.2) * 0.12,
            roll,
          );
        } else {
          const p = f.age / FLIGHT_TIME;
          const away = f.side;
          const swim = model.exit === "swim";
          const loop = still ? 0 : smooth(0.12, 0.5, p) * Math.PI * 2;
          f.x =
            f.x0 +
            away * unit * (0.25 * p + 1.5 * p * p) +
            Math.sin(loop) * r * 0.9 * away;
          f.y =
            f.y0 +
            unit * (0.12 * Math.sin(p * 9) + 0.2 * p + 0.75 * p * p) +
            (1 - Math.cos(loop)) * r * 0.7;
          f.k = THREE.MathUtils.lerp(f.k0, front, smooth(0, 0.2, p));
          const facing = model.name === "Fish" ? -model.yaw * away : model.yaw;
          const swing = smooth(0, 0.12, p);
          group.rotation.set(
            model.pitch,
            THREE.MathUtils.lerp(model.yaw, facing, swing) +
              Math.sin(f.age * 6) * (swim ? 0.18 : 0.08),
            swim
              ? loop * away
              : Math.sin(f.age * 5) * 0.16 - 0.2 * away * swing,
          );
          limbs = 0.5 + Math.sin(f.age * (swim ? 9 : 26)) * 0.5;
          kick = Math.sin(f.age * 9) * 0.3;
          squash = 1 + Math.sin(f.age * 9) * 0.06;
          done = p >= 1 || Math.abs(f.x) > world.width * 0.5 + r * 2;
          if (!still && Math.random() < dt * 9) {
            effects.glitter(
              f.x * f.k,
              eye + (f.y - eye) * f.k,
              depth * (1 - f.k) - r,
              r * 0.3 * f.k,
            );
          }
        }
        if (done) {
          retire(actor);
          continue;
        }
        const wide = 1 / Math.sqrt(squash);
        const size = r * f.k * (0.84 + 0.2 * smooth(0, 0.5, f.age));
        group.position.set(
          f.x * f.k,
          eye + (f.y - eye) * f.k - (1 - squash) * size * 0.75,
          depth * (1 - f.k),
        );
        group.scale.set(size * wide, size * squash, size * wide);
        uniforms.uLimbs.value.set(
          limbs * amount,
          kick * amount,
          Math.sin(f.age * 9) * 0.25 * amount,
          Math.sin(f.age * 12) * 0.5 * amount,
        );
        uniforms.uFlap.value = -0.35 + Math.sin(f.age * 17) * 0.75 * amount;
        uniforms.uStrands.value = strands(r);
        uniforms.uBlink.value = 0;
        uniforms.uHead.value.set(-0.06, 0, Math.sin(f.age * 7) * 0.12 * amount);
        next.push(f);
      }
      free = next;
    },
  };
}
