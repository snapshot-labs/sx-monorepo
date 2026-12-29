<script setup lang="ts">
import {
  getPools,
  getValidators,
  hasVotingPower,
  matchesValidator,
  totalStake,
  ValidatorPool
} from '@/helpers/stakedVoteDelegation';
import { _n, _rt } from '@/helpers/utils';
import {
  useMembershipsQuery,
  useValidatorConfigsQuery,
  useValidatorNamesQuery,
  useVotingPowersQuery,
  useVotingRecordsQuery
} from '@/queries/stakedVoteDelegation';

const props = defineProps<{ account: string }>();
defineEmits<{ (e: 'select', staker: string): void }>();

type SortKey = 'votingPower' | 'commission' | 'uptime' | 'record' | 'yours';

const PAGE_SIZE = 20;

const COLUMNS: { key: SortKey; label: string; class: string }[] = [
  {
    key: 'votingPower',
    label: 'Voting power',
    class: 'w-[120px] sm:w-[160px]'
  },
  { key: 'commission', label: 'Commission', class: 'hidden sm:flex w-[100px]' },
  { key: 'uptime', label: 'Uptime', class: 'hidden lg:flex w-[104px]' },
  { key: 'record', label: 'Record', class: 'hidden xl:flex w-[88px]' },
  { key: 'yours', label: 'Your stake', class: 'hidden lg:flex w-[110px]' }
];

const pools = getPools();
// Uptime is the only column from the validator list, not read live
// (the list is generated minutes after its block, so its time is the block's)
const uptimeNote = pools.liveness
  ? `${pools.liveness.days} days to block ${_n(pools.block)} (${_rt(Date.parse(pools.generatedAt) / 1000)})`
  : '';
// All validators with a STRK pool, including empty pools: a validator with no
// delegators yet is still a valid choice.
const validators = getValidators();
const rankOf = new Map(validators.map((v, i) => [v.staker, i + 1]));
const allStake = validators.reduce((sum, v) => sum + totalStake(v), 0n);

const search = ref('');
const limit = ref(PAGE_SIZE);
const isYoursOnly = ref(false);
const sortKey = ref<SortKey>('votingPower');
const sortDesc = ref(true);

// The connected wallet's stake per validator (shared with the Your vote tab).
const { data: memberships } = useMembershipsQuery(() => props.account);
const yourStake = computed(
  () =>
    new Map((memberships.value ?? []).map(m => [m.validator.staker, m.amount]))
);
const hasYourValidators = computed(() => yourStake.value.size > 0);

watch(hasYourValidators, has => {
  if (!has) isYoursOnly.value = false;
});
const columns = computed(() =>
  COLUMNS.filter(c => c.key !== 'yours' || hasYourValidators.value)
);

// Validators' own Snapshot profiles (names, avatars), used for display and
// search. Loaded in a few batched requests.
const { request: requestProfile, getProfile } = useSnapshotProfiles();
validators.forEach(v => requestProfile(v.staker));
// Their Starknet ID names, so they can be searched too.
const { data: names } = useValidatorNamesQuery();

// Registry settings of every validator, so voting power and records are
// known for every row, not only the loaded ones.
const {
  data: loadedConfigs,
  isPending: isConfigsPending,
  isError: isConfigsError
} = useValidatorConfigsQuery();
// Unknown after a failed refresh too, which keeps the previous data
const configs = computed(() =>
  isConfigsError.value ? undefined : loadedConfigs.value
);

/** Address that votes for a validator (its vote receiver). */
function voterOf(validator: ValidatorPool) {
  return (
    configs.value?.[validator.staker]?.voteReceiver ?? validator.staker
  ).toLowerCase();
}

// Voting power and records of each validator's voting address, once the
// settings that name it are known.
const voters = computed(() => (configs.value ? validators.map(voterOf) : []));
const {
  data: votingPowers,
  isPending: isVotingPowersPending,
  isError: isVotingPowersError
} = useVotingPowersQuery(voters);
const { data: records, isPending: isRecordsPending } =
  useVotingRecordsQuery(voters);
// Rows wait for both, so they don't reorder when they arrive
const isListPending = computed(
  () =>
    isConfigsPending.value ||
    (hasVotingPower() && voters.value.length > 0 && isVotingPowersPending.value)
);

/** Unknown after a failed refresh too, which keeps the previous data. */
function votingPowerOf(validator: ValidatorPool) {
  if (isVotingPowersError.value) return undefined;
  return votingPowers.value?.[voterOf(validator)];
}

function recordOf(validator: ValidatorPool) {
  return configs.value && records.value?.[voterOf(validator)];
}

function sortValue(validator: ValidatorPool): number | bigint {
  switch (sortKey.value) {
    case 'commission':
      return validator.commission ?? -1;
    case 'uptime':
      return validator.liveness ?? -1;
    case 'record':
      return recordOf(validator)?.cast ?? -1;
    case 'yours':
      return yourStake.value.get(validator.staker) ?? 0n;
    default:
      return votingPowerOf(validator) ?? -1;
  }
}

const sorted = computed(() =>
  validators
    .filter(
      validator =>
        (!isYoursOnly.value || yourStake.value.has(validator.staker)) &&
        matchesValidator(validator, search.value, [
          getProfile(validator.staker)?.name,
          names.value?.[validator.staker]
        ])
    )
    .sort((a, b) => {
      const [x, y] = [sortValue(a), sortValue(b)];
      if (x === y) return 0;
      return (x > y ? 1 : -1) * (sortDesc.value ? -1 : 1);
    })
);
const visible = computed(() => sorted.value.slice(0, limit.value));

function setSort(key: SortKey) {
  if (sortKey.value === key) {
    sortDesc.value = !sortDesc.value;
  } else {
    sortKey.value = key;
    sortDesc.value = key !== 'commission';
  }
}

function loadMore() {
  if (sorted.value.length > limit.value) limit.value += PAGE_SIZE;
}

watch(
  [search, isYoursOnly, sortKey, sortDesc],
  () => (limit.value = PAGE_SIZE)
);
</script>

<template>
  <div>
    <div class="flex items-center gap-3 px-4 border-b min-h-[62px]">
      <IH-search class="shrink-0" />
      <input
        v-model="search"
        type="text"
        placeholder="Search by name or address"
        class="py-3 bg-transparent flex-auto min-w-0 text-skin-link"
      />
      <UiSwitch v-if="hasYourValidators" v-model="isYoursOnly" class="shrink-0">
        You stake with
        <!-- Same counter as the tabs -->
        <UiPill :label="_n(yourStake.size, 'compact')" class="ml-1" />
      </UiSwitch>
    </div>

    <UiColumnHeader class="gap-3">
      <div class="w-[28px] shrink-0">#</div>
      <div class="flex-1 min-w-0 truncate">Validator</div>
      <UiColumnHeaderItemSortable
        v-for="column in columns"
        :key="column.key"
        class="shrink-0 justify-end"
        :class="column.class"
        :is-ordered="sortKey === column.key"
        :order-direction="sortDesc ? 'desc' : 'asc'"
        @sort-change="setSort(column.key)"
      >
        <span class="inline-flex items-center gap-1">
          {{ column.label }}
          <UiTooltip
            v-if="column.key === 'uptime' && uptimeNote"
            :title="uptimeNote"
            @click.stop
          >
            <IH-information-circle class="shrink-0" />
          </UiTooltip>
        </span>
      </UiColumnHeaderItemSortable>
      <div class="hidden 2xl:block w-[116px] shrink-0" />
    </UiColumnHeader>

    <UiStateWarning v-if="isConfigsError" class="px-4 py-3">
      Could not load validator settings, so voting power and records are
      missing.
    </UiStateWarning>
    <UiStateWarning v-else-if="isVotingPowersError" class="px-4 py-3">
      Could not load voting power.
    </UiStateWarning>
    <UiLoading v-if="isListPending" class="block px-4 py-3" />
    <UiStateWarning v-else-if="!sorted.length" class="px-4 py-3">
      No validator matches your search.
    </UiStateWarning>
    <UiContainerInfiniteScroll v-if="!isListPending" @end-reached="loadMore">
      <StakedDelegationValidatorRow
        v-for="validator in visible"
        :key="validator.staker"
        :validator="validator"
        :rank="rankOf.get(validator.staker) ?? 0"
        :starknet-name="names?.[validator.staker]"
        :all-stake="allStake"
        :config="configs?.[validator.staker]"
        :voting-power="votingPowerOf(validator)"
        :record="recordOf(validator)"
        :is-record-loading="isRecordsPending && !isConfigsError"
        :your-stake="yourStake.get(validator.staker)"
        :show-your-stake="hasYourValidators"
        @select="$emit('select', validator.staker)"
      />
    </UiContainerInfiniteScroll>
  </div>
</template>
