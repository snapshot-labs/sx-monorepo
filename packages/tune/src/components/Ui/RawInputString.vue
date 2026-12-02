<script setup lang="ts">
import { Input } from '@ui-sdk/vue/input';

const model = defineModel<string>();

// Like v-model.trim: the model is trimmed as you type, the field on blur, and
// it waits for an input method (IME) to finish composing
const { text, update } = useFieldText(model, value => value.trim());
let isComposing = false;

function change(value: string) {
  if (isComposing) text.value = value;
  else update(value);
}

function endComposition() {
  isComposing = false;
  update(text.value);
}
</script>

<template>
  <Input
    :value="text"
    type="text"
    @value-change="change"
    @compositionstart="isComposing = true"
    @compositionend="endComposition"
    @change="text = text.trim()"
  />
</template>
