import chunk from 'lodash/chunk';
import {
  Account,
  CairoOption,
  Call,
  CallData,
  hash,
  num,
  RawArgs
} from 'starknet';
import { getRpcUrl } from '@/helpers/provider';
import { _vp, getUrl, shortenAddress } from '@/helpers/utils';
import {
  getStarknetWalletChainId,
  verifyStarknetNetwork
} from '@/helpers/walletNetworks';
import { createProvider } from '@/networks/starknet/provider';
import {
  getStakedDelegationConfig,
  PoolsSnapshot,
  STAKED_DELEGATION_NETWORK,
  StakedDelegationNetworkId,
  ValidatorPool
} from './config';
import STAKING_ABI from './stakingAbi.json';
import { VALIDATOR_PROFILES } from './validatorProfiles';

export * from './config';

/** Why an address ends up voting with a given stake. */
export type ResolutionReason =
  'explicit' | 'validator' | 'vote-receiver' | 'declined' | 'self-stake';

export type ValidatorConfig = {
  voteReceiver: string;
  acceptsDefaultDelegations: boolean;
};

export type Membership = {
  validator: ValidatorPool;
  /** Member stake in this pool, in wei. */
  amount: bigint;
  votesWith: string;
  reason: ResolutionReason;
  /** Validator's registry settings, kept to preview other choices. */
  config: ValidatorConfig;
};

const SCAN_CONCURRENCY = 12;

/**
 * Multicall contract (`aggregate`), deployed at the same address on Starknet
 * mainnet and Sepolia. Lets one request check many pools.
 */
const MULTICALL =
  '0x05754af3760f3356da99aea5c3ec39ccac7783d925a19666ebbeca58ff0087f4';
const MULTICALL_BATCH_SIZE = 100;
/** Longest wait for the live stake reads, which the RPC provider never times out. */
const LIVE_TIMEOUT = 20_000;

const providers: Partial<
  Record<StakedDelegationNetworkId, ReturnType<typeof createProvider>>
> = {};

function getStarkProvider(networkId: StakedDelegationNetworkId) {
  providers[networkId] ??= createProvider(getRpcUrl(networkId));
  return providers[networkId]!;
}

export function normalizeAddress(address: string | bigint) {
  return num.toHex64(num.toBigInt(address));
}

export function isSameAddress(a?: string | null, b?: string | null) {
  if (!a || !b) return false;
  try {
    return num.toBigInt(a) === num.toBigInt(b);
  } catch {
    return false;
  }
}

export function isValidStarknetAddress(value: string) {
  if (!/^0x[0-9a-fA-F]{1,64}$/.test(value)) return false;
  const n = num.toBigInt(value);
  // Max valid contract address is 2**251 - 1
  return n > 0n && n < 2n ** 251n;
}

function requireRegistry(networkId: StakedDelegationNetworkId) {
  const { registry, name } = getStakedDelegationConfig(networkId);
  if (!registry) {
    throw new Error(`The delegation registry is not deployed on ${name} yet.`);
  }
  return registry;
}

async function callRegistry(
  entrypoint: string,
  calldata: string[],
  networkId: StakedDelegationNetworkId
) {
  return getStarkProvider(networkId).callContract({
    contractAddress: requireRegistry(networkId),
    entrypoint,
    calldata
  });
}

/** Explicit delegate registered by `delegator`, or `null` if none is set. */
export async function getDelegatee(
  delegator: string,
  networkId = STAKED_DELEGATION_NETWORK
): Promise<string | null> {
  const [delegatee] = await callRegistry(
    'get_delegatee',
    [delegator],
    networkId
  );
  return num.toBigInt(delegatee) === 0n ? null : normalizeAddress(delegatee);
}

export async function getValidatorConfig(
  staker: string,
  networkId = STAKED_DELEGATION_NETWORK
): Promise<ValidatorConfig> {
  return parseValidatorConfig(
    await callRegistry('get_validator_config', [staker], networkId)
  );
}

/** Whether `address` is a registered validator in the staking contract. */
export async function getIsStaker(
  address: string,
  networkId = STAKED_DELEGATION_NETWORK
): Promise<boolean> {
  const { staking } = getStakedDelegationConfig(networkId);
  const [variant] = await getStarkProvider(networkId).callContract({
    contractAddress: staking,
    entrypoint: 'get_staker_info_v1',
    calldata: [address]
  });
  // Option::Some is variant 0
  return num.toBigInt(variant) === 0n;
}

/**
 * Same rules as `resolve_pool_member` in the registry (computed locally so a
 * single delegatee lookup covers every pool).
 */
export function resolvePoolMember(
  delegator: string,
  staker: string,
  delegatee: string | null,
  config: ValidatorConfig
): { votesWith: string; reason: ResolutionReason } {
  if (delegatee) return { votesWith: delegatee, reason: 'explicit' };
  if (!config.acceptsDefaultDelegations) {
    return { votesWith: normalizeAddress(delegator), reason: 'declined' };
  }
  return {
    votesWith: config.voteReceiver,
    reason: isSameAddress(config.voteReceiver, staker)
      ? 'validator'
      : 'vote-receiver'
  };
}

/**
 * Who votes with `delegator`'s pool stake if their delegate were `delegatee`
 * (`null` = default), summed per voting address, largest first.
 */
export function aggregateVoters(
  delegator: string,
  memberships: Pick<Membership, 'validator' | 'amount' | 'config'>[],
  delegatee: string | null
) {
  const total = memberships.reduce((sum, m) => sum + m.amount, 0n);
  const byVoter = new Map<string, bigint>();
  for (const m of memberships) {
    const { votesWith } = resolvePoolMember(
      delegator,
      m.validator.staker,
      delegatee,
      m.config
    );
    const key = normalizeAddress(votesWith);
    byVoter.set(key, (byVoter.get(key) ?? 0n) + m.amount);
  }
  return [...byVoter.entries()]
    .map(([address, amount]) => ({
      address,
      amount,
      share: total > 0n ? Number((amount * 10000n) / total) / 10000 : 0
    }))
    .sort((a, b) => (b.amount > a.amount ? 1 : -1));
}

/** Option::Some(info) => [0, reward_address, amount, ...], None => [1] */
function parseMemberAmount(result: string[]) {
  return num.toBigInt(result[0]) === 0n ? num.toBigInt(result[2]) : 0n;
}

async function getPoolMemberAmount(
  pool: string,
  member: string,
  networkId: StakedDelegationNetworkId
) {
  const call = (entrypoint: string) =>
    getStarkProvider(networkId).callContract({
      contractAddress: pool,
      entrypoint,
      calldata: [member]
    });
  // Pools that were never upgraded only expose the V0 getter.
  return parseMemberAmount(
    await call('get_pool_member_info_v1').catch(() =>
      call('get_pool_member_info')
    )
  );
}

/**
 * Runs several view calls in one `aggregate` request and returns each call's
 * result. Throws if any call fails.
 */
async function multicall(
  calls: { contractAddress: string; entrypoint: string; calldata: string[] }[],
  networkId: StakedDelegationNetworkId
): Promise<string[][]> {
  const callArray: string[] = [];
  const calldata: string[] = [];
  for (const call of calls) {
    callArray.push(
      call.contractAddress,
      hash.getSelectorFromName(call.entrypoint),
      calldata.length.toString(),
      call.calldata.length.toString()
    );
    calldata.push(...call.calldata);
  }
  const result = await getStarkProvider(networkId).callContract({
    contractAddress: MULTICALL,
    entrypoint: 'aggregate',
    calldata: [
      calls.length.toString(),
      ...callArray,
      calldata.length.toString(),
      ...calldata
    ]
  });

  // [block_number, retdata_len, (len, ...retdata) per call]
  let i = 2;
  return calls.map(() => {
    const len = Number(num.toBigInt(result[i]));
    i += 1 + len;
    return result.slice(i - len, i);
  });
}

function parseValidatorConfig([voteReceiver, accepts]: string[]) {
  return {
    voteReceiver: normalizeAddress(voteReceiver),
    acceptsDefaultDelegations: num.toBigInt(accepts) === 1n
  };
}

/** Registry settings for several validators in one request. */
export async function getValidatorConfigs(
  stakers: string[],
  networkId = STAKED_DELEGATION_NETWORK
): Promise<ValidatorConfig[]> {
  if (!stakers.length) return [];
  const registry = requireRegistry(networkId);
  try {
    const results = await multicall(
      stakers.map(staker => ({
        contractAddress: registry,
        entrypoint: 'get_validator_config',
        calldata: [staker]
      })),
      networkId
    );
    return results.map(parseValidatorConfig);
  } catch {
    return Promise.all(
      stakers.map(staker => getValidatorConfig(staker, networkId))
    );
  }
}

async function scanPoolsOneByOne(
  pools: ValidatorPool[],
  member: string,
  networkId: StakedDelegationNetworkId
) {
  const found: Pick<Membership, 'validator' | 'amount'>[] = [];
  let cursor = 0;
  const worker = async () => {
    while (cursor < pools.length) {
      const validator = pools[cursor++];
      try {
        const amount = await getPoolMemberAmount(
          validator.pool,
          member,
          networkId
        );
        if (amount > 0n) found.push({ validator, amount });
      } catch (err) {
        // A pool we could not read may hold stake: fail instead of leaving it
        // out, so the page says it could not load rather than "no stake".
        cursor = pools.length;
        throw err;
      }
    }
  };
  await Promise.all(Array.from({ length: SCAN_CONCURRENCY }, worker));
  return found;
}

/**
 * Finds the STRK delegation pools `member` holds stake in. The staking
 * contract has no reverse lookup, so this checks every listed pool, including
 * ones that were empty when the list was built: they may have received stake
 * since.
 */
export async function findMemberships(
  member: string,
  networkId = STAKED_DELEGATION_NETWORK
) {
  const found: Pick<Membership, 'validator' | 'amount'>[] = [];
  await Promise.all(
    chunk(getValidators(networkId), MULTICALL_BATCH_SIZE).map(async batch => {
      try {
        const results = await multicall(
          batch.map(({ pool }) => ({
            contractAddress: pool,
            entrypoint: 'get_pool_member_info_v1',
            calldata: [member]
          })),
          networkId
        );
        const amounts = results.map(parseMemberAmount);
        batch.forEach((validator, i) => {
          if (amounts[i] > 0n) found.push({ validator, amount: amounts[i] });
        });
      } catch (err) {
        // A pool in the batch may lack the V1 getter: check one by one.
        console.warn('batched pool lookup failed, checking one by one', err);
        found.push(...(await scanPoolsOneByOne(batch, member, networkId)));
      }
    })
  );

  return found.sort((a, b) => (b.amount > a.amount ? 1 : -1));
}

/**
 * Self-stake plus delegated stake (staking power). Not what the validator
 * votes with: delegators who opted out, or a decline, move part of it away.
 */
export function totalStake(validator: ValidatorPool): bigint {
  return BigInt(validator.own) + BigInt(validator.delegated);
}

/**
 * Stake the validator's voting address votes with if every delegator keeps
 * the default: its self-stake, plus its delegators' unless it declined them.
 */
export function defaultVotingPower(
  validator: ValidatorPool,
  config: ValidatorConfig
): bigint {
  return config.acceptsDefaultDelegations
    ? totalStake(validator)
    : BigInt(validator.own);
}

const SCORES_URL = 'https://score.snapshot.org/api/scores';

/** Whether score-api can compute voting power there: its strategy is mainnet only. */
export function hasVotingPower(networkId = STAKED_DELEGATION_NETWORK) {
  return networkId === 'sn';
}

/**
 * Voting power of `address` at the latest block, in STRK, from the
 * `strk-staked-delegation` strategy of score-api: the SNIP rules applied to
 * every delegator, as a poll using that strategy would count it.
 */
export async function getVotingPower(
  address: string,
  networkId = STAKED_DELEGATION_NETWORK
): Promise<number> {
  const voter = normalizeAddress(address);
  const res = await fetch(SCORES_URL, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    signal: AbortSignal.timeout(20_000),
    body: JSON.stringify({
      params: {
        network: getStakedDelegationConfig(networkId).chainId,
        snapshot: 'latest',
        space: '',
        addresses: [voter],
        strategies: [{ name: 'strk-staked-delegation', params: {} }]
      }
    })
  });
  const body = await res.json();
  const scores = body.result?.scores?.[0];
  if (!res.ok || !scores) {
    throw new Error(body.error?.data ?? `score-api ${res.status}`);
  }
  // Addresses without voting power are left out
  const [, value = 0] =
    Object.entries(scores).find(([key]) => isSameAddress(key, voter)) ?? [];
  if (typeof value !== 'number' || !Number.isFinite(value)) {
    throw new Error('score-api returned an invalid voting power');
  }
  return value;
}

/** What validators are ordered by: voting power, or stake if `config` is unknown. */
export function votingPowerOrStake(
  validator: ValidatorPool,
  config?: ValidatorConfig
): bigint {
  return config ? defaultVotingPower(validator, config) : totalStake(validator);
}

/**
 * Whether a validator matches a search on its name, its other `names` (such as
 * its Snapshot profile or Starknet ID) or its address.
 */
export function matchesValidator(
  validator: ValidatorPool,
  search: string,
  names: (string | undefined)[] = []
): boolean {
  const query = search.trim().toLowerCase();
  if (!query) return true;
  const hex = query.replace(/^0x0*/, '');
  return (
    [validator.name, ...names].some(name =>
      name?.toLowerCase().includes(query)
    ) ||
    (!!hex && validator.staker.toLowerCase().replace(/^0x0*/, '').includes(hex))
  );
}

/** A STRK amount in wei, formatted like voting power ("1.2M"). */
export function formatStrk(wei: bigint | string) {
  return _vp(Number(BigInt(wei) / 10n ** 15n) / 1000);
}

/** part / whole, 0–1, for `_p`. */
export function shareOf(part: bigint | string, whole: bigint) {
  return whole > 0n ? Number((BigInt(part) * 1_000_000n) / whole) / 1e6 : 0;
}

const BASE32 = 'abcdefghijklmnopqrstuvwxyz234567';

/** CID (v1, raw, sha2-256) of `bytes`: how pineapple names a pinned JSON file. */
export async function getCid(bytes: BufferSource) {
  const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', bytes));
  const bits = [0x01, 0x55, 0x12, 0x20, ...digest]
    .map(byte => byte.toString(2).padStart(8, '0'))
    .join('');
  return `b${bits.replace(/.{1,5}/g, chunk => BASE32[parseInt(chunk.padEnd(5, '0'), 2)])}`;
}

/** Decodes staking views with the staking ABI, as the list's script does. */
const stakingCallData = new CallData(STAKING_ABI);

type StakerInfo = {
  unstake_time: CairoOption<unknown>;
  amount_own: bigint;
  /** The STRK pool, if any. */
  pool_info: CairoOption<{
    pool_contract: bigint;
    amount: bigint;
    commission: bigint;
  }>;
};

/**
 * `get_staker_info_v1` per staker, in batched requests. It never reverts: it
 * returns None for stakers that fully exited.
 */
async function getStakerInfos(
  { staking }: PoolsSnapshot,
  stakers: string[],
  networkId: StakedDelegationNetworkId
): Promise<CairoOption<StakerInfo>[]> {
  const batches = await Promise.all(
    chunk(stakers, MULTICALL_BATCH_SIZE).map(batch =>
      multicall(
        batch.map(staker => ({
          contractAddress: staking,
          entrypoint: 'get_staker_info_v1',
          calldata: [staker]
        })),
        networkId
      )
    )
  );
  return batches
    .flat()
    .map(
      result =>
        stakingCallData.parse(
          'get_staker_info_v1',
          result
        ) as CairoOption<StakerInfo>
    );
}

/** Validators that opened a STRK pool after the list's block. */
async function getNewPoolStakers(
  { staking, token, block }: PoolsSnapshot,
  networkId: StakedDelegationNetworkId
) {
  const stakers: string[] = [];
  let continuationToken: string | undefined;
  do {
    const page = await getStarkProvider(networkId).getEvents({
      address: staking,
      keys: [[hash.getSelectorFromName('NewDelegationPool')]],
      from_block: { block_number: block + 1 },
      to_block: 'latest',
      chunk_size: 1000,
      continuation_token: continuationToken
    });
    // keys: [selector, staker, pool_contract, token]
    stakers.push(
      ...page.events
        .filter(({ keys }) => isSameAddress(keys[3], token))
        .map(({ keys }) => normalizeAddress(keys[1]))
    );
    if (
      page.continuation_token &&
      page.continuation_token === continuationToken
    ) {
      throw new Error('getEvents repeated its continuation token');
    }
    continuationToken = page.continuation_token;
  } while (continuationToken);
  return stakers;
}

/**
 * The list with stake, commission and exit status read at the latest block
 * (`get_staker_info_v1`, whose `pool_info` is the STRK pool), plus validators
 * that opened a STRK pool since. Validators that fully exited are left out, as
 * the list's script does. Uptime stays the list's.
 */
export async function readLivePools(
  snapshot: PoolsSnapshot,
  networkId = STAKED_DELEGATION_NETWORK
): Promise<PoolsSnapshot> {
  const listed = snapshot.validators.map(v => v.staker);
  const [newStakers, listedInfos] = await Promise.all([
    getNewPoolStakers(snapshot, networkId),
    getStakerInfos(snapshot, listed, networkId)
  ]);
  // A validator that exited and staked again opened a second pool
  const added = [...new Set(newStakers)].filter(
    staker => !listed.includes(staker)
  );
  const infos = [
    ...listedInfos,
    ...(await getStakerInfos(snapshot, added, networkId))
  ];
  const validators = [...listed, ...added]
    .flatMap((staker, i): ValidatorPool[] => {
      const info = infos[i].unwrap();
      const pool = info?.pool_info.unwrap();
      if (!info || !pool) return [];
      return [
        {
          staker,
          pool: normalizeAddress(pool.pool_contract),
          delegated: pool.amount.toString(),
          own: info.amount_own.toString(),
          commission: Number(pool.commission),
          exiting: info.unstake_time.isSome(),
          // Unknown for the added validators.
          liveness: snapshot.validators[i]?.liveness
        }
      ];
    })
    // Largest total stake first; ties keep the list's order.
    .sort((a, b) => Number(totalStake(b) - totalStake(a)));
  return { ...snapshot, validators };
}

const lists: Partial<Record<StakedDelegationNetworkId, PoolsSnapshot>> = {};
const pools: Partial<Record<StakedDelegationNetworkId, PoolsSnapshot>> = {};

/**
 * Loads the validator list from IPFS once, then reads its stake live
 * (`readLivePools`) on every call. The page waits for it before it renders
 * anything else, so the helpers below read it synchronously with `getPools`.
 */
export async function loadPools(networkId = STAKED_DELEGATION_NETWORK) {
  const list = (lists[networkId] ??= await fetchList(networkId));
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(
      () => reject(new Error('Reading the stake timed out')),
      LIVE_TIMEOUT
    );
  });
  try {
    return (pools[networkId] = await Promise.race([
      readLivePools(list, networkId),
      timeout
    ]));
  } finally {
    clearTimeout(timer);
  }
}

async function fetchList(networkId: StakedDelegationNetworkId) {
  const { poolsCid } = getStakedDelegationConfig(networkId);
  const res = await fetch(getUrl(poolsCid)!, {
    signal: AbortSignal.timeout(10_000)
  });
  if (!res.ok) {
    throw new Error(`Failed to load the validator list (${res.status})`);
  }
  const bytes = await res.arrayBuffer();
  // Only accept the exact file the CID names, whatever the gateway answers.
  if ((await getCid(bytes)) !== poolsCid) {
    throw new Error('The validator list does not match its CID');
  }
  const snapshot: PoolsSnapshot = JSON.parse(new TextDecoder().decode(bytes));
  if (snapshot.network !== networkId) {
    throw new Error(`The validator list is for ${snapshot.network}`);
  }
  return snapshot;
}

/** The validator list. Throws until `loadPools` has resolved. */
export function getPools(networkId = STAKED_DELEGATION_NETWORK) {
  const snapshot = pools[networkId];
  if (!snapshot) throw new Error('The validator list is not loaded');
  return snapshot;
}

/** Validators with a STRK pool, largest total stake first. */
export function getValidators(
  networkId = STAKED_DELEGATION_NETWORK
): ValidatorPool[] {
  const { validators } = getPools(networkId);
  return validators.map(validator => {
    const profile = getValidatorProfile(validator.staker, networkId);
    return profile ? { ...validator, name: profile.name } : validator;
  });
}

/** Profile from validatorProfiles.ts, if any. */
export function getValidatorProfile(
  staker: string,
  networkId = STAKED_DELEGATION_NETWORK
) {
  try {
    return VALIDATOR_PROFILES[networkId][normalizeAddress(staker)] ?? null;
  } catch {
    return null;
  }
}

/** Validator name when known, otherwise a shortened address. */
export function shortenVoter(address: string) {
  return getValidator(address)?.name ?? shortenAddress(address);
}

export function getValidator(
  staker: string,
  networkId = STAKED_DELEGATION_NETWORK
): ValidatorPool | null {
  return (
    getValidators(networkId).find(validator =>
      isSameAddress(validator.staker, staker)
    ) ?? null
  );
}

function registryCall(
  entrypoint: string,
  args: RawArgs,
  networkId: StakedDelegationNetworkId
): Call {
  return {
    contractAddress: requireRegistry(networkId),
    entrypoint,
    // A plain copy: wallets such as Bramble refuse the array `CallData.compile`
    // returns (https://github.com/starknet-innovation/bramble/issues/1198).
    calldata: [...CallData.compile(args)]
  };
}

export const registryCalls = {
  delegate: (delegatee: string, networkId = STAKED_DELEGATION_NETWORK) =>
    registryCall('delegate', { delegatee }, networkId),
  resetDelegation: (networkId = STAKED_DELEGATION_NETWORK) =>
    registryCall('reset_delegation', {}, networkId),
  setVoteReceiver: (receiver: string, networkId = STAKED_DELEGATION_NETWORK) =>
    registryCall('set_vote_receiver', { receiver }, networkId),
  setAcceptsDefaultDelegations: (
    accepts: boolean,
    networkId = STAKED_DELEGATION_NETWORK
  ) =>
    registryCall(
      'set_accepts_default_delegations',
      { accepts: accepts ? 1 : 0 },
      networkId
    )
};

/**
 * Sends `call` from the connected Starknet wallet. `web3` is the provider
 * returned by `useWeb3().auth.value.provider`.
 */
export async function sendRegistryCall(
  web3: any,
  call: Call,
  networkId = STAKED_DELEGATION_NETWORK
): Promise<string> {
  const { chainId, name } = getStakedDelegationConfig(networkId);
  await verifyStarknetNetwork(web3, chainId);
  // Some wallets skip or ignore the switch request; never send the call to a
  // registry address on the wrong network.
  const walletChainId = await getStarknetWalletChainId(web3);
  if (walletChainId && BigInt(walletChainId) !== BigInt(chainId)) {
    throw new Error(`Switch your wallet to ${name} and try again.`);
  }
  const account: Account | undefined = web3?.provider?.account;
  if (!account) throw new Error('Connect a Starknet wallet to continue.');
  const { transaction_hash } = await account.execute(call);
  return transaction_hash;
}

/** Registry revert reasons, as user-facing messages. */
const REVERT_MESSAGES: Record<string, string> = {
  'SVD: no delegation set':
    'There was no choice to reset. It may have changed in another tab: reload the page to see the current state.',
  'SVD: value unchanged':
    'This is already your current setting. It may have changed in another tab: reload the page to see the current state.',
  'SVD: zero delegatee': 'Enter an address to delegate to.',
  'SVD: zero caller': 'The transaction was sent from an invalid account.'
};

/**
 * Throws when `receipt` is for a transaction that reverted. starknet.js
 * resolves `waitForTransaction` for reverted transactions too.
 */
export function assertTransactionSucceeded(receipt: {
  execution_status?: string;
  revert_reason?: string;
}) {
  if (receipt.execution_status !== 'REVERTED') return;

  const reason = receipt.revert_reason ?? '';
  const known = Object.keys(REVERT_MESSAGES).find(key => reason.includes(key));
  throw new Error(
    known
      ? REVERT_MESSAGES[known]
      : 'The transaction failed onchain and nothing was changed.'
  );
}

export async function waitForRegistryTransaction(
  txHash: string,
  networkId = STAKED_DELEGATION_NETWORK
) {
  const receipt = await getStarkProvider(networkId).waitForTransaction(txHash, {
    retryInterval: 3000
  });
  if (receipt.isReverted()) assertTransactionSucceeded(receipt.value);
  return receipt;
}
