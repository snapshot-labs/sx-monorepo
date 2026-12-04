<script setup lang="ts">
import { isComposing } from '@ui-sdk/core';
import { Input } from '@ui-sdk/vue/input';

const model = defineModel<string>();

// Like v-model.trim: the model is trimmed as you type, the field on blur, and
// it waits for an input method (IME) to finish composing
const { text, update } = useFieldText(model, value => value.trim());

function change(value: string, { event }: { event?: unknown }) {
  if (event && isComposing(event as InputEvent)) text.value = value;
  else update(value);
}
</script>

<template>
  <Input
    :value="text"
    type="text"
    @value-change="change"
    @compositionend="update(text)"
    @change="text = text.trim()"
  />
</template>
