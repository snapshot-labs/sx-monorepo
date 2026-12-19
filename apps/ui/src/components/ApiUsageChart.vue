<script setup lang="ts">
import {
  getActiveSeries,
  getUsageTotal,
  USAGE_SERIES
} from '@/helpers/keycard';
import { Usage, UsageBucket } from '@/helpers/keycard/types';
import { _n } from '@/helpers/utils';

const props = defineProps<{
  series: UsageBucket[];
  rangeLabel: string;
}>();

const HEIGHT = 150;
const PADDING = { top: 8, bottom: 22, left: 4, right: 4 };
const GAP_RATIO = 0.35;
const LABEL_CHAR_WIDTH = 7;
const LABEL_SPACING = 10;
const CHART_HEIGHT = HEIGHT - PADDING.top - PADDING.bottom;
const ZERO_Y = PADDING.top + CHART_HEIGHT;

const containerRef = ref<HTMLElement | null>(null);
const { width: containerWidth } = useElementSize(containerRef);
const hoveredIndex = ref<number | null>(null);

const chartWidth = computed(() => containerWidth.value || 480);
const drawingWidth = computed(
  () => chartWidth.value - PADDING.left - PADDING.right
);

const maxTotal = computed(() =>
  Math.max(...props.series.map(getUsageTotal), 1)
);
const slot = computed(
  () => drawingWidth.value / Math.max(props.series.length, 1)
);
const barWidth = computed(() => slot.value * (1 - GAP_RATIO));

const bars = computed(() =>
  props.series.map((bucket, index) => {
    let y = ZERO_Y;
    const slotX = PADDING.left + index * slot.value;
    const x = slotX + (slot.value - barWidth.value) / 2;
    const isFirst = index === 0;
    const isLast = index === props.series.length - 1;
    return {
      index,
      label: bucket.label,
      usage: bucket,
      slotX,
      x,
      labelX: isFirst
        ? x
        : isLast
          ? x + barWidth.value
          : x + barWidth.value / 2,
      labelAnchor: isFirst ? 'start' : isLast ? 'end' : 'middle',
      segments: USAGE_SERIES.map(({ key, color }) => {
        const height = (bucket[key] / maxTotal.value) * CHART_HEIGHT;
        y -= height;
        return { key, color, y, height };
      })
    };
  })
);

const labelWidth = computed(() => {
  const longest = props.series.reduce(
    (max, bucket) => Math.max(max, bucket.label.length),
    0
  );
  return longest * LABEL_CHAR_WIDTH + LABEL_SPACING;
});

const labelStep = computed(() => {
  const fit = Math.min(
    6,
    Math.max(2, Math.floor(drawingWidth.value / labelWidth.value))
  );
  return Math.max(1, Math.ceil(props.series.length / fit));
});

const totals = computed(
  () =>
    Object.fromEntries(
      USAGE_SERIES.map(({ key }) => [
        key,
        props.series.reduce((sum, bucket) => sum + bucket[key], 0)
      ])
    ) as Usage
);

const hovered = computed(() =>
  hoveredIndex.value === null ? null : bars.value[hoveredIndex.value]
);

const shown = computed(() =>
  hovered.value ? hovered.value.usage : totals.value
);

const periodTotal = computed(() => getUsageTotal(totals.value));

// Only the series with requests in the period shown
const activeSeries = computed(() => getActiveSeries(props.series));

watch(
  () => props.series[0]?.ts,
  () => {
    hoveredIndex.value = null;
  }
);
</script>

<template>
  <div v-if="series.length">
    <div class="flex items-start justify-between gap-2 mb-3 text-sm">
      <div class="flex flex-col gap-1 sm:flex-row sm:items-center sm:gap-4">
        <div
          v-for="{ key, label, color } in activeSeries"
          :key="key"
          class="flex items-center gap-1.5"
        >
          <span
            class="size-2 rounded-full"
            :style="{ backgroundColor: color }"
          />
          <span class="text-skin-text" v-text="label" />
          <span class="font-semibold text-skin-link">
            {{ _n(shown[key]) }} req
          </span>
        </div>
      </div>
      <span
        :class="hovered ? 'text-skin-link' : 'text-skin-text'"
        v-text="hovered ? hovered.label : rangeLabel"
      />
    </div>

    <div
      v-if="periodTotal === 0"
      class="text-sm text-skin-text text-center py-10"
    >
      No requests in this period yet.
    </div>
    <div
      v-else
      ref="containerRef"
      class="w-full overflow-hidden"
      :style="{ height: `${HEIGHT}px` }"
    >
      <svg
        :width="chartWidth"
        :height="HEIGHT"
        :viewBox="`0 0 ${chartWidth} ${HEIGHT}`"
      >
        <g
          v-for="bar in bars"
          :key="bar.index"
          @mouseenter="hoveredIndex = bar.index"
          @mouseleave="hoveredIndex = null"
        >
          <rect
            :x="bar.slotX"
            :y="PADDING.top"
            :width="slot"
            :height="CHART_HEIGHT"
            fill="transparent"
          />
          <rect
            v-for="segment in bar.segments"
            :key="segment.key"
            :x="bar.x"
            :y="segment.y"
            :width="barWidth"
            :height="segment.height"
            :style="{ fill: segment.color }"
            :class="{
              'opacity-40': hoveredIndex !== null && hoveredIndex !== bar.index
            }"
          />
        </g>
        <text
          v-for="bar in bars"
          v-show="(bars.length - 1 - bar.index) % labelStep === 0"
          :key="`label-${bar.index}`"
          :x="bar.labelX"
          :y="HEIGHT - 6"
          :text-anchor="bar.labelAnchor"
          class="fill-skin-text text-[13px]"
          v-text="bar.label"
        />
      </svg>
    </div>
  </div>
</template>
