<script setup lang="ts">
import { _n } from '../../helpers/number';

const props = defineProps<{
  text: string;
  isActive?: boolean;
  count?: number;
  size?: 'md' | 'lg';
}>();

const isLarge = computed(() => props.size === 'lg');
</script>

<template>
  <div
    class="flex items-center mb-[-1px] gap-2"
    :class="[
      isLarge
        ? [
            'border-b-[2px]',
            isActive ? 'border-skin-link' : 'border-transparent'
          ]
        : { 'border-b border-skin-link': isActive }
    ]"
  >
    <span
      v-if="isLarge"
      class="py-2 text-[19px] font-bold cursor-pointer inline-block hover:text-skin-link"
      :class="[isActive ? 'text-skin-link' : 'text-skin-text']"
    >
      {{ text }}
    </span>
    <UiEyebrow
      v-else
      class="py-2 cursor-pointer inline-block hover:text-skin-link"
      :class="[isActive ? 'text-skin-link' : 'text-skin-text']"
    >
      {{ text }}
    </UiEyebrow>
    <!-- An agent names the tab by its text alone -->
    <UiPill v-if="count" :label="_n(count, 'compact')" data-agent-hidden />
  </div>
</template>
