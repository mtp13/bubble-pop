import * as THREE from "../vendor/three.module.min.js";
import { BONE, createDetails, createSculpture } from "./sculpt.js";

const CELL = 0.034;
const { arm, leg, ear, tail } = BONE;

const rgb = (hex) => new THREE.Color(hex).toArray();
const clamp = (v) => Math.min(1, Math.max(0, v));
const smooth = (low, high, v) => {
  const t = clamp((v - low) / (high - low));
  return t * t * (3 - 2 * t);
};
const blend = (look, color, amount) => {
  for (let i = 0; i < 3; i++) {
    look.color[i] += (color[i] - look.color[i]) * amount;
  }
};
const spot = (look, color, x, y, z, [cx, cy, cz], size, soft = 0.03) => {
  const d = Math.hypot(x - cx, y - cy, z - cz);
  blend(look, color, 1 - smooth(size - soft, size + soft, d));
};
const PINK = rgb(0xff8fa3);
const blush = (look, x, y, z, cx, cy, amount = 0.5) => {
  if (z < 0.1) return;
  const d = Math.hypot(Math.abs(x) - cx, (y - cy) * 1.25);
  blend(look, PINK, amount * (1 - smooth(0.02, 0.13, d)));
};

function buddy({
  coat,
  belly = coat,
  paw = coat,
  sole = paw,
  head = [0.48, 0.43, 0.4],
  headY = 0.2,
  fur = 1,
}) {
  return [
    { at: [0, -0.46, 0], size: [0.33, 0.35, 0.29], color: coat, fur },
    {
      at: [0, -0.47, 0.13],
      size: [0.22, 0.25, 0.18],
      color: belly,
      k: 0.03,
      edge: 0.02,
      fur,
    },
    { at: [0, headY, 0.03], size: head, color: coat, k: 0.1, fur },
    {
      path: [
        [0.24, -0.27, 0.1],
        [0.37, -0.42, 0.24],
      ],
      radii: [0.095, 0.11],
      color: coat,
      pair: true,
      k: 0.07,
      bone: arm,
      pivot: [0.24, -0.26, 0.08],
      fur,
    },
    {
      at: [0.385, -0.44, 0.26],
      size: 0.108,
      color: paw,
      pair: true,
      k: 0.03,
      bone: arm,
      pivot: [0.24, -0.26, 0.08],
      fur,
    },
    {
      path: [
        [0.17, -0.68, 0.06],
        [0.24, -0.74, 0.3],
      ],
      radii: [0.13, 0.135],
      color: coat,
      pair: true,
      k: 0.07,
      bone: leg,
      pivot: [0.17, -0.68, 0.06],
      fur,
    },
    {
      at: [0.245, -0.735, 0.38],
      size: [0.1, 0.105, 0.075],
      color: sole,
      pair: true,
      k: 0.03,
      bone: leg,
      pivot: [0.17, -0.68, 0.06],
      fur: fur * 0.4,
    },
  ];
}

const earPart = (options) => ({
  pair: true,
  bone: ear,
  k: 0.05,
  ...options,
});

function kit(sculpture, eyes) {
  const details = createDetails();
  const ball = (center, size, look) => {
    const geometry = new THREE.SphereGeometry(1, 20, 14);
    const [sx, sy, sz] = Array.isArray(size) ? size : [size, size, size];
    geometry.scale(sx, sy, sz);
    if (look.turn) {
      geometry.applyMatrix4(
        new THREE.Matrix4().makeRotationFromEuler(
          new THREE.Euler(...look.turn),
        ),
      );
    }
    geometry.translate(...center);
    details.add(geometry, look);
  };
  const tube = (points, radius, look) => {
    const curve = new THREE.CatmullRomCurve3(
      points.map((p) => new THREE.Vector3(...p)),
    );
    details.add(
      new THREE.TubeGeometry(curve, points.length * 5, radius, 8),
      look,
    );
    ball(points[0], radius, look);
    ball(points.at(-1), radius, look);
  };
  const horn = (points, wide, narrow, look) => {
    const steps = 24;
    const ring = 13;
    const geometry = new THREE.TubeGeometry(
      new THREE.CatmullRomCurve3(points.map((p) => new THREE.Vector3(...p))),
      steps,
      1,
      ring - 1,
    );
    const { position, normal } = geometry.attributes;
    for (let i = 0; i < position.count; i++) {
      const t = Math.floor(i / ring) / steps;
      const pull = 1 - (wide + (narrow - wide) * t);
      position.setXYZ(
        i,
        position.getX(i) - normal.getX(i) * pull,
        position.getY(i) - normal.getY(i) * pull,
        position.getZ(i) - normal.getZ(i) * pull,
      );
    }
    details.add(geometry, look);
    ball(points.at(-1), narrow, look);
  };
  const lift = (x, y, out) => {
    const { point, normal } = sculpture.onSurface(x, y);
    return point.map((v, i) => v + normal[i] * out);
  };
  const kitParts = {
    details,
    ball,
    tube,
    horn,
    lift,
    eyes() {
      const { x, y, r, iris, white, sink = 0.35 } = eyes;
      for (const side of [-1, 1]) {
        const center = lift(x * side, y, -r * sink);
        const look = { bone: BONE.eye, pivot: center };
        const at = (dx, dy, dz) => [
          center[0] + dx * r,
          center[1] + dy * r,
          center[2] + dz * r,
        ];
        if (white) {
          ball(center, r, { ...look, color: 0xffffff });
          ball(at(-side * 0.12, 0, 0.42), r * 0.72, {
            ...look,
            color: 0x120c0a,
          });
        } else if (iris) {
          ball(center, r, { ...look, color: iris });
          ball(at(0, 0, 0.34), [r * 0.74, r * 0.8, r * 0.74], {
            ...look,
            color: 0x0d0808,
          });
        } else {
          ball(center, [r, r * 1.08, r], { ...look, color: 0x140c0a });
        }
        ball(at(-0.3, 0.44, 0.86), r * 0.27, {
          ...look,
          color: 0xffffff,
          gloss: -1,
        });
        ball(at(0.32, -0.32, 0.92), r * 0.12, {
          ...look,
          color: 0xffffff,
          gloss: -1,
        });
      }
    },
    nose(y, size, color, x = 0) {
      ball(lift(x, y, size[2] * 0.2), size, { color });
    },
    smile(y, width, curve, { color = 0x3a1c18, radius = 0.013, x = 0 } = {}) {
      const points = [];
      for (let i = 0; i <= 8; i++) {
        const t = i / 4 - 1;
        points.push(lift(x + t * width, y + t * t * curve, 0.006));
      }
      tube(points, radius, { color, gloss: 0.4 });
    },
    muzzleMouth(y, width, drop, options) {
      kitParts.smile(y, width, drop, { ...options, x: -width });
      kitParts.smile(y, width, drop, { ...options, x: width });
    },
    openMouth(y, width, height) {
      ball(lift(0, y, -0.02), [width, height, 0.035], {
        color: 0x6b1a22,
        gloss: 0.3,
      });
      ball(
        lift(0, y - height * 0.35, 0.0),
        [width * 0.62, height * 0.5, 0.03],
        {
          color: 0xff7d8f,
          gloss: 0.5,
        },
      );
    },
    whiskers(x, y, color = 0xffffff) {
      for (const side of [-1, 1]) {
        for (const slope of [-0.05, 0.02, 0.09]) {
          const root = lift(x * side, y + slope * 0.5, 0);
          tube(
            [
              root,
              [root[0] + side * 0.13, root[1] + slope, root[2] + 0.05],
              [root[0] + side * 0.27, root[1] + slope * 1.5, root[2] + 0.01],
            ],
            0.006,
            { color, gloss: 0.3 },
          );
        }
      }
    },
  };
  return kitParts;
}

const stripes = (value, width) => smooth(width, width * 0.55, Math.abs(value));
const cellSeam = (x, y, z) => {
  let first = 9;
  let second = 9;
  const jitter = (n) => {
    const v = Math.sin(n) * 43758.5453;
    return v - Math.floor(v);
  };
  for (let i = -1; i <= 1; i++) {
    for (let j = -1; j <= 1; j++) {
      for (let k = -1; k <= 1; k++) {
        const cx = Math.floor(x) + i;
        const cy = Math.floor(y) + j;
        const cz = Math.floor(z) + k;
        const n = cx * 12.99 + cy * 78.23 + cz * 37.72;
        const d = Math.hypot(
          cx + jitter(n) - x,
          cy + jitter(n + 4.1) - y,
          cz + jitter(n + 9.7) - z,
        );
        if (d < first) [first, second] = [d, first];
        else if (d < second) second = d;
      }
    }
  }
  return second - first;
};
const patches = (x, y, z, centers) =>
  Math.min(
    ...centers.map(
      ([cx, cy, cz, r]) =>
        Math.hypot(x - cx, y - cy, z - cz) -
        r * (1 + 0.16 * Math.sin(x * 21 + cy * 9) * Math.cos(y * 17 + cx * 7)),
    ),
  );

const ANIMALS = [
  {
    name: "Puppy",
    fur: 0.045,
    parts: [
      ...buddy({ coat: 0xd99a55, belly: 0xfff1dc, paw: 0xfff1dc }),
      {
        at: [0, 0.07, 0.35],
        size: [0.2, 0.16, 0.17],
        color: 0xfff1dc,
        k: 0.08,
        fur: 0.45,
      },
      earPart({
        path: [
          [0.36, 0.5, 0.02],
          [0.5, 0.36, 0.08],
          [0.53, 0.1, 0.12],
        ],
        radii: [0.07, 0.11, 0.125],
        color: 0x6f3f1f,
        pivot: [0.36, 0.5, 0.02],
      }),
      {
        path: [
          [0.1, -0.6, -0.26],
          [0.34, -0.5, -0.36],
          [0.46, -0.28, -0.34],
        ],
        radii: [0.06, 0.055, 0.045],
        color: 0xd99a55,
        bone: tail,
        pivot: [0.1, -0.6, -0.26],
      },
    ],
    paint(look, x, y, z) {
      if (z > 0.1 && y > -0.1) {
        blend(
          look,
          rgb(0xfff1dc),
          (1 - smooth(0.03, 0.075, Math.abs(x) + (y - 0.3) * 0.05)) *
            smooth(0.02, 0.12, y),
        );
        spot(look, rgb(0x6f3f1f), x, y, z, [0.2, 0.3, 0.36], 0.15);
      }
      blush(look, x, y, z, 0.33, 0.1, 0.35);
    },
    eyes: { x: 0.185, y: 0.27, r: 0.082 },
    face(k) {
      k.eyes();
      k.nose(0.145, [0.075, 0.055, 0.05], 0x1c1210);
      k.muzzleMouth(0.03, 0.06, 0.035);
      k.ball(k.lift(0, -0.035, 0.0), [0.05, 0.075, 0.025], {
        color: 0xff6f86,
        gloss: 0.5,
        turn: [0.25, 0, 0],
      });
    },
  },
  {
    name: "Kitty",
    fur: 0.04,
    parts: [
      ...buddy({ coat: 0xf2b266, belly: 0xfffaf0, paw: 0xfffaf0 }),
      {
        at: [0, 0.06, 0.35],
        size: [0.17, 0.115, 0.12],
        color: 0xfffaf0,
        k: 0.07,
        fur: 0.4,
      },
      earPart({
        path: [
          [0.28, 0.47, 0.02],
          [0.37, 0.76, 0.02],
        ],
        radii: [0.15, 0.025],
        color: 0xf2b266,
        pivot: [0.28, 0.45, 0.02],
      }),
      earPart({
        path: [
          [0.285, 0.5, 0.105],
          [0.355, 0.7, 0.055],
        ],
        radii: [0.085, 0.015],
        color: 0xff9fb0,
        k: 0.015,
        edge: 0.012,
        fur: 0.2,
        pivot: [0.28, 0.45, 0.02],
      }),
      {
        path: [
          [0.08, -0.66, -0.24],
          [0.4, -0.68, -0.28],
          [0.56, -0.45, -0.24],
          [0.5, -0.2, -0.2],
          [0.57, -0.06, -0.18],
        ],
        radii: [0.055, 0.055, 0.055, 0.055, 0.045],
        color: 0xf2b266,
        bone: tail,
        whip: true,
        pivot: [0.08, -0.66, -0.24],
      },
    ],
    paint(look, x, y, z) {
      const dark = rgb(0xc9752f);
      if (y > 0.36 && z > 0 && Math.abs(x) < 0.17) {
        const line = Math.abs(x) < 0.05 ? x : Math.abs(x) - 0.105;
        blend(look, dark, stripes(line, 0.034) * smooth(0.38, 0.44, y));
      }
      if (Math.abs(x) > 0.36 && y < 0.3 && y > -0.05) {
        blend(look, dark, stripes(((y * 9 + 9) % 1) - 0.5, 0.22) * 0.85);
      }
      if (z < 0 && y < -0.1) {
        blend(look, dark, stripes(((y * 7 + 9) % 1) - 0.5, 0.25) * 0.85);
      }
      blush(look, x, y, z, 0.32, 0.1, 0.4);
    },
    eyes: { x: 0.19, y: 0.235, r: 0.09, iris: 0x4fa83d },
    face(k) {
      k.eyes();
      k.nose(0.115, [0.042, 0.03, 0.03], 0xff7d93);
      k.muzzleMouth(0.045, 0.05, 0.03);
      k.whiskers(0.2, 0.07);
    },
  },
  {
    name: "Bunny",
    fur: 0.05,
    parts: [
      ...buddy({
        coat: 0xfaf5f1,
        belly: 0xffffff,
        head: [0.43, 0.38, 0.37],
        headY: 0.06,
      }),
      {
        at: [0, -0.06, 0.33],
        size: [0.16, 0.11, 0.11],
        color: 0xffffff,
        k: 0.07,
        fur: 0.4,
      },
      earPart({
        path: [
          [0.15, 0.36, 0],
          [0.2, 0.6, -0.02],
          [0.24, 0.84, 0],
        ],
        radii: [0.085, 0.115, 0.075],
        color: 0xfaf5f1,
        pivot: [0.15, 0.36, 0],
        whip: true,
      }),
      earPart({
        path: [
          [0.16, 0.44, 0.075],
          [0.2, 0.62, 0.075],
          [0.235, 0.8, 0.055],
        ],
        radii: [0.04, 0.06, 0.035],
        color: 0xffa9bb,
        k: 0.012,
        edge: 0.012,
        fur: 0.2,
        pivot: [0.15, 0.36, 0],
        whip: true,
      }),
      { at: [0, -0.62, -0.32], size: 0.13, color: 0xffffff, k: 0.04 },
    ],
    paint(look, x, y, z) {
      blush(look, x, y, z, 0.29, -0.03, 0.6);
    },
    eyes: { x: 0.175, y: 0.1, r: 0.08 },
    face(k) {
      k.eyes();
      k.nose(-0.01, [0.042, 0.03, 0.03], 0xff7d93);
      k.muzzleMouth(-0.08, 0.05, 0.03);
      for (const side of [-1, 1]) {
        k.ball(k.lift(0.02 * side, -0.115, 0.004), [0.02, 0.036, 0.014], {
          color: 0xffffff,
          gloss: 0.6,
        });
      }
    },
  },
  {
    name: "Bear",
    fur: 0.055,
    parts: [
      ...buddy({ coat: 0x8a5429, belly: 0xd9a566, sole: 0xd9a566 }),
      earPart({
        at: [0.36, 0.54, 0],
        size: [0.15, 0.15, 0.09],
        color: 0x8a5429,
        pivot: [0.3, 0.46, 0],
      }),
      earPart({
        at: [0.36, 0.54, 0.07],
        size: [0.085, 0.085, 0.04],
        color: 0xd9a566,
        k: 0.012,
        edge: 0.012,
        fur: 0.3,
        pivot: [0.3, 0.46, 0],
      }),
      {
        at: [0, 0.07, 0.35],
        size: [0.19, 0.145, 0.15],
        color: 0xe3b67c,
        k: 0.05,
        fur: 0.4,
      },
    ],
    paint(look, x, y, z) {
      blush(look, x, y, z, 0.33, 0.1, 0.4);
    },
    eyes: { x: 0.18, y: 0.265, r: 0.07 },
    face(k) {
      k.eyes();
      k.nose(0.145, [0.075, 0.05, 0.045], 0x20120d);
      k.smile(0.02, 0.085, 0.045);
    },
  },
  {
    name: "Panda",
    fur: 0.055,
    parts: [
      ...buddy({ coat: 0xffffff, paw: 0x25242a, sole: 0x3d3b44 }).map((part) =>
        part.bone ? { ...part, color: 0x25242a } : part,
      ),
      earPart({
        at: [0.37, 0.54, 0],
        size: [0.145, 0.145, 0.09],
        color: 0x25242a,
        pivot: [0.3, 0.46, 0],
        edge: 0.015,
      }),
      {
        at: [0, 0.07, 0.35],
        size: [0.16, 0.115, 0.11],
        color: 0xffffff,
        k: 0.06,
        fur: 0.4,
      },
    ],
    paint(look, x, y, z) {
      if (z > 0.1 && y > 0) {
        const ax = Math.abs(x) - 0.2;
        const ay = y - 0.235;
        const u = ax * 0.8 + ay * 0.6;
        const v = ay * 0.8 - ax * 0.6;
        blend(
          look,
          rgb(0x25242a),
          1 - smooth(0.86, 1.1, Math.hypot(u / 0.105, v / 0.145)),
        );
      }
      if (y < -0.18 && y > -0.36) {
        blend(
          look,
          rgb(0x25242a),
          smooth(-0.37, -0.33, y) * smooth(-0.17, -0.21, y),
        );
      }
      blush(look, x, y, z, 0.35, 0.05, 0.4);
    },
    eyes: { x: 0.18, y: 0.25, r: 0.072 },
    face(k) {
      k.eyes();
      k.nose(0.125, [0.06, 0.042, 0.04], 0x17151a);
      k.smile(0.025, 0.075, 0.04);
    },
  },
  {
    name: "Frog",
    fur: 0,
    parts: [
      ...buddy({
        coat: 0x5fc13f,
        belly: 0xe9f7b4,
        head: [0.52, 0.36, 0.4],
        headY: 0.12,
      }),
      {
        at: [0.27, 0.42, 0.12],
        size: 0.17,
        color: 0x5fc13f,
        pair: true,
        k: 0.08,
      },
      {
        at: [0, -0.02, 0.2],
        size: [0.42, 0.18, 0.25],
        color: 0xe9f7b4,
        k: 0.05,
        edge: 0.03,
      },
      {
        path: [
          [0.27, -0.74, 0.36],
          [0.42, -0.79, 0.46],
        ],
        radii: [0.06, 0.055],
        color: 0x5fc13f,
        pair: true,
        bone: leg,
        pivot: [0.17, -0.68, 0.06],
      },
      {
        path: [
          [0.25, -0.74, 0.38],
          [0.2, -0.79, 0.54],
        ],
        radii: [0.06, 0.055],
        color: 0x5fc13f,
        pair: true,
        bone: leg,
        pivot: [0.17, -0.68, 0.06],
      },
    ],
    paint(look, x, y, z) {
      const dark = rgb(0x3b942c);
      spot(look, dark, x, y, z, [0.14, 0.47, -0.05], 0.06);
      spot(look, dark, x, y, z, [-0.1, 0.46, -0.1], 0.075);
      spot(look, dark, x, y, z, [0, 0.42, 0.22], 0.045);
      blush(look, x, y, z, 0.38, 0.1, 0.6);
    },
    eyes: { x: 0.275, y: 0.45, r: 0.125, white: true, sink: 0.5 },
    face(k) {
      k.eyes();
      k.smile(0.02, 0.27, 0.12, { radius: 0.016, color: 0x2a5a1c });
      k.ball(k.lift(-0.045, 0.2, 0), 0.014, { color: 0x2a5a1c, gloss: 0.3 });
      k.ball(k.lift(0.045, 0.2, 0), 0.014, { color: 0x2a5a1c, gloss: 0.3 });
    },
  },
  {
    name: "Monkey",
    fur: 0.045,
    parts: [
      ...buddy({
        coat: 0x7d4a27,
        belly: 0xf0c79a,
        paw: 0xf0c79a,
        sole: 0xf0c79a,
        head: [0.43, 0.42, 0.39],
      }),
      earPart({
        at: [0.5, 0.22, 0],
        size: [0.155, 0.17, 0.07],
        color: 0x7d4a27,
        pivot: [0.4, 0.22, 0],
      }),
      earPart({
        at: [0.51, 0.22, 0.055],
        size: [0.1, 0.115, 0.035],
        color: 0xf0b98c,
        k: 0.012,
        edge: 0.012,
        fur: 0.1,
        pivot: [0.4, 0.22, 0],
      }),
      {
        at: [0.12, 0.27, 0.3],
        size: [0.17, 0.16, 0.13],
        color: 0xf0c79a,
        pair: true,
        k: 0.04,
        edge: 0.012,
        fur: 0.12,
      },
      {
        at: [0, 0.05, 0.31],
        size: [0.27, 0.17, 0.18],
        color: 0xf0c79a,
        k: 0.05,
        edge: 0.012,
        fur: 0.12,
      },
      {
        path: [
          [0.06, -0.62, -0.26],
          [-0.3, -0.62, -0.34],
          [-0.55, -0.45, -0.3],
          [-0.58, -0.22, -0.28],
          [-0.46, -0.12, -0.27],
          [-0.38, -0.2, -0.26],
        ],
        radii: [0.045, 0.045, 0.042, 0.04, 0.038, 0.036],
        color: 0x7d4a27,
        bone: tail,
        whip: true,
        pivot: [0.06, -0.62, -0.26],
      },
      {
        path: [
          [0, 0.58, 0.05],
          [0.03, 0.72, 0.09],
        ],
        radii: [0.07, 0.015],
        color: 0x7d4a27,
        fur: 1.6,
      },
    ],
    paint(look, x, y, z) {
      blush(look, x, y, z, 0.2, 0.08, 0.5);
    },
    eyes: { x: 0.135, y: 0.285, r: 0.075 },
    face(k) {
      k.eyes();
      for (const side of [-1, 1]) {
        k.ball(k.lift(0.032 * side, 0.135, -0.004), [0.017, 0.012, 0.012], {
          color: 0x5b2f1a,
          gloss: 0.2,
        });
      }
      k.smile(0.005, 0.15, 0.065, { radius: 0.014 });
    },
  },
  {
    name: "Piggy",
    fur: 0,
    parts: [
      ...buddy({
        coat: 0xffa9b8,
        belly: 0xffc4ce,
        paw: 0xf08398,
        sole: 0xf08398,
      }),
      {
        path: [
          [0, 0.13, 0.36],
          [0, 0.13, 0.5],
        ],
        radii: [0.145, 0.135],
        color: 0xff8ba0,
        k: 0.04,
        edge: 0.015,
      },
      earPart({
        path: [
          [0.27, 0.53, 0.05],
          [0.4, 0.62, 0.12],
          [0.44, 0.48, 0.26],
        ],
        radii: [0.11, 0.09, 0.025],
        color: 0xff9aac,
        pivot: [0.27, 0.53, 0.05],
      }),
      {
        path: [
          [0.1, -0.5, -0.27],
          [0.24, -0.46, -0.36],
          [0.27, -0.36, -0.34],
          [0.19, -0.35, -0.34],
          [0.24, -0.26, -0.36],
        ],
        radii: 0.03,
        color: 0xff8ba0,
        bone: tail,
        pivot: [0.1, -0.5, -0.27],
      },
    ],
    paint(look, x, y, z) {
      blush(look, x, y, z, 0.33, 0.1, 0.6);
    },
    eyes: { x: 0.2, y: 0.3, r: 0.075 },
    face(k) {
      k.eyes();
      for (const side of [-1, 1]) {
        k.ball(k.lift(0.052 * side, 0.135, -0.012), [0.026, 0.042, 0.02], {
          color: 0xa83e58,
          gloss: 0.2,
        });
      }
      k.smile(-0.06, 0.12, 0.05, { color: 0x9c3550 });
    },
  },
  {
    name: "Cow",
    fur: 0.025,
    parts: [
      ...buddy({
        coat: 0xffffff,
        belly: 0xffffff,
        paw: 0x4a3a36,
        sole: 0x4a3a36,
        head: [0.42, 0.43, 0.38],
      }),
      {
        at: [0, 0.03, 0.3],
        size: [0.28, 0.17, 0.2],
        color: 0xffb3bd,
        k: 0.05,
        edge: 0.015,
        fur: 0.2,
      },
      earPart({
        at: [0.53, 0.37, -0.02],
        size: [0.18, 0.1, 0.06],
        turn: [0, 0, -0.25],
        color: 0x2b2627,
        pivot: [0.38, 0.4, 0],
      }),
      earPart({
        at: [0.545, 0.365, 0.025],
        size: [0.115, 0.055, 0.035],
        turn: [0, 0, -0.25],
        color: 0xffa9b8,
        k: 0.012,
        edge: 0.01,
        fur: 0.2,
        pivot: [0.38, 0.4, 0],
      }),
      {
        path: [
          [0, 0.6, 0.02],
          [0, 0.56, 0.24],
        ],
        radii: [0.09, 0.05],
        color: 0x2b2627,
        fur: 2.4,
        edge: 0.015,
      },
    ],
    paint(look, x, y, z) {
      if (look.color[2] > 0.95) {
        const d = patches(x, y, z, [
          [0.24, 0.36, 0.28, 0.2],
          [-0.42, 0.12, 0.05, 0.17],
          [-0.24, -0.38, 0.2, 0.15],
          [0.3, -0.56, 0, 0.17],
          [-0.1, 0.4, -0.35, 0.22],
          [0, -0.4, -0.3, 0.2],
        ]);
        blend(look, rgb(0x2b2627), 1 - smooth(-0.012, 0.012, d));
      }
      blush(look, x, y, z, 0.32, 0.13, 0.25);
    },
    eyes: { x: 0.185, y: 0.3, r: 0.08 },
    face(k) {
      k.eyes();
      for (const side of [-1, 1]) {
        k.ball(k.lift(0.1 * side, 0.09, -0.008), [0.028, 0.034, 0.02], {
          color: 0xb0465c,
          gloss: 0.2,
        });
      }
      for (const side of [-1, 1]) {
        k.horn(
          [
            [0.18 * side, 0.5, 0],
            [0.3 * side, 0.64, 0.02],
            [0.29 * side, 0.8, 0.04],
          ],
          0.07,
          0.022,
          { color: 0xf3e4c6, gloss: 0.5 },
        );
      }
      k.smile(-0.045, 0.14, 0.045, { color: 0x9c3550 });
    },
  },
  {
    name: "Lion",
    fur: 0.05,
    parts: [
      {
        at: [0, 0.18, -0.08],
        size: [0.62, 0.6, 0.27],
        color: 0xa8501a,
        fur: 2.6,
      },
      ...Array.from({ length: 13 }, (_, i) => {
        const a = (i / 13) * Math.PI * 2;
        return {
          at: [Math.sin(a) * 0.5, 0.18 + Math.cos(a) * 0.48, 0.05],
          size: 0.15,
          color: i % 2 ? 0xc4661f : 0xa8501a,
          k: 0.05,
          edge: 0.05,
          fur: 2.4,
        };
      }),
      ...buddy({
        coat: 0xf5a93c,
        belly: 0xffe6ae,
        head: [0.39, 0.37, 0.37],
        headY: 0.17,
      }).map((part, i) =>
        i === 2 ? { ...part, at: [0, 0.17, 0.12], k: 0.02, edge: 0.02 } : part,
      ),
      {
        at: [0, 0.04, 0.43],
        size: [0.17, 0.125, 0.13],
        color: 0xffefcf,
        k: 0.06,
        fur: 0.4,
      },
      earPart({
        at: [0.32, 0.5, 0.17],
        size: [0.12, 0.12, 0.075],
        color: 0xf5a93c,
        k: 0.02,
        edge: 0.015,
        pivot: [0.28, 0.44, 0.1],
      }),
      earPart({
        at: [0.32, 0.5, 0.225],
        size: [0.065, 0.065, 0.035],
        color: 0xffdba0,
        k: 0.01,
        edge: 0.01,
        fur: 0.2,
        pivot: [0.28, 0.44, 0.1],
      }),
      {
        path: [
          [0.08, -0.66, -0.24],
          [0.42, -0.7, -0.25],
          [0.6, -0.5, -0.2],
        ],
        radii: 0.04,
        color: 0xf5a93c,
        bone: tail,
        whip: true,
        pivot: [0.08, -0.66, -0.24],
      },
      {
        at: [0.63, -0.42, -0.19],
        size: [0.085, 0.11, 0.085],
        color: 0xa8501a,
        k: 0.03,
        fur: 2,
        bone: tail,
        pivot: [0.08, -0.66, -0.24],
      },
    ],
    paint(look, x, y, z) {
      if (z > 0.2) blush(look, x, y, z, 0.27, 0.07, 0.4);
    },
    eyes: { x: 0.16, y: 0.23, r: 0.075 },
    face(k) {
      k.eyes();
      k.nose(0.115, [0.065, 0.045, 0.04], 0x7a3428);
      k.muzzleMouth(0.015, 0.055, 0.032);
    },
  },
  {
    name: "Tiger",
    fur: 0.045,
    parts: [
      ...buddy({ coat: 0xff9427, belly: 0xffffff, paw: 0xffffff }),
      earPart({
        at: [0.35, 0.55, 0],
        size: [0.14, 0.14, 0.085],
        color: 0x2a1a14,
        pivot: [0.3, 0.46, 0],
        edge: 0.012,
      }),
      earPart({
        at: [0.35, 0.55, 0.065],
        size: [0.085, 0.085, 0.04],
        color: 0xffffff,
        k: 0.012,
        edge: 0.012,
        fur: 0.3,
        pivot: [0.3, 0.46, 0],
      }),
      {
        at: [0, 0.05, 0.34],
        size: [0.2, 0.13, 0.13],
        color: 0xffffff,
        k: 0.07,
        fur: 0.4,
      },
      {
        path: [
          [0.08, -0.66, -0.24],
          [0.4, -0.68, -0.28],
          [0.58, -0.45, -0.24],
          [0.54, -0.18, -0.2],
        ],
        radii: [0.06, 0.06, 0.06, 0.055],
        color: 0xff9427,
        bone: tail,
        whip: true,
        pivot: [0.08, -0.66, -0.24],
      },
    ],
    paint(look, x, y, z) {
      const black = rgb(0x2a1a14);
      const white = rgb(0xffffff);
      const ax = Math.abs(x);
      if (z > 0.12 && y > -0.12) {
        const cheek = Math.hypot((ax - 0.3) / 0.15, (y + 0.01) / 0.13);
        blend(look, white, 1 - smooth(0.8, 1.1, cheek));
        const brow = Math.hypot((ax - 0.17) / 0.09, (y - 0.4) / 0.045);
        blend(look, white, 1 - smooth(0.75, 1.1, brow));
      }
      if (y > -0.1 && look.fur > 0.8) {
        if (y > 0.42 && ax < 0.2) {
          const bar = Math.min(
            Math.abs(y - 0.47 - ax * 0.25),
            Math.abs(y - 0.55 - ax * 0.25),
            Math.abs(x) + (y > 0.44 ? 0 : 1),
          );
          blend(look, black, stripes(bar, 0.026) * smooth(0.2, 0.14, ax));
        }
        const slant = y - (ax - 0.4) * 0.45;
        for (const level of [0.06, 0.19, 0.32]) {
          const thick = 0.036 * smooth(0.3, 0.44, ax);
          if (thick > 0.004) blend(look, black, stripes(slant - level, thick));
        }
      }
      if (y < -0.2 && look.color[2] < 0.5) {
        const front = z > 0.1 ? smooth(0.18, 0.26, ax) : 1;
        blend(
          look,
          black,
          stripes(((y * 6.5 + ax * 1.2 + 9) % 1) - 0.5, 0.2) * front,
        );
      }
      blush(look, x, y, z, 0.31, 0.12, 0.3);
    },
    eyes: { x: 0.175, y: 0.255, r: 0.082 },
    face(k) {
      k.eyes();
      k.nose(0.115, [0.065, 0.042, 0.04], 0xf0788a);
      k.muzzleMouth(0.015, 0.06, 0.035);
      k.whiskers(0.2, 0.05);
    },
  },
  {
    name: "Koala",
    fur: 0.055,
    parts: [
      ...buddy({
        coat: 0x9aa3b0,
        belly: 0xf3f4f7,
        head: [0.43, 0.4, 0.38],
        headY: 0.16,
      }),
      earPart({
        at: [0.5, 0.4, -0.02],
        size: [0.24, 0.23, 0.1],
        color: 0x9aa3b0,
        fur: 1.7,
        pivot: [0.36, 0.36, 0],
      }),
      earPart({
        at: [0.51, 0.39, 0.055],
        size: [0.15, 0.145, 0.05],
        color: 0xffd9de,
        k: 0.02,
        edge: 0.03,
        fur: 1.2,
        pivot: [0.36, 0.36, 0],
      }),
      {
        at: [0, -0.04, 0.29],
        size: [0.2, 0.12, 0.13],
        color: 0xeceff3,
        k: 0.08,
        edge: 0.05,
        fur: 0.2,
      },
    ],
    paint(look, x, y, z) {
      if (z > 0.2 && y > -0.2) {
        blend(
          look,
          rgb(0xeceff3),
          0.6 * (1 - smooth(0.6, 1.1, Math.hypot(x / 0.27, (y + 0.05) / 0.13))),
        );
      }
      blush(look, x, y, z, 0.28, 0.04, 0.55);
    },
    eyes: { x: 0.2, y: 0.225, r: 0.07 },
    face(k) {
      k.eyes();
      k.ball(k.lift(0, 0.13, 0.015), [0.082, 0.125, 0.07], { color: 0x26262c });
      k.smile(-0.055, 0.075, 0.04);
    },
  },
  {
    name: "Chick",
    fur: 0.05,
    parts: [
      { at: [0, -0.33, 0], size: [0.46, 0.42, 0.42], color: 0xffd93b },
      {
        at: [0, 0.18, 0.04],
        size: [0.42, 0.4, 0.38],
        color: 0xffe04d,
        k: 0.12,
      },
      {
        at: [0.45, -0.3, 0.05],
        size: [0.11, 0.24, 0.19],
        turn: [0, 0, 0.42],
        color: 0xffc928,
        pair: true,
        bone: arm,
        pivot: [0.36, -0.14, 0.05],
        k: 0.05,
      },
      {
        path: [
          [0, 0.54, 0.03],
          [-0.03, 0.7, 0.05],
          [0.05, 0.76, 0.08],
        ],
        radii: [0.06, 0.03, 0.01],
        color: 0xffd93b,
        fur: 1.6,
      },
      {
        path: [
          [0, 0.54, 0.03],
          [0.07, 0.67, 0.02],
        ],
        radii: [0.05, 0.012],
        color: 0xffd93b,
        fur: 1.6,
      },
      ...[-0.09, 0, 0.09].map((x) => ({
        path: [
          [0.18, -0.74, 0.12],
          [0.18 + x, -0.8, 0.34],
        ],
        radii: [0.04, 0.038],
        color: 0xff8a1f,
        pair: true,
        bone: leg,
        k: 0.03,
        edge: 0.01,
        fur: 0,
        pivot: [0.18, -0.66, 0.05],
      })),
    ],
    paint(look, x, y, z) {
      blush(look, x, y, z, 0.28, 0.08, 0.6);
    },
    eyes: { x: 0.18, y: 0.23, r: 0.078 },
    face(k) {
      k.eyes();
      const [, , front] = k.lift(0, 0.14, 0);
      k.ball([0, 0.15, front + 0.03], [0.085, 0.048, 0.1], {
        color: 0xff8a1f,
        gloss: 0.6,
      });
      k.ball([0, 0.105, front + 0.015], [0.066, 0.034, 0.075], {
        color: 0xe8690f,
        gloss: 0.6,
      });
    },
  },
  {
    name: "Duck",
    fur: 0.022,
    yaw: -0.62,
    parts: [
      {
        at: [0, -0.4, -0.1],
        size: [0.38, 0.34, 0.5],
        color: 0xb9a894,
      },
      {
        at: [0, -0.33, 0.2],
        size: [0.32, 0.32, 0.26],
        color: 0x7a4328,
        k: 0.1,
      },
      {
        path: [
          [0, -0.28, 0.2],
          [0, 0.02, 0.2],
        ],
        radii: [0.2, 0.17],
        color: 0x7a4328,
        k: 0.1,
      },
      { at: [0, -0.02, 0.2], size: [0.2, 0.05, 0.2], color: 0xffffff, k: 0.02 },
      {
        at: [0, 0.26, 0.2],
        size: [0.32, 0.33, 0.33],
        color: 0x12804a,
        k: 0.06,
      },
      {
        path: [
          [0, -0.36, -0.5],
          [0, -0.2, -0.72],
        ],
        radii: [0.16, 0.04],
        color: 0xfaf6ee,
        k: 0.08,
        bone: tail,
        pivot: [0, -0.36, -0.5],
      },
      {
        at: [0.36, -0.36, -0.12],
        size: [0.09, 0.21, 0.36],
        turn: [0.25, 0, 0],
        color: 0x8d7a68,
        pair: true,
        k: 0.03,
        edge: 0.015,
        bone: arm,
        pivot: [0.32, -0.2, 0],
      },
      {
        path: [
          [0.15, -0.68, 0.02],
          [0.16, -0.78, 0.06],
        ],
        radii: 0.045,
        color: 0xff8a1f,
        pair: true,
        bone: leg,
        k: 0.02,
        edge: 0.01,
        fur: 0,
        pivot: [0.15, -0.64, 0],
      },
      {
        at: [0.17, -0.8, 0.17],
        size: [0.13, 0.035, 0.17],
        color: 0xff8a1f,
        pair: true,
        bone: leg,
        k: 0.03,
        edge: 0.01,
        fur: 0,
        pivot: [0.15, -0.64, 0],
      },
    ],
    paint(look, x, y, z) {
      if (Math.abs(x) > 0.36 && y < -0.32 && y > -0.42 && z < -0.02) {
        const v = Math.abs(y + 0.37);
        blend(look, rgb(0xffffff), 1 - smooth(0.036, 0.046, v));
        blend(look, rgb(0x2b62d9), 1 - smooth(0.024, 0.03, v));
      }
      if (y > 0.02) {
        blend(look, rgb(0x1fae8a), 0.55 * smooth(0.2, 0.5, y));
      }
    },
    eyes: { x: 0.165, y: 0.33, r: 0.07 },
    face(k) {
      k.eyes();
      const [, , front] = k.lift(0, 0.2, 0);
      k.ball([0, 0.215, front + 0.05], [0.115, 0.06, 0.12], {
        color: 0xffc01f,
        gloss: 0.6,
      });
      k.ball([0, 0.2, front + 0.16], [0.155, 0.032, 0.13], {
        color: 0xffc01f,
        gloss: 0.6,
      });
      k.ball([0, 0.155, front + 0.1], [0.12, 0.025, 0.14], {
        color: 0xf59a12,
        gloss: 0.6,
        turn: [0.18, 0, 0],
      });
      for (const side of [-1, 1]) {
        k.ball([0.045 * side, 0.262, front + 0.09], [0.012, 0.01, 0.02], {
          color: 0x7a4a08,
          gloss: 0.2,
        });
      }
    },
  },
  {
    name: "Turtle",
    fur: 0,
    yaw: -0.55,
    parts: [
      {
        at: [0, -0.22, -0.12],
        size: [0.55, 0.46, 0.56],
        color: 0xb87a35,
        fur: 2,
      },
      {
        at: [0, -0.36, -0.12],
        size: [0.6, 0.1, 0.61],
        color: 0xe0b264,
        k: 0.04,
        edge: 0.012,
      },
      {
        path: [
          [0, -0.38, 0.3],
          [0, -0.05, 0.5],
        ],
        radii: [0.17, 0.17],
        color: 0x9ad65a,
        k: 0.03,
        edge: 0.012,
      },
      {
        at: [0, 0.12, 0.54],
        size: [0.31, 0.29, 0.3],
        color: 0x9ad65a,
        k: 0.08,
      },
      {
        path: [
          [0.34, -0.5, 0.22],
          [0.42, -0.67, 0.32],
        ],
        radii: [0.14, 0.15],
        color: 0x9ad65a,
        pair: true,
        bone: leg,
        k: 0.03,
        edge: 0.012,
        pivot: [0.36, -0.46, 0.22],
      },
      {
        path: [
          [0.34, -0.5, -0.42],
          [0.4, -0.67, -0.47],
        ],
        radii: [0.14, 0.15],
        color: 0x9ad65a,
        pair: true,
        bone: leg,
        swing: -1,
        k: 0.03,
        edge: 0.012,
        pivot: [0.36, -0.46, -0.44],
      },
      {
        path: [
          [0, -0.48, -0.68],
          [0, -0.52, -0.84],
        ],
        radii: [0.07, 0.015],
        color: 0x9ad65a,
        k: 0.03,
        bone: tail,
        pivot: [0, -0.48, -0.68],
      },
    ],
    paint(look, x, y, z) {
      if (look.fur > 1.5 && y < -0.38) blend(look, rgb(0xf3dfa0), 1);
      else if (look.fur > 1.5) {
        const dx = x / 0.55;
        const dz = (z + 0.12) / 0.56;
        const reach = Math.hypot(dx, dz);
        const angle = Math.atan2(dx, dz);
        const petal = (Math.PI * 2) / 6;
        const around = ((angle / petal + 6.5) % 1) - 0.5;
        const hex = reach * Math.cos(around * petal);
        const seam = Math.min(
          Math.abs(hex - 0.42),
          hex > 0.42 ? (0.5 - Math.abs(around)) * petal * reach : 1,
        );
        blend(look, rgb(0xe3a653), 0.8 * smooth(0.06, 0.2, seam));
        blend(look, rgb(0x6b3d14), 1 - smooth(0.024, 0.052, seam));
      }
      if (z > 0.3) blush(look, x, y, z, 0.2, 0.04, 0.6);
    },
    eyes: { x: 0.14, y: 0.17, r: 0.078 },
    face(k) {
      k.eyes();
      k.smile(0.01, 0.13, 0.06, { color: 0x3b6b1f });
    },
  },
  {
    name: "Fish",
    cell: 0.027,
    fur: 0,
    yaw: -1.25,
    exit: "swim",
    parts: [
      { at: [0, 0, 0.16], size: [0.29, 0.41, 0.5], color: 0xff7a1c },
      {
        path: [
          [0, 0, -0.26],
          [0, 0, -0.52],
        ],
        radii: [0.2, 0.09],
        color: 0xff7a1c,
        k: 0.14,
        bone: tail,
        pivot: [0, 0, -0.32],
      },
      ...[-1, 1].map((side) => ({
        at: [0, 0.19 * side, -0.72],
        size: [0.085, 0.3, 0.17],
        turn: [0.6 * side, 0, 0],
        color: 0xff9a2e,
        fur: 2,
        k: 0.06,
        bone: tail,
        pivot: [0, 0, -0.32],
      })),
      {
        at: [0, 0.4, 0.04],
        size: [0.08, 0.17, 0.33],
        turn: [-0.25, 0, 0],
        color: 0xff9a2e,
        fur: 2,
        k: 0.05,
      },
      {
        at: [0, -0.4, -0.02],
        size: [0.08, 0.14, 0.18],
        turn: [0.5, 0, 0],
        color: 0xff9a2e,
        fur: 2,
        k: 0.05,
      },
      {
        at: [0.33, -0.12, 0.08],
        size: [0.075, 0.13, 0.17],
        turn: [0.2, -0.5, 0.2],
        color: 0xffa23a,
        fur: 2,
        pair: true,
        k: 0.03,
        edge: 0.015,
        bone: arm,
        pivot: [0.26, -0.1, 0.2],
      },
    ],
    paint(look, x, y, z) {
      const white = rgb(0xffffff);
      const black = rgb(0x2b2430);
      if (look.fur > 1.4) {
        const rim = Math.max(
          smooth(0.45, 0.52, Math.abs(y)) * smooth(-0.6, -0.5, z),
          smooth(-0.76, -0.84, z),
        );
        blend(look, black, rim * 0.85);
        return;
      }
      for (const [center, width] of [
        [0.26 - y * y * 0.5, 0.062],
        [-0.1 + y * y * 0.4, 0.062],
        [-0.45, 0.04],
      ]) {
        const d = Math.abs(z - center);
        blend(look, black, 1 - smooth(width + 0.022, width + 0.046, d));
        blend(look, white, 1 - smooth(width - 0.014, width + 0.014, d));
      }
    },
    face(k) {
      for (const side of [-1, 1]) {
        const center = [0.215 * side, 0.12, 0.46];
        const look = { bone: BONE.eye, pivot: center };
        k.ball(center, 0.115, { ...look, color: 0xffffff });
        k.ball(
          [center[0] + 0.045 * side, center[1], center[2] + 0.035],
          0.078,
          { ...look, color: 0x120c0a },
        );
        k.ball(
          [center[0] + 0.093 * side, center[1] + 0.045, center[2] + 0.085],
          0.024,
          { ...look, color: 0xffffff, gloss: -1 },
        );
      }
      k.tube(
        [
          [-0.13, -0.08, 0.585],
          [-0.07, -0.13, 0.635],
          [0, -0.145, 0.65],
          [0.07, -0.13, 0.635],
          [0.13, -0.08, 0.585],
        ],
        0.017,
        { color: 0x7a2408, gloss: 0.5 },
      );
    },
  },
  {
    name: "Elephant",
    cell: 0.03,
    fur: 0,
    parts: [
      ...buddy({
        coat: 0x8fa3bd,
        belly: 0xa9bad0,
        head: [0.38, 0.4, 0.37],
      }),
      earPart({
        at: [0.52, 0.24, -0.06],
        size: [0.28, 0.34, 0.1],
        turn: [0, -0.3, -0.15],
        color: 0x8fa3bd,
        pivot: [0.3, 0.26, -0.02],
      }),
      {
        path: [
          [0, 0.15, 0.34],
          [0, 0.03, 0.48],
          [0, -0.12, 0.54],
          [0.02, -0.25, 0.56],
          [0.08, -0.33, 0.62],
          [0.15, -0.31, 0.68],
        ],
        radii: [0.135, 0.115, 0.095, 0.08, 0.07, 0.065],
        color: 0x8fa3bd,
        k: 0.06,
        bone: tail,
        whip: true,
        swing: 0.8,
        pivot: [0, 0.1, 0.36],
      },
    ],
    paint(look, x, y, z, normal) {
      if (Math.abs(x) > 0.36 && y > -0.1) {
        const inside = Math.hypot(
          (Math.abs(x) - 0.52) / 0.2,
          (y - 0.23) / 0.25,
        );
        blend(
          look,
          rgb(0xf5a9bb),
          (1 - smooth(0.82, 1.02, inside)) * smooth(0.1, 0.4, normal[2]),
        );
      }
      if (z > 0.3 && Math.abs(x) < 0.17 && y < 0.12 && y > -0.36) {
        blend(
          look,
          rgb(0x6f839d),
          0.5 * stripes(((y * 15 + 9) % 1) - 0.5, 0.16),
        );
      }
      if (z > 0.48 && y < -0.72) {
        blend(look, rgb(0xeadfd6), stripes(((x * 14 + 9) % 1) - 0.5, 0.3));
      }
      blush(look, x, y, z, 0.27, 0.08, 0.6);
    },
    eyes: { x: 0.19, y: 0.25, r: 0.075 },
    face(k) {
      k.eyes();
      for (const side of [-1, 1]) {
        k.horn(
          [
            [0.16 * side, 0.02, 0.32],
            [0.2 * side, -0.09, 0.44],
            [0.2 * side, -0.1, 0.56],
          ],
          0.046,
          0.018,
          { color: 0xfffaf0, gloss: 0.6 },
        );
      }
    },
  },
  {
    name: "Giraffe",
    fur: 0.02,
    yaw: -0.32,
    parts: [
      { at: [0, -0.52, -0.1], size: [0.29, 0.28, 0.33], color: 0xffd675 },
      {
        path: [
          [0, -0.42, 0.04],
          [0, 0.26, 0.12],
        ],
        radii: [0.17, 0.125],
        color: 0xffd675,
        k: 0.12,
      },
      {
        at: [0, 0.42, 0.16],
        size: [0.25, 0.24, 0.25],
        color: 0xffd675,
        k: 0.07,
      },
      {
        at: [0, 0.33, 0.37],
        size: [0.19, 0.14, 0.17],
        color: 0xfff0cf,
        k: 0.07,
        edge: 0.02,
      },
      earPart({
        at: [0.32, 0.52, 0.08],
        size: [0.14, 0.07, 0.04],
        turn: [0, 0, 0.25],
        color: 0xffd675,
        pivot: [0.22, 0.5, 0.08],
      }),
      {
        path: [
          [0.1, 0.62, 0.1],
          [0.12, 0.8, 0.08],
        ],
        radii: [0.036, 0.03],
        color: 0xffd675,
        pair: true,
        k: 0.03,
      },
      {
        at: [0.122, 0.83, 0.08],
        size: 0.058,
        color: 0x6b3a1c,
        pair: true,
        k: 0.01,
        edge: 0.01,
      },
      ...[
        [0.17, 0.12],
        [0.17, -0.3],
      ].flatMap(([x, z]) => [
        {
          path: [
            [x, -0.62, z],
            [x + 0.02, -0.8, z + 0.03],
          ],
          radii: [0.09, 0.08],
          color: 0xffd675,
          pair: true,
          bone: leg,
          swing: z > 0 ? 1 : -1,
          pivot: [x, -0.56, z],
        },
        {
          at: [x + 0.02, -0.85, z + 0.035],
          size: [0.09, 0.05, 0.095],
          color: 0x6b3a1c,
          pair: true,
          bone: leg,
          swing: z > 0 ? 1 : -1,
          k: 0.01,
          edge: 0.01,
          pivot: [x, -0.56, z],
        },
      ]),
      {
        path: [
          [0, 0.55, -0.06],
          [0, 0.2, -0.02],
          [0, -0.2, -0.13],
        ],
        radii: [0.04, 0.05, 0.05],
        color: 0x8c4d22,
        k: 0.02,
        edge: 0.012,
        fur: 3,
      },
      {
        path: [
          [0, -0.44, -0.42],
          [0.08, -0.62, -0.5],
        ],
        radii: [0.03, 0.05],
        color: 0x8c4d22,
        bone: tail,
        k: 0.02,
        pivot: [0, -0.44, -0.42],
      },
    ],
    paint(look, x, y, z) {
      if (y < 0.27 && y > -0.76 && look.color[2] > 0.1 && look.color[2] < 0.4) {
        const seam = cellSeam(x * 5.4, y * 4.6, z * 5.4);
        blend(
          look,
          rgb(0xb0622a),
          smooth(0.14, 0.24, seam) * smooth(0.27, 0.2, y),
        );
      }
      if (z > 0.2 && y > 0.2) blush(look, x, y, z, 0.19, 0.37, 0.5);
    },
    eyes: { x: 0.125, y: 0.48, r: 0.07 },
    face(k) {
      k.eyes();
      for (const side of [-1, 1]) {
        k.ball(k.lift(0.055 * side, 0.375, -0.006), [0.016, 0.02, 0.014], {
          color: 0x7a4a2c,
          gloss: 0.2,
        });
      }
      k.smile(0.285, 0.095, 0.035, { color: 0x7a4a2c });
    },
  },
  {
    name: "Unicorn",
    fur: 0.022,
    yaw: -0.3,
    parts: [
      ...buddy({
        coat: 0xffffff,
        paw: 0xe7b8f2,
        sole: 0xe7b8f2,
        head: [0.36, 0.38, 0.36],
        headY: 0.18,
      }),
      {
        at: [0, 0.03, 0.34],
        size: [0.225, 0.18, 0.21],
        color: 0xffe3ee,
        k: 0.1,
        edge: 0.06,
      },
      earPart({
        path: [
          [0.23, 0.48, 0.02],
          [0.3, 0.68, 0.04],
        ],
        radii: [0.085, 0.018],
        color: 0xffffff,
        pivot: [0.23, 0.48, 0.02],
      }),
      ...[0xff7fb0, 0xffb25c, 0xffe35c, 0x7fdc8a, 0x6cc4ff, 0xb48cff].map(
        (color, i) => {
          const a = -0.35 + i * 0.42;
          return {
            path: [
              [0, 0.16 + Math.cos(a) * 0.4, -0.02 - Math.sin(a) * 0.36],
              [0.25, 0.1 + Math.cos(a) * 0.42, 0.06 - Math.sin(a) * 0.42],
              [0.4, -0.06 + Math.cos(a) * 0.3, 0.06 - Math.sin(a) * 0.36],
            ],
            radii: [0.1, 0.085, 0.03],
            color,
            k: 0.02,
            edge: 0.015,
            fur: 2.2,
          };
        },
      ),
      ...[0xff7fb0, 0x6cc4ff, 0xb48cff].map((color, i) => ({
        path: [
          [-0.06, -0.52, -0.26],
          [-0.36, -0.46 - i * 0.07, -0.34],
          [-0.52, -0.6 - i * 0.05, -0.28],
        ],
        radii: [0.05, 0.07, 0.03],
        color,
        bone: tail,
        whip: true,
        k: 0.02,
        edge: 0.015,
        fur: 2.2,
        pivot: [-0.06, -0.52, -0.26],
      })),
    ],
    paint(look, x, y, z) {
      blush(look, x, y, z, 0.24, 0.07, 0.6);
    },
    eyes: { x: 0.17, y: 0.225, r: 0.075 },
    face(k) {
      k.eyes();
      for (const side of [-1, 1]) {
        k.ball(k.lift(0.065 * side, 0.06, -0.006), [0.016, 0.02, 0.014], {
          color: 0xd58ba6,
          gloss: 0.2,
        });
      }
      k.smile(-0.045, 0.1, 0.045, { color: 0xb05a7c });
      const spiral = [];
      for (let i = 0; i <= 44; i++) {
        const t = i / 44;
        const a = t * Math.PI * 7;
        const r = 0.062 * (1 - t);
        spiral.push([
          Math.cos(a) * r,
          0.5 + t * 0.4,
          0.22 + t * 0.1 + Math.sin(a) * r,
        ]);
      }
      const cone = new THREE.ConeGeometry(0.075, 0.44, 20, 6);
      cone.translate(0, 0.22, 0);
      cone.rotateX(0.24);
      cone.translate(0, 0.48, 0.21);
      k.details.add(cone, { color: 0xffcf4a });
      k.tube(spiral, 0.016, { color: 0xffe9a0 });
    },
  },
  {
    name: "Octopus",
    fur: 0,
    exit: "swim",
    parts: [
      { at: [0, 0.24, 0], size: [0.5, 0.48, 0.45], color: 0xa066e0 },
      { at: [0, -0.18, 0], size: [0.34, 0.22, 0.32], color: 0xa066e0, k: 0.12 },
      ...Array.from({ length: 8 }, (_, i) => {
        const a = ((i + 0.5) / 8) * Math.PI * 2;
        const s = Math.sin(a);
        const c = Math.cos(a);
        const at = (reach, y, turn = 0) => [
          Math.sin(a + turn) * reach,
          y,
          Math.cos(a + turn) * reach * 0.86,
        ];
        return {
          path: [
            at(0.2, -0.22),
            at(0.38, -0.4),
            at(0.5, -0.58),
            at(0.64, -0.63, 0.1),
            at(0.71, -0.53, 0.2),
            at(0.64, -0.45, 0.24),
          ],
          radii: [0.12, 0.1, 0.082, 0.066, 0.052, 0.036],
          color: 0xa066e0,
          k: 0.07,
          bone: arm,
          whip: true,
          swing: s >= 0 ? 0.55 : -0.55,
          pivot: [s * 0.2, -0.22, c * 0.17],
        };
      }),
    ],
    paint(look, x, y, z, normal) {
      if (y < -0.3) {
        blend(look, rgb(0xffb3d9), smooth(-0.2, -0.65, normal[1]) * 0.9);
      }
      const light = rgb(0xc79bf5);
      spot(look, light, x, y, z, [0.24, 0.6, 0.18], 0.07);
      spot(look, light, x, y, z, [0.08, 0.7, 0.1], 0.05);
      spot(look, light, x, y, z, [-0.27, 0.58, 0.16], 0.055);
      blush(look, x, y, z, 0.32, 0.08, 0.7);
    },
    eyes: { x: 0.185, y: 0.2, r: 0.105, white: true },
    face(k) {
      k.eyes();
      k.smile(0.03, 0.1, 0.055, { color: 0x4d2480, radius: 0.016 });
    },
  },
  {
    name: "Butterfly",
    fur: 0.02,
    exit: "fly",
    yaw: -0.12,
    parts: [
      {
        path: [
          [0, 0.12, 0.05],
          [0, -0.5, 0.02],
        ],
        radii: [0.13, 0.055],
        color: 0x5a3b7a,
      },
      { at: [0, 0.27, 0.08], size: [0.21, 0.2, 0.2], color: 0x6d4a91, k: 0.03 },
    ],
    paint(look, x, y, z) {
      if (y < 0.05) {
        blend(look, rgb(0xffd65c), stripes(((y * 7 + 9) % 1) - 0.5, 0.22));
      }
      blush(look, x, y, z, 0.12, 0.22, 0.6);
    },
    eyes: { x: 0.085, y: 0.3, r: 0.06, white: true },
    face(k) {
      addWings(k.details);
      k.eyes();
      k.smile(0.2, 0.055, 0.03, { color: 0x2a1640, radius: 0.012 });
      for (const side of [-1, 1]) {
        const tip = [0.24 * side, 0.72, 0.16];
        k.tube(
          [[0.06 * side, 0.44, 0.08], [0.1 * side, 0.6, 0.12], tip],
          0.014,
          { color: 0x3a2456, gloss: 0.5 },
        );
        k.ball(tip, 0.042, { color: 0xffb02e });
      }
    },
  },
  {
    name: "Ladybug",
    fur: 0,
    yaw: -0.5,
    pitch: 0.38,
    exit: "fly",
    parts: [
      { at: [0, -0.08, -0.12], size: [0.6, 0.5, 0.6], color: 0xe8202c },
      {
        at: [0, -0.32, -0.08],
        size: [0.52, 0.16, 0.54],
        color: 0x2a2026,
        k: 0.02,
        edge: 0.012,
      },
      {
        at: [0, 0.0, 0.5],
        size: [0.31, 0.29, 0.25],
        color: 0x2a2026,
        k: 0.03,
        edge: 0.012,
      },
      ...[0.32, -0.02, -0.36].map((z) => ({
        path: [
          [0.36, -0.36, z],
          [0.56, -0.44, z + 0.04],
          [0.62, -0.58, z + 0.07],
        ],
        radii: [0.05, 0.045, 0.05],
        color: 0x2a2026,
        pair: true,
        bone: arm,
        swing: 0.4,
        k: 0.02,
        edge: 0.01,
        pivot: [0.36, -0.36, z],
      })),
    ],
    paint(look, x, y, z) {
      if (look.color[0] > 0.5 && y > -0.3) {
        const black = rgb(0x2a2026);
        blend(look, black, 1 - smooth(0.014, 0.03, Math.abs(x)));
        const ax = Math.abs(x);
        for (const [cx, cy, cz, r] of [
          [0.25, 0.32, 0.12, 0.12],
          [0.46, 0.08, -0.14, 0.12],
          [0.25, 0.31, -0.32, 0.12],
          [0.42, 0.04, 0.22, 0.085],
          [0.36, 0.06, -0.52, 0.09],
        ]) {
          spot(look, black, ax, y, z, [cx, cy, cz], r, 0.014);
        }
      }
      if (z > 0.5) blush(look, x, y, z, 0.19, -0.05, 0.85);
    },
    eyes: { x: 0.125, y: 0.06, r: 0.1, white: true },
    face(k) {
      k.eyes();
      k.smile(-0.1, 0.095, 0.05, { color: 0xffffff, radius: 0.013 });
      for (const side of [-1, 1]) {
        const tip = [0.23 * side, 0.5, 0.66];
        k.tube(
          [[0.1 * side, 0.24, 0.52], [0.14 * side, 0.4, 0.6], tip],
          0.018,
          {
            color: 0x2a2026,
            gloss: 0.5,
          },
        );
        k.ball(tip, 0.05, { color: 0x2a2026 });
      }
    },
  },
  {
    name: "Horse",
    fur: 0.022,
    yaw: -0.36,
    parts: [
      ...buddy({
        coat: 0xa85f2c,
        paw: 0x3d2517,
        sole: 0x3d2517,
        head: [0.33, 0.37, 0.35],
      }),
      {
        path: [
          [0, 0.12, 0.26],
          [0, -0.02, 0.48],
        ],
        radii: [0.22, 0.165],
        color: 0xa85f2c,
        k: 0.1,
      },
      {
        at: [0, -0.05, 0.54],
        size: [0.17, 0.14, 0.12],
        color: 0xf3dcc4,
        k: 0.06,
        edge: 0.03,
        fur: 0.4,
      },
      earPart({
        path: [
          [0.2, 0.5, 0.02],
          [0.26, 0.74, 0.05],
        ],
        radii: [0.085, 0.018],
        color: 0xa85f2c,
        pivot: [0.2, 0.5, 0.02],
      }),
      ...[0, 1, 2, 3, 4, 5].map((i) => {
        const a = -0.45 + i * 0.42;
        return {
          path: [
            [0, 0.18 + Math.cos(a) * 0.38, 0.0 - Math.sin(a) * 0.36],
            [0.17, 0.12 + Math.cos(a) * 0.42, 0.05 - Math.sin(a) * 0.42],
            [0.32, -0.04 + Math.cos(a) * 0.3, 0.05 - Math.sin(a) * 0.38],
          ],
          radii: [0.09, 0.07, 0.025],
          color: i % 2 ? 0x3a2114 : 0x4a2b19,
          k: 0.03,
          edge: 0.015,
          fur: 2.4,
        };
      }),
      {
        path: [
          [-0.04, -0.52, -0.26],
          [-0.36, -0.44, -0.36],
          [-0.52, -0.68, -0.3],
        ],
        radii: [0.05, 0.085, 0.03],
        color: 0x3a2114,
        bone: tail,
        whip: true,
        fur: 2.4,
        k: 0.02,
        edge: 0.015,
        pivot: [-0.04, -0.52, -0.26],
      },
    ],
    paint(look, x, y, z) {
      if (z > 0.2 && y > -0.05 && y < 0.46 && look.color[0] > 0.2) {
        blend(
          look,
          rgb(0xfff6ea),
          1 - smooth(0.035, 0.06, Math.abs(x) - (0.4 - y) * 0.03),
        );
      }
      blush(look, x, y, z, 0.23, 0.08, 0.35);
    },
    eyes: { x: 0.175, y: 0.265, r: 0.075 },
    face(k) {
      k.eyes();
      for (const side of [-1, 1]) {
        k.ball(k.lift(0.07 * side, 0.0, -0.006), [0.02, 0.026, 0.016], {
          color: 0x6b4030,
          gloss: 0.2,
        });
      }
      k.smile(-0.11, 0.09, 0.035, { color: 0x6b3a28 });
    },
  },
  {
    name: "Sheep",
    fur: 0.035,
    parts: [
      ...buddy({
        coat: 0xfff8ec,
        paw: 0x4b3f45,
        sole: 0x4b3f45,
        head: [0.4, 0.36, 0.33],
      }),
      ...Array.from({ length: 46 }, (_, i) => {
        const y = 1 - ((i + 0.5) / 46) * 2;
        const a = i * 2.39996;
        const r = Math.sqrt(1 - y * y);
        return { x: Math.cos(a) * r, y, z: Math.sin(a) * r };
      })
        .filter(({ y, z }) => !(z > 0.45 && y < 0.62))
        .map(({ x, y, z }) => ({
          at: [x * 0.42, 0.24 + y * 0.38, z * 0.36],
          size: 0.13,
          color: 0xfff8ec,
          k: 0.03,
          fur: 1.2,
        })),
      ...Array.from({ length: 34 }, (_, i) => {
        const y = 1 - ((i + 0.5) / 34) * 2;
        const a = i * 2.39996;
        const r = Math.sqrt(1 - y * y);
        return {
          at: [
            Math.cos(a) * r * 0.32,
            -0.45 + y * 0.31,
            Math.sin(a) * r * 0.29,
          ],
          size: 0.115,
          color: 0xfff8ec,
          k: 0.03,
          fur: 1.2,
        };
      }),
      {
        at: [0, 0.12, 0.25],
        size: [0.28, 0.32, 0.23],
        color: 0x6b5a60,
        k: 0.015,
        edge: 0.012,
        fur: 0.2,
      },
      earPart({
        at: [0.5, 0.2, 0.1],
        size: [0.17, 0.085, 0.055],
        turn: [0, 0, -0.35],
        color: 0x6b5a60,
        k: 0.015,
        edge: 0.012,
        fur: 0.2,
        pivot: [0.36, 0.26, 0.1],
      }),
    ],
    paint(look, x, y, z) {
      if (z > 0.3) blush(look, x, y, z, 0.17, 0.03, 0.4);
    },
    eyes: { x: 0.115, y: 0.2, r: 0.075, white: true },
    face(k) {
      k.eyes();
      k.nose(0.04, [0.045, 0.03, 0.025], 0xff9fb0);
      k.smile(-0.055, 0.075, 0.035, { color: 0x1f1519 });
    },
  },
];

export const ANIMAL_NAMES = ANIMALS.map((animal) => animal.name);

const WINGS = [
  {
    outline: [
      [0.03, 0.02],
      [0.14, 0.34],
      [0.36, 0.62],
      [0.62, 0.7],
      [0.78, 0.56],
      [0.76, 0.3],
      [0.62, 0.06],
      [0.38, -0.05],
      [0.03, -0.06],
    ],
    center: [0.44, 0.3],
    inner: rgb(0xffdf4a),
    outer: rgb(0xff6f24),
    eyeSpot: [0.52, 0.42],
  },
  {
    outline: [
      [0.03, -0.02],
      [0.3, -0.03],
      [0.54, -0.1],
      [0.63, -0.3],
      [0.52, -0.54],
      [0.32, -0.66],
      [0.17, -0.52],
      [0.07, -0.26],
    ],
    center: [0.34, -0.3],
    inner: rgb(0xff9fd0),
    outer: rgb(0xb045ff),
    eyeSpot: [0.4, -0.36],
  },
];

function addWings(details) {
  const rings = 26;
  const around = 72;
  const edge = rgb(0x33204f);
  const white = rgb(0xffffff);
  for (const side of [-1, 1]) {
    for (const { outline, center, inner, outer, eyeSpot } of WINGS) {
      const curve = new THREE.CatmullRomCurve3(
        outline.map(([x, y]) => new THREE.Vector3(x, y, 0)),
        true,
      );
      const position = [];
      const colors = [];
      const index = [];
      for (let r = 0; r <= rings; r++) {
        const t = r / rings;
        for (let a = 0; a <= around; a++) {
          const p = curve.getPoint(a / around);
          const x = center[0] + (p.x - center[0]) * t;
          const y = center[1] + (p.y - center[1]) * t;
          position.push(x * side, y, 0.05 * (1 - t * t) - 0.03);
          const look = { color: [...inner] };
          blend(look, outer, smooth(0.35, 0.85, t));
          const ring = Math.hypot(x - eyeSpot[0], y - eyeSpot[1]);
          blend(look, white, 1 - smooth(0.075, 0.095, ring));
          blend(look, rgb(0x3f8dff), 1 - smooth(0.045, 0.06, ring));
          blend(look, edge, smooth(0.8, 0.86, t));
          const bead = Math.abs(((a / around) * 20) % 1) - 0.5;
          const far = Math.hypot(bead * 0.09, (t - 0.925) * 0.34);
          blend(look, white, 1 - smooth(0.012, 0.022, far));
          colors.push(...look.color);
        }
      }
      for (let r = 0; r < rings; r++) {
        for (let a = 0; a < around; a++) {
          const i = r * (around + 1) + a;
          const j = i + around + 1;
          index.push(i, j, i + 1, i + 1, j, j + 1);
        }
      }
      const geometry = new THREE.BufferGeometry();
      geometry.setAttribute(
        "position",
        new THREE.Float32BufferAttribute(position, 3),
      );
      geometry.setIndex(index);
      geometry.computeVertexNormals();
      details.add(geometry, {
        colors,
        gloss: 0.35,
        bone: BONE.wing,
        weight: side,
        pivot: [0.03 * side, 0, 0],
      });
    }
  }
}

export function sculptAnimal(index) {
  const animal = ANIMALS[index];
  const sculpture = createSculpture(animal.parts);
  const body = sculpture.mesh(animal.cell ?? CELL, (look, x, y, z, normal) => {
    animal.paint(look, x, y, z, normal);
    if (animal.eyes && z > 0.05) {
      const { x: ex, y: ey, r } = animal.eyes;
      const d = Math.hypot(Math.abs(x) - ex, y - ey);
      look.fur *= 0.1 + 0.9 * smooth(r * 0.95, r * 1.9, d);
    }
  });
  const k = kit(sculpture, animal.eyes);
  animal.face(k);
  return {
    name: animal.name,
    body,
    details: k.details.finish(),
    fur: animal.fur,
    yaw: animal.yaw ?? 0,
    pitch: animal.pitch ?? 0,
    exit: animal.exit ?? "hop",
  };
}
