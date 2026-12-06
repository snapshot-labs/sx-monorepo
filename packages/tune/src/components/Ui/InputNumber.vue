<script setup lang="ts">
import { Input } from '@ui-sdk/vue/input';

const model = defineModel<string | number>();

const props = withDefaults(
  defineProps<{
    error?: string;
    definition: any;
    disabled?: boolean;
    required?: boolean;
    loading?: boolean;
  }>(),
  { disabled: false }
);

const { isDirty } = useDirty(model, props.definition);

// Like v-model on a number input: a number once it parses, else the text
function toNumber(value: string) {
  const number = parseFloat(value);
  return isNaN(number) ? value : number;
}

const { text, update } = useFieldText(model, toNumber);

// Typing gives a number or nothing: refuse other text an agent sets, like
// 1,000, 1. (the field would show nothing) or 1e309 (too big to show)
const NUMBER = /^-?(\d+(\.\d+)?|\.\d+)(e[+-]?\d+)?$/i;
const isNumber = (value: string) =>
  NUMBER.test(value) && Number.isFinite(Number(value));

// Like v-model too: a leading zero goes when the number changes ("007" shows
// 7), and leaving the field shows the number ("1.50" shows 1.5)
function change(value: string, details: { cancel: () => void }) {
  if (value && !isNumber(value)) return details.cancel();
  const number = toNumber(value);
  const isChanged = number !== model.value;
  update(value);
  if (/^0\d/.test(value) && isChanged) text.value = String(number);
}
</script>

<template>
  <UiWrapperInput
    :definition="definition"
    :error="error"
    :dirty="isDirty"
    :required="required"
    :loading="loading"
  >
    <Input
      :value="text"
      type="number"
      class="s-input"
      :disabled="disabled"
      :class="{ '!text-skin-text': disabled }"
      v-bind="$attrs"
      :placeholder="definition.examples && definition.examples[0]"
      :min="definition.minimum"
      :max="definition.maximum"
      @value-change="change"
      @change="text = String(toNumber(text))"
    />
  </UiWrapperInput>
</template>
