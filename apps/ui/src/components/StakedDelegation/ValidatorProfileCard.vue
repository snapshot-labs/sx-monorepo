<script setup lang="ts">
import {
  formatStrk,
  getStakedDelegationConfig,
  getValidator,
  getValidatorProfile,
  getValidators,
  hasVotingPower,
  isSameAddress,
  normalizeAddress,
  shareOf,
  shortenVoter,
  totalStake,
  ValidatorConfig
} from '@/helpers/stakedVoteDelegation';
import { VotingRecord } from '@/helpers/stakedVoteDelegation/votingRecord';
import {
  useValidatorNamesQuery,
  useVotingPowersQuery
} from '@/queries/stakedVoteDelegation';
import {
  _p,
  _vp,
  getSocialNetworksLink,
  shortenAddress
} from '@/helpers/utils';

const props = defineProps<{
  staker: string;
  config?: ValidatorConfig;
  record?: VotingRecord;
  isRecordLoading?: boolean;
  /** Where the validator's own stake votes, as a delegator. */
  delegation?: string;
}>();

const { explorerUrl } = getStakedDelegationConfig();
const uiStore = useUiStore();
const { copy } = useClipboard();

function handleCopyAddressClick() {
  copy(props.staker);
  uiStore.addNotification('success', 'Address copied.');
}
const { request: requestProfile, getProfile } = useSnapshotProfiles();
watch(() => props.staker, requestProfile, { immediate: true });

// Starknet ID names, as in the validators table
const { data: names } = useValidatorNamesQuery();

const validator = computed(() => getValidator(props.staker));
const curated = computed(() => getValidatorProfile(props.staker));
const snapshot = computed(() => getProfile(props.staker));

const displayName = computed(
  () =>
    curated.value?.name ||
    snapshot.value?.name ||
    validator.value?.name ||
    names.value?.[props.staker] ||
    shortenAddress(props.staker)
);

const about = computed(() => curated.value?.about || snapshot.value?.about);
const socials = computed(() =>
  getSocialNetworksLink({
    external_url: curated.value?.website,
    twitter: snapshot.value?.twitter,
    github: snapshot.value?.github
  })
);

// Votes are cast by the vote receiver, with everything sent to it
const {
  data: votingPowers,
  isPending: isVotingPowerPending,
  isError: isVotingPowerError
} = useVotingPowersQuery(() =>
  props.config ? [props.config.voteReceiver] : []
);
const votingPower = computed(
  () =>
    props.config &&
    votingPowers.value?.[normalizeAddress(props.config.voteReceiver)]
);

const allStake = getValidators().reduce((sum, v) => sum + totalStake(v), 0n);
</script>

<template>
  <div>
    <!-- Same hero as the profile page (SpaceUser.vue) -->
    <div
      class="relative bg-skin-border h-[156px] md:h-[140px] mb-[-86px] md:mb-[-70px] top-[-1px]"
    >
      <div class="size-full overflow-hidden">
        <UserCover
          :user="{
            id: staker,
            avatar: snapshot?.avatar ?? undefined,
            cover: snapshot?.cover ?? undefined
          }"
          class="!rounded-none w-full min-h-full"
        />
      </div>
      <div
        class="relative bg-skin-bg h-[16px] -top-3 rounded-t-[16px] md:hidden"
      />
      <div class="absolute right-4 top-4 space-x-2 flex">
        <UiButton :to="`${explorerUrl}/staking?validator=${staker}`" primary>
          Stake
          <IH-arrow-sm-right class="-rotate-45 shrink-0" />
        </UiButton>
        <UiDropdown>
          <template #button>
            <UiButton title="More" uniform>
              <IH-dots-horizontal />
            </UiButton>
          </template>
          <template #items>
            <UiDropdownItem :to="`${explorerUrl}/contract/${staker}`">
              <IH-arrow-sm-right class="-rotate-45" />
              View on block explorer
            </UiDropdownItem>
            <UiDropdownItem @click="handleCopyAddressClick">
              <IH-duplicate />
              Copy address
            </UiDropdownItem>
          </template>
        </UiDropdown>
      </div>
    </div>
    <div class="px-4">
      <div class="mb-5 relative">
        <UiStamp
          :id="staker"
          :size="90"
          class="relative mb-2 border-4 border-skin-bg !bg-skin-border !rounded-full -left-1"
        />
        <div class="flex flex-wrap items-center gap-2">
          <h1 class="break-words min-w-0 max-w-full" v-text="displayName" />
          <UiTooltip
            v-if="curated?.verified"
            title="Profile verified by the Starknet Foundation"
          >
            <IS-badge-check class="size-[24px] text-skin-link" />
          </UiTooltip>
          <UiPill v-if="validator?.exiting">Exiting</UiPill>
        </div>
        <div
          class="mb-3 text-skin-text flex flex-col xs:flex-row flex-wrap xs:items-center gap-x-2 whitespace-nowrap"
        >
          <UiAddress :address="staker" copy-button="always" />
          <div v-if="validator" class="flex items-center gap-2">
            <span class="hidden xs:inline">·</span>
            <div>
              <span
                class="text-skin-link"
                v-text="_p(shareOf(totalStake(validator), allStake))"
              />
              staking power
            </div>
            <template v-if="validator.commission !== null">
              ·
              <div>
                <span
                  class="text-skin-link"
                  v-text="`${validator.commission / 100}%`"
                />
                commission
              </div>
            </template>
          </div>
          <div
            v-if="delegation"
            class="flex items-center gap-2 whitespace-normal"
          >
            <span class="hidden xs:inline">·</span>
            {{ delegation }}
          </div>
        </div>
        <div
          v-if="about"
          class="max-w-[540px] text-skin-link text-md leading-[26px] mb-3 break-words whitespace-pre-line"
          v-text="about"
        />
        <div v-if="socials.length" class="space-x-2 flex">
          <AppLink
            v-for="social in socials"
            :key="social.key"
            :to="social.href"
            class="text-skin-text hover:text-skin-link"
          >
            <component :is="social.icon" class="size-[26px]" />
          </AppLink>
        </div>
      </div>

      <div
        class="border rounded-lg grid grid-cols-2"
        :class="hasVotingPower() ? 'md:grid-cols-5' : 'md:grid-cols-4'"
      >
        <div class="px-4 py-3 border-b md:border-b-0 border-r">
          <UiEyebrow class="text-skin-text">Stake</UiEyebrow>
          <div
            class="text-skin-heading text-md"
            v-text="
              validator ? `${formatStrk(totalStake(validator))} STRK` : '—'
            "
          />
          <div
            v-if="validator"
            class="text-skin-text text-[14px]"
            v-text="
              `${formatStrk(validator.own)} self · ${formatStrk(validator.delegated)} delegated`
            "
          />
        </div>
        <div
          v-if="hasVotingPower()"
          class="px-4 py-3 border-b md:border-b-0 md:border-r"
        >
          <UiEyebrow class="text-skin-text">Voting power</UiEyebrow>
          <UiLoading v-if="isVotingPowerPending" class="mt-1" />
          <div
            v-else
            class="text-skin-heading text-md"
            v-text="isVotingPowerError ? '—' : `${_vp(votingPower!)} STRK`"
          />
          <div
            v-if="config && !isSameAddress(config.voteReceiver, staker)"
            class="text-skin-text text-[14px] truncate"
          >
            Of {{ shortenVoter(config.voteReceiver) }}
          </div>
        </div>
        <div
          class="px-4 py-3 border-b md:border-b-0"
          :class="hasVotingPower() ? 'border-r' : 'md:border-r'"
        >
          <UiEyebrow class="text-skin-text">Uptime · 30d</UiEyebrow>
          <div
            class="text-skin-heading text-md"
            v-text="
              validator?.liveness !== undefined
                ? _p(validator.liveness, 1)
                : '—'
            "
          />
        </div>
        <div
          class="px-4 py-3"
          :class="
            hasVotingPower() ? 'border-b md:border-b-0 md:border-r' : 'border-r'
          "
        >
          <UiEyebrow class="text-skin-text">Governance record</UiEyebrow>
          <div class="pt-1">
            <StakedDelegationRecordDots
              :record="record"
              :is-loading="isRecordLoading"
            />
          </div>
        </div>
        <div
          class="px-4 py-3"
          :class="{ 'col-span-2 md:col-span-1': hasVotingPower() }"
        >
          <UiEyebrow class="text-skin-text">Default delegations</UiEyebrow>
          <UiLoading v-if="!config" class="mt-1" />
          <template v-else>
            <div class="text-skin-heading text-md">
              {{ config.acceptsDefaultDelegations ? 'Accepting' : 'Declined' }}
            </div>
            <div
              v-if="!isSameAddress(config.voteReceiver, staker)"
              class="text-skin-text text-[14px] truncate"
            >
              Votes via {{ shortenVoter(config.voteReceiver) }}
            </div>
          </template>
        </div>
      </div>
    </div>
  </div>
</template>
