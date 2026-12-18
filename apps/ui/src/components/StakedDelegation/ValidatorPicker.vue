<script setup lang="ts">
import {
  formatStrk,
  getValidators,
  isValidStarknetAddress,
  matchesValidator,
  shareOf,
  totalStake,
  votingPowerOrStake
} from '@/helpers/stakedVoteDelegation';
import { _p, shortenAddress } from '@/helpers/utils';
import {
  useValidatorConfigsQuery,
  useValidatorNamesQuery
} from '@/queries/stakedVoteDelegation';

const props = defineProps<{ searchValue: string }>();

defineEmits<{ (e: 'pick', staker: string): void }>();

const validators = getValidators();
const allStake = validators.reduce((sum, v) => sum + totalStake(v), 0n);
const { data: configs, isPending, isError } = useValidatorConfigsQuery();
const { data: names } = useValidatorNamesQuery();
const { request: requestProfile, getProfile } = useSnapshotProfiles();
validators.forEach(v => requestProfile(v.staker));

// Same order and search as the validators tab
const list = computed(() =>
  validators
    .map(validator => {
      const otherNames = [
        getProfile(validator.staker)?.name,
        names.value?.[validator.staker]
      ];
      const config = configs.value?.[validator.staker];
      return {
        validator,
        name: validator.name || otherNames.find(Boolean),
        isMatch: matchesValidator(validator, props.searchValue, otherNames),
        votingPower: votingPowerOrStake(validator, config),
        hasVotingPower: !!config
      };
    })
    .filter(item => item.isMatch)
    .sort((a, b) => Number(b.votingPower - a.votingPower))
);

/** A pasted full address that is not a validator, offered as is. */
const address = computed(() => {
  const value = props.searchValue.trim();
  return !list.value.length &&
    /^0x[0-9a-fA-F]{60,64}$/.test(value) &&
    isValidStarknetAddress(value)
    ? value
    : '';
});
</script>

<template>
  <div>
    <!-- Wait for the settings, so rows don't reorder when they arrive -->
    <UiLoading v-if="isPending" class="block px-4 py-3" />
    <template v-else>
      <UiStateWarning v-if="isError" class="px-4 py-3">
        Could not load validator settings, so voting power is missing.
      </UiStateWarning>
      <button
        v-if="address"
        type="button"
        class="w-full px-3 py-2.5 flex items-center gap-3 text-left"
        @click="$emit('pick', address)"
      >
        <UiStamp :id="address" :size="32" class="shrink-0" />
        <div class="flex-1 min-w-0 leading-5">
          <div
            class="text-skin-link truncate"
            v-text="shortenAddress(address)"
          />
          <div class="text-[17px] truncate">Not a validator</div>
        </div>
      </button>
      <div v-else-if="!list.length" class="text-center py-3">No results</div>
      <button
        v-for="item in list"
        :key="item.validator.staker"
        type="button"
        class="w-full px-3 py-2.5 border-b last:border-0 flex items-center gap-3 text-left"
        @click="$emit('pick', item.validator.staker)"
      >
        <UiStamp :id="item.validator.staker" :size="32" class="shrink-0" />
        <div class="flex-1 min-w-0 leading-5">
          <div
            class="text-skin-link truncate"
            v-text="item.name || shortenAddress(item.validator.staker)"
          />
          <!-- Plain text: a copy button here would catch taps meant for the row -->
          <div
            class="text-[17px] truncate"
            v-text="shortenAddress(item.validator.staker)"
          />
        </div>
        <!-- As in the validators table's voting power column -->
        <div v-if="item.hasVotingPower" class="shrink-0 text-right leading-5">
          <div
            class="text-skin-link"
            v-text="`${formatStrk(item.votingPower)} STRK`"
          />
          <div
            class="text-[17px]"
            v-text="_p(shareOf(item.votingPower, allStake))"
          />
        </div>
      </button>
    </template>
  </div>
</template>
