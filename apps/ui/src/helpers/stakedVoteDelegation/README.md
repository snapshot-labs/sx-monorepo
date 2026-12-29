# Staked STRK vote delegation

UI for the SNIP
[Staked STRK Vote Delegation to Validators](https://github.com/starknet-innovation/staked-strk-vote-delegation/blob/main/snip/snip-staked-vote-delegation.md).
The page is at `/#/delegation` on the Starknet organization
(governance.starknet.io), with a "Delegation" nav item. The existing
"Delegates" nav item is hidden for Starknet. Its tabs are routes:
`/#/delegation` (your vote), `/#/delegation/settings` (validator settings)
and `/#/delegation/validators`. Each validator has a page at
`/#/delegation/validator/<address>`. Other addresses redirect to their
profile page (`/#/profile/<address>`), which already shows the same identity
and votes.

## What it does

- **Delegators**: see which pools they stake in and who votes with each one,
  keep their own vote (`delegate(self)`), delegate to any address
  (`delegate(x)`), or go back to the default (`reset_delegation`).
- **Validators** (connected as the staker address): set a vote receiver
  (`set_vote_receiver`) and decline or accept default delegations
  (`set_accepts_default_delegations`).
- **Anyone**: browse validators with their live registry settings, and open
  any validator's page.
- **Voting record**: how each validator's voting address voted on the 6 most
  recent Starknet votes (Snapshot X) and polls (`starknet.eth`), from the
  Snapshot X API and the Snapshot hub (`votingRecord.ts`), for the spaces
  listed in Starknet's organization config.
- **When your choice counts**: open votes and polls, and a preview of who
  votes with your stake before you save.
- **Voting power** in the validators table and the validator picker comes
  from score-api's `strk-staked-delegation` strategy at the latest block:
  the SNIP rules applied to every delegator, the number a poll using that
  strategy counts. A validator shows the power of its vote receiver. All
  validators take one request (about 2 s). It is only shown on mainnet (the
  strategy does not support Sepolia). If score-api fails, the page says so
  instead of showing 0.

## Validators dashboard

Columns: voting power, commission, uptime, governance record, and the
connected wallet's stake. Every column sorts, a "You stake with" switch
filters to the validators the wallet stakes with, and rows load as you
scroll. Rows open the validator's page; on wide screens a Stake / Manage
button opens the validator on Voyager.

- **Voting power** is the power of the validator's vote receiver, from
  score-api (above). Below it: its share of all validators' stake, and the
  self-stake's share of it. It needs every validator's registry settings,
  then the power of their receivers, loaded before the rows show. Only
  staked STRK counts (the SNIP excludes BTC pools).

- **Stake, commission, exiting** are read at the latest block when the page
  opens (`readLivePools`), with `get_staker_info_v1` for every validator: its
  `pool_info` is the STRK pool, and it returns None for stakers that fully
  exited, which are left out. In parallel, `NewDelegationPool` events since
  the list's block find validators that opened a STRK pool after it; they are
  read and added. If this read fails, or takes more than 20 seconds twice
  (it is retried once), the page says it could not load, it never falls back
  to the list's numbers.
  The list itself is fetched once per session. The stake is read again when
  the page opens more than 5 minutes after it was last left (Vue Query's
  garbage collection), so coming back sooner shows the earlier read.
- **Uptime** is the share of epochs in the last 30 days in which the
  validator attested (`StakerAttestationSuccessful` events of the
  attestation contract), from the validator list, so it is missing for
  validators added after it. The denominator is the number of epochs seen in
  the window, so validators that joined recently read lower than they are.
- **Defaults, vote receivers and records** are read live.

## Validator profiles

Validators publish their own profile as their **Snapshot profile** (name,
picture, description, X, GitHub), signed by the staker wallet: the "Public
profile" row in Validator settings opens Snapshot's Edit profile dialog.
Nothing is stored by this app: Snapshot keeps the profile (pictures on IPFS).

Pictures come from Snapshot's avatar service (`UiStamp`): the Snapshot
profile picture, else the Starknet ID profile picture (an NFT the owner
picked), else a generated pattern.

Names: an SNF override in [`validatorProfiles.ts`](validatorProfiles.ts),
else the Snapshot profile name, else the Starknet ID (`.stark`) name, else
the shortened address.

`validatorProfiles.ts` is only for what SNF vouches for, keyed by staker
address:

```ts
'0x0123…': {
  name: 'Example Validator', // optional override
  website: 'https://example.com',
  about: 'Who runs it and how it approaches governance votes.',
  verified: true // only after SNF confirms the staker address
}
```

## Speed

Finding a wallet's pools uses the multicall contract (`aggregate` at
`0x05754af3…87f4`, same address on mainnet and Sepolia): every listed pool's
`get_pool_member_info_v1` is called in batches of 100 per request, then the
found validators' registry settings are read in one more request. On Sepolia
that is ~1–2 s for 179 pools, depending on the RPC. If a batch fails, it falls
back to one request per pool. The result is also kept in the browser and
shown instantly on later visits, then updated in place when a fresh check
finishes.

Pools are checked even if they were empty when the list was generated, and
pools opened since are checked too.

## Networks

The page uses the network of Starknet's Snapshot X space, as listed in
`helpers/organizations/config.ts` (`sn`, mainnet), the same way the rest of
the app takes a network from each space. `config.ts` holds the settings for
each Starknet network side by side, like `networks/starknet/metadata.ts`.

| Network | Registry | Notes |
| --- | --- | --- |
| Mainnet (`sn`) | `0x07f82fa2624849d26e8a0a7a4eccaf70d611010aaa3dc76d434f5e55de5c2566` | `staked-strk-vote-delegation@0b873d5` built with Scarb 2.22.0 (mainnet only accepts Sierra 1.10.0), class `0x07ed9dc1…ae3c61` |
| Sepolia (`sn-sep`) | `0x07c1db3e8a9137063d364c84c2175d323ed75b1a7e4fd457cca81aa99ecec55f` | `staked-strk-vote-delegation@e788c48`, class `0x053c2a87…01d81c` |

## Validator list

The staking contract cannot list validators, so the list is a snapshot built
from `NewDelegationPool` events plus `staker_pool_info` and
`get_staker_info_v1`. The page only takes from it which validators existed at
its block and their uptime: regenerate it to refresh uptime and keep the event
scan short. It is not in the repo: it is pinned to IPFS with
pineapple, and `config.ts` holds its CID per network (`poolsCid`). The page
fetches it when it opens, and only accepts content that hashes to that CID.

Regenerate and pin it with:

```sh
cd apps/ui
node --experimental-strip-types scripts/generate-staking-pools.ts sn-sep <rpc-url>
node --experimental-strip-types scripts/generate-staking-pools.ts sn <rpc-url> <poolsCid>
```

Pass the network's current `poolsCid` as the last argument: validators are
taken from that list and only `NewDelegationPool` events after its block are
read. Past events never change, so this finds the same validators as a scan
from genesis, which runs when the CID is left out.

Use the Starknet nodes RPC, not the app's shared one: a run reads 30 days of
attestation events (and every `NewDelegationPool` event since genesis without
a CID), and public endpoints rate-limit it.

- Mainnet: `https://mainnet.nodes.starknet.org/rpc/v0_9`
- Sepolia: `https://sepolia.nodes.starknet.org/rpc/v0_9`

The script prints the new CID once the gateway serves the pinned list back
unchanged. Set it as `poolsCid` for that network in `config.ts`.

## Run locally

Use the app's usual organization mapping:

```sh
cd apps/ui
VITE_WHITELABEL_MAPPING='localhost' \
VITE_ORGANIZATION_MAPPING='localhost;starknet' \
bun run dev
```

Then open http://localhost:8080/#/delegation. Append
`?as=<starknet address>` to view the page as that address (read-only: options
can be explored, saving is disabled).

### Testing on Sepolia

Until the mainnet registry is deployed, test against the Sepolia registry by
changing the network of Starknet's Snapshot X space in
`helpers/organizations/config.ts` from `sn` to `sn-sep` on your machine. Do
not commit that change. The org's vote space and voting records then come
from Sepolia and are empty; delegation, validator settings and look-up work
against the Sepolia registry and staking contract.

The Validator settings tab appears for addresses that are stakers in the
Sepolia staking contract.
