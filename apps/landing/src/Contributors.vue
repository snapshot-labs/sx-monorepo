<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref, watch } from 'vue';
import { drawOctopus, GridSize } from './octopus';

// The last slide's picture, all over it: the avatars of the top contributors
// to the public snapshot-labs repositories under an octopus drawn in letters.
const props = defineProps<{
  // How far tile i has come in, and how far the octopus has grown, 0 to 1.
  tile: (i: number) => number;
  octopus: number;
}>();

// The avatars' frame, in squares, covering the slide from its top: narrow
// screens show its middle.
const FRAME = { width: 16, height: 10 };
// By number of commits, less those with GitHub's default avatar: x, y, width
// and height, each over the ones before it. The lower part stays
// mostly white, with a few small ones.
const TILES: [string, number, number, number, number][] = [
  ['bonustrack', 2, 3, 3, 3],
  ['Sekhmet', 6, 3, 4, 2],
  ['ChaituVR', 10, 3, 4, 3],
  ['wa0x6e', 6, 0, 4, 3],
  ['samwhosung', 8, 5, 2, 2],
  ['Orland0x', 3, 0, 3, 3],
  ['pscott', 10, 0, 3, 3],
  ['tony8713', 5, 5, 2, 2],
  ['mktcode', 13, 2, 1, 1],
  ['chai3-bot', 14, 1, 2, 3],
  ['vnmtvlv', 0, 2, 2, 2],
  ['Todmy', 14, 4, 2, 2],
  ['midgerate', 1, 0, 2, 2],
  ['arr00', 3, 6, 1, 1],
  ['metrox-eth', 12, 6, 2, 2],
  ['perfectmak', 0, 4, 2, 2],
  ['gokaiorg', 10, 7, 1, 1],
  ['daywiss', 2, 2, 1, 1],
  ['carlosfebres', 1, 6, 1, 1],
  ['ethedev', 13, 1, 1, 1],
  ['andytcf', 4, 8, 1, 1],
  ['harshmaur', 15, 6, 1, 1],
  ['zzuziak', 7, 7, 1, 1],
  ['maxaleks', 14, 8, 1, 1]
];
const IMAGES = import.meta.glob<string>('./contributors/*.webp', {
  eager: true,
  import: 'default',
  query: '?url'
});

const LETTERS = 'SNAPSHOT';
const TICK_MS = 100;

const percent = (value: number, of: number) => `${(100 * value) / of}%`;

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
  // The octopus's shape, one pixel per cell.
  const grid = document
    .createElement('canvas')
    .getContext('2d', { willReadFrequently: true });
  if (!ctx || !grid) return;

  let size: GridSize = { width: 0, height: 0, cellX: 12, cellY: 20 };
  let ratio = 1;
  let time = 0;
  const draw = () => {
    const { cellX, cellY } = size;
    const { width: cols, height: rows } = grid.canvas;
    ctx.clearRect(0, 0, el.width, el.height);
    if (!props.octopus || !cols || !rows) return;
    drawOctopus(grid, size, props.octopus, time);
    const { data } = grid.getImageData(0, 0, cols, rows);
    ctx.font = `${cellY * 0.9 * ratio}px ui-monospace, Menlo, monospace`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const isFilled = (col: number, row: number) =>
      col < 0 ||
      row < 0 ||
      col >= cols ||
      row >= rows ||
      data[(row * cols + col) * 4 + 3]! >= 110;
    for (let row = 0; row < rows; row += 1) {
      for (let col = 0; col < cols; col += 1) {
        if (!isFilled(col, row)) continue;
        // On whole pixels, so no seam shows between cells.
        const left = Math.round(col * cellX * ratio);
        const top = Math.round(row * cellY * ratio);
        const right = Math.round((col + 1) * cellX * ratio);
        const bottom = Math.round((row + 1) * cellY * ratio);
        const isEye = data[(row * cols + col) * 4 + 1]! > 110;
        ctx.fillStyle = isEye ? '#000' : '#fafe69';
        ctx.fillRect(left, top, right - left, bottom - top);
        // The letters are on the edges, with a few inside.
        const isInside =
          isFilled(col - 2, row) &&
          isFilled(col + 2, row) &&
          isFilled(col, row - 1) &&
          isFilled(col, row + 1);
        if (isEye || (isInside && hash(col, row, 1) > 0.12)) continue;
        // Each cell changes its letter at its own time, every 4 seconds.
        const turn = Math.floor(time / 4 + hash(col, row, 2));
        if (hash(col, row, turn + 3) > 0.75) continue;
        const letter = Math.floor(hash(row, col, turn) * LETTERS.length);
        ctx.fillStyle = '#000';
        ctx.fillText(LETTERS[letter]!, (left + right) / 2, (top + bottom) / 2);
      }
    }
  };

  const observer = new ResizeObserver(() => {
    const { clientWidth: width, clientHeight: height } = el;
    const cellX = width < 768 ? 8 : 10;
    size = { width, height, cellX, cellY: (cellX * 5) / 3 };
    ratio = Math.min(devicePixelRatio || 1, 2);
    el.width = Math.round(width * ratio);
    el.height = Math.round(height * ratio);
    grid.canvas.width = Math.ceil(width / size.cellX);
    grid.canvas.height = Math.ceil(height / size.cellY);
    draw();
  });
  observer.observe(el);
  const unwatch = watch(() => props.octopus, draw);
  const isStill = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const timer = setInterval(() => {
    if (isStill || !props.octopus) return;
    time += TICK_MS / 1000;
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
  <div aria-hidden="true" class="overflow-hidden [container-type:size]">
    <div
      v-if="hasLoaded"
      class="absolute left-1/2 top-0 aspect-[16/10] w-[max(100cqw,160cqh)] -translate-x-1/2 max-md:w-[115cqh]"
    >
      <img
        v-for="([name, x, y, width, height], i) in TILES"
        :key="name"
        :src="IMAGES[`./contributors/${name}.webp`]"
        alt=""
        class="absolute max-w-none bg-white object-cover"
        :class="{ invisible: !tile(i) }"
        :style="{
          left: percent(x, FRAME.width),
          top: percent(y, FRAME.height),
          width: percent(width, FRAME.width),
          height: percent(height, FRAME.height),
          transform: `translateX(${100 * (1 - tile(i))}vw)`
        }"
      />
    </div>
    <canvas ref="canvas" class="absolute inset-0 h-full w-full" />
  </div>
</template>
