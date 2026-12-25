<script setup lang="ts">
import {
  getStakedDelegationConfig,
  hasVotingPower,
  isSameAddress,
  normalizeAddress,
  shortenVoter
} from '@/helpers/stakedVoteDelegation';
import { _c, _vp } from '@/helpers/utils';
import {
  useMembershipsQuery,
  useStakedDelegateeQuery,
  useVotingPowersQuery,
  useVotingRecordsQuery
} from '@/queries/stakedVoteDelegation';

const props = defineProps<{ account: string }>();

const { web3 } = useWeb3();
const { modalAccountOpen } = useModal();
const { lastSaved } = useStakedDelegationActions();

const isChoiceOpen = ref(false);

const { data: delegatee, isPending: isDelegateePending } =
  useStakedDelegateeQuery(() => props.account);
const {
  data: memberships,
  isFetching: isFetchingMemberships,
  isError: isMembershipsError
} = useMembershipsQuery(() => props.account);

const {
  data: votingPowers,
  isPending: isVotingPowerPending,
  isError: isVotingPowerError
} = useVotingPowersQuery(() => [props.account]);

const { explorerUrl } = getStakedDelegationConfig();

const isStatusLoading = computed(
  () =>
    isDelegateePending.value ||
    (isFetchingMemberships.value && !memberships.value)
);

const { data: records } = useVotingRecordsQuery(() =>
  (memberships.value ?? []).map(m => m.config.voteReceiver)
);

const mode = computed<'default' | 'self' | 'delegate'>(() => {
  if (!delegatee.value) return 'default';
  return isSameAddress(delegatee.value, props.account) ? 'self' : 'delegate';
});

const headline = computed(() => {
  if (mode.value === 'self') return 'You vote with all of your stake';
  if (mode.value === 'delegate') {
    return `${shortenVoter(delegatee.value!)} votes with all of your stake`;
  }
  const pools = memberships.value?.length ?? 0;
  if (!pools) return 'Your validators will vote for you';
  // A validator that declined default delegations leaves you your vote.
  const declined = memberships.value!.filter(
    m => m.reason === 'declined'
  ).length;
  if (declined === pools) return 'You keep your vote';
  if (declined) {
    return `Your validators vote for you in ${pools - declined} of ${pools} pools`;
  }
  return 'Your validators vote for you';
});

const detail = computed(() => {
  const list = memberships.value ?? [];
  const pools = list.length;
  if (!pools) return 'No stake in a delegation pool yet';
  const total = list.reduce((sum, m) => sum + m.amount, 0n);
  const stake = `${_c(total)} STRK in ${pools} ${pools === 1 ? 'pool' : 'pools'}`;
  if (mode.value !== 'default') return `${stake} · your choice`;
  const n = new Set(list.map(m => m.votesWith.toLowerCase())).size;
  return `${stake} · default · votes go to ${n} ${n === 1 ? 'address' : 'addresses'}`;
});
</script>

<template>
  <div v-if="!web3.account" class="p-4 flex flex-col gap-4">
    <div
      class="border rounded-lg p-4 flex flex-col sm:flex-row sm:items-center gap-3"
    >
      <div class="flex-1">
        <h4 class="text-skin-heading">See where your staked STRK votes go</h4>
        <p class="text-skin-text text-[16px] leading-6">
          Connect the Starknet wallet you stake with to check and change your
          choice.
        </p>
      </div>
      <UiButton primary class="shrink-0" @click="modalAccountOpen = true">
        Connect wallet
      </UiButton>
    </div>
    <StakedDelegationHowItWorks />
  </div>

  <div v-else-if="!account" class="p-4">
    <UiMessage type="info">
      Staked STRK lives on Starknet. Connect a Starknet wallet (Ready, Braavos,
      Bramble or Xverse) to manage your delegation.
    </UiMessage>
  </div>

  <template v-else>
    <div class="p-4">
      <div class="border rounded-lg">
        <div class="p-4 flex flex-col sm:flex-row sm:items-center gap-3">
          <div class="flex items-center gap-3 flex-1 min-w-0">
            <UiStamp
              v-if="mode === 'delegate' && delegatee"
              :id="delegatee"
              type="avatar"
              :size="44"
              class="shrink-0"
            />
            <div
              v-else
              class="size-[44px] shrink-0 rounded-full bg-skin-link text-skin-bg flex items-center justify-center"
            >
              <IH-user v-if="mode === 'self'" class="size-[20px]" />
              <IH-user-group v-else class="size-[20px]" />
            </div>
            <div class="min-w-0">
              <UiEyebrow class="text-skin-text">Your vote</UiEyebrow>
              <UiLoading v-if="isStatusLoading" class="block mt-1" />
              <template v-else>
                <h3 class="text-skin-heading leading-6" v-text="headline" />
                <div
                  class="text-skin-text text-[16px] leading-[22px]"
                  v-text="detail"
                />
                <div
                  v-if="hasVotingPower()"
                  class="text-skin-text text-[16px] leading-[22px] flex items-center gap-1"
                >
                  Voting power
                  <UiLoading v-if="isVotingPowerPending" :size="14" />
                  <span v-else-if="isVotingPowerError"
                    >could not be loaded</span
                  >
                  <span
                    v-else
                    class="text-skin-heading"
                    v-text="
                      `${_vp(votingPowers![normalizeAddress(account)])} STRK`
                    "
                  />
                </div>
              </template>
            </div>
          </div>
          <UiButton
            primary
            class="shrink-0 sm:min-w-[120px]"
            :disabled="isStatusLoading"
            @click="isChoiceOpen = true"
          >
            Change
          </UiButton>
        </div>
        <div class="border-t px-4 py-2.5 flex flex-col gap-1.5">
          <div
            v-if="lastSaved"
            class="flex items-center gap-1.5 text-skin-success text-[15px]"
          >
            <IH-check-circle class="shrink-0" />
            Saved onchain.
            <AppLink
              :to="`${explorerUrl}/tx/${lastSaved.txHash}`"
              class="text-skin-link flex items-center gap-0.5"
            >
              View transaction
              <IH-arrow-sm-right class="-rotate-45" />
            </AppLink>
          </div>
          <StakedDelegationLiveVotes />
        </div>
      </div>
    </div>

    <StakedDelegationChoiceModal
      :open="isChoiceOpen"
      :account="account"
      :delegatee="delegatee"
      :memberships="memberships"
      @close="isChoiceOpen = false"
    />

    <UiSectionHeader label="Where your votes go" />
    <StakedDelegationMemberships
      :memberships="memberships"
      :member="account"
      is-own
      :records="records"
      :is-loading="isFetchingMemberships && !memberships"
      :is-error="isMembershipsError"
    >
      <template #empty>
        No STRK in a delegation pool on this network. Your choice applies once
        you stake.
      </template>
    </StakedDelegationMemberships>

    <UiSectionHeader label="How it works" class="mt-4" />
    <StakedDelegationHowItWorks class="p-4" />
  </template>
</template>
