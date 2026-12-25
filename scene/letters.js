import { createSculpture } from "./sculpt.js";

const ring = (cx, cy, r, from = 0, to = Math.PI * 2) =>
  Array.from({ length: 25 }, (_, i) => {
    const a = from + ((to - from) * i) / 24;
    return [cx + Math.sin(a) * r, cy + Math.cos(a) * r, 0];
  });

const GLYPHS = {
  H: {
    width: 1.1,
    strokes: [
      [
        [-0.32, 0.75, 0],
        [-0.32, -0.55, 0],
      ],
      [
        [0.32, 0.75, 0],
        [0.32, -0.55, 0],
      ],
      [
        [-0.32, 0.1, 0],
        [0.32, 0.1, 0],
      ],
    ],
  },
  o: { width: 1, strokes: [ring(0, -0.17, 0.37)] },
  r: {
    width: 0.78,
    strokes: [
      [
        [-0.2, 0.2, 0],
        [-0.2, -0.55, 0],
      ],
      [
        [-0.2, -0.05, 0],
        [-0.02, 0.17, 0],
        [0.24, 0.19, 0],
      ],
    ],
  },
  a: {
    width: 1,
    strokes: [
      ring(-0.03, -0.17, 0.35),
      [
        [0.34, 0.2, 0],
        [0.34, -0.55, 0],
      ],
    ],
  },
  y: {
    width: 0.95,
    strokes: [
      [
        [-0.33, 0.2, 0],
        [0.02, -0.48, 0],
      ],
      [
        [0.35, 0.2, 0],
        [0.0, -0.55, 0],
        [-0.24, -0.98, 0],
      ],
    ],
  },
  "!": {
    width: 0.6,
    strokes: [
      [
        [0, 0.75, 0],
        [0, -0.02, 0],
      ],
      [
        [0, -0.52, 0],
        [0, -0.53, 0],
      ],
    ],
  },
};

const WORD = [
  ["H", 0xff5d8f],
  ["o", 0xff9130],
  ["o", 0xffcf24],
  ["r", 0x4fcf62],
  ["a", 0x35b4ff],
  ["y", 0x9a78ff],
  ["!", 0xff6fc0],
];

export function sculptHooray() {
  let x = 0;
  const letters = WORD.map(([glyph, color]) => {
    const { width, strokes } = GLYPHS[glyph];
    const body = createSculpture(
      strokes.map((path) => ({ path, radii: 0.185, color, k: 0.05 })),
    ).mesh(0.035);
    const letter = {
      body,
      fur: 0,
      x: x + width / 2,
    };
    x += width;
    return letter;
  });
  return { letters, width: x };
}
