<script setup lang="ts">
import { Tabs, TabsList } from '@ui-sdk/vue/tabs';

defineOptions({ inheritAttrs: false });

// The selected tab's value. Route tabs pass the current route, without v-model
const model = defineModel<string | number | null>();

const list = ref<{ $el: HTMLElement }>();

// Route tabs are links that only their navigation selects, as in UI SDK's
// route tabs. An agent reads a closed tab by selecting it and back, which
// would leave the page and lose what's unsaved, so it can't select them
function select(
  value: string | null,
  details: { source?: string; cancel: () => void }
) {
  const isAgentOnLinks =
    details.source === 'agent' && list.value?.$el.querySelector('a[role=tab]');
  if (isAgentOnLinks) return details.cancel();
  // Number values, like an index, stay numbers
  model.value =
    value !== null && typeof model.value === 'number' ? Number(value) : value;
}
</script>

<template>
  <Tabs :value="model == null ? null : String(model)" @value-change="select">
    <TabsList ref="list" v-bind="$attrs">
      <slot />
    </TabsList>
  </Tabs>
</template>
