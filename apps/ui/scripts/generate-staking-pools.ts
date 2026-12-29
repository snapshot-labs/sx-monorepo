/**
 * Builds the list of validators and their STRK delegation pools used by the
 * staked vote delegation page (SNIP: Staked STRK Vote Delegation to Validators).
 *
 * The staking contract has no getter that lists validators, so we read its
 * `NewDelegationPool` events once, then query `staker_pool_info` and
 * `get_staker_info_v1` for every validator found. The list is pinned to IPFS
 * and the page loads it from its CID (`poolsCid` in the page's config).
 *
 * Usage:
 *   node --experimental-strip-types scripts/generate-staking-pools.ts <sn|sn-sep> <rpcUrl> [previousCid]
 *
 * With `previousCid` (the list's current `poolsCid`), validators are taken
 * from that list and only the `NewDelegationPool` events after its block are
 * read. Past events never change, so this finds the same validators as a
 * scan from genesis, which runs without it.
 */
import { pin } from '@snapshot-labs/pineapple';
import chunk from 'lodash/chunk.js';
import { CallData, hash, num, RpcProvider } from 'starknet';

type NetworkId = 'sn' | 'sn-sep';

const STRK_TOKEN =
  '0x04718f5a0fc34cc1af16a1cdee98ffb20c31f5cd61d6ab07201858f4287c938d';

/** Staking contract per network. */
const STAKING: Record<NetworkId, string> = {
  sn: '0x00ca1702e64c81d9a07b86bd2c540188d92a2c73cf5cc0e508d949015e7e84a7',
  'sn-sep': '0x03745ab04a431fc02871a139be6b93d9260b0ff3e779ad9c8b377183b23109f1'
};

/** Gateway the page reads the list from (`VITE_IPFS_GATEWAY`). */
const IPFS_GATEWAY = 'https://ipfs.snapshot.box/ipfs';

/** Validators per multicall request. */
const BATCH_SIZE = 50;

/** Multicall contract (`aggregate`), same address on mainnet and Sepolia. */
const MULTICALL =
  '0x05754af3760f3356da99aea5c3ec39ccac7783d925a19666ebbeca58ff0087f4';

/** Uptime window, as on the Voyager staking dashboard. */
const LIVENESS_DAYS = 30;

/** Event reads at the same time: the Starknet nodes RPC allows 4. */
const PARALLEL_READS = 4;

/** Retries flaky RPC calls (public nodes drop requests under load). */
async function withRetry<T>(fn: () => Promise<T>, attempts = 8): Promise<T> {
  for (let attempt = 1; ; attempt++) {
    try {
      return await fn();
    } catch (err) {
      if (attempt >= attempts) throw err;
      await new Promise(resolve => setTimeout(resolve, 1000 * 2 ** attempt));
    }
  }
}

function normalize(address: string | bigint) {
  return num.toHex64(num.toBigInt(address));
}

type EventFilter = { address: string; keys: string[][] };

async function getEventsInRange(
  provider: RpcProvider,
  filter: EventFilter,
  fromBlock: number,
  toBlock: number
) {
  const events: Awaited<ReturnType<RpcProvider['getEvents']>>['events'] = [];
  let continuationToken: string | undefined;
  do {
    const page = await withRetry(() =>
      provider.getEvents({
        ...filter,
        from_block: { block_number: fromBlock },
        to_block: { block_number: toBlock },
        chunk_size: 1000,
        continuation_token: continuationToken
      })
    );
    events.push(...page.events);
    continuationToken = page.continuation_token;
  } while (continuationToken);
  return events;
}

/**
 * Events between two blocks, in block order. The range is read in slices of
 * `blocksPerSlice`, PARALLEL_READS at a time: pages of one long range get
 * slower and slower on the node.
 */
async function getEvents(
  provider: RpcProvider,
  filter: EventFilter,
  fromBlock: number,
  toBlock: number,
  blocksPerSlice: number
) {
  const slices: [number, number][] = [];
  for (let from = fromBlock; from <= toBlock; from += blocksPerSlice) {
    slices.push([from, Math.min(toBlock, from + blocksPerSlice - 1)]);
  }
  const events = [];
  for (const group of chunk(slices, PARALLEL_READS)) {
    const pages = await Promise.all(
      group.map(([from, to]) => getEventsInRange(provider, filter, from, to))
    );
    events.push(...pages.flat());
  }
  return events;
}

/** CID (v1, raw, sha2-256) of `bytes`, as pineapple names a pinned file. */
async function getCid(bytes: Uint8Array) {
  const BASE32 = 'abcdefghijklmnopqrstuvwxyz234567';
  const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', bytes));
  const bits = [0x01, 0x55, 0x12, 0x20, ...digest]
    .map(byte => byte.toString(2).padStart(8, '0'))
    .join('');
  return `b${bits.replace(/.{1,5}/g, chunk => BASE32[parseInt(chunk.padEnd(5, '0'), 2)])}`;
}

/** The list pinned as `cid`, checked like the page checks it. */
async function loadPreviousList(cid: string, networkId: NetworkId) {
  const res = await fetch(`${IPFS_GATEWAY}/${cid}`, {
    signal: AbortSignal.timeout(60_000)
  });
  const bytes = new Uint8Array(await res.arrayBuffer());
  if (!res.ok || (await getCid(bytes)) !== cid) {
    throw new Error(`The gateway did not serve the list pinned as ${cid}`);
  }
  const list = JSON.parse(new TextDecoder().decode(bytes));
  if (list.network !== networkId || list.staking !== STAKING[networkId]) {
    throw new Error(`${cid} is not a list for ${networkId}`);
  }
  return list as { block: number; validators: { staker: string }[] };
}

/**
 * Share of recent epochs each validator attested in, from the attestation
 * contract's `StakerAttestationSuccessful` events over the last
 * LIVENESS_DAYS. The denominator is the number of epochs seen in the window.
 */
async function loadLiveness(
  provider: RpcProvider,
  staking: string,
  latestBlock: number
): Promise<{ byStaker: Map<string, number>; epochs: number }> {
  const { abi } = await provider.getClassAt(staking);
  const callData = new CallData(abi);
  const params = callData.parse(
    'contract_parameters_v1',
    await provider.callContract({
      contractAddress: staking,
      entrypoint: 'contract_parameters_v1'
    })
  ) as { attestation_contract: bigint };
  const attestation = normalize(params.attestation_contract);

  // Estimate the first block of the window from recent block times.
  const sampleSpan = 10_000;
  const [latest, earlier] = await Promise.all([
    provider.getBlockWithTxHashes(latestBlock),
    provider.getBlockWithTxHashes(latestBlock - sampleSpan)
  ]);
  const secondsPerBlock =
    (Number(latest.timestamp) - Number(earlier.timestamp)) / sampleSpan;
  const windowBlocks = Math.ceil((LIVENESS_DAYS * 86_400) / secondsPerBlock);
  const fromBlock = Math.max(0, latestBlock - windowBlocks);

  const key = hash.getSelectorFromName('StakerAttestationSuccessful');
  const attested = new Map<string, Set<string>>();
  const epochs = new Set<string>();
  const events = await getEvents(
    provider,
    { address: attestation, keys: [[key]] },
    fromBlock,
    latestBlock,
    50_000
  );
  for (const event of events) {
    const staker = normalize(event.keys[1]);
    const epoch = event.data[0];
    epochs.add(epoch);
    if (!attested.has(staker)) attested.set(staker, new Set());
    attested.get(staker)!.add(epoch);
  }

  // Every attestation adds its epoch, so `epochs` is never empty here.
  const byStaker = new Map(
    [...attested].map(([staker, set]) => [staker, set.size / epochs.size])
  );
  return { byStaker, epochs: epochs.size };
}

async function main() {
  const [networkId, rpcUrl, previousCid] = process.argv.slice(2) as [
    NetworkId,
    string,
    string | undefined
  ];
  const staking = STAKING[networkId];
  if (!staking || !rpcUrl) {
    console.error(
      'Usage: generate-staking-pools.ts <sn|sn-sep> <rpcUrl> [previousCid]\n(the RPC URL is not part of the pinned list)'
    );
    process.exit(1);
  }

  const provider = new RpcProvider({
    nodeUrl: rpcUrl,
    blockIdentifier: 'latest'
  });
  const block = await provider.getBlockNumber();

  const previous = previousCid
    ? await loadPreviousList(previousCid, networkId)
    : undefined;
  const stakers = new Set(
    previous?.validators.map(validator => normalize(validator.staker))
  );
  const eventKey = hash.getSelectorFromName('NewDelegationPool');
  const poolEvents = await getEvents(
    provider,
    { address: staking, keys: [[eventKey]] },
    previous ? previous.block + 1 : 0,
    block,
    500_000
  );
  for (const event of poolEvents) stakers.add(normalize(event.keys[1]));
  console.log(
    `validators found: ${stakers.size}` +
      (previous ? ` (from ${previousCid} at block ${previous.block})` : '')
  );

  const { abi } = await provider.getClassAt(staking);
  const callData = new CallData(abi);

  /**
   * Many view calls on the staking contract in one `aggregate` request (the
   * public node drops connections under hundreds of separate calls).
   */
  const multicall = async (
    entrypoint: string,
    stakerAddresses: string[]
  ): Promise<any[]> => {
    const callArray: string[] = [];
    const calldata: string[] = [];
    for (const stakerAddress of stakerAddresses) {
      const args = callData
        .compile(entrypoint, { staker_address: stakerAddress })
        .map(String);
      callArray.push(
        staking,
        hash.getSelectorFromName(entrypoint),
        String(calldata.length),
        String(args.length)
      );
      calldata.push(...args);
    }
    const result = await withRetry(() =>
      provider.callContract(
        {
          contractAddress: MULTICALL,
          entrypoint: 'aggregate',
          calldata: [
            String(stakerAddresses.length),
            ...callArray,
            String(calldata.length),
            ...calldata
          ]
        },
        block
      )
    );
    // [block_number, retdata_len, (len, ...retdata) per call]
    const parsed: any[] = [];
    let i = 2;
    for (let call = 0; call < stakerAddresses.length; call++) {
      const len = Number(BigInt(result[i]));
      parsed.push(callData.parse(entrypoint, result.slice(i + 1, i + 1 + len)));
      i += 1 + len;
    }
    return parsed;
  };

  const unwrap = (option: any) => option?.Some ?? option?.unwrap?.();

  // 1) get_staker_info_v1 returns an Option and never reverts: safe to batch.
  const stakerList = [...stakers];
  const infos = new Map<string, any>();
  const infoBatches = chunk(stakerList, BATCH_SIZE);
  for (const [n, batch] of infoBatches.entries()) {
    const results = await multicall('get_staker_info_v1', batch);
    batch.forEach((staker, i) => infos.set(staker, unwrap(results[i])));
    process.stdout.write(`\rstaker info: ${n + 1}/${infoBatches.length}`);
  }
  process.stdout.write('\n');

  // 2) staker_pool_info reverts for exited stakers, so only ask existing ones.
  const existing = stakerList.filter(staker => infos.get(staker));
  const poolInfos = new Map<string, any>();
  for (const batch of chunk(existing, BATCH_SIZE)) {
    const results = await multicall('staker_pool_info', batch);
    batch.forEach((staker, i) => poolInfos.set(staker, results[i]));
  }

  const liveness = await loadLiveness(provider, staking, block);

  // Sorted by total stake (self-stake + delegated), i.e. staking power.
  const total = (row: { own: string; delegated: string }) =>
    BigInt(row.own) + BigInt(row.delegated);
  const validators = existing
    .flatMap(staker => {
      const info = infos.get(staker);
      const poolInfo = poolInfos.get(staker);
      const strkPool = (poolInfo.pools as any[]).find(
        pool => normalize(pool.token_address) === normalize(STRK_TOKEN)
      );
      if (!strkPool) return [];
      const commission = unwrap(poolInfo.commission);
      return {
        staker,
        pool: normalize(strkPool.pool_contract),
        delegated: BigInt(strkPool.amount).toString(),
        own: BigInt(info.amount_own).toString(),
        commission: commission !== undefined ? Number(commission) : null,
        exiting: Boolean(unwrap(info.unstake_time)),
        liveness: liveness.byStaker.get(staker) ?? 0
      };
    })
    // By address for equal stake, so the order doesn't depend on the scan
    .sort((a, b) =>
      total(a) !== total(b)
        ? total(b) > total(a)
          ? 1
          : -1
        : a.staker < b.staker
          ? -1
          : 1
    );

  const output = {
    network: networkId,
    block,
    generatedAt: new Date().toISOString(),
    staking,
    token: STRK_TOKEN,
    liveness: { days: LIVENESS_DAYS, epochs: liveness.epochs },
    validators
  };

  const { cid } = await pin(output);
  // The page only accepts the exact pinned file: check the gateway serves it
  // and that the CID is a plain sha256 of it (`bafkrei…`).
  const res = await fetch(`${IPFS_GATEWAY}/${cid}`, {
    signal: AbortSignal.timeout(60_000)
  });
  if (
    !cid.startsWith('bafkrei') ||
    (await res.text()) !== JSON.stringify(output)
  ) {
    throw new Error(`Pinned as ${cid}, but the page cannot load it`);
  }
  console.log(
    `pinned ${validators.length} validators at block ${block}\n` +
      `set poolsCid for '${networkId}' in src/helpers/stakedVoteDelegation/config.ts to:\n${cid}`
  );
}

main();
