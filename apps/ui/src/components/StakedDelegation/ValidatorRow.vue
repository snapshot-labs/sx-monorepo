<script setup lang="ts">
import {
  defaultVotingPower,
  formatStrk,
  getStakedDelegationConfig,
  getValidatorProfile,
  isSameAddress,
  shareOf,
  ValidatorConfig,
  ValidatorPool
} from '@/helpers/stakedVoteDelegation';
import { VotingRecord } from '@/helpers/stakedVoteDelegation/votingRecord';
import { _p, shortenAddress } from '@/helpers/utils';

const props = defineProps<{
  validator: ValidatorPool;
  rank: number;
  starknetName?: string;
  /** All validators' stake, in wei. */
  allStake: bigint;
  record?: VotingRecord;
  isRecordLoading?: boolean;
  config?: ValidatorConfig;
  /** Connected wallet's stake with this validator, in wei. */
  yourStake?: bigint;
  showYourStake: boolean;
}>();

defineEmits<{ (e: 'select'): void }>();

const { explorerUrl } = getStakedDelegationConfig();
const { getProfile } = useSnapshotProfiles();

/** Stake it votes with by default, once its settings are known. */
const votingPower = computed(
  () => props.config && defaultVotingPower(props.validator, props.config)
);

function uptimeColor(uptime: number) {
  if (uptime >= 0.95) return 'bg-skin-success';
  if (uptime >= 0.8) return 'bg-skin-text';
  return 'bg-skin-danger';
}

const displayName = computed(
  () =>
    props.validator.name ||
    getProfile(props.validator.staker)?.name ||
    props.starknetName ||
    shortenAddress(props.validator.staker)
);
</script>

<template>
  <div
    role="button"
    tabindex="0"
    class="mx-4 py-3 border-b flex items-center gap-3 cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-skin-link"
    @click="$emit('select')"
    @keydown.enter="$emit('select')"
  >
    <div class="w-[28px] shrink-0 text-sm" v-text="rank" />

    <div class="flex flex-1 min-w-0 items-center gap-x-3 leading-[22px]">
      <UiStamp :id="validator.staker" :size="32" class="shrink-0" />
      <div class="flex flex-col min-w-0">
        <div class="flex items-center gap-1.5 min-w-0">
          <h4 class="text-skin-link truncate" v-text="displayName" />
          <UiTooltip
            v-if="getValidatorProfile(validator.staker)?.verified"
            title="Profile verified by the Starknet Foundation"
          >
            <IS-badge-check class="size-[16px] text-skin-link shrink-0" />
          </UiTooltip>
          <UiPill
            v-if="yourStake"
            variant="primary"
            class="whitespace-nowrap"
            :class="{ 'lg:hidden': showYourStake }"
          >
            You stake
          </UiPill>
          <UiPill v-if="validator.exiting" class="whitespace-nowrap">
            Exiting
          </UiPill>
          <UiPill
            v-if="config && !config.acceptsDefaultDelegations"
            variant="secondary"
            class="whitespace-nowrap"
          >
            Declined defaults
          </UiPill>
        </div>
        <div
          v-if="config && !isSameAddress(config.voteReceiver, validator.staker)"
          class="text-[17px] text-skin-text truncate"
          v-text="`Votes via ${shortenAddress(config.voteReceiver)}`"
        />
        <UiAddress
          v-else
          :address="validator.staker"
          class="text-[17px] text-skin-text truncate"
        />
      </div>
    </div>

    <div
      class="w-[120px] sm:w-[160px] shrink-0 text-right leading-[22px] truncate"
    >
      <template v-if="votingPower !== undefined">
        <h4 class="text-skin-link truncate">
          {{ formatStrk(votingPower) }} STRK
        </h4>
        <div class="text-[17px] text-skin-text truncate">
          {{ _p(shareOf(votingPower, allStake))
          }}<span class="hidden sm:inline">
            · {{ _p(shareOf(validator.own, votingPower)) }} self</span
          >
        </div>
      </template>
      <span v-else class="text-skin-text">—</span>
    </div>

    <div
      class="hidden sm:block w-[100px] shrink-0 text-right text-skin-link"
      v-text="
        validator.commission !== null ? `${validator.commission / 100}%` : '—'
      "
    />

    <div
      class="hidden lg:flex w-[84px] shrink-0 items-center justify-end gap-1.5"
    >
      <template v-if="validator.liveness !== undefined">
        <span class="text-skin-link" v-text="_p(validator.liveness, 1)" />
        <span
          class="size-[8px] rounded-full shrink-0"
          :class="uptimeColor(validator.liveness)"
        />
      </template>
      <span v-else class="text-skin-text">—</span>
    </div>

    <div class="hidden xl:flex w-[88px] shrink-0 justify-end">
      <StakedDelegationRecordDots
        :record="record"
        :is-loading="isRecordLoading"
      />
    </div>

    <div
      v-if="showYourStake"
      class="hidden lg:block w-[110px] shrink-0 text-right truncate"
      :class="yourStake ? 'text-skin-link' : 'text-skin-text'"
      v-text="yourStake ? `${formatStrk(yourStake)} STRK` : '—'"
    />

    <div class="hidden 2xl:flex w-[116px] shrink-0 justify-end" @click.stop>
      <UiButton
        :to="`${explorerUrl}/staking?validator=${validator.staker}`"
        :primary="!yourStake"
        class="!h-[36px] !px-3"
      >
        {{ yourStake ? 'Manage' : 'Stake' }}
        <IH-arrow-sm-right class="-rotate-45 shrink-0" />
      </UiButton>
    </div>
  </div>
</template>
