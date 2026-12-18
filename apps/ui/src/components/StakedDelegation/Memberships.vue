<script setup lang="ts">
import { isSameAddress, Membership } from '@/helpers/stakedVoteDelegation';
import { VotingRecord } from '@/helpers/stakedVoteDelegation/votingRecord';
import { _c, _p } from '@/helpers/utils';

const props = defineProps<{
  memberships?: Membership[];
  isLoading: boolean;
  isError: boolean;
  /** The delegator, to show "You" when the vote stays with them. */
  member?: string;
  /** Voting records keyed by lowercased voting address. */
  records?: Record<string, VotingRecord>;
  /** Whether `member` is the person looking (Your vote) or a lookup. */
  isOwn?: boolean;
}>();

/**
 * When the delegator chose a delegate (or to vote themselves), every pool
 * votes with that one address: say it once instead of on every row.
 */
const chosenVoter = computed(() => {
  const list = props.memberships ?? [];
  if (!list.length || !list.every(m => m.reason === 'explicit')) return null;
  return list[0].votesWith;
});

const totalStake = computed(() =>
  (props.memberships ?? []).reduce((sum, m) => sum + m.amount, 0n)
);

function share(amount: bigint) {
  return Number((amount * 10000n) / totalStake.value) / 10000;
}
</script>

<template>
  <!-- A page section, like the delegates list -->
  <div>
    <UiLoading v-if="isLoading" class="block px-4 py-3" />
    <UiStateWarning v-else-if="isError" class="border-b py-3 mx-4">
      Could not load pools. Please try again.
    </UiStateWarning>
    <UiStateWarning v-else-if="!memberships?.length" class="border-b py-3 mx-4">
      <slot name="empty">No stake in a STRK delegation pool.</slot>
    </UiStateWarning>
    <template v-else>
      <div
        v-if="chosenVoter"
        class="flex flex-wrap items-center gap-x-2 gap-y-1 px-4 py-2.5 border-b bg-skin-border/20 text-[16px]"
      >
        <span class="text-skin-text">All of this stake votes with</span>
        <StakedDelegationAddress
          :address="chosenVoter"
          :size="24"
          :label="
            isSameAddress(chosenVoter, member)
              ? isOwn
                ? 'you'
                : 'this address'
              : undefined
          "
          compact
        />
        <span class="text-skin-text">
          · {{ isOwn ? 'your' : 'their' }} choice
        </span>
      </div>
      <div
        class="hidden md:flex px-4 py-2 border-b text-skin-text text-sm font-medium gap-3"
      >
        <div class="w-[30%]">Validator</div>
        <div v-if="records" class="w-[110px] shrink-0">
          <span title="Votes cast on the last 6 proposals"> Record </span>
        </div>
        <div class="w-[24%]">Stake</div>
        <div v-if="!chosenVoter" class="flex-1">Votes with</div>
      </div>
      <div
        v-for="membership in memberships"
        :key="membership.validator.pool"
        class="mx-4 py-3 border-b flex flex-col md:flex-row md:items-center gap-2.5 md:gap-3"
      >
        <div class="md:w-[30%] min-w-0">
          <StakedDelegationAddress
            :address="membership.validator.staker"
            :subtitle="
              membership.validator.commission !== null
                ? `${membership.validator.commission / 100}% commission`
                : undefined
            "
          />
        </div>
        <div
          v-if="records"
          class="md:w-[110px] shrink-0 flex items-center gap-2"
        >
          <span class="md:hidden text-skin-text text-sm">Record</span>
          <StakedDelegationRecordDots
            :record="records[membership.config.voteReceiver.toLowerCase()]"
          />
        </div>
        <div class="md:w-[24%] min-w-0 leading-[22px]">
          <h4
            class="text-skin-link truncate"
            v-text="`${_c(membership.amount)} STRK`"
          />
          <div
            class="text-[17px] text-skin-text truncate"
            v-text="_p(share(membership.amount))"
          />
        </div>
        <div v-if="!chosenVoter" class="flex-1 min-w-0 flex items-center gap-2">
          <span class="md:hidden text-skin-text text-sm shrink-0">
            Votes with
          </span>
          <StakedDelegationAddress
            :address="membership.votesWith"
            :label="
              isSameAddress(membership.votesWith, member)
                ? isOwn
                  ? 'You'
                  : 'This address'
                : undefined
            "
          >
            <template #badge>
              <StakedDelegationReasonPill
                :reason="membership.reason"
                :is-own="isOwn"
              />
            </template>
          </StakedDelegationAddress>
        </div>
      </div>
    </template>
  </div>
</template>
