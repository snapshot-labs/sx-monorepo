<script setup lang="ts">
import { MenuItem } from '@headlessui/vue';
import { TUNE_OPTIONS_KEY } from '../../plugin';

defineProps<{
  disabled?: boolean;
  danger?: boolean;
}>();

// The app's link component: a link with `to`, a button without
const { linkComponent = 'button' } = inject(TUNE_OPTIONS_KEY, {});
</script>

<template>
  <MenuItem v-slot="{ active }" :disabled="disabled" as="template">
    <component
      :is="linkComponent"
      class="w-full px-3 py-1.5 leading-6 text-[17px] whitespace-nowrap flex items-center gap-2"
      :class="{
        'bg-skin-link/[.08]': active,
        'text-skin-danger': danger,
        'opacity-40 cursor-not-allowed': disabled
      }"
    >
      <slot />
    </component>
  </MenuItem>
</template>
