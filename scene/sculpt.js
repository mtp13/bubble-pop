import * as THREE from "../vendor/three.module.min.js";

const COARSE = 4;
const FAR = 9;

export const BONE = {
  none: 0,
  arm: 1,
  leg: 2,
  ear: 3,
  tail: 4,
  eye: 5,
  wing: 6,
};

const linear = (hex) => {
  const c = new THREE.Color(hex);
  return [c.r, c.g, c.b];
};

function rotationRows(x, y, z) {
  const m = new THREE.Matrix4().makeRotationFromEuler(
    new THREE.Euler(x, y, z, "ZYX"),
  ).elements;
  return [m[0], m[1], m[2], m[4], m[5], m[6], m[8], m[9], m[10]];
}

function smoothPath({ path, radii }) {
  const wide = path.map((_, i) => (Array.isArray(radii) ? radii[i] : radii));
  if (path.length === 2) return { points: path, radii: wide };
  const curve = new THREE.CatmullRomCurve3(
    path.map((point) => new THREE.Vector3(...point)),
  );
  const steps = (path.length - 1) * 2;
  const points = [];
  const smoothRadii = [];
  for (let i = 0; i <= steps; i++) {
    const t = i / 2;
    const low = Math.min(path.length - 2, Math.floor(t));
    points.push(curve.getPoint(i / steps).toArray());
    smoothRadii.push(wide[low] + (wide[low + 1] - wide[low]) * (t - low));
  }
  return { points, radii: smoothRadii };
}

const shape = (shared, own) => ({
  oval: false,
  x: 0,
  y: 0,
  z: 0,
  xx: 0,
  xy: 0,
  xz: 0,
  yx: 0,
  yy: 0,
  yz: 0,
  zx: 0,
  zy: 0,
  zz: 0,
  ix: 0,
  iy: 0,
  iz: 0,
  small: 0,
  inverse: 0,
  ra: 0,
  rd: 0,
  bend: 1,
  ...shared,
  ...own,
});

function compile(parts) {
  const list = [];
  const add = (part, side) => {
    const flip = ([x, y, z]) => [x * side, y, z];
    const shared = {
      k: part.k ?? 0.08,
      edge: part.edge ?? 0.03,
      color: linear(part.color),
      fur: part.fur ?? 1,
      bone: part.bone ?? BONE.none,
      swing: (part.swing ?? 1) * side,
      pivot: part.pivot ? flip(part.pivot) : [0, 0, 0],
    };
    if (part.path) {
      const { points, radii } = smoothPath(part);
      for (let i = 0; i < points.length - 1; i++) {
        const a = flip(points[i]);
        const b = flip(points[i + 1]);
        const d = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
        list.push(
          shape(shared, {
            k: i === 0 ? shared.k : 0.01,
            bend: part.whip ? (i + 0.5) / (points.length - 1) : 1,
            x: a[0],
            y: a[1],
            z: a[2],
            ix: d[0],
            iy: d[1],
            iz: d[2],
            inverse: 1 / Math.max(1e-6, d[0] ** 2 + d[1] ** 2 + d[2] ** 2),
            ra: radii[i],
            rd: radii[i + 1] - radii[i],
            low: a.map((v, n) => Math.min(v - radii[i], b[n] - radii[i + 1])),
            high: a.map((v, n) => Math.max(v + radii[i], b[n] + radii[i + 1])),
          }),
        );
      }
      return;
    }
    const [rx, ry, rz] = part.turn ?? [0, 0, 0];
    const [sx, sy, sz] = Array.isArray(part.size)
      ? part.size
      : [part.size, part.size, part.size];
    const center = flip(part.at);
    const m = rotationRows(rx, ry * side, rz * side);
    const reach = [0, 1, 2].map((i) =>
      Math.hypot(m[i] * sx, m[i + 3] * sy, m[i + 6] * sz),
    );
    list.push(
      shape(shared, {
        oval: true,
        x: center[0],
        y: center[1],
        z: center[2],
        xx: m[0] / sx,
        xy: m[1] / sx,
        xz: m[2] / sx,
        yx: m[3] / sy,
        yy: m[4] / sy,
        yz: m[5] / sy,
        zx: m[6] / sz,
        zy: m[7] / sz,
        zz: m[8] / sz,
        ix: 1 / sx,
        iy: 1 / sy,
        iz: 1 / sz,
        small: Math.min(sx, sy, sz),
        low: center.map((v, i) => v - reach[i]),
        high: center.map((v, i) => v + reach[i]),
      }),
    );
  };
  for (const part of parts) {
    add(part, 1);
    if (part.pair) add(part, -1);
  }
  return list;
}

function partDistance(part, x, y, z) {
  const px = x - part.x;
  const py = y - part.y;
  const pz = z - part.z;
  if (part.oval) {
    const qx = part.xx * px + part.xy * py + part.xz * pz;
    const qy = part.yx * px + part.yy * py + part.yz * pz;
    const qz = part.zx * px + part.zy * py + part.zz * pz;
    const k0 = Math.sqrt(qx * qx + qy * qy + qz * qz);
    if (k0 < 1e-5) return -part.small;
    const ux = qx * part.ix;
    const uy = qy * part.iy;
    const uz = qz * part.iz;
    return (k0 * (k0 - 1)) / Math.sqrt(ux * ux + uy * uy + uz * uz);
  }
  const along = (px * part.ix + py * part.iy + pz * part.iz) * part.inverse;
  const h = along < 0 ? 0 : along > 1 ? 1 : along;
  const ex = px - part.ix * h;
  const ey = py - part.iy * h;
  const ez = pz - part.iz * h;
  return Math.sqrt(ex * ex + ey * ey + ez * ez) - part.ra - part.rd * h;
}

function distance(list, x, y, z) {
  let sum = FAR;
  for (let i = 0; i < list.length; i++) {
    const { k } = list[i];
    const d = partDistance(list[i], x, y, z);
    const gap = Math.abs(sum - d);
    if (gap >= k) sum = d < sum ? d : sum;
    else sum = (d < sum ? d : sum) - ((k - gap) * (k - gap)) / (4 * k);
  }
  return sum;
}

function surfaceLook(list, x, y, z, look) {
  let sum = FAR;
  look.weight = 0;
  look.bone = 0;
  for (const part of list) {
    const d = partDistance(part, x, y, z);
    const mix = (width) =>
      Math.min(1, Math.max(0, 0.5 + (0.5 * (sum - d)) / width));
    const t = mix(part.edge);
    for (let c = 0; c < 3; c++) {
      look.color[c] += (part.color[c] - look.color[c]) * t;
    }
    look.fur += (part.fur - look.fur) * t;
    const soft = mix(Math.max(part.k, 0.02));
    const pull = part.bone ? part.swing * part.bend : 0;
    look.weight += (pull - look.weight) * soft;
    if (part.bone && soft > 0.02) {
      look.bone = part.bone;
      look.pivot = part.pivot;
    }
    const gap = Math.abs(sum - d);
    sum =
      Math.min(sum, d) -
      (gap < part.k ? (part.k - gap) ** 2 / (4 * part.k) : 0);
  }
  return look;
}

function gradient(list, x, y, z, out) {
  const e = 0.004;
  out[0] = distance(list, x + e, y, z) - distance(list, x - e, y, z);
  out[1] = distance(list, x, y + e, z) - distance(list, x, y - e, z);
  out[2] = distance(list, x, y, z + e) - distance(list, x, y, z - e);
  const length = Math.hypot(out[0], out[1], out[2]) || 1;
  out[0] /= length;
  out[1] /= length;
  out[2] /= length;
  return length / (2 * e);
}

function bounds(list) {
  const edge = (key, pick) =>
    [0, 1, 2].map((i) => pick(...list.map((part) => part[key][i])));
  return { low: edge("low", Math.min), high: edge("high", Math.max) };
}

export function createSculpture(parts) {
  const list = compile(parts);
  return {
    onSurface(x, y, side = 1) {
      let z = 1.2 * side;
      for (let i = 0; i < 60; i++) {
        const d = distance(list, x, y, z);
        if (d < 0.001) break;
        z -= d * side * 0.8;
      }
      const normal = [0, 0, side];
      gradient(list, x, y, z, normal);
      return { point: [x, y, z], normal };
    },
    mesh(cell, paint) {
      const { low, high } = bounds(list);
      const pad = cell * 3;
      const blocks = [0, 1, 2].map((i) =>
        Math.ceil((high[i] - low[i] + pad * 2) / (cell * COARSE)),
      );
      const size = blocks.map((n) => n * COARSE + 1);
      const origin = low.map((v) => v - pad);
      const [nx, ny, nz] = size;
      const step = [1, nx, nx * ny];
      const field = new Float32Array(nx * ny * nz).fill(FAR);
      const active = [];
      const half = (cell * COARSE) / 2;
      const reach = half * Math.sqrt(3);
      for (let bz = 0; bz < blocks[2]; bz++) {
        for (let by = 0; by < blocks[1]; by++) {
          for (let bx = 0; bx < blocks[0]; bx++) {
            const x = origin[0] + (bx * 2 + 1) * half;
            const y = origin[1] + (by * 2 + 1) * half;
            const z = origin[2] + (bz * 2 + 1) * half;
            const middle = distance(list, x, y, z);
            const inside = middle < 0;
            const near = Math.abs(middle) < reach * 1.7;
            let local = list;
            if (near) {
              local = list.filter(
                (part) =>
                  partDistance(part, x, y, z) < middle + part.k + reach * 3.4,
              );
              const wide = list.filter(
                (part) =>
                  partDistance(part, x, y, z) < middle + part.k + reach + 0.5,
              );
              active.push({ bx, by, bz, local, wide });
            } else if (!inside) continue;
            for (let k = 0; k <= COARSE; k++) {
              for (let j = 0; j <= COARSE; j++) {
                for (let i = 0; i <= COARSE; i++) {
                  const gx = bx * COARSE + i;
                  const gy = by * COARSE + j;
                  const gz = bz * COARSE + k;
                  const index = gx + gy * step[1] + gz * step[2];
                  if (near) {
                    field[index] = distance(
                      local,
                      origin[0] + gx * cell,
                      origin[1] + gy * cell,
                      origin[2] + gz * cell,
                    );
                  } else if (field[index] === FAR) field[index] = -FAR;
                }
              }
            }
          }
        }
      }

      const vertexAt = new Int32Array(nx * ny * nz).fill(-1);
      const out = {
        position: [],
        normal: [],
        color: [],
        look: [],
        pivot: [],
        index: [],
      };
      const normal = [0, 0, 0];
      const look = {
        color: [0, 0, 0],
        fur: 1,
        weight: 0,
        bone: 0,
        pivot: null,
      };
      let count = 0;
      for (const { bx, by, bz, local, wide } of active) {
        for (let k = 0; k < COARSE; k++) {
          for (let j = 0; j < COARSE; j++) {
            for (let i = 0; i < COARSE; i++) {
              const gx = bx * COARSE + i;
              const gy = by * COARSE + j;
              const gz = bz * COARSE + k;
              const base = gx + gy * step[1] + gz * step[2];
              const sign = field[base] < 0;
              let split = false;
              for (let corner = 1; corner < 8 && !split; corner++) {
                const at =
                  base +
                  (corner & 1) +
                  ((corner >> 1) & 1) * step[1] +
                  (corner >> 2) * step[2];
                split = field[at] < 0 !== sign;
              }
              if (!split) continue;
              let crossings = 0;
              let sx = 0;
              let sy = 0;
              let sz = 0;
              for (let axis = 0; axis < 3; axis++) {
                const u = (axis + 1) % 3;
                const v = (axis + 2) % 3;
                for (let edge = 0; edge < 4; edge++) {
                  const du = edge & 1;
                  const dv = edge >> 1;
                  const from = base + du * step[u] + dv * step[v];
                  const a = field[from];
                  const b = field[from + step[axis]];
                  if (a < 0 === b < 0) continue;
                  const place = [0, 0, 0];
                  place[axis] = a / (a - b);
                  place[u] = du;
                  place[v] = dv;
                  sx += place[0];
                  sy += place[1];
                  sz += place[2];
                  crossings += 1;
                }
              }
              let x = origin[0] + (gx + sx / crossings) * cell;
              let y = origin[1] + (gy + sy / crossings) * cell;
              let z = origin[2] + (gz + sz / crossings) * cell;
              const slope = gradient(local, x, y, z, normal);
              const pull = Math.max(
                -cell * 0.5,
                Math.min(
                  cell * 0.5,
                  distance(local, x, y, z) / Math.max(0.4, slope),
                ),
              );
              x -= normal[0] * pull;
              y -= normal[1] * pull;
              z -= normal[2] * pull;
              gradient(local, x, y, z, normal);
              let shade = 0;
              for (const [far, weight] of [
                [0.05, 0.5],
                [0.12, 0.32],
                [0.24, 0.18],
              ]) {
                const open = distance(
                  wide,
                  x + normal[0] * far,
                  y + normal[1] * far,
                  z + normal[2] * far,
                );
                shade += weight * Math.min(1, Math.max(0, open / far));
              }
              look.fur = 1;
              surfaceLook(local, x, y, z, look);
              paint?.(look, x, y, z, normal);
              out.position.push(x, y, z);
              out.normal.push(normal[0], normal[1], normal[2]);
              out.color.push(look.color[0], look.color[1], look.color[2]);
              out.look.push(
                look.fur,
                0.3 + 0.7 * shade,
                look.bone,
                look.weight,
              );
              out.pivot.push(...(look.pivot ?? [0, 0, 0]));
              vertexAt[base] = count++;
            }
          }
        }
      }

      for (let base = 0; base < vertexAt.length; base++) {
        if (vertexAt[base] < 0) continue;
        for (let axis = 0; axis < 3; axis++) {
          const a = field[base] < 0;
          if (a === field[base + step[axis]] < 0) continue;
          const u = step[(axis + 1) % 3];
          const v = step[(axis + 2) % 3];
          const quad = [
            vertexAt[base],
            vertexAt[base - u],
            vertexAt[base - u - v],
            vertexAt[base - v],
          ];
          if (quad.some((q) => q === undefined || q < 0)) continue;
          const [p, q, r, s] = a ? quad : quad.reverse();
          out.index.push(p, q, r, p, r, s);
        }
      }
      return toGeometry(out);
    },
  };
}

function toGeometry(out) {
  const geometry = new THREE.BufferGeometry();
  const set = (name, list, size) =>
    geometry.setAttribute(name, new THREE.Float32BufferAttribute(list, size));
  set("position", out.position, 3);
  set("normal", out.normal, 3);
  set("aColor", out.color, 3);
  set("aLook", out.look, 4);
  set("aPivot", out.pivot, 3);
  geometry.setIndex(out.index);
  return geometry;
}

export function createDetails() {
  const out = {
    position: [],
    normal: [],
    color: [],
    look: [],
    pivot: [],
    index: [],
  };
  return {
    add(
      geometry,
      { color, colors, gloss = 1, bone = 0, weight = 1, pivot = [0, 0, 0] },
    ) {
      const start = out.position.length / 3;
      const { position, normal } = geometry.attributes;
      out.position.push(...position.array);
      out.normal.push(...normal.array);
      if (colors) out.color.push(...colors);
      const rgb = colors ? [] : linear(color);
      for (let i = 0; i < position.count; i++) {
        out.color.push(...rgb);
        out.look.push(gloss, 1, bone, weight);
        out.pivot.push(...pivot);
      }
      for (const i of geometry.index.array) out.index.push(start + i);
      geometry.dispose();
    },
    finish: () => toGeometry(out),
  };
}
