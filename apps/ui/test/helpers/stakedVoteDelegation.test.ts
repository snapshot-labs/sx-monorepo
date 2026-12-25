import { constants, hash, num, RpcProvider } from 'starknet';
import {
  afterAll,
  afterEach,
  beforeAll,
  describe,
  expect,
  it,
  vi
} from 'vitest';
import { getOrganizationConfigById } from '@/helpers/organizations';
import {
  aggregateVoters,
  assertTransactionSucceeded,
  defaultVotingPower,
  findMemberships,
  formatStrk,
  getCid,
  getValidatorProfile,
  getValidators,
  getVotingPower,
  GOVERNANCE_SPACES,
  hasVotingPower,
  isSameAddress,
  isValidStarknetAddress,
  loadPools,
  matchesValidator,
  normalizeAddress,
  readLivePools,
  registryCalls,
  resolvePoolMember,
  sendRegistryCall,
  STAKED_DELEGATION_NETWORK,
  STAKED_DELEGATION_NETWORKS,
  votingPowerOrStake
} from '@/helpers/stakedVoteDelegation';
import {
  loadVotingRecords,
  pickRecentProposals,
  RECORD_SIZE
} from '@/helpers/stakedVoteDelegation/votingRecord';
import { _vp } from '@/helpers/utils';
import { Proposal } from '@/types';

const MEMBER = '0x111';
const STAKER = '0x222';
const RECEIVER = '0x333';
const DELEGATEE = '0x444';
const settings = (voteReceiver: string, accepts: boolean) => ({
  voteReceiver,
  acceptsDefaultDelegations: accepts
});

describe('resolvePoolMember', () => {
  it('uses the explicit delegate first, whatever the validator does', () => {
    expect(
      resolvePoolMember(MEMBER, STAKER, DELEGATEE, settings(RECEIVER, false))
    ).toEqual({ votesWith: DELEGATEE, reason: 'explicit' });
  });

  it('returns the member when the validator declined default delegations', () => {
    expect(
      resolvePoolMember(MEMBER, STAKER, null, settings(RECEIVER, false))
    ).toEqual({ votesWith: normalizeAddress(MEMBER), reason: 'declined' });
  });

  it('returns the validator by default', () => {
    expect(
      resolvePoolMember(
        MEMBER,
        STAKER,
        null,
        settings(normalizeAddress(STAKER), true)
      )
    ).toEqual({ votesWith: normalizeAddress(STAKER), reason: 'validator' });
  });

  it("returns the validator's vote receiver when one is set", () => {
    expect(
      resolvePoolMember(MEMBER, STAKER, null, settings(RECEIVER, true))
    ).toEqual({ votesWith: RECEIVER, reason: 'vote-receiver' });
  });
});

describe('isValidStarknetAddress', () => {
  it('accepts felt addresses below 2**251', () => {
    expect(isValidStarknetAddress('0x1')).toBe(true);
    expect(
      isValidStarknetAddress(
        '0x07c1db3e8a9137063d364c84c2175d323ed75b1a7e4fd457cca81aa99ecec55f'
      )
    ).toBe(true);
  });

  it('rejects zero, non-hex and out-of-range values', () => {
    expect(isValidStarknetAddress('0x0')).toBe(false);
    expect(isValidStarknetAddress('hello')).toBe(false);
    expect(isValidStarknetAddress(`0x8${'0'.repeat(62)}`)).toBe(false);
  });
});

describe('isSameAddress', () => {
  it('ignores padding and case', () => {
    expect(isSameAddress('0x0ABC', '0xabc')).toBe(true);
    expect(isSameAddress('0xabc', '0xabd')).toBe(false);
    expect(isSameAddress(null, '0xabc')).toBe(false);
  });
});

describe('registryCalls', () => {
  it('encodes the boolean for set_accepts_default_delegations', () => {
    expect(
      registryCalls.setAcceptsDefaultDelegations(false, 'sn-sep').calldata
    ).toEqual(['0']);
    expect(
      registryCalls.setAcceptsDefaultDelegations(true, 'sn-sep').calldata
    ).toEqual(['1']);
  });

  it('sends plain arrays, which strict wallets accept', () => {
    // CallData.compile marks its arrays with a hidden `__compiled__` member.
    for (const call of [
      registryCalls.delegate(DELEGATEE, 'sn-sep'),
      registryCalls.setVoteReceiver(RECEIVER, 'sn-sep'),
      registryCalls.setAcceptsDefaultDelegations(true, 'sn-sep'),
      registryCalls.resetDelegation('sn-sep')
    ]) {
      expect(Reflect.ownKeys(call.calldata!)).not.toContain('__compiled__');
    }
    expect(registryCalls.delegate(DELEGATEE, 'sn-sep').calldata).toEqual([
      BigInt(DELEGATEE).toString()
    ]);
  });
});

describe('pickRecentProposals', () => {
  const proposal = (id: string, created: number, state = 'closed') =>
    ({ id, created, state }) as unknown as Proposal;

  it('merges votes and polls, newest first, without pending ones', () => {
    const votes = [proposal('v1', 10), proposal('v2', 30, 'pending')];
    const polls = [proposal('p1', 20), proposal('p2', 5, 'active')];
    expect(pickRecentProposals(votes, polls).map(p => p.id)).toEqual([
      'p1',
      'v1',
      'p2'
    ]);
  });

  it(`keeps at most ${RECORD_SIZE}`, () => {
    const many = Array.from({ length: 10 }, (_, i) => proposal(`v${i}`, i));
    expect(pickRecentProposals(many, [])).toHaveLength(RECORD_SIZE);
  });
});

describe('aggregateVoters', () => {
  const STRK = 10n ** 18n;
  const pool = (
    staker: string,
    amount: number,
    voteReceiver: string,
    accepts: boolean
  ) => ({
    validator: {
      staker,
      pool: '0x1',
      delegated: '0',
      own: '0',
      commission: null,
      exiting: false
    },
    amount: BigInt(amount) * STRK,
    config: settings(voteReceiver, accepts)
  });
  const memberships = [
    pool(STAKER, 60, STAKER, true),
    pool('0x555', 30, RECEIVER, true),
    pool('0x666', 10, '0x666', false)
  ];

  it('splits the default across validators, receivers and declines', () => {
    expect(aggregateVoters(MEMBER, memberships, null)).toEqual([
      { address: normalizeAddress(STAKER), amount: 60n * STRK, share: 0.6 },
      { address: normalizeAddress(RECEIVER), amount: 30n * STRK, share: 0.3 },
      { address: normalizeAddress(MEMBER), amount: 10n * STRK, share: 0.1 }
    ]);
  });

  it('sends everything to an explicit delegate', () => {
    expect(aggregateVoters(MEMBER, memberships, DELEGATEE)).toEqual([
      { address: normalizeAddress(DELEGATEE), amount: 100n * STRK, share: 1 }
    ]);
  });

  it('returns nothing without stake', () => {
    expect(aggregateVoters(MEMBER, [], null)).toEqual([]);
  });
});

describe('getValidatorProfile', () => {
  it('returns null for unknown or invalid addresses', () => {
    expect(getValidatorProfile('0x123')).toBeNull();
    expect(getValidatorProfile('not an address')).toBeNull();
  });
});

describe('assertTransactionSucceeded', () => {
  it('accepts a successful transaction', () => {
    expect(() =>
      assertTransactionSucceeded({ execution_status: 'SUCCEEDED' })
    ).not.toThrow();
  });

  it('turns a known registry revert into a clear message', () => {
    expect(() =>
      assertTransactionSucceeded({
        execution_status: 'REVERTED',
        revert_reason:
          "Error in the called contract (0x07c1...):\nExecution failed. Failure reason: 0x... ('SVD: no delegation set')."
      })
    ).toThrow('There was no choice to reset.');
  });

  it('reports any other revert as a failure', () => {
    expect(() =>
      assertTransactionSucceeded({
        execution_status: 'REVERTED',
        revert_reason: 'Out of gas'
      })
    ).toThrow('The transaction failed onchain and nothing was changed.');
  });
});

describe('sendRegistryCall', () => {
  const CALL = registryCalls.resetDelegation('sn-sep');

  /** A wallet on `chainId` that ignores switch requests, like some do. */
  function createWallet(chainId: string | null) {
    const execute = vi.fn(async () => ({ transaction_hash: '0xabc' }));
    const request = vi.fn(async ({ type }: { type: string }) => {
      if (type === 'wallet_requestChainId') {
        if (chainId === null) throw new Error('not implemented');
        return chainId;
      }
      if (type === 'wallet_switchStarknetChain') return true;
      throw new Error(`unexpected request ${type}`);
    });
    return { web3: { provider: { request, account: { execute } } }, execute };
  }

  it('sends the call when the wallet is on the registry network', async () => {
    const { web3, execute } = createWallet(
      constants.StarknetChainId.SN_SEPOLIA
    );

    await expect(sendRegistryCall(web3, CALL, 'sn-sep')).resolves.toBe('0xabc');
    expect(execute).toHaveBeenCalledWith(CALL);
  });

  it('refuses to send when the wallet stays on another network', async () => {
    const { web3, execute } = createWallet(constants.StarknetChainId.SN_MAIN);

    await expect(sendRegistryCall(web3, CALL, 'sn-sep')).rejects.toThrow(
      'Switch your wallet to Starknet Sepolia and try again.'
    );
    expect(execute).not.toHaveBeenCalled();
  });

  it('sends the call when the wallet cannot report its network', async () => {
    const { web3, execute } = createWallet(null);

    await sendRegistryCall(web3, CALL, 'sn-sep');
    expect(execute).toHaveBeenCalled();
  });
});

describe('network', () => {
  it("follows the Starknet organization's spaces", () => {
    const { spaceIds } = getOrganizationConfigById('starknet')!;

    expect(
      GOVERNANCE_SPACES.map(({ network, id }) => ({ network, id }))
    ).toEqual(spaceIds);
    expect(STAKED_DELEGATION_NETWORK).toBe('sn');
  });
});

describe('getCid', () => {
  it('gives the CID pineapple gives a pinned JSON file', async () => {
    // https://ipfs.snapshot.box/ipfs/bafkreib5epjzumf3omr7rth5mtcsz4ugcoh3ut4d46hx5xhwm4b3pqr2vi
    expect(await getCid(new TextEncoder().encode('{"status":"OK"}'))).toBe(
      'bafkreib5epjzumf3omr7rth5mtcsz4ugcoh3ut4d46hx5xhwm4b3pqr2vi'
    );
  });
});

const STRK_TOKEN =
  '0x04718f5a0fc34cc1af16a1cdee98ffb20c31f5cd61d6ab07201858f4287c938d';
const BTC_TOKEN =
  '0x036834a40984312f7f7de8d31e3f6305b325389eaeea5b1c0664b2fb936461a4';
const STAKING = STAKED_DELEGATION_NETWORKS.sn.staking;

/**
 * get_staker_info_v1 felts: Some(info) with its STRK pool
 * ([pool, delegated, commission]), and `unstake_time` once exiting.
 */
const stakerInfo = (
  own: number,
  [pool, delegated, commission]: [string, number, number],
  unstakeTime?: number
) => [
  '0x0',
  '0xa', // reward_address
  '0xb', // operational_address
  ...(unstakeTime ? ['0x0', `${unstakeTime}`] : ['0x1']),
  `${own}`,
  '0x0', // unclaimed_rewards_own
  '0x0', // pool_info: Some
  pool,
  `${delegated}`,
  `${commission}`
];

/**
 * A staking contract behind the multicall contract, answering
 * get_staker_info_v1 from `infos` (by staker) and failing for any other
 * call. Serves `events` (keys of `NewDelegationPool` events) one per page,
 * after a moment. Records each request, the event scan once it has answered.
 */
function fakeStaking(infos: Record<string, string[]>, events: string[][] = []) {
  const requests: string[] = [];
  const selector = num.toBigInt(hash.getSelectorFromName('get_staker_info_v1'));
  vi.spyOn(RpcProvider.prototype, 'callContract').mockImplementation(
    async ({ calldata }) => {
      // [n, (to, selector, offset, len) per call, data_len, ...data]
      const args = (calldata as string[]).map(num.toBigInt);
      const count = Number(args[0]);
      const data = args.slice(2 + 4 * count);
      const stakers = Array.from({ length: count }, (_, i) => {
        const [to, called, offset] = args.slice(1 + 4 * i);
        const staker = normalizeAddress(data[Number(offset)]);
        if (to !== num.toBigInt(STAKING) || called !== selector) {
          throw new Error('Execution failed');
        }
        return staker;
      });
      requests.push(`get_staker_info_v1 ${stakers.join(',')}`);
      const results = stakers.map(staker => {
        if (!infos[staker]) throw new Error('Execution failed');
        return infos[staker];
      });
      // [block_number, retdata_len, (len, ...retdata) per call]
      return ['0x1', '0x0', ...results.flatMap(r => [`${r.length}`, ...r])];
    }
  );
  vi.spyOn(RpcProvider.prototype, 'getEvents').mockImplementation((async ({
    from_block,
    continuation_token
  }: {
    from_block: { block_number: number };
    continuation_token?: string;
  }) => {
    const page = Number(continuation_token ?? 0);
    await new Promise(resolve => setTimeout(resolve));
    if (page === 0) requests.push(`events from ${from_block.block_number}`);
    return {
      events: events.slice(page, page + 1).map(keys => ({
        keys: [hash.getSelectorFromName('NewDelegationPool'), ...keys],
        data: ['0x1f4']
      })),
      continuation_token: page + 1 < events.length ? `${page + 1}` : undefined
    };
  }) as never);
  return requests;
}

describe('readLivePools', () => {
  const [A, B, C, D, E] = ['0xa1', '0xb1', '0xc1', '0xd1', '0xe1'].map(
    normalizeAddress
  );
  const list = {
    network: 'sn' as const,
    block: 100,
    generatedAt: '',
    staking: STAKING,
    token: STRK_TOKEN,
    validators: [A, B, C].map((staker, i) => ({
      staker,
      pool: normalizeAddress('0x1'),
      own: '1',
      delegated: '1',
      commission: 500,
      exiting: false,
      liveness: [0.9, 0.8, 0.7][i]
    }))
  };

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('reads stake, commission and exits live, and adds new STRK pools', async () => {
    const requests = fakeStaking(
      {
        [A]: stakerInfo(10, ['0xa2', 20, 800]),
        [B]: stakerInfo(5, ['0xb2', 50, 0], 1_700_000_000), // exiting
        [C]: ['0x1'], // exited: None
        [D]: stakerInfo(1, ['0xd2', 100, 300])
      },
      [
        [A, '0xa3', BTC_TOKEN], // a BTC pool of a listed validator
        [D, '0xd0', STRK_TOKEN], // a STRK pool opened after the list,
        [D, '0xd2', STRK_TOKEN], // and again after D exited and staked again
        [E, '0xe2', BTC_TOKEN] // a validator with only a BTC pool
      ]
    );

    const live = await readLivePools(list, 'sn');

    // Largest total stake first; C has fully exited, E has no STRK pool.
    expect(live).toEqual({
      ...list,
      validators: [
        {
          staker: D,
          pool: normalizeAddress('0xd2'),
          own: '1',
          delegated: '100',
          commission: 300,
          exiting: false,
          liveness: undefined
        },
        {
          staker: B,
          pool: normalizeAddress('0xb2'),
          own: '5',
          delegated: '50',
          commission: 0,
          exiting: true,
          liveness: 0.8
        },
        {
          staker: A,
          pool: normalizeAddress('0xa2'),
          own: '10',
          delegated: '20',
          commission: 800,
          exiting: false,
          liveness: 0.9
        }
      ]
    });
    // The listed validators are read while the events load, then the added
    // one.
    expect(requests).toEqual([
      `get_staker_info_v1 ${A},${B},${C}`,
      'events from 101',
      `get_staker_info_v1 ${D}`
    ]);
  });

  it('reads the listed validators in one round when no pool was opened', async () => {
    const requests = fakeStaking({
      [A]: stakerInfo(1, ['0xa2', 1, 500]),
      [B]: stakerInfo(1, ['0xb2', 1, 500]),
      [C]: stakerInfo(1, ['0xc2', 1, 500])
    });

    const live = await readLivePools(list, 'sn');

    expect(live.validators.map(v => v.staker)).toEqual([A, B, C]);
    expect(requests).toEqual([
      `get_staker_info_v1 ${A},${B},${C}`,
      'events from 101'
    ]);
  });

  it('fails instead of showing no stake when a view cannot be read', async () => {
    fakeStaking({});
    await expect(readLivePools(list, 'sn')).rejects.toThrow('Execution failed');
  });

  it('stops when getEvents repeats its continuation token', async () => {
    fakeStaking({
      [A]: stakerInfo(1, ['0xa2', 1, 500]),
      [B]: stakerInfo(1, ['0xb2', 1, 500]),
      [C]: stakerInfo(1, ['0xc2', 1, 500])
    });
    vi.spyOn(RpcProvider.prototype, 'getEvents').mockResolvedValue({
      events: [],
      continuation_token: 'same'
    } as never);
    await expect(readLivePools(list, 'sn')).rejects.toThrow(
      'repeated its continuation token'
    );
  });
});

describe('loadPools', () => {
  const config = STAKED_DELEGATION_NETWORKS.sn;
  const realCid = config.poolsCid;
  const snapshot = {
    network: 'sn',
    block: 1,
    staking: STAKING,
    token: STRK_TOKEN,
    validators: [
      {
        staker: normalizeAddress(STAKER),
        pool: normalizeAddress('0x555'),
        delegated: '2',
        own: '1',
        commission: 500,
        exiting: false
      }
    ]
  };
  const encode = (value: unknown) =>
    new TextEncoder().encode(JSON.stringify(value));
  const bytes = encode(snapshot);

  function respond(body: BodyInit, status = 200) {
    const fetchMock = vi.fn(async () => new Response(body, { status }));
    vi.stubGlobal('fetch', fetchMock);
    return fetchMock;
  }

  beforeAll(async () => {
    config.poolsCid = await getCid(bytes);
  });

  afterEach(() => {
    vi.restoreAllMocks();
    vi.useRealTimers();
  });

  afterAll(() => {
    config.poolsCid = realCid;
    vi.unstubAllGlobals();
  });

  it('has no validator list before it is loaded', () => {
    expect(() => getValidators('sn')).toThrow('not loaded');
  });

  it('rejects a gateway error instead of reading its body', async () => {
    respond(bytes, 504);
    await expect(loadPools('sn')).rejects.toThrow('504');
  });

  it('rejects content that does not hash to the CID', async () => {
    respond(encode({ ...snapshot, validators: [] }));
    await expect(loadPools('sn')).rejects.toThrow('does not match its CID');

    respond(bytes.slice(0, -1));
    await expect(loadPools('sn')).rejects.toThrow('does not match its CID');
  });

  it('rejects a list pinned for another network', async () => {
    const other = encode({ ...snapshot, network: 'sn-sep' });
    config.poolsCid = await getCid(other);
    respond(other);
    await expect(loadPools('sn')).rejects.toThrow('is for sn-sep');
    config.poolsCid = await getCid(bytes);
  });

  it('rejects when the gateway does not answer', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => {
        throw new DOMException('The operation timed out.', 'TimeoutError');
      })
    );
    await expect(loadPools('sn')).rejects.toThrow('timed out');
    expect(() => getValidators('sn')).toThrow('not loaded');
  });

  it('fails instead of showing the list as current when stake cannot be read live', async () => {
    const fetchMock = respond(bytes);
    fakeStaking({});
    await expect(loadPools('sn')).rejects.toThrow('Execution failed');
    expect(() => getValidators('sn')).toThrow('not loaded');
    expect(fetchMock).toHaveBeenCalledWith(
      expect.stringMatching(new RegExp(`^https://.+/ipfs/${config.poolsCid}$`)),
      { signal: expect.any(AbortSignal) }
    );
  });

  it('fails when the stake cannot be read in time', async () => {
    respond(bytes);
    // A node that accepts the requests and never answers
    vi.spyOn(RpcProvider.prototype, 'callContract').mockReturnValue(
      new Promise(() => {})
    );
    vi.spyOn(RpcProvider.prototype, 'getEvents').mockReturnValue(
      new Promise(() => {})
    );
    vi.useFakeTimers();
    const loading = loadPools('sn');
    const failed = expect(loading).rejects.toThrow('timed out');
    await vi.advanceTimersByTimeAsync(20_000);
    await failed;
    expect(() => getValidators('sn')).toThrow('not loaded');
  });

  it('fetches the list once and reads the stake on every call', async () => {
    const fetchMock = respond(bytes);
    const staker = normalizeAddress(STAKER);
    fakeStaking({ [staker]: stakerInfo(4, ['0x555', 7, 300]) });
    const live = {
      ...snapshot,
      validators: [
        { ...snapshot.validators[0], own: '4', delegated: '7', commission: 300 }
      ]
    };
    expect(await loadPools('sn')).toEqual(live);
    expect(getValidators('sn')).toEqual(live.validators);
    const fetches = fetchMock.mock.calls.length;

    fakeStaking({ [staker]: stakerInfo(5, ['0x555', 9, 300], 1_700_000_000) });
    expect(getValidators('sn')).toEqual(live.validators);
    expect((await loadPools('sn')).validators[0]).toMatchObject({
      own: '5',
      delegated: '9',
      exiting: true
    });
    expect(getValidators('sn')[0].own).toBe('5');
    expect(fetchMock).toHaveBeenCalledTimes(fetches);
  });
});

// Uses the one-validator list the loadPools tests above leave loaded.
describe('findMemberships', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('fails instead of finding no stake when pools cannot be read', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => {
        throw new TypeError('Failed to fetch');
      })
    );
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    await expect(findMemberships(MEMBER, 'sn')).rejects.toThrow();
    // starknet.js retries failed requests before giving up
  }, 15_000);
});

describe('defaultVotingPower', () => {
  const validator = {
    staker: STAKER,
    pool: '0x555',
    own: '100',
    delegated: '900',
    commission: 500,
    exiting: false
  };

  it('votes with its self-stake and its delegators by default', () => {
    expect(defaultVotingPower(validator, settings(RECEIVER, true))).toBe(1000n);
  });

  it('keeps only its self-stake when it declines default delegations', () => {
    expect(defaultVotingPower(validator, settings(STAKER, false))).toBe(100n);
  });

  it('orders by stake when the settings are unknown', () => {
    expect(votingPowerOrStake(validator, settings(STAKER, false))).toBe(100n);
    expect(votingPowerOrStake(validator)).toBe(1000n);
  });
});

describe('matchesValidator', () => {
  const validator = {
    staker:
      '0x0475a1ba3f6e2a4ed0e0b9c4f1b8e3d2c1a0f9e8d7c6b5a4f3e2d1c0b9a8a524',
    pool: '0x555',
    name: 'Saniksin',
    own: '0',
    delegated: '0',
    commission: null,
    exiting: false
  };

  it('matches any name, case-insensitively, after trimming', () => {
    expect(matchesValidator(validator, '  SANIK ')).toBe(true);
    expect(matchesValidator(validator, 'teku', [undefined, 'Teku.stark'])).toBe(
      true
    );
    expect(matchesValidator(validator, 'teku', ['other'])).toBe(false);
    expect(matchesValidator(validator, '')).toBe(true);
  });

  it('matches the address with or without leading zeros', () => {
    expect(matchesValidator(validator, '0x475a1b')).toBe(true);
    expect(matchesValidator(validator, '0x0475A1B')).toBe(true);
    expect(matchesValidator(validator, 'a8a524')).toBe(true);
    expect(matchesValidator(validator, '0x999')).toBe(false);
    // "0x" alone is not an address search
    expect(matchesValidator({ ...validator, name: 'abc' }, '0x')).toBe(false);
  });
});

describe('formatStrk', () => {
  it('formats wei like voting power', () => {
    expect(formatStrk(1_234_567n * 10n ** 18n)).toBe(_vp(1_234_567));
    expect(formatStrk('1500000000000000000')).toBe(_vp(1.5));
    expect(formatStrk(0n)).toBe(_vp(0));
  });
});

describe('getVotingPower', () => {
  const VOTER = normalizeAddress('0xabc');

  function respond(body: unknown, status = 200) {
    const fetchMock = vi.fn<
      (url: string, init: RequestInit) => Promise<Response>
    >(async () => new Response(JSON.stringify(body), { status }));
    vi.stubGlobal('fetch', fetchMock);
    return fetchMock;
  }

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('is only available on mainnet', () => {
    expect(hasVotingPower('sn')).toBe(true);
    expect(hasVotingPower('sn-sep')).toBe(false);
  });

  it('asks score-api for the strategy at the latest block', async () => {
    const fetchMock = respond({
      result: { state: 'pending', scores: [{ [VOTER]: 1234.5 }] }
    });

    await expect(getVotingPower('0xabc', 'sn')).resolves.toBe(1234.5);
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe('https://score.snapshot.org/api/scores');
    expect(init.signal).toBeInstanceOf(AbortSignal);
    expect(JSON.parse(init.body as string)).toEqual({
      params: {
        network: constants.StarknetChainId.SN_MAIN,
        snapshot: 'latest',
        space: '',
        addresses: [VOTER],
        strategies: [{ name: 'strk-staked-delegation', params: {} }]
      }
    });
  });

  it('reads an address left out of the scores as 0', async () => {
    respond({ result: { scores: [{}] } });
    await expect(getVotingPower('0xabc', 'sn')).resolves.toBe(0);
  });

  it('matches the address whatever its padding or case', async () => {
    respond({ result: { scores: [{ '0xABC': 7 }] } });
    await expect(getVotingPower(VOTER, 'sn')).resolves.toBe(7);
  });

  it('fails on a score-api error instead of reading 0', async () => {
    respond(
      { error: { code: 500, data: 'strk-staked-delegation failed' } },
      500
    );
    await expect(getVotingPower('0xabc', 'sn')).rejects.toThrow(
      'strk-staked-delegation failed'
    );
  });

  it('fails on a malformed answer', async () => {
    respond({ result: {} });
    await expect(getVotingPower('0xabc', 'sn')).rejects.toThrow();
    respond({ result: { scores: [{ [VOTER]: 'NaN' }] } });
    await expect(getVotingPower('0xabc', 'sn')).rejects.toThrow(
      'invalid voting power'
    );
  });
});

describe('loadVotingRecords', () => {
  const [voteSpace, pollSpace] = GOVERNANCE_SPACES;
  const vote = {
    network: voteSpace.network,
    proposal_id: 7,
    id: 'vote-7',
    created: 2,
    choices: ['For', 'Against', 'Abstain']
  } as unknown as Proposal;
  const poll = {
    network: pollSpace.network,
    proposal_id: '0xpoll',
    id: '0xpoll',
    created: 1,
    choices: ['A', 'B', 'C']
  } as unknown as Proposal;

  /** Answers the Snapshot X API and the hub, and records the calls. */
  function respond(onchainVotes: unknown[], offchainVotes: unknown[]) {
    const fetchMock = vi.fn(async (url: string, init: RequestInit) => {
      const { variables } = JSON.parse(init.body as string);
      const isHub = url.includes('hub.snapshot.org');
      return Response.json({
        data: { votes: isHub ? offchainVotes : onchainVotes },
        variables
      });
    });
    vi.stubGlobal('fetch', fetchMock);
    return fetchMock;
  }

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("keeps each address's raw choice, matching addresses in any case", async () => {
    respond(
      [{ voter: { id: '0xabc' }, proposal: '7', choice: 1 }],
      [{ voter: '0xABC', proposal: { id: '0xpoll' }, choice: [1, 3] }]
    );

    const records = await loadVotingRecords(['0xAbC', '0xdef'], [vote, poll]);

    expect(records['0xabc'].entries.map(e => [e.kind, e.choice])).toEqual([
      ['Vote', 1],
      ['Poll', [1, 3]]
    ]);
    expect(records['0xabc']).toMatchObject({ cast: 2, total: 2 });
    expect(records['0xdef'].entries.map(e => e.choice)).toEqual([null, null]);
    expect(records['0xdef']).toMatchObject({ cast: 0, total: 2 });
  });

  it('asks the hub in batches it accepts', async () => {
    const fetchMock = respond([], []);
    const voters = Array.from({ length: 51 }, (_, i) => `0x${i.toString(16)}`);

    await loadVotingRecords(voters, [poll]);

    // No vote proposals, so only the hub is asked, in two batches
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(fetchMock.mock.calls.every(([url]) => url.includes('hub'))).toBe(
      true
    );
  });

  it('fails instead of returning empty records when an API errors', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => Response.json({ errors: [{ message: 'boom' }] }))
    );
    await expect(loadVotingRecords(['0xabc'], [vote, poll])).rejects.toThrow(
      'boom'
    );

    vi.stubGlobal(
      'fetch',
      vi.fn(async () => Response.json({}, { status: 502 }))
    );
    await expect(loadVotingRecords(['0xabc'], [poll])).rejects.toThrow(
      'GraphQL 502'
    );
  });
});
