<script setup lang="ts">
import {
  getValidator,
  isSameAddress,
  isValidStarknetAddress,
  normalizeAddress,
  shortenVoter
} from '@/helpers/stakedVoteDelegation';
import {
  useIsStakerQuery,
  useMembershipsQuery,
  useStakedDelegateeQuery,
  useValidatorConfigQuery,
  useVotingRecordsQuery
} from '@/queries/stakedVoteDelegation';

/** The address as written in the URL. */
const props = defineProps<{ rawAddress: string }>();

/**
 * The looked-up address, zero-padded: the indexers and the registry store
 * padded addresses, so a short form would match nothing.
 */
const address = computed(() =>
  isValidStarknetAddress(props.rawAddress)
    ? normalizeAddress(props.rawAddress)
    : ''
);

const { data: isStaker, isError: isStakerError } = useIsStakerQuery(address);
const validator = computed(() => getValidator(address.value));
const isValidator = computed(() => !!isStaker.value || !!validator.value);
/** The address once it is known to be a validator: others are redirected. */
const staker = computed(() => (isValidator.value ? address.value : ''));

const {
  data: memberships,
  isFetching: isFetchingMemberships,
  isError: isMembershipsError
} = useMembershipsQuery(staker);
const { data: delegatee } = useStakedDelegateeQuery(staker);
const { data: validatorConfig } = useValidatorConfigQuery(staker);

/** Votes are cast by the validator's vote receiver. */
const voter = computed(() =>
  (validatorConfig.value?.voteReceiver ?? address.value).toLowerCase()
);

const {
  data: records,
  isPending: isRecordsPending,
  isError: isRecordsError
} = useVotingRecordsQuery(() =>
  staker.value
    ? [
        voter.value,
        ...(memberships.value ?? []).map(m => m.config.voteReceiver)
      ]
    : []
);

// Other addresses have their profile page, with the same identity and votes
const route = useRoute();
const router = useRouter();
watchEffect(() => {
  if (!address.value || validator.value || isStaker.value !== false) return;
  router.replace({
    name: `${String(route.name).split('-')[0]}-user`,
    params: { user: address.value }
  });
});

/** Where the address's own stake votes, as a delegator. */
const choice = computed(() => {
  if (delegatee.value) {
    return isSameAddress(delegatee.value, address.value)
      ? 'Votes themselves'
      : `Delegates to ${shortenVoter(delegatee.value)}`;
  }
  const pools = memberships.value ?? [];
  if (delegatee.value === undefined || !pools.length) return '';
  const declined = pools.filter(m => m.reason === 'declined').length;
  if (declined === pools.length) return 'Keeps their vote, validators declined';
  return declined
    ? 'Delegates to their validators, except where declined'
    : 'Delegates to their validators';
});
</script>

<template>
  <div>
    <UiStateWarning v-if="!address" class="px-4 py-3">
      This is not a valid Starknet address.
    </UiStateWarning>
    <UiStateWarning v-else-if="!isValidator && isStakerError" class="px-4 py-3">
      Could not load this address.
    </UiStateWarning>
    <!-- Until we know it is a validator, or while redirecting -->
    <UiLoading v-else-if="!isValidator" class="block px-4 py-3" />
    <template v-else>
      <StakedDelegationValidatorProfileCard
        :staker="address"
        :config="validatorConfig"
        :record="records?.[voter]"
        :is-record-loading="isRecordsPending"
        :delegation="choice"
      />
      <UiSectionHeader label="Staked with" sticky class="mt-4" />
      <StakedDelegationMemberships
        :memberships="memberships"
        :member="address"
        :is-own="false"
        :records="records"
        :is-loading="isFetchingMemberships && !memberships"
        :is-error="isMembershipsError"
      >
        <template #empty>
          This address has no stake in a STRK delegation pool.
        </template>
      </StakedDelegationMemberships>

      <UiSectionHeader
        :label="`Voting record${voter !== address ? ' (via vote receiver)' : ''}`"
        sticky
        class="mt-4"
      />
      <StakedDelegationVotingRecord
        :record="records?.[voter]"
        :is-loading="isRecordsPending"
        :is-error="isRecordsError"
      />
    </template>
  </div>
</template>
