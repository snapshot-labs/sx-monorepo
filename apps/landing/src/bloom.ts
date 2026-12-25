// The shape over the last slide's avatars: a flower of long open petals around
// a full heart, growing and swaying, on a grid of cells of one letter each.

// Each petal's angle in turns, clockwise from the right, its length as a part
// of the way to the edge, and its width as a part of its length.
const PETALS = [
  [0.015, 0.94, 0.36],
  [0.15, 1.15, 0.3],
  [0.29, 1.05, 0.3],
  [0.385, 1.15, 0.28],
  [0.5, 0.95, 0.36],
  [0.625, 1.16, 0.3],
  [0.75, 0.97, 0.38],
  [0.88, 1.18, 0.3]
] as const;

export interface BloomSize {
  width: number;
  height: number;
  cellX: number;
  cellY: number;
}

// Draws the flower at time on ctx, whose pixels are the grid's cells: grown
// from 0 to 1, centered in the part of the page above the copy.
export function drawBloom(
  ctx: CanvasRenderingContext2D,
  { width, cellX, cellY }: BloomSize,
  center: number,
  grown: number,
  time: number
) {
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.clearRect(0, 0, ctx.canvas.width, ctx.canvas.height);
  if (!grown) return;
  ctx.scale(1 / cellX, 1 / cellY);
  ctx.translate(width / 2, center);
  // Wider than tall on a wide screen, but less than the screen is.
  const reachY = center;
  const reachX = Math.min(width / 2, reachY * 1.65);
  const heart = Math.min(reachX, reachY) * 0.25;
  ctx.lineWidth = heart * 0.3;
  ctx.lineJoin = 'round';

  PETALS.forEach(([turn, length, breadth], i) => {
    const angle = turn * 2 * Math.PI + 0.06 * Math.sin(time * 0.7 + i * 2.4);
    const long = length * grown * (1 + 0.05 * Math.sin(time * 0.9 + i * 1.7));
    // The petal's tip leans to one side and the other, bending it.
    const bend = 0.14 * Math.sin(time * 0.6 + i * 2.9);
    const wide = breadth * long;
    const at = (along: number, across: number) =>
      [
        (Math.cos(angle) * along - Math.sin(angle) * across) * reachX,
        (Math.sin(angle) * along + Math.cos(angle) * across) * reachY
      ] as const;
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.bezierCurveTo(
      ...at(long * 0.45, -wide * 0.5),
      ...at(long * 0.95, bend * long - wide),
      ...at(long, bend * long)
    );
    ctx.bezierCurveTo(
      ...at(long * 0.95, bend * long + wide),
      ...at(long * 0.45, wide * 0.5),
      0,
      0
    );
    ctx.stroke();
  });

  ctx.beginPath();
  for (let i = 0; i <= 60; i += 1) {
    const angle = (i / 60) * 2 * Math.PI;
    const wave =
      0.07 * Math.sin(3 * angle + time * 0.8) +
      0.05 * Math.sin(5 * angle - time * 0.6);
    const radius = heart * grown * (1 + wave);
    ctx.lineTo(Math.cos(angle) * radius * 1.1, Math.sin(angle) * radius);
  }
  ctx.fill();
}

// Whether a cell is deep in the heart, where it holds no letter.
export function isHeart(
  x: number,
  y: number,
  { width }: BloomSize,
  center: number
): boolean {
  const heart = Math.min(width / 2, center * 1.65, center) * 0.25;
  return Math.hypot((x - width / 2) / 1.1, y - center) < heart * 0.8;
}
