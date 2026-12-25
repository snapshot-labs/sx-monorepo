<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref, watch } from 'vue';
import { LOGO_PATHS } from './logo';

// The last slide's poster: the avatars of the top contributors to the public
// snapshot-labs repositories, overlapping, under the Snapshot mark drawn in
// letters. Laid out on a frame of 1200 by 600 units, scaled to the height it
// is given and cropped on narrow screens, where the mark still fits.
const props = defineProps<{
  // How far tile i has come in, and how much of the mark shows, 0 to 1.
  tile: (i: number) => number;
  mark: number;
}>();

const FRAME = { width: 1200, height: 600 };
// By number of commits, less those with GitHub's default avatar: x, y, width
// and height, each over the ones before it.
const TILES: [string, number, number, number, number][] = [
  ['bonustrack', 290, 120, 260, 280],
  ['Sekhmet', 190, 150, 130, 150],
  ['ChaituVR', 690, 230, 250, 290],
  ['wa0x6e', 520, 0, 180, 210],
  ['samwhosung', 470, 380, 220, 220],
  ['Orland0x', 350, 10, 160, 140],
  ['pscott', 695, 10, 190, 210],
  ['tony8713', 290, 400, 180, 170],
  ['mktcode', 860, 30, 120, 130],
  ['chai3-bot', 920, 160, 140, 170],
  ['vnmtvlv', 130, 300, 130, 130],
  ['Todmy', 920, 320, 150, 170],
  ['midgerate', 210, 30, 140, 120],
  ['arr00', 660, 480, 150, 120],
  ['metrox-eth', 850, 470, 130, 120],
  ['perfectmak', 1050, 270, 100, 110],
  ['gokaiorg', 230, 540, 60, 60],
  ['daywiss', 170, 480, 60, 60],
  ['carlosfebres', 110, 540, 60, 60],
  ['ethedev', 110, 420, 60, 60],
  ['andytcf', 50, 480, 60, 60],
  ['harshmaur', 1070, 130, 60, 60],
  ['zzuziak', 1130, 70, 60, 60],
  ['maxaleks', 1130, 190, 60, 60]
];
const IMAGES = import.meta.glob<string>('./contributors/*.webp', {
  eager: true,
  import: 'default',
  query: '?url'
});

// The mark's canvas in the frame, and its cells of one letter each.
const MARK = { x: 310, y: 12, cols: 58, rows: 36, cellX: 10, cellY: 16 };
const MARK_SIZE = 530;
const LETTERS = 'SNAPSHOT';
const TICK_MS = 500;

const percent = (value: number, of: number) => `${(100 * value) / of}%`;
const placeOf = (x: number, y: number, width: number, height: number) => ({
  left: percent(x, FRAME.width),
  top: percent(y, FRAME.height),
  width: percent(width, FRAME.width),
  height: percent(height, FRAME.height)
});

function hash(x: number, y: number, z: number): number {
  const value = Math.sin(x * 127.1 + y * 311.7 + z * 74.7) * 43758.5453;
  return value - Math.floor(value);
}

const canvas = ref<HTMLCanvasElement>();
// The images load after the page, so its opening doesn't wait for them.
const hasLoaded = ref(document.readyState === 'complete');
const onLoad = () => (hasLoaded.value = true);
let stop = () => {};

onMounted(() => {
  addEventListener('load', onLoad);
  const el = canvas.value!;
  const ctx = el.getContext('2d');
  if (!ctx) return;

  // The cells on the outline of the logo's four parts, which hold letters,
  // and those in the middle, which are plain.
  const shapes = LOGO_PATHS.map(d => new Path2D(d));
  const cells: { col: number; row: number; isCore: boolean }[] = [];
  const width = MARK.cols * MARK.cellX;
  const height = MARK.rows * MARK.cellY;
  ctx.lineWidth = 14;
  for (let row = 0; row < MARK.rows; row += 1) {
    for (let col = 0; col < MARK.cols; col += 1) {
      const x =
        (((col + 0.5) * MARK.cellX - width / 2) * 300) / MARK_SIZE + 150;
      const y =
        (((row + 0.5) * MARK.cellY - height / 2) * 300) / MARK_SIZE + 150;
      const isCore = Math.max(Math.abs(x - 150), Math.abs(y - 150)) < 48;
      if (isCore || shapes.some(shape => ctx.isPointInStroke(shape, x, y))) {
        cells.push({ col, row, isCore });
      }
    }
  }

  let tick = 0;
  const draw = () => {
    const scaleX = el.width / width;
    const scaleY = el.height / height;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, el.width, el.height);
    ctx.font = `${15 * scaleY}px ui-monospace, Menlo, monospace`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    for (const { col, row, isCore } of cells) {
      if (hash(col, row, 1) >= props.mark) continue;
      // On whole pixels, so no seam shows between cells.
      const left = Math.round(col * MARK.cellX * scaleX);
      const top = Math.round(row * MARK.cellY * scaleY);
      const right = Math.round((col + 1) * MARK.cellX * scaleX);
      const bottom = Math.round((row + 1) * MARK.cellY * scaleY);
      ctx.fillStyle = '#fafe69';
      ctx.fillRect(left, top, right - left, bottom - top);
      // Each cell changes its letter at its own time, one tick in eight.
      const turn = Math.floor(tick / 8 + hash(col, row, 2));
      if (isCore || hash(col, row, turn + 3) > 0.75) continue;
      const letter = Math.floor(hash(row, col, turn) * LETTERS.length);
      ctx.fillStyle = '#000';
      ctx.fillText(LETTERS[letter]!, (left + right) / 2, (top + bottom) / 2);
    }
  };

  const observer = new ResizeObserver(() => {
    const ratio = devicePixelRatio || 1;
    el.width = Math.round(el.clientWidth * ratio);
    el.height = Math.round(el.clientHeight * ratio);
    draw();
  });
  observer.observe(el);
  const unwatch = watch(() => props.mark, draw);
  const isStill = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const timer = setInterval(() => {
    if (isStill || !props.mark) return;
    tick += 1;
    draw();
  }, TICK_MS);
  stop = () => {
    observer.disconnect();
    unwatch();
    clearInterval(timer);
  };
});

onBeforeUnmount(() => {
  removeEventListener('load', onLoad);
  stop();
});
</script>

<template>
  <div aria-hidden="true" class="relative">
    <div class="absolute left-1/2 top-0 aspect-[2/1] h-full -translate-x-1/2">
      <template v-if="hasLoaded">
        <img
          v-for="([name, x, y, width, height], i) in TILES"
          :key="name"
          :src="IMAGES[`./contributors/${name}.webp`]"
          alt=""
          class="absolute max-w-none bg-white object-cover"
          :class="{ invisible: !tile(i) }"
          :style="{
            ...placeOf(x, y, width, height),
            transform: `translateX(${100 * (1 - tile(i))}vw)`
          }"
        />
      </template>
      <canvas
        ref="canvas"
        class="absolute"
        :style="
          placeOf(
            MARK.x,
            MARK.y,
            MARK.cols * MARK.cellX,
            MARK.rows * MARK.cellY
          )
        "
      />
    </div>
  </div>
</template>
