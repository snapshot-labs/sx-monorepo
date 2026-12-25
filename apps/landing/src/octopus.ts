import { smoothstep } from './timeline';

// The octopus over the last slide's avatars: its head on the right above the
// text, its arms reaching around the copy to every side, on a grid of cells
// of one letter each.

type Point = readonly [number, number];

interface Arm {
  // Where it leaves the head and which way, from the head's middle, in parts
  // of its size.
  root: Point;
  pull: Point;
  // Where it bends and where its curl starts, in parts of the picture.
  bend: Point;
  tip: Point;
  // Which way it curls, and the curl's radius in parts of the head's size.
  side: 1 | -1;
  curl: number;
}

const ARMS: Arm[] = [
  {
    root: [-0.35, 0.5],
    pull: [-1.5, 1],
    bend: [0.5, 0.02],
    tip: [0.24, 0.17],
    side: 1,
    curl: 0.26
  },
  {
    root: [-0.3, 0.6],
    pull: [-1.1, 1.4],
    bend: [0.42, 0.52],
    tip: [0.2, 0.7],
    side: 1,
    curl: 0.3
  },
  {
    root: [-0.15, 0.65],
    pull: [-0.6, 2],
    bend: [0.42, 1.05],
    tip: [0.3, 0.91],
    side: 1,
    curl: 0.24
  },
  {
    root: [0, 0.65],
    pull: [-0.1, 2],
    bend: [0.7, 0.98],
    tip: [0.56, 0.93],
    side: 1,
    curl: 0.24
  },
  {
    root: [0.15, 0.65],
    pull: [0.9, 1.6],
    bend: [0.77, 1],
    tip: [0.82, 0.94],
    side: -1,
    curl: 0.24
  },
  {
    root: [0.3, 0.55],
    pull: [1.2, 1],
    bend: [0.99, 0.6],
    tip: [0.96, 0.82],
    side: 1,
    curl: 0.2
  },
  {
    root: [0.35, 0.45],
    pull: [0.9, 0.9],
    bend: [0.96, 0.5],
    tip: [0.965, 0.3],
    side: -1,
    curl: 0.2
  }
];
const ARM_STEPS = 60;
const CURL_STEPS = 36;

export interface GridSize {
  width: number;
  height: number;
  cellX: number;
  cellY: number;
}

// Draws the octopus at time on ctx, whose pixels are the grid's cells, grown
// from 0 to 1: black, with its eyes in green.
export function drawOctopus(
  ctx: CanvasRenderingContext2D,
  { width, height, cellX, cellY }: GridSize,
  grown: number,
  time: number
) {
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.clearRect(0, 0, ctx.canvas.width, ctx.canvas.height);
  ctx.scale(1 / cellX, 1 / cellY);
  ctx.lineCap = 'round';
  ctx.fillStyle = '#000';
  ctx.strokeStyle = '#000';
  const unit = Math.min(width * 0.24, height * 0.3);
  const headX = width * 0.73;
  // On tall screens the copy takes the whole width: its eyes stay between the
  // menu and the title.
  const headY =
    (width < height ? 155 - unit * 0.22 : height * 0.25) +
    unit * 0.03 * Math.sin(time);

  const length = smoothstep(0.15, 1, grown);
  ARMS.forEach(({ root, pull, bend, tip, side, curl }, a) => {
    if (!length) return;
    const curve: Point[] = [
      [headX + root[0] * unit, headY + root[1] * unit],
      [headX + pull[0] * unit, headY + pull[1] * unit],
      [bend[0] * width, bend[1] * height],
      [tip[0] * width, tip[1] * height]
    ];
    const points: Point[] = [];
    for (let i = 0; i <= ARM_STEPS; i += 1) {
      const t = i / ARM_STEPS;
      const u = 1 - t;
      const parts = [u ** 3, 3 * u * u * t, 3 * u * t * t, t ** 3];
      const sum = (axis: 0 | 1) =>
        parts.reduce((total, part, p) => total + part * curve[p]![axis], 0);
      // The further along the arm, the more it sways.
      const sway = 0.1 * unit * t * Math.sin(time * 0.8 + a * 1.7 - t * 4);
      points.push([sum(0) + sway * 0.6, sum(1) + sway]);
    }
    const [beforeX, beforeY] = points[ARM_STEPS - 1]!;
    let [x, y] = points[ARM_STEPS]!;
    let angle = Math.atan2(y - beforeY, x - beforeX);
    const turn = (1.5 + 0.12 * Math.sin(time * 0.6 + a)) * Math.PI;
    for (let i = 0; i < CURL_STEPS; i += 1) {
      const step = turn / CURL_STEPS;
      const radius = curl * unit * (1 - (0.6 * i) / CURL_STEPS);
      angle += side * step;
      x += Math.cos(angle) * radius * step;
      y += Math.sin(angle) * radius * step;
      points.push([x, y]);
    }

    const last = points.length - 1;
    const thickness = (i: number) => unit * (0.32 - 0.24 * (i / last) ** 0.8);
    const end = Math.floor(last * length);
    for (let i = 0; i < end; i += 1) {
      ctx.lineWidth = thickness(i);
      ctx.beginPath();
      ctx.moveTo(...points[i]!);
      ctx.lineTo(...points[i + 1]!);
      ctx.stroke();
    }
  });

  const size = unit * smoothstep(0, 0.4, grown);
  const breath = 1 + 0.025 * Math.sin(time * 1.3);
  ctx.save();
  ctx.translate(headX, headY);
  ctx.scale(size * breath, size / breath);
  ctx.beginPath();
  ctx.moveTo(-0.42, 0.75);
  ctx.bezierCurveTo(-0.62, 0.45, -0.42, 0.3, -0.62, 0.02);
  ctx.bezierCurveTo(-0.95, -0.5, -0.5, -0.98, 0, -0.98);
  ctx.bezierCurveTo(0.5, -0.98, 0.95, -0.5, 0.62, 0.02);
  ctx.bezierCurveTo(0.42, 0.3, 0.62, 0.45, 0.42, 0.75);
  ctx.fill();
  // It blinks every 5 seconds.
  const open = time % 5 > 4.8 ? 0.03 : 0.13;
  ctx.fillStyle = '#0f0';
  for (const x of [-0.27, 0.27]) {
    ctx.beginPath();
    ctx.ellipse(x, 0.22, 0.1, open, 0, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}
