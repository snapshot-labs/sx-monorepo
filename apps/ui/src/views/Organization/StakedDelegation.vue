<script setup lang="ts">
import {
  getStakedDelegationConfig,
  SNIP_URL
} from '@/helpers/stakedVoteDelegation';
import {
  useIsStakerQuery,
  usePoolsQuery
} from '@/queries/stakedVoteDelegation';

type Tab = 'vote' | 'settings' | 'validators';

const route = useRoute();
const router = useRouter();
useTitle('Delegation');
const { web3 } = useWeb3();
const { isStarknetWallet } = useStakedDelegationActions();

const config = getStakedDelegationConfig();

const account = computed(() =>
  isStarknetWallet.value ? web3.value.account : ''
);
const { data: isStaker } = useIsStakerQuery(account);
const {
  data: pools,
  isPending: isPoolsPending,
  isError: isPoolsError
} = usePoolsQuery();

const tabs = computed<{ id: Tab; label: string; count?: number }[]>(() => [
  { id: 'vote', label: 'Your vote' },
  ...(isStaker.value
    ? [{ id: 'settings' as const, label: 'Validator settings' }]
    : []),
  {
    id: 'validators',
    label: 'Validators',
    count: pools.value?.validators.length
  }
]);

// 'org' or 'space', depending on the organization route
const prefix = String(route.name).split('-')[0];
const isValidatorPage = computed(
  () => route.name === `${prefix}-delegation-validator`
);

const activeTab = computed(
  () => tabs.value.find(t => t.id === route.params.tab)?.id ?? 'vote'
);
</script>

<template>
  <div>
    <div v-if="!isValidatorPage" class="p-4 flex flex-col gap-2.5">
      <div class="flex items-center justify-between gap-3">
        <h2 class="text-skin-heading text-[28px]">Delegation</h2>
        <UiButton
          :to="`${config.explorerUrl}/staking`"
          primary
          class="shrink-0"
        >
          Stake
          <IH-arrow-sm-right class="-rotate-45 shrink-0" />
        </UiButton>
      </div>
      <!-- Same text style as the space and profile descriptions -->
      <div
        class="max-w-[540px] text-skin-link text-md leading-[26px] mb-2 break-words"
      >
        The validator you stake with votes with your staked STRK by default. You
        can keep your own vote or give it to any address, at any time.
      </div>
      <div class="flex flex-wrap gap-x-3 gap-y-1 text-[16px]">
        <AppLink :to="SNIP_URL" class="flex items-center gap-1 text-skin-link">
          Read the proposal
          <IH-arrow-sm-right class="-rotate-45" />
        </AppLink>
        <AppLink
          v-if="config.registry"
          :to="`${config.explorerUrl}/contract/${config.registry}`"
          class="flex items-center gap-1 text-skin-link"
        >
          Registry contract
          <IH-arrow-sm-right class="-rotate-45" />
        </AppLink>
      </div>
    </div>

    <UiScrollerHorizontal
      v-if="!isValidatorPage"
      class="z-40 sticky top-header-height-with-offset lg:top-header-height"
      with-buttons
      gradient="xxl"
    >
      <div class="flex px-4 space-x-3 bg-skin-bg border-b min-w-max">
        <AppLink
          v-for="tab in tabs"
          :key="tab.id"
          :to="{
            name: `${prefix}-delegation`,
            params: { tab: tab.id === 'vote' ? '' : tab.id }
          }"
        >
          <UiLabel
            :is-active="activeTab === tab.id"
            :text="tab.label"
            :count="tab.count"
          />
        </AppLink>
      </div>
    </UiScrollerHorizontal>

    <UiStateWarning v-if="!config.registry" class="px-4 py-3">
      The delegation registry is not deployed on {{ config.name }} yet.
    </UiStateWarning>
    <UiLoading v-else-if="isPoolsPending" class="px-4 py-3 block" />
    <UiStateWarning v-else-if="isPoolsError" class="px-4 py-3">
      Could not load the validator list. Please try again.
    </UiStateWarning>
    <template v-else>
      <StakedDelegationLookup
        v-if="isValidatorPage"
        :raw-address="String(route.params.address)"
      />
      <StakedDelegationYourVote
        v-else-if="activeTab === 'vote'"
        :account="account"
      />
      <StakedDelegationValidatorSettings
        v-else-if="activeTab === 'settings' && account"
        :staker="account"
      />
      <StakedDelegationValidators
        v-else-if="activeTab === 'validators'"
        :account="account"
        @select="
          staker =>
            router.push({
              name: `${prefix}-delegation-validator`,
              params: { address: staker }
            })
        "
      />
    </template>
  </div>
</template>
