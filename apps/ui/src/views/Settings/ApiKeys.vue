<script setup lang="ts">
import {
  buildUsage,
  filterUsage,
  getMonthRequests,
  USAGE_SERIES
} from '@/helpers/keycard';
import { ApiKey } from '@/helpers/keycard/types';
import { _n, _t, compareAddresses } from '@/helpers/utils';

type SortType = 'name' | 'requests' | 'created';

const SORT_COLUMNS = [
  { type: 'requests', label: 'This month' },
  { type: 'created', label: 'Created' }
] as const;

const PERIOD_ITEMS = [
  { key: 'day', label: 'Day' },
  { key: 'month', label: 'Month' }
] as const;

const TYPE_ITEMS = [
  { key: 'all', label: 'All' },
  ...USAGE_SERIES.map(({ app, label }) => ({ key: app, label }))
];

useTitle('API keys');

const { web3, web3Account } = useWeb3();
const {
  isLoading,
  isError,
  reload,
  isAuthenticated,
  isAuthenticating,
  authenticate,
  keys,
  dailyUsage,
  monthlyUsage
} = useApiKeys();

const isKeyModalOpen = ref(false);
const isDeleteModalOpen = ref(false);
const selectedKey = ref<ApiKey | null>(null);
const usagePeriod = ref<'day' | 'month'>('day');
const usageKey = ref('all');
const usageType = ref('all');
const usageView = ref<'chart' | 'table'>('chart');
const sortBy = ref<`${SortType}-${'asc' | 'desc'}`>('requests-desc');

const isStarknetAccount = computed(
  () => !!web3Account.value && web3Account.value.length !== 42
);
const usageKeyItems = computed(() => [
  { key: 'all', label: 'All keys' },
  // Only admins see the keys of other owners
  ...(keys.value.some(key => !isOwnKey(key))
    ? [
        { key: 'own', label: 'Your keys' },
        { key: 'other', label: 'Other keys' }
      ]
    : []),
  ...keys.value
    .map(key => ({ key: key.key, label: key.name }))
    .sort((a, b) => a.label.localeCompare(b.label))
]);
const filteredKeys = computed(() =>
  keys.value.filter(key =>
    ['all', key.key, isOwnKey(key) ? 'own' : 'other'].includes(usageKey.value)
  )
);
// All keys also keeps the usage of deleted keys
const usageKeySet = computed(() =>
  usageKey.value === 'all'
    ? undefined
    : new Set(filteredKeys.value.map(key => key.key))
);
const usageSeries = computed(() => {
  const isDaily = usagePeriod.value === 'day';
  const rows = filterUsage(
    isDaily ? dailyUsage.value : monthlyUsage.value,
    usageType.value,
    usageKeySet.value
  );
  return buildUsage(rows, isDaily ? 30 : 12, usagePeriod.value);
});
const sortedKeys = computed(() => {
  const [type, direction] = sortBy.value.split('-') as [SortType, string];
  const requests = getMonthRequests(
    filterUsage(monthlyUsage.value, usageType.value, usageKeySet.value)
  );
  // With a type picked, only the keys that used it this month
  return filteredKeys.value
    .map(key => ({
      ...key,
      requests: requests[key.key] ?? 0,
      isOwn: isOwnKey(key)
    }))
    .filter(key => usageType.value === 'all' || key.requests > 0)
    .sort((a, b) => {
      const sign = direction === 'asc' ? 1 : -1;
      if (type !== 'name') return sign * (a[type] - b[type]);
      // Own keys first, then external ones, each sorted by name
      if (a.isOwn !== b.isOwn) return a.isOwn ? -1 : 1;
      return sign * a.name.localeCompare(b.name);
    });
});
const usageRangeLabel = computed(() =>
  usagePeriod.value === 'day' ? 'Last 30 days' : 'Last 12 months'
);

watch(usageKeyItems, () => {
  if (!usageKeyItems.value.some(item => item.key === usageKey.value)) {
    usageKey.value = 'all';
  }
});

function isOwnKey(key: ApiKey) {
  return !key.owner || compareAddresses(key.owner, web3Account.value);
}

function handleSortChange(type: SortType) {
  if (sortBy.value.startsWith(type)) {
    sortBy.value = sortBy.value.endsWith('desc')
      ? `${type}-asc`
      : `${type}-desc`;
  } else {
    sortBy.value = type === 'name' ? 'name-asc' : `${type}-desc`;
  }
}

function openKeyModal(key: ApiKey | null = null) {
  selectedKey.value = key;
  isKeyModalOpen.value = true;
}

function openDeleteModal(key: ApiKey) {
  selectedKey.value = key;
  isDeleteModalOpen.value = true;
}
</script>

<template>
  <div v-bind="$attrs" :class="{ '!h-auto': isAuthenticated }">
    <UiLoading v-if="web3.authLoading" class="px-4 py-4 block" />

    <UiStateWarning v-else-if="isStarknetAccount" class="px-4 py-3">
      API keys are not available for Starknet accounts yet.
    </UiStateWarning>

    <div
      v-else-if="!isAuthenticated"
      class="flex items-center justify-center h-full p-4"
    >
      <div class="border rounded-lg w-full max-w-[440px] text-center">
        <div class="bg-skin-border h-[100px] rounded-t-lg" />
        <UiStamp
          :id="web3Account"
          :size="80"
          class="-mt-[40px] border-4 border-skin-bg"
        />
        <div class="px-4 pb-4 pt-2 space-y-2">
          <div class="text-[20px] text-skin-link">Verify your account</div>
          <div>Sign a message with your wallet to continue.</div>
        </div>
        <div class="border-t p-4">
          <UiButton
            primary
            class="w-full"
            :loading="isAuthenticating"
            @click="authenticate"
          >
            Authenticate
          </UiButton>
        </div>
      </div>
    </div>

    <template v-else>
      <div class="flex items-start justify-between gap-3 px-4 pt-4">
        <div class="max-w-[592px]">
          <h3>API keys</h3>
          <span class="inline-block">
            Access the Snapshot APIs with your own API keys.
          </span>
        </div>
        <UiButton primary class="shrink-0" @click="openKeyModal()">
          New key
        </UiButton>
      </div>

      <div v-if="!isError" class="mt-4">
        <div class="flex items-center justify-between gap-2 mb-3 px-4">
          <UiEyebrow class="font-medium">Usage</UiEyebrow>
          <div class="flex flex-wrap items-center justify-end gap-2 gap-y-4">
            <div
              class="relative top-1 flex items-center rounded-full border p-1"
            >
              <button
                type="button"
                class="flex items-center justify-center rounded-full size-[32px] transition-colors"
                :class="
                  usageView === 'chart'
                    ? 'bg-skin-border text-skin-link'
                    : 'text-skin-text hover:text-skin-link'
                "
                aria-label="Chart view"
                @click="usageView = 'chart'"
              >
                <IH-chart-square-bar class="size-[18px]" />
              </button>
              <button
                type="button"
                class="flex items-center justify-center rounded-full size-[32px] transition-colors"
                :class="
                  usageView === 'table'
                    ? 'bg-skin-border text-skin-link'
                    : 'text-skin-text hover:text-skin-link'
                "
                aria-label="Table view"
                @click="usageView = 'table'"
              >
                <IH-table class="size-[18px]" />
              </button>
            </div>
            <UiSelectDropdown
              v-if="keys.length > 1"
              v-model="usageKey"
              title="API key"
              placement="end"
              :items="usageKeyItems"
            />
            <UiSelectDropdown
              v-model="usageType"
              title="Type"
              placement="end"
              :items="TYPE_ITEMS"
            />
            <UiSelectDropdown
              v-model="usagePeriod"
              title="Period"
              placement="end"
              :items="PERIOD_ITEMS"
            />
          </div>
        </div>
        <UiLoading v-if="isLoading" class="px-4 py-3 block" />
        <div
          v-else-if="usageView === 'chart'"
          class="border rounded-xl p-4 mx-4"
        >
          <ApiUsageChart :series="usageSeries" :range-label="usageRangeLabel" />
        </div>
        <ApiUsageTable v-else :series="usageSeries" />
      </div>

      <UiSectionHeader class="mt-4" label="API keys" sticky />
      <UiColumnHeader class="space-x-3">
        <UiColumnHeaderItemSortable
          class="flex-1 min-w-0"
          :is-ordered="sortBy.startsWith('name')"
          :order-direction="sortBy.endsWith('asc') ? 'asc' : 'desc'"
          @sort-change="handleSortChange('name')"
        >
          Name
        </UiColumnHeaderItemSortable>
        <div class="flex-1 min-w-0">Key</div>
        <UiColumnHeaderItemSortable
          v-for="column in SORT_COLUMNS"
          :key="column.type"
          class="hidden sm:flex w-[150px]"
          :is-ordered="sortBy.startsWith(column.type)"
          :order-direction="sortBy.endsWith('asc') ? 'asc' : 'desc'"
          @sort-change="handleSortChange(column.type)"
        >
          {{ column.label }}
        </UiColumnHeaderItemSortable>
        <div class="min-w-3.5" />
      </UiColumnHeader>

      <UiLoading v-if="isLoading" class="px-4 py-3 block" />
      <div
        v-else-if="isError"
        class="px-4 py-3 max-w-[592px] flex flex-col gap-3 items-start"
      >
        <UiAlert type="error">Failed to load your API keys.</UiAlert>
        <UiButton @click="reload"><IH-refresh />Retry</UiButton>
      </div>
      <UiStateWarning v-else-if="keys.length === 0" class="px-4 py-3">
        You don't have any API keys yet.
      </UiStateWarning>
      <UiStateWarning v-else-if="sortedKeys.length === 0" class="px-4 py-3">
        No keys match these filters.
      </UiStateWarning>
      <div v-else class="px-4">
        <div
          v-for="key in sortedKeys"
          :key="key.key"
          class="border-b flex space-x-3 py-3 items-center"
        >
          <div class="flex-1 min-w-0 flex items-center gap-2">
            <AppLink
              v-if="!key.isOwn"
              :to="{ name: 'user', params: { user: key.owner } }"
              class="shrink-0 flex"
            >
              <UiStamp :id="key.owner" :size="24" loading="lazy" />
            </AppLink>
            <div
              class="text-skin-link font-semibold truncate"
              v-text="key.name"
            />
          </div>
          <div class="flex flex-1 min-w-0">
            <ApiKeyField v-if="key.isOwn" :value="key.key" masked inline />
          </div>
          <div
            class="hidden sm:flex w-[150px] shrink-0 items-center"
            v-text="`${_n(key.requests)} req`"
          />
          <div class="hidden sm:flex w-[150px] shrink-0 items-center">
            {{ _t(key.created, 'MMM D, YYYY') }}
          </div>
          <div v-if="!key.isOwn" class="min-w-3.5" />
          <UiDropdown v-else>
            <template #button>
              <div class="flex items-center h-full">
                <button
                  type="button"
                  class="text-skin-link"
                  :aria-label="`Actions for ${key.name}`"
                >
                  <IH-dots-horizontal />
                </button>
              </div>
            </template>
            <template #items>
              <UiDropdownItem @click="openKeyModal(key)">
                <IS-pencil :width="16" />
                Rename key
              </UiDropdownItem>
              <UiDropdownItem danger @click="openDeleteModal(key)">
                <IH-trash :width="16" />
                Delete key
              </UiDropdownItem>
            </template>
          </UiDropdown>
        </div>
      </div>
      <teleport to="#modal">
        <ModalApiKey
          :open="isKeyModalOpen"
          :api-key="selectedKey"
          @close="isKeyModalOpen = false"
        />
        <ModalDeleteApiKey
          :open="isDeleteModalOpen"
          :api-key="selectedKey"
          @close="isDeleteModalOpen = false"
        />
      </teleport>
    </template>
  </div>
</template>
