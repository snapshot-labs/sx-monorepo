<script setup lang="ts">
import { ResolutionReason } from '@/helpers/stakedVoteDelegation';

const props = defineProps<{
  reason: ResolutionReason;
  /** First person ("you") on your own stake, third person in Look up. */
  isOwn?: boolean;
}>();

type Copy = { label: string; tooltip: string };

const REASONS: Record<ResolutionReason, { own: Copy; other: Copy }> = {
  explicit: {
    own: {
      label: 'Your choice',
      tooltip: 'You registered this delegate in the registry.'
    },
    other: {
      label: 'Their choice',
      tooltip: 'This address registered this delegate in the registry.'
    }
  },
  validator: {
    own: {
      label: 'Default',
      tooltip: 'You have not made a choice, so your validator votes for you.'
    },
    other: {
      label: 'Default',
      tooltip: 'No choice registered, so the validator votes with this stake.'
    }
  },
  'vote-receiver': {
    own: {
      label: 'Default · vote receiver',
      tooltip:
        'You have not made a choice. Your validator named this address to vote for it.'
    },
    other: {
      label: 'Default · vote receiver',
      tooltip:
        'No choice registered. The validator named this address to vote for it.'
    }
  },
  declined: {
    own: {
      label: 'Validator declined',
      tooltip:
        'Your validator does not accept default delegations, so you keep your vote.'
    },
    other: {
      label: 'Validator declined',
      tooltip:
        'The validator does not accept default delegations, so this address keeps its vote.'
    }
  },
  'self-stake': {
    own: { label: 'Self-stake', tooltip: "The validator's own stake." },
    other: { label: 'Self-stake', tooltip: "The validator's own stake." }
  }
};

const item = computed(
  () => REASONS[props.reason][props.isOwn ? 'own' : 'other']
);
</script>

<template>
  <UiTooltip :title="item.tooltip">
    <UiPill
      :variant="reason === 'explicit' ? 'primary' : 'default'"
      class="whitespace-nowrap cursor-default"
    >
      {{ item.label }}
    </UiPill>
  </UiTooltip>
</template>
