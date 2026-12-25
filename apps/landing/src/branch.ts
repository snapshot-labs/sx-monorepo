import { smoothstep } from './timeline';

// The plant over the last slide's avatars: a branch growing from the bottom
// left corner to the top right one, between the title and the text, with two
// shoots off it, on a grid of cells of one letter each.

type Point = readonly [number, number];

interface Stem {
  // A Bezier curve, in parts of the picture's width and height.
  curve: readonly [Point, Point, Point, Point];
  // When it grows, in parts of the whole growth.
  from: number;
  to: number;
  // Its width where it starts, in parts of a leaf's length.
  thickness: number;
  // Each leaf's place along it, side and length.
  leaves: readonly (readonly [number, 1 | -1, number])[];
}

const STEMS: Stem[] = [
  {
    curve: [
      [-0.03, 1.02],
      [0.38, 0.92],
      [0.45, 0.35],
      [1.03, 0.02]
    ],
    from: 0,
    to: 0.8,
    thickness: 0.12,
    leaves: [
      [0.2, -1, 1.15],
      [0.27, 1, 0.9],
      [0.37, -1, 1.05],
      [0.68, 1, 1.05],
      [0.7, -1, 1.1],
      [0.86, 1, 0.95],
      [0.92, -1, 0.6]
    ]
  },
  {
    curve: [
      [0.13, 0.95],
      [0.4, 0.78],
      [0.7, 1.04],
      [0.97, 0.84]
    ],
    from: 0.2,
    to: 0.85,
    thickness: 0.09,
    leaves: [
      [0.5, -1, 0.75],
      [0.68, 1, 0.6],
      [0.8, -1, 0.85],
      [1, 1, 0.6]
    ]
  },
  {
    curve: [
      [0.62, 0.36],
      [0.52, 0.12],
      [0.36, 0.22],
      [0.17, 0.07]
    ],
    from: 0.5,
    to: 0.9,
    thickness: 0.09,
    leaves: [
      [0.45, 1, 0.8],
      [0.6, -1, 0.75],
      [1, 1, 0.9]
    ]
  }
];

export interface BranchSize {
  width: number;
  height: number;
  cellX: number;
  cellY: number;
}

// Draws the plant at time on ctx, whose pixels are the grid's cells, grown
// from 0 to 1: black, with the leaves' veins in red.
export function drawBranch(
  ctx: CanvasRenderingContext2D,
  { width, height, cellX, cellY }: BranchSize,
  grown: number,
  time: number
) {
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.clearRect(0, 0, ctx.canvas.width, ctx.canvas.height);
  ctx.scale(1 / cellX, 1 / cellY);
  ctx.lineCap = 'round';
  const unit = Math.min(Math.max(width * 0.23, 120), height * 0.34);

  STEMS.forEach(({ curve, from, to, thickness, leaves }, s) => {
    const length = Math.min(1, Math.max(0, (grown - from) / (to - from)));
    if (!length) return;
    // The further along the stem, the more it sways.
    const at = (t: number): Point => {
      const u = 1 - t;
      const parts = [u ** 3, 3 * u * u * t, 3 * u * t * t, t ** 3];
      const sum = (axis: 0 | 1) =>
        parts.reduce((total, part, i) => total + part * curve[i]![axis], 0);
      const sway = 0.07 * unit * t * Math.sin(time * 0.7 + s * 2 - t * 3);
      return [sum(0) * width + sway, sum(1) * height + sway];
    };

    const steps = 40;
    for (let i = 0; i < steps * length; i += 1) {
      ctx.lineWidth = unit * thickness * (1 - (0.5 * i) / steps);
      ctx.beginPath();
      ctx.moveTo(...at(i / steps));
      ctx.lineTo(...at(Math.min(length, (i + 1) / steps)));
      ctx.stroke();
    }

    leaves.forEach(([t, side, size], i) => {
      // A leaf opens once the stem has grown past it.
      const open = smoothstep(t * 0.8, t * 0.8 + 0.2, length);
      if (!open) return;
      const [x, y] = at(t);
      const [nextX, nextY] = at(t + 0.01);
      const angle =
        Math.atan2(nextY - y, nextX - x) +
        side * (0.85 + 0.1 * Math.sin(time * 0.9 + i * 1.9 + s));
      const long = unit * size * open;
      const wide = long * 0.27;
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(angle);
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.bezierCurveTo(long * 0.2, -wide, long * 0.7, -wide, long, 0);
      ctx.bezierCurveTo(long * 0.7, wide, long * 0.2, wide, 0, 0);
      ctx.fill();
      // Its veins, in red: cells that hold letters.
      ctx.strokeStyle = '#f00';
      ctx.lineWidth = cellX * 1.3;
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.lineTo(long * 0.85, 0);
      ctx.stroke();
      ctx.restore();
    });
  });
}
