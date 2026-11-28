<script setup lang="ts">
import { VOTING_TYPES_INFO } from '@/helpers/constants';
import { VoteType } from '@/types';

type AvailableVotingTypes = 'any' | VoteType;

const props = withDefaults(
  defineProps<{
    open: boolean;
    withAny?: boolean;
    initialState?: AvailableVotingTypes;
    votingTypes: AvailableVotingTypes[];
  }>(),
  {
    withAny: false
  }
);

const emit = defineEmits<{
  (e: 'save', type: AvailableVotingTypes): void;
  (e: 'close'): void;
}>();

const availableVotingTypes = computed(() =>
  props.withAny ? (['any', ...props.votingTypes] as const) : props.votingTypes
);

function getVotingTypeInfo(type: AvailableVotingTypes) {
  return VOTING_TYPES_INFO[type as keyof typeof VOTING_TYPES_INFO];
}

function handleSelect(type: AvailableVotingTypes) {
  emit('save', type);
  emit('close');
}
</script>

<template>
  <UiModal :open="open" @close="emit('close')">
    <template #header>
      <h3>Select voting system</h3>
    </template>
    <UiSelectorGroup
      :model-value="initialState"
      aria-label="Voting system"
      class="p-4 flex flex-col gap-2.5"
      @select="handleSelect($event as AvailableVotingTypes)"
    >
      <UiSelector
        v-for="(type, index) in availableVotingTypes"
        :key="index"
        :value="type"
        :is-active="initialState === type"
      >
        <div>
          <div class="flex items-center gap-2">
            <h4
              class="text-skin-link inline"
              v-text="getVotingTypeInfo(type).label"
            />
            <UiPill
              v-if="getVotingTypeInfo(type).isBeta"
              variant="secondary"
              label="Beta"
              data-agent-hidden
            />
          </div>
          <!-- An agent names the choice by its title alone -->
          <div data-agent-hidden v-text="getVotingTypeInfo(type).description" />
        </div>
      </UiSelector>
    </UiSelectorGroup>
  </UiModal>
</template>
