<script setup lang="ts">
import { isValidDelegation } from '@/helpers/delegation';
import { toDefaultRouteName } from '@/helpers/organizations';
import {
  _vp,
  autoLinkText,
  formatAddress,
  getCacheHash,
  getSocialNetworksLink,
  shortenAddress
} from '@/helpers/utils';
import { addressValidator as isValidAddress } from '@/helpers/validation';
import { getNetwork } from '@/networks';
import { VotingPower, VotingPowerStatus } from '@/networks/types';
import { Space, UserActivity } from '@/types';

const props = defineProps<{ space: Space }>();

const route = useRoute();

// The selected tab: org pages and custom routes name these routes
// org-… or space-offchain-…
const activeTab = computed(() =>
  toDefaultRouteName(String(route.name), 'user')
);
const usersStore = useUsersStore();
const { isWhiteLabel } = useWhiteLabel();
const { organization } = useOrganization();
const { modalAccountOpen } = useModal();
const { web3Account } = useWeb3();

const userActivity = ref<UserActivity>({
  vote_count: 0,
  proposal_count: 0
} as UserActivity);
const loaded = ref(false);
const votingPowers = ref([] as VotingPower[]);
const votingPowerStatus = ref<VotingPowerStatus>('loading');
const delegateModalOpen = ref(false);
const delegateModalState = ref<{
  delegatees: { id: string }[];
}>({ delegatees: [] });

// const delegatesCount = ref(0);

const network = computed(() => getNetwork(props.space.network));

const userId = computed(() => formatAddress(route.params.user as string));
const rawUserId = computed(() => route.params.user as string);

const user = computed(() => usersStore.getUser(userId.value));

const socials = computed(() => getSocialNetworksLink(user.value));

const cb = computed(() => getCacheHash(user.value?.avatar));

const formattedVotingPower = computed(() => {
  const votingPower = _vp(
    votingPowers.value.reduce(
      (acc, b) => acc + Number(b.value) / 10 ** b.cumulativeDecimals,
      0
    )
  );

  if (props.space.voting_power_symbol) {
    return `${votingPower} ${props.space.voting_power_symbol}`;
  }

  return votingPower;
});

const navigation = computed(() => [
  { label: 'Statement', route: 'space-user-statement' },
  {
    label: 'Proposals',
    route: 'space-user-proposals',
    count: userActivity.value?.proposal_count
  },
  {
    label: 'Votes',
    route: 'space-user-votes',
    count: userActivity.value?.vote_count
  }
  // { label: 'Delegators', route: 'space-user-delegators', count: delegatesCount.value },
]);

const hasValidDelegation = computed(() =>
  props.space.delegations.some(delegation => isValidDelegation(delegation))
);

async function loadUserActivity() {
  const spaceNetwork = getNetwork(props.space.network);

  const users = await spaceNetwork.api.loadLeaderboard(
    props.space.id,
    {
      limit: 1,
      skip: 0
    },
    'vote_count-desc',
    userId.value
  );

  userActivity.value = users[0] || {
    id: userId.value,
    spaceId: props.space.id,
    vote_count: 0,
    proposal_count: 0
  };
}

// async function loadDelegates() {
//   delegatesCount.value = 0;

//   const delegates = (
//     await Promise.all(
//       props.space.delegations.map(async delegation => {
//         const { getDelegates } = useDelegates(
//           delegation.apiUrl as string,
//           delegation.contractAddress as string
//         );

//         return (
//           await getDelegates({
//             orderBy: 'delegatedVotes',
//             orderDirection: 'asc',
//             skip: 0,
//             first: 1,
//             user: userId.value
//           })
//         )[0];
//       })
//     )
//   )
//     .flat()
//     .filter(delegates => delegates !== undefined);

//   delegatesCount.value = delegates
//     .map(delegate => delegate.tokenHoldersRepresentedAmount || 0)
//     .reduce((a, b) => a + b, 0);
// }

function handleDelegateClick() {
  if (!web3Account.value) {
    modalAccountOpen.value = true;
    return;
  }

  delegateModalState.value.delegatees[0] = { id: userId.value };
  delegateModalOpen.value = true;
}

async function getVotingPower() {
  votingPowerStatus.value = 'loading';
  try {
    votingPowers.value = await network.value.actions.getVotingPower(
      props.space.id,
      props.space.strategies,
      props.space.strategies_params,
      props.space.strategies_parsed_metadata,
      userId.value,
      {
        at: null,
        chainId: props.space.snapshot_chain_id
      }
    );
    votingPowerStatus.value = 'success';
  } catch (err) {
    console.warn('Failed to load voting power', err);
    votingPowers.value = [];
    votingPowerStatus.value = 'error';
  }
}

watch(
  [userId, () => props.space.id],
  async ([id]) => {
    loaded.value = false;

    if (isValidAddress(id)) {
      await usersStore.fetchUser(id);
      await loadUserActivity();
      // loadDelegates();
      getVotingPower();
    }

    loaded.value = true;
  },
  { immediate: true }
);
</script>

<template>
  <UiLoading v-if="!loaded" class="block p-4" />
  <UiStateWarning v-else-if="!user" class="px-4 py-3">
    This user does not exist
  </UiStateWarning>
  <div v-else>
    <div
      class="relative bg-skin-border h-[156px] md:h-[140px] mb-[-86px] md:mb-[-70px] top-[-1px]"
    >
      <div class="size-full overflow-hidden">
        <UserCover :user="user" class="!rounded-none w-full min-h-full" />
      </div>
      <div
        class="relative bg-skin-bg h-[16px] -top-3 rounded-t-[16px] md:hidden"
      />
      <div class="absolute right-4 top-4 space-x-2 flex">
        <UiButton v-if="hasValidDelegation" @click="handleDelegateClick()">
          Delegate
        </UiButton>
        <UiTooltip v-if="!isWhiteLabel && !organization" title="View profile">
          <UiButton
            aria-label="View profile"
            :to="{ name: 'user', params: { user: user.id } }"
            uniform
          >
            <IH-user-circle />
          </UiButton>
        </UiTooltip>
        <DropdownShare :shareable="{ user, space }" type="space-user" uniform />
      </div>
    </div>
    <div class="px-4">
      <div class="mb-5 relative">
        <UiStamp
          :id="user.id"
          :size="90"
          :cb="cb"
          class="relative mb-2 border-4 border-skin-bg !bg-skin-border !rounded-full -left-1"
        />
        <h1 class="break-words" v-text="user.name || shortenAddress(user.id)" />
        <div
          class="mb-3 text-skin-text flex flex-col xs:flex-row flex-wrap xs:items-center gap-x-2 whitespace-nowrap"
        >
          <UiAddress :address="user.id" copy-button="always" />
          <div class="flex items-center gap-2">
            <span class="hidden xs:inline">·</span>
            <div>
              <span
                class="text-skin-link"
                v-text="userActivity.proposal_count"
              />
              proposals
            </div>
            ·
            <div>
              <span class="text-skin-link" v-text="userActivity.vote_count" />
              votes
            </div>
            <template v-if="votingPowerStatus === 'success'">
              ·
              {{ formattedVotingPower }}
            </template>
          </div>
        </div>
        <div
          v-if="user.about"
          class="max-w-[540px] text-skin-link text-md leading-[26px] mb-3 break-words"
          v-html="autoLinkText(user.about)"
        />
        <div v-if="socials.length" class="space-x-2 flex">
          <template v-for="social in socials" :key="social.key">
            <AppLink
              :to="social.href"
              class="text-skin-text hover:text-skin-link"
            >
              <component :is="social.icon" class="size-[26px]" />
            </AppLink>
          </template>
        </div>
      </div>
    </div>
    <UiScrollerHorizontal
      class="z-40 sticky top-header-height-with-offset lg:top-header-height"
      with-buttons
      gradient="xxl"
    >
      <UiTabs
        :model-value="activeTab"
        aria-label="Profile"
        class="flex px-4 space-x-3 bg-skin-bg border-b min-w-max"
      >
        <UiTab
          v-for="(item, i) in navigation"
          :key="i"
          v-slot="{ selected }"
          :value="item.route"
          :to="{ name: item.route, params: { user: rawUserId } }"
        >
          <UiLabel
            :is-active="selected"
            :text="item.label"
            :count="item.count"
          />
        </UiTab>
      </UiTabs>
    </UiScrollerHorizontal>
    <router-view :user="user" :space="space" />
    <teleport to="#modal">
      <ModalDelegate
        :open="delegateModalOpen"
        :space="space"
        :initial-state="delegateModalState"
        @close="delegateModalOpen = false"
      />
    </teleport>
  </div>
</template>
