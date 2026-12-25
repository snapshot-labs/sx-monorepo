import { useQuery, useQueryClient } from '@tanstack/vue-query';
import chunk from 'lodash/chunk';
import { MaybeRefOrGetter } from 'vue';
import {
  findMemberships,
  getDelegatee,
  getIsStaker,
  getValidatorConfig,
  getValidatorConfigs,
  getValidators,
  getVotingPowers,
  GOVERNANCE_SPACES,
  hasVotingPower,
  isValidStarknetAddress,
  loadPools,
  Membership,
  normalizeAddress,
  resolvePoolMember,
  STAKED_DELEGATION_NETWORK,
  ValidatorConfig
} from '@/helpers/stakedVoteDelegation';
import {
  loadVotingRecords,
  pickRecentProposals
} from '@/helpers/stakedVoteDelegation/votingRecord';
import { getNames } from '@/helpers/stamp';
import { lsGet, lsSet } from '@/helpers/utils';
import { useProposalsSummaryQuery } from '@/queries/proposals';

export const stakedDelegationKeys = {
  all: ['stakedDelegation', STAKED_DELEGATION_NETWORK] as const,
  pools: () => [...stakedDelegationKeys.all, 'pools'] as const,
  delegatee: (address: MaybeRefOrGetter<string>) =>
    [...stakedDelegationKeys.all, 'delegatee', address] as const,
  validatorConfig: (staker: MaybeRefOrGetter<string>) =>
    [...stakedDelegationKeys.all, 'validatorConfig', staker] as const,
  validatorConfigs: () =>
    [...stakedDelegationKeys.all, 'validatorConfigs'] as const,
  validatorNames: () =>
    [...stakedDelegationKeys.all, 'validatorNames'] as const,
  isStaker: (address: MaybeRefOrGetter<string>) =>
    [...stakedDelegationKeys.all, 'isStaker', address] as const,
  memberships: (address: MaybeRefOrGetter<string>) =>
    [...stakedDelegationKeys.all, 'memberships', address] as const,
  votingPowers: (addresses: MaybeRefOrGetter<string[]>) =>
    [...stakedDelegationKeys.all, 'votingPowers', addresses] as const,
  votingRecords: (voters: MaybeRefOrGetter<string[]>, proposals: unknown) =>
    ['stakedDelegation', 'votingRecords', voters, proposals] as const
};

function isEnabled(address: MaybeRefOrGetter<string>) {
  const value = toValue(address);
  return !!value && isValidStarknetAddress(value);
}

/** The validator list with its live stake, loaded when the page opens. */
export function usePoolsQuery() {
  return useQuery({
    queryKey: stakedDelegationKeys.pools(),
    queryFn: () => loadPools(),
    staleTime: Infinity,
    // A gateway or node that never answers takes 10 s or 20 s per try
    retry: 1
  });
}

export function useStakedDelegateeQuery(address: MaybeRefOrGetter<string>) {
  return useQuery({
    queryKey: stakedDelegationKeys.delegatee(address),
    queryFn: () => getDelegatee(normalizeAddress(toValue(address))),
    enabled: () => isEnabled(address)
  });
}

export function useValidatorConfigQuery(staker: MaybeRefOrGetter<string>) {
  return useQuery({
    queryKey: stakedDelegationKeys.validatorConfig(staker),
    queryFn: () => getValidatorConfig(normalizeAddress(toValue(staker))),
    enabled: () => isEnabled(staker),
    staleTime: 60_000
  });
}

/** Registry settings of every listed validator, keyed by staker. */
export function useValidatorConfigsQuery() {
  const queryClient = useQueryClient();

  return useQuery({
    queryKey: stakedDelegationKeys.validatorConfigs(),
    queryFn: async (): Promise<Record<string, ValidatorConfig>> => {
      const stakers = getValidators().map(validator => validator.staker);
      const configs = await getValidatorConfigs(stakers);
      return Object.fromEntries(
        stakers.map((staker, i) => {
          // Share with the per-validator queries (look-up, settings).
          queryClient.setQueryData(
            stakedDelegationKeys.validatorConfig(staker),
            configs[i]
          );
          return [staker, configs[i]];
        })
      );
    },
    staleTime: 60_000
  });
}

/** Addresses per name lookup, the most Stamp accepts. */
const NAMES_BATCH_SIZE = 50;

/** Starknet ID names of every listed validator, keyed by staker. */
export function useValidatorNamesQuery() {
  return useQuery({
    queryKey: stakedDelegationKeys.validatorNames(),
    queryFn: async () => {
      const stakers = getValidators().map(validator => validator.staker);
      const batches = chunk(stakers, NAMES_BATCH_SIZE).map(batch =>
        getNames(batch)
      );
      return Object.assign({}, ...(await Promise.all(batches)));
    },
    staleTime: 5 * 60_000
  });
}

export function useIsStakerQuery(address: MaybeRefOrGetter<string>) {
  return useQuery({
    queryKey: stakedDelegationKeys.isStaker(address),
    queryFn: () => getIsStaker(normalizeAddress(toValue(address))),
    enabled: () => isEnabled(address),
    staleTime: 5 * 60_000
  });
}

/**
 * Voting power of each address under the SNIP rules, from score-api, keyed
 * by normalized address. Mainnet only.
 */
export function useVotingPowersQuery(addresses: MaybeRefOrGetter<string[]>) {
  const voters = computed(() =>
    [
      ...new Set(toValue(addresses).filter(isEnabled).map(normalizeAddress))
    ].sort()
  );

  return useQuery({
    queryKey: stakedDelegationKeys.votingPowers(voters),
    queryFn: () => getVotingPowers(voters.value),
    enabled: () => hasVotingPower() && voters.value.length > 0,
    staleTime: 60_000,
    retry: 1
  });
}

type CachedMembership = Omit<Membership, 'amount'> & { amount: string };

function membershipsCacheKey(address: string) {
  return `stakedDelegation.memberships.${STAKED_DELEGATION_NETWORK}.${normalizeAddress(address)}`;
}

/** Last result for this address, shown while a fresh scan runs. */
function readCachedMemberships(address: string): Membership[] | undefined {
  try {
    const cached: CachedMembership[] | null = lsGet(
      membershipsCacheKey(address),
      null
    );
    return cached?.map(m => ({ ...m, amount: BigInt(m.amount) }));
  } catch {
    return undefined;
  }
}

function writeCachedMemberships(address: string, memberships: Membership[]) {
  try {
    lsSet(
      membershipsCacheKey(address),
      memberships.map(m => ({ ...m, amount: m.amount.toString() }))
    );
  } catch {
    // Storage may be full or blocked; the cache is only a speed-up.
  }
}

/**
 * Pools the address delegates to, and who votes with each of them under the
 * SNIP resolution rules.
 */
export function useMembershipsQuery(address: MaybeRefOrGetter<string>) {
  const queryClient = useQueryClient();

  return useQuery({
    queryKey: stakedDelegationKeys.memberships(address),
    queryFn: async (): Promise<Membership[]> => {
      const member = normalizeAddress(toValue(address));

      const [delegatee, pools] = await Promise.all([
        getDelegatee(member),
        findMemberships(member)
      ]);

      const configs = await getValidatorConfigs(
        pools.map(({ validator }) => validator.staker)
      );
      const memberships = pools.map(({ validator, amount }, i) => {
        const config = configs[i];
        // Share with the per-validator queries (table rows, lookup).
        queryClient.setQueryData(
          stakedDelegationKeys.validatorConfig(validator.staker),
          config
        );
        return {
          validator,
          amount,
          config,
          ...resolvePoolMember(member, validator.staker, delegatee, config)
        };
      });
      writeCachedMemberships(member, memberships);
      return memberships;
    },
    placeholderData: () =>
      isEnabled(address) ? readCachedMemberships(toValue(address)) : undefined,
    enabled: () => isEnabled(address),
    staleTime: 60_000
  });
}

/**
 * How each address voted on the most recent Starknet votes and polls.
 * Returns a map keyed by lowercased address.
 */
export function useVotingRecordsQuery(voters: MaybeRefOrGetter<string[]>) {
  const [voteSpace, pollSpace] = GOVERNANCE_SPACES;
  const { data: votes, isPending: isVotesPending } = useProposalsSummaryQuery(
    voteSpace.network,
    voteSpace.id
  );
  const { data: polls, isPending: isPollsPending } = useProposalsSummaryQuery(
    pollSpace.network,
    pollSpace.id
  );

  const proposals = computed(() =>
    pickRecentProposals(votes.value, polls.value)
  );
  const sortedVoters = computed(() =>
    [...new Set(toValue(voters).map(v => v.toLowerCase()))].sort()
  );

  return useQuery({
    queryKey: stakedDelegationKeys.votingRecords(
      sortedVoters,
      computed(() => proposals.value.map(p => `${p.network}:${p.id}`))
    ),
    queryFn: () => loadVotingRecords(sortedVoters.value, proposals.value),
    enabled: () =>
      !isVotesPending.value &&
      !isPollsPending.value &&
      sortedVoters.value.length > 0,
    staleTime: 5 * 60_000,
    placeholderData: previous => previous
  });
}
