<script setup lang="ts">
import {
  Tooltip,
  TooltipArrow,
  TooltipContent,
  TooltipTrigger
} from '@ui-sdk/vue/tooltip';
import { Comment, h, mergeProps } from 'vue';
import type { FunctionalComponent, VNode } from 'vue';
import SlotRoot from '../../helpers/SlotRoot';
import { omit } from '../../helpers/utils';
import Button from './Button.vue';

defineOptions({ inheritAttrs: false });

const props = withDefaults(
  defineProps<{
    title: string;
    placement?: 'top' | 'right' | 'bottom' | 'left';
  }>(),
  { placement: 'top' }
);

// In <body> like tippy did: content rendered next to the trigger would
// change sibling selectors (:last-child...) and layout around it
const container = document.body;

// The trigger element, for <UiTooltipOnTruncate> to measure
const el = shallowRef<HTMLElement | null>(null);
defineExpose({ el });

// On a single button, the button itself triggers it: agents then see one
// control, and a screen reader hears the title as the icon button's name.
// Not on a link (`to`), which isn't a button
function soleButton(nodes: VNode[] = []) {
  const [node, ...others] = nodes.filter(node => node.type !== Comment);
  if (others.length || node?.props?.to) return;
  return node?.type === Button || node?.type === 'button' ? node : undefined;
}

// Some browsers don't hover a disabled button, so the wrapper triggers then
function isEnabled(button: VNode) {
  const isSet = (value: unknown) => value != null && value !== false;
  return !isSet(button.props?.disabled) && !isSet(button.props?.loading);
}

// A title that repeats the button's name labels it, so it isn't heard twice.
// Around a disabled button, the wrapper only describes it: the button has
// its own name, and ARIA doesn't let a plain <div> carry one
function typeFor(nodes?: VNode[]) {
  const button = soleButton(nodes);
  if (button && !isEnabled(button)) return 'description';
  const isNamed = button?.props?.['aria-label'] === props.title;
  return isNamed ? 'label' : undefined;
}

// As the trigger, the wrapper drops the button `type` (Tailwind's base styles
// give [type='button'] a native appearance) and keeps one ref, so a re-render
// doesn't bind it again
let partRef: unknown;
function setTrigger(node: unknown) {
  el.value = node as HTMLElement | null;
  if (node instanceof HTMLElement) markAsImage(node);
  if (typeof partRef === 'function') partRef(node);
}

// ARIA lets a <div> carry the title as its name only with a role: content
// without text or controls, like an icon or a results bar, is an image
function markAsImage(node: HTMLElement) {
  const isImage =
    !node.textContent?.trim() &&
    !node.querySelector('a, button, input, select, textarea, [tabindex]');
  if (isImage) node.setAttribute('role', 'img');
  else node.removeAttribute('role');
}

// The same elements whether the button is enabled or not, so it keeps focus
const attrs = useAttrs();
const Trigger: FunctionalComponent<{
  triggerProps: Record<string, unknown>;
}> = ({ triggerProps }, { slots }) => {
  const nodes = slots.default?.() ?? [];
  const button = soleButton(nodes);
  const wrapper = { ...attrs, class: ['inline-block relative', attrs.class] };
  if (button && isEnabled(button)) {
    const onButton = omit(triggerProps, ['type']);
    return h(
      'div',
      wrapper,
      h(SlotRoot, onButton, () => nodes)
    );
  }
  partRef = triggerProps.ref;
  const onWrapper = mergeProps(wrapper, triggerProps, {
    type: undefined,
    ref: setTrigger,
    'aria-label': button ? undefined : props.title || undefined
  });
  return h('div', onWrapper, button ? h(SlotRoot, null, () => nodes) : nodes);
};
Trigger.props = ['triggerProps'];
Trigger.inheritAttrs = false;
</script>

<template>
  <Tooltip
    :delay="0"
    :disabled="!title"
    :container="container"
    :type="typeFor($slots.default?.())"
  >
    <TooltipTrigger>
      <template #render="{ props: triggerProps }">
        <Trigger :trigger-props="triggerProps"><slot /></Trigger>
      </template>
    </TooltipTrigger>
    <TooltipContent
      :side="placement"
      :side-offset="10"
      :collision-padding="5"
      class="bg-skin-border text-skin-link px-[14px] py-2 w-max max-w-[min(350px,calc(100vw-10px))] rounded text-[17px] leading-5 break-words"
    >
      <TooltipArrow class="tune-tooltip-arrow" />
      {{ title }}
    </TooltipContent>
  </Tooltip>
</template>

<style lang="scss">
// tippy.js's 16x8 arrow. UI SDK centers the arrow element on the trigger
// from its measured size, so it must be exactly 16px (Tune's spacing scale
// isn't Tailwind's: size-4 is 24px)
.tune-tooltip-arrow {
  @apply absolute text-skin-border;
  width: 16px;
  height: 16px;

  &::before {
    content: '';
    position: absolute;
    border-color: transparent;
    border-style: solid;
  }

  &[data-side='top'] {
    @apply bottom-0;

    &::before {
      bottom: -7px;
      left: 0;
      border-width: 8px 8px 0;
      border-top-color: currentColor;
    }
  }

  &[data-side='bottom'] {
    @apply top-0;

    &::before {
      top: -7px;
      left: 0;
      border-width: 0 8px 8px;
      border-bottom-color: currentColor;
    }
  }

  &[data-side='left'] {
    @apply right-0;

    &::before {
      right: -7px;
      border-width: 8px 0 8px 8px;
      border-left-color: currentColor;
    }
  }

  &[data-side='right'] {
    @apply left-0;

    &::before {
      left: -7px;
      border-width: 8px 8px 8px 0;
      border-right-color: currentColor;
    }
  }
}
</style>
