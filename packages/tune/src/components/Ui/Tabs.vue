<script setup lang="ts">
import { Tabs, TabsList } from '@ui-sdk/vue/tabs';

defineOptions({ inheritAttrs: false });

// The selected tab's value. Route tabs pass the current route, without v-model
const model = defineModel<string | number | null>();

const list = ref<{ $el: HTMLElement }>();

// Number values, like an index, stay numbers
async function select(value: string | null, details: { source?: string }) {
  model.value =
    value !== null && typeof model.value === 'number' ? Number(value) : value;
  // An agent picks a route tab without clicking it: follow its link
  if (details.source !== 'agent') return;
  await nextTick();
  const tab = list.value?.$el.querySelector('[role=tab][aria-selected=true]');
  if (tab instanceof HTMLAnchorElement) tab.click();
}
</script>

<template>
  <Tabs :value="model == null ? null : String(model)" @value-change="select">
    <TabsList ref="list" v-bind="$attrs">
      <slot />
    </TabsList>
  </Tabs>
</template>
