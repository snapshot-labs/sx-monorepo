<script setup lang="ts">
import { getOrgProposalLabel } from '@/helpers/organizations';
import { VotingRecord } from '@/helpers/stakedVoteDelegation/votingRecord';

defineProps<{
  record?: VotingRecord;
  isLoading: boolean;
  isError: boolean;
}>();

const { organization } = useOrganization();
</script>

<template>
  <!-- Same rows as the Votes tab of the profile page -->
  <UiLoading v-if="isLoading && !record" class="block px-4 py-3" />
  <UiStateWarning v-else-if="isError" class="border-b py-3 mx-4">
    Could not load the voting record.
  </UiStateWarning>
  <div v-else-if="record" class="mx-4">
    <div
      v-for="entry in record.entries"
      :key="`${entry.proposal.network}:${entry.proposal.id}`"
      class="border-b py-[14px] flex gap-3"
    >
      <ProposalsListItemHeading
        :proposal="entry.proposal"
        :show-space="false"
        :show-voted-indicator="false"
        class="grow w-0"
      >
        <template #meta>
          {{
            getOrgProposalLabel(
              organization,
              `${entry.proposal.network}:${entry.proposal.space.id}`
            ) ?? entry.kind
          }}
        </template>
      </ProposalsListItemHeading>
      <div
        class="w-[35%] md:w-[220px] shrink-0 flex items-center justify-center"
      >
        <ProposalVoteChoice
          v-if="entry.choice !== null"
          :proposal="entry.proposal"
          :vote="{ choice: entry.choice }"
          :show-reason="false"
        />
        <span v-else class="text-skin-text">No vote</span>
      </div>
    </div>
  </div>
</template>
