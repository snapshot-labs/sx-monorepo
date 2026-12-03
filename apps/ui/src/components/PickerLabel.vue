<script setup lang="ts">
import {
  Command,
  CommandInput,
  CommandItem,
  CommandList
} from '@ui-sdk/vue/command';
import { SpaceMetadataLabel } from '@/types';

const props = defineProps<{
  labels: SpaceMetadataLabel[];
  buttonProps?: Record<string, any>;
  panelProps?: Record<string, any>;
}>();

defineSlots<{
  button(props: { close: () => void }): any;
}>();

const selectedLabels = defineModel<string[]>({
  required: true
});

const isOpen = ref(false);
// Kept while the panel is closed, so reopening shows the last search
const query = ref('');
// The highlighted label: none on open, then the first match as you type, so
// Enter picks it, like before
const highlighted = ref<string | null>(null);
watch(query, value => {
  const search = value.toLowerCase();
  highlighted.value =
    (search &&
      props.labels.find(
        label =>
          label.name.toLowerCase().includes(search) ||
          label.description.toLowerCase().includes(search)
      )?.id) ||
    null;
});
const buttonEl = ref<HTMLElement | null>(null);
const setButton = (button: unknown) =>
  (buttonEl.value = (button as { $el?: HTMLElement })?.$el ?? null);
const panelEl = ref<HTMLElement | null>(null);

function close() {
  isOpen.value = false;
}

// Escape closes an empty search, like before
function closeOnEscape() {
  if (query.value) return;
  close();
  buttonEl.value?.focus();
}

function toggle() {
  isOpen.value = !isOpen.value;
  buttonEl.value?.focus();
}

// Focus leaving the panel closes it, like before
function closeOnFocusOut(event: FocusEvent) {
  const target = event.relatedTarget as Node | null;
  if (target && !panelEl.value?.contains(target)) close();
}

function toggleLabel(id: string) {
  selectedLabels.value = selectedLabels.value.includes(id)
    ? selectedLabels.value.filter(label => label !== id)
    : [...selectedLabels.value, id];
}

// A click on nothing focusable gives focus back to the button, like before
onClickOutside(
  panelEl,
  () => {
    close();
    if (document.activeElement === document.body) buttonEl.value?.focus();
  },
  { ignore: [buttonEl] }
);

// The search field takes focus when the panel opens
watch(isOpen, async value => {
  if (!value) return;
  await nextTick();
  panelEl.value?.querySelector('input')?.focus();
});
</script>

<template>
  <div class="relative contents">
    <UiButton
      :ref="setButton"
      plain
      class="w-full"
      :class="isOpen ? 'text-skin-link' : 'text-skin-text'"
      :aria-expanded="isOpen"
      v-bind="buttonProps"
      @mousedown.prevent
      @click="toggle"
    >
      <slot name="button" :close="close">
        <IH-pencil />
      </slot>
    </UiButton>
    <transition
      enter-active-class="transition duration-200 ease-out"
      enter-from-class="translate-y-1 opacity-0"
      enter-to-class="translate-y-0 opacity-100"
      leave-active-class="transition duration-150 ease-in"
      leave-from-class="translate-y-0 opacity-100"
      leave-to-class="translate-y-1 opacity-0"
    >
      <div
        v-if="isOpen"
        ref="panelEl"
        class="absolute z-30 left-0 -mt-2 mx-4 pb-3"
        style="width: calc(100% - 48px)"
        v-bind="panelProps"
        @focusout="closeOnFocusOut"
      >
        <Command
          v-model:value="highlighted"
          v-model:query="query"
          filter="contains"
          :auto-highlight="false"
          @action="toggleLabel"
        >
          <div class="bg-skin-bg rounded-xl overflow-hidden shadow-bottom">
            <div
              class="flex items-center px-3 py-[14px] bg-skin-border border-b border-skin-heading border-opacity-5"
            >
              <IH-search class="mr-2" />
              <!-- Escape doesn't clear the search, like before -->
              <CommandInput
                class="flex-auto bg-transparent text-skin-link"
                placeholder="Search"
                aria-label="Search labels"
                @keydown.escape.prevent="closeOnEscape"
              />
            </div>
            <div class="max-h-[345px] overflow-auto no-scrollbar">
              <CommandList>
                <CommandItem
                  v-for="label in labels"
                  :key="label.id"
                  :value="label.id"
                  :label="label.name"
                  :keywords="[label.description]"
                  class="flex justify-between items-center bg-skin-border px-3 py-[11.5px] cursor-pointer w-full data-[highlighted]:bg-opacity-70"
                >
                  <div class="w-11/12">
                    <UiProposalLabel
                      :label="label.name || 'label preview'"
                      :color="label.color"
                    />
                    <div
                      v-if="label.description"
                      class="mt-2 truncate leading-[18px] text-sm"
                      v-text="label.description"
                    />
                  </div>
                  <div v-if="selectedLabels.includes(label.id)">
                    <IH-check class="text-skin-success" />
                  </div>
                </CommandItem>
              </CommandList>
            </div>
          </div>
        </Command>
      </div>
    </transition>
  </div>
</template>

<style lang="scss" scoped>
.shadow-bottom {
  box-shadow: 0px 10px 15px -3px rgba(0, 0, 0, 0.1);
}
</style>
