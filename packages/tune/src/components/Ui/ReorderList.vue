<script setup lang="ts" generic="T">
import { createParts } from '@ui-sdk/vue/primitive';
import { reorderList } from '../../helpers/reorderList';
import SlotRoot from '../../helpers/SlotRoot';

const { Root, Item } = createParts(reorderList, { root: 'div', item: 'div' });

const model = defineModel<T[]>({ required: true });

const props = defineProps<{
  /** An object key stands for that object, like Vue's `key` */
  itemKey: (item: T, index: number) => string | number | object;
  /** A selector for the part of an item that drags it, else the whole item */
  handle?: string;
  /** How long a touch holds still before it drags, so a swipe still scrolls */
  touchDelay?: number;
  /** Slide the other items aside while one moves, not when it lands */
  animated?: boolean;
  /** Not reorderable, like a list whose handles are hidden */
  disabled?: boolean;
  /** An item's name when its text isn't, like an input's value */
  itemLabel?: (item: T) => string;
}>();

defineSlots<{
  item(props: { element: T; index: number }): any;
}>();

const objectKeys = new WeakMap<object, string>();
let objectCount = 0;

const keys = computed(() =>
  model.value.map((item, index) => {
    const key = props.itemKey(item, index);
    // A named item's key can't read as a name, like index 1 next to a choice
    // named "1": agents find items by key first
    if (typeof key !== 'object') {
      return props.itemLabel ? `item-${String(key)}` : String(key);
    }
    if (!objectKeys.has(key)) objectKeys.set(key, `#${objectCount++}`);
    return objectKeys.get(key)!;
  })
);

const indexes = computed(
  () => new Map(keys.value.map((key, index) => [key, index]))
);

function itemOf(key: string) {
  return model.value[indexes.value.get(key) ?? -1] as T;
}

const labelOf = computed(() => {
  const { itemLabel } = props;
  if (!itemLabel) return;
  // An empty name falls back to the key, like an empty choice
  return (key: string) => {
    const item = itemOf(key);
    return item === undefined ? undefined : itemLabel(item) || undefined;
  };
});

function reorder(order: string[]) {
  model.value = order.map(itemOf);
}
</script>

<template>
  <!-- A group, so the list can carry a name (aria-label) -->
  <Root
    v-slot="{ state }"
    role="group"
    :value="keys"
    :handle="handle"
    :touch-delay="touchDelay"
    :disabled="disabled"
    :label="labelOf"
    @value-change="reorder"
  >
    <TransitionGroup
      :move-class="
        animated && state.moving ? 'transition-transform duration-200' : ''
      "
    >
      <!-- Each item is the slot's own root, with no wrapper -->
      <Item v-for="key in state.order" :key="key" :value="key">
        <template #render="{ props: itemProps }">
          <SlotRoot v-bind="itemProps">
            <slot
              name="item"
              :element="itemOf(key)"
              :index="indexes.get(key)!"
            />
          </SlotRoot>
        </template>
      </Item>
    </TransitionGroup>
  </Root>
</template>
