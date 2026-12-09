<script setup lang="ts" generic="T extends string | object">
const items = defineModel<T[]>();

const props = defineProps<{
  error?: Record<string, string> | string;
  definition: any;
  required?: boolean;
  readonly?: boolean;
}>();

const itemsRef: Ref<any[]> = ref([]);
const dirtyItems = ref<boolean[]>([]);

const itemType = computed<'string' | 'object'>(() => {
  return props.definition.items.type;
});

const getDefaultValue = (): T => (itemType.value === 'string' ? '' : {}) as T;

const currentItems = computed<T[]>(
  () =>
    items.value || (props.definition.minItems > 0 ? [getDefaultValue()] : [])
);

// Each row keeps an id through edits and moves, so a row an agent read stays
// the same row after another one moves. Rows that come or go from outside,
// like a draft's, get their ids at the end
type Row = { id: number; value: T };
let nextId = 0;
const ids = ref<number[]>([]);
watch(
  () => currentItems.value.length,
  length => {
    ids.value = Array.from({ length }, (_, i) => ids.value[i] ?? nextId++);
    itemsRef.value.length = Math.min(itemsRef.value.length, length);
  },
  { immediate: true }
);
const rows = computed<Row[]>(() =>
  currentItems.value.map((value, i) => ({ id: ids.value[i]!, value }))
);

function reorder(moved: Row[]) {
  ids.value = moved.map(row => row.id);
  items.value = moved.map(row => row.value);
}

const inputValues = computed(() => {
  return currentItems.value.map((item, index) => ({
    get value() {
      return item;
    },
    set value(newValue: T) {
      const newItems = [...currentItems.value];
      newItems[index] = newValue;
      items.value = newItems;
      dirtyItems.value[index] = true;
    }
  }));
});

const inputErrors = computed<Record<string, string>>(() => {
  return typeof props.error === 'string' ? {} : props.error || {};
});

const itemName = computed<string>(() => {
  return props.definition.items.title || 'Item';
});

// Typing marks a choice dirty even when its trimmed value stays empty, like
// v-model did. After the event: a render during it would undo the key
function markDirty(index: number) {
  if (dirtyItems.value[index]) return;
  setTimeout(() => {
    if (index < currentItems.value.length) dirtyItems.value[index] = true;
  });
}

function shouldShowError(index: number): boolean {
  return !!(inputErrors.value[index] && dirtyItems.value[index]);
}

function handleAddItem() {
  const newItems = [...currentItems.value, getDefaultValue()];
  items.value = newItems;

  nextTick(() => itemsRef.value[newItems.length - 1]?.focus());
}

function deleteItem(index: number) {
  const newItems = [...currentItems.value];
  newItems.splice(index, 1);
  dirtyItems.value.splice(index, 1);
  ids.value.splice(index, 1);
  itemsRef.value.splice(index, 1);
  items.value = newItems;

  if (newItems.length === 0) return;

  nextTick(() => itemsRef.value[newItems.length - 1]?.focus());
}

function handlePressEnter(index: number) {
  if (
    props.definition.maxItems &&
    currentItems.value.length >= props.definition.maxItems
  ) {
    return;
  }

  const nextItem = itemsRef.value[index + 1];

  if (!nextItem) return handleAddItem();

  nextTick(() => nextItem.focus());
}

function handlePressDelete(index: number) {
  if (
    currentItems.value[index] !== '' ||
    currentItems.value.length <= (props.definition.minItems || 0) ||
    index === 0
  ) {
    return;
  }

  deleteItem(index);
  nextTick(() => itemsRef.value[index - 1].focus());
}

onMounted(() => {
  items.value ||= currentItems.value;
});
</script>

<template>
  <fieldset class="s-array">
    <legend v-if="definition.title" class="flex justify-between items-center">
      <UiEyebrow class="font-medium"
        >{{ definition.title
        }}{{ definition.minItems > 0 ? '*' : '' }}</UiEyebrow
      >
      <UiTooltip v-if="definition.tooltip" :title="definition.tooltip">
        <IH-question-mark-circle class="shrink-0" />
      </UiTooltip>
    </legend>
    <slot name="empty-placeholder">
      <div
        v-if="currentItems.length < (definition.minItems || 0)"
        class="rounded-lg border border-skin-danger text-skin-danger px-3 py-1.5"
      >
        At least {{ definition.minItems }} {{ itemName.toLowerCase()
        }}{{ definition.minItems > 1 ? 's' : '' }}
        {{ definition.minItems > 1 ? 'are' : 'is' }} required.
      </div>
    </slot>
    <UiReorderList
      v-if="inputValues.length"
      :model-value="rows"
      :aria-label="definition.title || `${itemName}s`"
      :disabled="!definition.sortable"
      :item-label="
        itemType === 'string'
          ? (row: Row, index: number) =>
              (row.value as string) || `${itemName} ${index + 1}`
          : undefined
      "
      animated
      handle=".handle"
      class="s-array-items"
      :item-key="(row: Row) => row.id"
      :class="{
        'space-y-2': itemType === 'string',
        'space-y-2.5': itemType === 'object'
      }"
      @update:model-value="reorder"
    >
      <template #item="{ index }">
        <div
          v-if="itemType === 'string'"
          class="s-base"
          :class="{
            's-error': shouldShowError(index)
          }"
        >
          <div class="s-input-wrapper">
            <IC-drag
              v-if="definition.sortable"
              class="handle cursor-grab touch-none"
            />
            <slot name="input-prefix" :index="index" />
            <UiRawInputString
              :ref="
                el =>
                  // A removed row's ref clears last: it would clear its
                  // place, which another row has now
                  el && (itemsRef[index] = (el as { $el: HTMLElement }).$el)
              "
              :model-value="inputValues[index].value as string"
              :aria-label="`${itemName} ${index + 1}`"
              :read-only="readonly"
              :placeholder="
                definition.items?.examples?.[index] ||
                definition.items?.examples?.[0] ||
                ''
              "
              @update:model-value="
                value => (inputValues[index].value = value as T)
              "
              @input="markDirty(index)"
              @keydown.enter="handlePressEnter(index)"
              @keydown.delete="handlePressDelete(index)"
            />
            <slot
              name="input-suffix"
              :index="index"
              :item-name="definition.items.title"
              :delete-item="deleteItem"
            >
              <UiButton
                plain
                class="text-skin-text"
                :title="`Delete ${itemName.toLowerCase()}`"
                :aria-label="`Delete ${itemName.toLowerCase()} ${index + 1}`"
                @click="deleteItem(index)"
              >
                <IH-trash />
              </UiButton>
            </slot>
          </div>
          <div
            v-if="shouldShowError(index)"
            class="s-input-error-message"
            v-text="inputErrors[index]"
          />
        </div>
        <div v-else class="s-form-wrapper">
          <div class="flex items-center gap-2.5">
            <IC-drag
              v-if="definition.sortable"
              class="handle cursor-grab touch-none"
            />
            <slot name="input-prefix" :index="index" />
            <div
              class="flex-1 text-skin-link"
              v-text="`${itemName} #${index + 1}`"
            />
            <slot
              name="input-suffix"
              :index="index"
              :item-name="definition.items.title"
              :delete-item="deleteItem"
            >
              <UiButton
                plain
                class="shrink-0 text-skin-text"
                :title="`Delete ${itemName.toLowerCase()}`"
                :aria-label="`Delete ${itemName.toLowerCase()} ${index + 1}`"
                @click="deleteItem(index)"
              >
                <IH-trash />
              </UiButton>
            </slot>
          </div>
          <UiForm
            v-model="inputValues[index].value"
            :definition="definition.items"
            :error="inputErrors[index]"
          >
          </UiForm>
        </div>
      </template>
    </UiReorderList>
    <UiButton
      v-if="!definition.maxItems || currentItems.length < definition.maxItems"
      class="w-full"
      @click="handleAddItem"
    >
      <IH-plus-sm />
      Add {{ itemName.toLowerCase() }}
    </UiButton>
    <slot name="suffix" />
  </fieldset>
</template>
