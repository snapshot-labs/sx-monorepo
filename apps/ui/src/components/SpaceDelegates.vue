<script setup lang="ts">
import networks from '@snapshot-labs/snapshot.js/src/networks.json';
import { useQueryClient } from '@tanstack/vue-query';
import removeMarkdown from 'remove-markdown';
import { isValidDelegation } from '@/helpers/delegation';
import { getGenericExplorerUrl } from '@/helpers/generic';
import { _n, _p, _vp, compareAddresses, shorten } from '@/helpers/utils';
import { useDelegateesQuery } from '@/queries/delegatees';
import { useDelegatesQuery } from '@/queries/delegates';
import { Space, SpaceMetadataDelegation } from '@/types';

type SortType = 'delegatedVotes' | 'tokenHoldersRepresentedAmount';

const props = defineProps<{
  space: Space;
  delegation: SpaceMetadataDelegation;
}>();

const delegateModalOpen = ref(false);
const delegateModalState = ref<{
  delegatees: { id: string }[];
}>({
  delegatees: []
});
const isUndelegating = ref(false);
const undelegateChainId = ref(props.delegation.chainId);
const undelegateFn = ref(undelegate);
const sortBy = ref(
  'delegatedVotes-desc' as
    | 'delegatedVotes-desc'
    | 'delegatedVotes-asc'
    | 'tokenHoldersRepresentedAmount-desc'
    | 'tokenHoldersRepresentedAmount-asc'
);
const { setTitle } = useTitle();
const { web3 } = useWeb3();
const actions = useActions();
const queryClient = useQueryClient();
const { modalAccountOpen } = useModal();

const spaceKey = computed(() => `${props.space.network}:${props.space.id}`);

const {
  data,
  error,
  fetchNextPage,
  hasNextPage,
  isPending,
  isFetchingNextPage,
  isError
} = useDelegatesQuery(
  toRef(props, 'delegation'),
  toRef(props, 'space'),
  sortBy
);

const { data: delegatees, isPending: isPendingDelegatees } = useDelegateesQuery(
  toRef(() => web3.value.account),
  toRef(props, 'space'),
  toRef(props, 'delegation')
);

const isUpdatableDelegation = computed(() => {
  return props.delegation.apiType === 'split-delegation';
});

function getIsSortingDisabled(type: SortType) {
  return (
    props.delegation.apiType === 'split-delegation' &&
    sortBy.value.includes(type)
  );
}

function getExplorerUrl(address: string, type: 'address' | 'token') {
  if (props.delegation.chainId) {
    return getGenericExplorerUrl(props.delegation.chainId, address, type);
  } else {
    return null;
  }
}

function getHasDelegatedTo(delegatee: string): boolean {
  return (
    delegatees.value?.some(d => compareAddresses(d.id, delegatee)) || false
  );
}

function handleSortChange(type: SortType) {
  if (sortBy.value.startsWith(type)) {
    sortBy.value = sortBy.value.endsWith('desc')
      ? `${type}-asc`
      : `${type}-desc`;
  } else {
    sortBy.value = `${type}-desc`;
  }
}

function handleDelegateToggle(newDelegatee?: string) {
  if (!web3.value.account) {
    modalAccountOpen.value = true;
    return;
  }

  if (newDelegatee && getHasDelegatedTo(newDelegatee)) {
    handleUndelegateClick(
      delegatees.value?.find(d => compareAddresses(d.id, newDelegatee))?.chainId
    );
    return;
  }

  delegateModalState.value.delegatees[0] = { id: newDelegatee || '' };
  delegateModalOpen.value = true;
}

function handleUpdateDelegatesClick(newDelegatee?: string) {
  if (!web3.value.account) {
    modalAccountOpen.value = true;
    return;
  }

  delegateModalState.value.delegatees[0] = { id: newDelegatee || '' };
  delegateModalOpen.value = true;
}

async function undelegate() {
  if (!isValidDelegation(props.delegation) || !undelegateChainId.value) {
    return null;
  }

  return actions.delegate(
    props.space,
    props.delegation.apiType,
    [],
    props.delegation.contractAddress,
    undelegateChainId.value
  );
}

function handleUndelegateConfirmed() {
  queryClient.invalidateQueries({
    queryKey: ['delegates', props.delegation.contractAddress]
  });

  queryClient.invalidateQueries({
    queryKey: ['delegatees', props.delegation, web3.value.account]
  });

  isUndelegating.value = false;
}

function handleUndelegateClick(chainId?: string) {
  undelegateChainId.value = chainId ?? props.delegation.chainId;
  isUndelegating.value = true;
}

function networkName(chainId: string) {
  return networks[chainId]?.name || `Chain ${chainId}`;
}

watchEffect(() => setTitle(`Delegates - ${props.space.name}`));
</script>

<template>
  <UiStateWarning v-if="!isValidDelegation(delegation)" class="px-4 py-3">
    Invalid delegation settings.
  </UiStateWarning>
  <template v-else>
    <div v-if="delegation.contractAddress" class="p-4 space-x-2 flex">
      <UiButton
        v-if="web3.account"
        :to="{
          name: 'space-user-statement',
          params: {
            space: spaceKey,
            user: web3.account
          }
        }"
      >
        Edit my statement
      </UiButton>
      <div class="flex-auto" />
      <UiTooltip
        :title="isUpdatableDelegation ? 'Update delegates' : 'Delegate'"
      >
        <UiButton
          :aria-label="isUpdatableDelegation ? 'Update delegates' : 'Delegate'"
          uniform
          @click="
            isUpdatableDelegation
              ? handleUpdateDelegatesClick()
              : handleDelegateToggle()
          "
        >
          <IH-user-add />
        </UiButton>
      </UiTooltip>
    </div>

    <div v-if="web3.account" class="mb-3">
      <UiSectionHeader label="Delegating to" />
      <UiLoading v-if="isPendingDelegatees" class="px-4 py-3 block" />
      <div v-else-if="delegatees?.length" class="w-full truncate px-4">
        <div
          v-for="delegatee in delegatees"
          :key="`${delegatee.id}:${delegatee.chainId}`"
          class="flex w-full space-x-3 truncate border-b py-3"
        >
          <AppLink
            :to="{
              name: 'space-user-statement',
              params: {
                space: spaceKey,
                user: delegatee.id
              }
            }"
            class="w-full flex justify-between items-center group"
          >
            <UiStamp :id="delegatee.id" type="avatar" :size="32" class="mr-3" />
            <div class="flex-1 leading-[22px]">
              <h4
                class="text-skin-link"
                v-text="delegatee.name || shorten(delegatee.id)"
              />
              <UiAddress
                :address="delegatee.id"
                class="text-skin-text text-[17px]"
              />
              <div
                v-if="delegatee.chainId"
                class="text-[15px] text-skin-text"
                v-text="networkName(delegatee.chainId)"
              />
            </div>
            <div
              class="w-[150px] flex flex-col sm:shrink-0 text-right justify-center leading-[22px] truncate"
            >
              <h4 class="text-skin-link truncate">
                {{ _vp(delegatee.balance) }}
                {{ space.voting_power_symbol }}
              </h4>
              <div
                class="text-[17px] text-skin-text"
                v-text="_p(delegatee.delegatedVotePercentage)"
              />
            </div>
          </AppLink>
          <div class="flex items-center justify-center">
            <UiDropdown>
              <template #button>
                <button
                  class="text-skin-link"
                  :aria-label="`Actions for ${delegatee.name || shorten(delegatee.id)}`"
                >
                  <IH-dots-horizontal />
                </button>
              </template>
              <template #items>
                <UiDropdownItem
                  :danger="!isUpdatableDelegation"
                  @click="
                    isUpdatableDelegation
                      ? handleUpdateDelegatesClick()
                      : handleUndelegateClick(delegatee.chainId)
                  "
                >
                  <template v-if="isUpdatableDelegation">
                    <IH-pencil />
                    Edit delegation
                  </template>
                  <template v-else>
                    <IH-user-remove />
                    Undelegate
                  </template>
                </UiDropdownItem>
              </template>
            </UiDropdown>
          </div>
        </div>
      </div>
      <UiStateWarning v-else class="border-b py-3 mx-4">
        You are not delegating your voting power yet.
        <template v-if="isUpdatableDelegation">
          If you just delegated, it may take up to 5 minutes to show up.
        </template>
      </UiStateWarning>
    </div>

    <UiSectionHeader label="Delegates" sticky />
    <UiStateWarning v-if="!delegation.apiUrl" class="px-4 py-3">
      Delegation dashboard is not configured.
    </UiStateWarning>
    <div v-else class="text-left table-fixed w-full">
      <UiColumnHeader class="space-x-3">
        <div
          class="w-[120px] xs:w-[190px] grow sm:grow-0 sm:shrink-0 flex items-center truncate"
        >
          <span class="truncate">Delegatee</span>
        </div>
        <div class="hidden sm:flex grow items-center truncate">
          <span class="truncate">Statement</span>
        </div>
        <button
          type="button"
          class="hidden md:flex w-[80px] shrink-0 items-center justify-end hover:text-skin-link space-x-1 truncate"
          :class="{
            'hover:text-skin-text': getIsSortingDisabled(
              'tokenHoldersRepresentedAmount'
            )
          }"
          :disabled="getIsSortingDisabled('tokenHoldersRepresentedAmount')"
          @click="handleSortChange('tokenHoldersRepresentedAmount')"
        >
          <span class="truncate">Delegators</span>
          <IH-arrow-sm-down
            v-if="sortBy === 'tokenHoldersRepresentedAmount-desc'"
            class="shrink-0"
          />
          <IH-arrow-sm-up
            v-else-if="sortBy === 'tokenHoldersRepresentedAmount-asc'"
            class="shrink-0"
          />
        </button>
        <button
          type="button"
          class="w-[120px] md:w-[150px] flex sm:shrink-0 justify-end items-center hover:text-skin-link space-x-1 truncate"
          :class="{
            'hover:text-skin-text': getIsSortingDisabled('delegatedVotes')
          }"
          :disabled="getIsSortingDisabled('delegatedVotes')"
          @click="handleSortChange('delegatedVotes')"
        >
          <span class="truncate">Voting power</span>
          <IH-arrow-sm-down
            v-if="sortBy === 'delegatedVotes-desc'"
            class="shrink-0"
          />
          <IH-arrow-sm-up
            v-else-if="sortBy === 'delegatedVotes-asc'"
            class="shrink-0"
          />
        </button>
        <div class="w-[20px]" />
      </UiColumnHeader>
      <UiLoading v-if="isPending" class="px-4 py-3 block" />
      <template v-else>
        <UiStateWarning
          v-if="data?.pages.flat().length === 0 || isError"
          class="px-4 py-3"
        >
          <template v-if="error?.message.includes('Row not found')">
            Delegates are being computed, please come back later.
          </template>
          <template v-else-if="isError"> Failed to load delegates. </template>
          <template v-else> There are no delegates. </template>
        </UiStateWarning>
        <UiContainerInfiniteScroll
          :loading-more="isFetchingNextPage"
          class="px-4"
          @end-reached="hasNextPage && fetchNextPage()"
        >
          <div
            v-for="(delegate, i) in data?.pages.flat()"
            :key="i"
            class="border-b flex space-x-3"
          >
            <AppLink
              :to="{
                name: 'space-user-statement',
                params: {
                  space: spaceKey,
                  user: delegate.user
                }
              }"
              class="flex w-full space-x-3 group"
            >
              <div
                class="flex grow sm:grow-0 sm:shrink-0 items-center w-[120px] xs:w-[190px] py-3 gap-x-3 leading-[22px] truncate"
              >
                <UiStamp :id="delegate.user" :size="32" />
                <div class="flex flex-col truncate">
                  <h4
                    class="text-skin-link truncate"
                    v-text="delegate.name || shorten(delegate.user)"
                  />
                  <UiAddress
                    :address="delegate.user"
                    class="text-[17px] text-skin-text truncate"
                  />
                </div>
              </div>
              <div
                class="hidden sm:flex items-center grow w-0 text-[17px] leading-[22px] text-skin-heading"
              >
                <div
                  v-if="delegate.statement"
                  class="line-clamp-2 max-h-[44px]"
                  v-text="
                    shorten(removeMarkdown(delegate.statement.statement), 250)
                  "
                />
              </div>
              <div
                class="hidden md:flex shrink-0 w-[80px] flex-col items-end justify-center leading-[22px] truncate"
              >
                <h4
                  class="text-skin-link"
                  v-text="_n(delegate.tokenHoldersRepresentedAmount)"
                />
                <div
                  class="text-[17px] text-skin-text"
                  v-text="_p(delegate.delegatorsPercentage)"
                />
              </div>
              <div
                class="w-[120px] md:w-[150px] flex flex-col sm:shrink-0 text-right justify-center leading-[22px] truncate"
              >
                <h4 class="text-skin-link truncate">
                  {{ _vp(Number(delegate.delegatedVotes)) }}
                  {{ space.voting_power_symbol }}
                </h4>
                <div
                  class="text-[17px] text-skin-text"
                  v-text="_p(delegate.votesPercentage)"
                />
              </div>
            </AppLink>
            <div class="flex items-center justify-center">
              <UiDropdown>
                <template #button>
                  <button
                    class="text-skin-link"
                    :aria-label="`Actions for ${delegate.name || shorten(delegate.user)}`"
                  >
                    <IH-dots-horizontal />
                  </button>
                </template>
                <template #items>
                  <UiDropdownItem
                    :danger="
                      !isUpdatableDelegation && getHasDelegatedTo(delegate.user)
                    "
                    @click="
                      isUpdatableDelegation
                        ? handleUpdateDelegatesClick(delegate.user)
                        : handleDelegateToggle(delegate.user)
                    "
                  >
                    <template v-if="getHasDelegatedTo(delegate.user)">
                      <template v-if="isUpdatableDelegation">
                        <IH-pencil />
                        Edit delegation
                      </template>
                      <template v-else>
                        <IH-user-remove />
                        Undelegate
                      </template>
                    </template>
                    <template v-else>
                      <IH-user-add />
                      Delegate
                    </template>
                  </UiDropdownItem>
                  <UiDropdownItem
                    :to="{
                      name: 'space-user-statement',
                      params: {
                        space: spaceKey,
                        user: delegate.user
                      }
                    }"
                  >
                    <IH-user-circle />
                    View profile
                  </UiDropdownItem>
                  <UiDropdownItem
                    :to="getExplorerUrl(delegate.user, 'address') || ''"
                  >
                    <IH-arrow-sm-right class="-rotate-45" />
                    View on block explorer
                  </UiDropdownItem>
                </template>
              </UiDropdown>
            </div>
          </div>
          <template #loading>
            <UiLoading class="px-4 py-3 block" />
          </template>
        </UiContainerInfiniteScroll>
      </template>
    </div>

    <teleport to="#modal">
      <ModalDelegate
        :open="delegateModalOpen"
        :space="space"
        :delegation="delegation"
        :initial-state="delegateModalState"
        @close="delegateModalOpen = false"
      />
      <ModalTransactionProgress
        v-if="undelegateChainId"
        :open="isUndelegating"
        :chain-id="undelegateChainId"
        :execute="undelegateFn"
        @confirmed="handleUndelegateConfirmed"
        @close="isUndelegating = false"
        @cancelled="isUndelegating = false"
      />
    </teleport>
  </template>
</template>
