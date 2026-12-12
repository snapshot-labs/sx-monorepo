<script setup lang="ts">
import { MenuItem } from '@ui-sdk/vue/menu';
import { omit } from '../../helpers/utils';
import { TUNE_OPTIONS_KEY } from '../../plugin';

defineProps<{
  disabled?: boolean;
  danger?: boolean;
}>();

// Emitted on select: the menu only clicks links on Enter, so this keeps
// `@click` working from the keyboard too
const emit = defineEmits<{ click: [] }>();

const { linkComponent = 'button' } = inject(TUNE_OPTIONS_KEY, {});
</script>

<template>
  <MenuItem :disabled="disabled" @select="emit('click')">
    <template #render="{ props }">
      <!-- The item's click handler goes on the element as a native listener: a
      link component that declares its own `click` emit (like AppLink) would
      otherwise call it without the event -->
      <component
        :is="linkComponent"
        v-bind="omit(props, ['onClick'])"
        class="w-full px-3 py-1.5 leading-6 text-[17px] whitespace-nowrap flex items-center gap-2 data-[highlighted]:bg-skin-link/[.08] data-[disabled]:opacity-40 data-[disabled]:cursor-not-allowed"
        :class="{ 'text-skin-danger': danger }"
        @click.capture="props.onClick"
      >
        <slot />
      </component>
    </template>
  </MenuItem>
</template>
