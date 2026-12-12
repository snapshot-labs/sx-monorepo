<script setup lang="ts">
import { isComposing } from '@ui-sdk/core';
import { Input } from '@ui-sdk/vue/input';

const model = defineModel<string>();

// Like v-model.trim: the model is trimmed as you type, the field on blur, and
// it waits for an input method (IME) to finish composing
const { text, update } = useFieldText(model, value => value.trim());

// One line, like the field shows it: an agent's value can hold line breaks
function change(value: string, { event }: { event?: unknown }) {
  const line = value.replace(/[\r\n]/g, '');
  if (event && isComposing(event as InputEvent)) text.value = line;
  else update(line);
}
</script>

<template>
  <Input
    :value="text"
    type="text"
    @value-change="change"
    @compositionend="update(($event.target as HTMLInputElement).value)"
    @change="text = text.trim()"
  />
</template>
