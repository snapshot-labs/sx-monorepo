<script setup lang="ts">
import { Button } from '@ui-sdk/vue/button';
import type { RouteLocationRaw } from 'vue-router';
import { linkTo } from '../../helpers/utils';
import { TUNE_OPTIONS_KEY } from '../../plugin';

defineOptions({ inheritAttrs: false });

const props = withDefaults(
  defineProps<{
    type?: 'button' | 'submit' | 'reset';
    primary?: boolean;
    loading?: boolean;
    disabled?: boolean;
    uniform?: boolean;
    size?: number;
    to?: RouteLocationRaw;
    /** No styles of its own, for a button the caller styles */
    plain?: boolean;
  }>(),
  {
    type: 'button',
    primary: false,
    loading: false,
    disabled: false,
    uniform: false,
    size: 46,
    plain: false
  }
);

// Emitted, so a handler's Promise never reaches UI SDK, which would keep the
// button pending until it settles and ignore presses meanwhile. Untyped, like
// the listeners it replaces, which callers pass anything to
const emit = defineEmits(['click']);

// Bound after the button's own class and style, so the caller's style wins,
// like on a native button
const attrs = useAttrs();
const { linkComponent = 'a' } = inject(TUNE_OPTIONS_KEY, {});

const isCompact = computed(() => {
  const isFullWidth = (attrs.class as 'string')?.includes('w-full');

  return (props.loading || props.uniform) && !isFullWidth;
});

const classNames = computed(() => {
  if (props.plain) return {};

  return {
    button: true,
    primary: props.primary,
    'px-0 shrink-0': isCompact.value,
    'px-3.5': !isCompact.value
  };
});

const buttonStyles = computed(() => {
  if (props.plain) return {};

  return {
    height: `${props.size}px`,
    minWidth: `${props.size}px`,
    width: isCompact.value ? `${props.size}px` : undefined
  };
});
</script>

<template>
  <component
    :is="linkComponent"
    v-if="to"
    :class="classNames"
    :style="buttonStyles"
    v-bind="{ ...attrs, ...linkTo(linkComponent, to) }"
    @click="emit('click', $event)"
  >
    <slot />
  </component>
  <Button
    v-else
    :type="type"
    :disabled="disabled || loading"
    :class="classNames"
    :style="buttonStyles"
    v-bind="attrs"
    @click="emit('click', $event)"
  >
    <UiLoading v-if="loading" :inverse="primary" />
    <slot v-else />
  </Button>
</template>

<style lang="scss" scoped>
.button {
  @apply rounded-full leading-[100%] border text-skin-link bg-skin-bg inline-flex items-center justify-center gap-2;

  &:disabled:deep() {
    color: rgba(var(--border));
    cursor: not-allowed;
  }

  &.text-skin-danger:disabled {
    color: rgba(var(--danger)) !important;
  }

  &.text-skin-success:disabled {
    color: rgba(var(--success)) !important;
  }

  &.text-skin-text:disabled {
    color: rgba(var(--text)) !important;
  }

  &.primary {
    @apply bg-skin-primary text-skin-accent-foreground border-skin-primary;

    &:disabled:deep() {
      @apply bg-skin-primary/40 border-transparent;

      .loading,
      .loading.inverse {
        svg {
          path {
            stroke: rgba(var(--primary));
          }

          stop {
            stop-color: rgba(var(--primary));
          }
        }
      }
    }
  }
}
</style>
