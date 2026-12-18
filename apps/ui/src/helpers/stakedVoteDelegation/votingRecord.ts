import chunk from 'lodash/chunk';
import { METADATA as STARKNET_METADATA } from '@/networks/starknet/metadata';
import { NetworkID, Proposal, Vote } from '@/types';
import { GOVERNANCE_SPACES } from './config';

/** Number of recent proposals (votes and polls) a record covers. */
export const RECORD_SIZE = 6;

/**
 * Snapshot hubs for the poll space. Same URLs as `HUB_URLS` in
 * `@/networks/offchain`, kept here because importing that module directly
 * creates a circular import.
 */
const HUB_URLS: Partial<Record<NetworkID, string>> = {
  s: 'https://hub.snapshot.org/graphql',
  's-tn': 'https://testnet.hub.snapshot.org/graphql'
};

/** The hub rejects `voter_in` lists that are too long. */
const HUB_BATCH_SIZE = 50;

/** As returned by both APIs: numbers, never the 'for' / 'against' names. */
type Choice = Vote['choice'];

type RecordEntry = {
  proposal: Proposal;
  kind: 'Vote' | 'Poll';
  /** The address's choice, or `null` if it did not vote. */
  choice: Choice | null;
};

export type VotingRecord = {
  entries: RecordEntry[];
  cast: number;
  total: number;
};

const [VOTE_SPACE, POLL_SPACE] = GOVERNANCE_SPACES;
const VOTE_API_URL = STARKNET_METADATA[VOTE_SPACE.network]!.apiUrl;
const POLL_HUB_URL = HUB_URLS[POLL_SPACE.network]!;

async function graphql<T>(
  url: string,
  query: string,
  variables: Record<string, unknown>
): Promise<T> {
  const res = await fetch(url, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ query, variables })
  });
  const body = await res.json();
  if (!res.ok || body.errors) {
    throw new Error(body.errors?.[0]?.message ?? `GraphQL ${res.status}`);
  }
  return body.data;
}

/** Most recent proposals across both spaces, newest first. */
export function pickRecentProposals(
  votes: Proposal[] = [],
  polls: Proposal[] = []
): Proposal[] {
  return [...votes, ...polls]
    .filter(proposal => proposal.state !== 'pending')
    .sort((a, b) => b.created - a.created)
    .slice(0, RECORD_SIZE);
}

async function loadOnchainVotes(voters: string[], proposalIds: string[]) {
  if (!voters.length || !proposalIds.length) return [];
  const data = await graphql<{
    votes: { voter: { id: string }; proposal: string; choice: Choice }[];
  }>(
    `${VOTE_API_URL}/graphql`,
    `query ($space: String, $voters: [String], $proposals: [String]) {
      votes(
        indexer: "${VOTE_SPACE.network}"
        first: 1000
        where: { space: $space, voter_in: $voters, proposal_in: $proposals }
      ) {
        voter { id }
        proposal
        choice
      }
    }`,
    { space: VOTE_SPACE.id, voters, proposals: proposalIds }
  );
  return data.votes;
}

async function loadOffchainVotes(voters: string[], proposalIds: string[]) {
  if (!voters.length || !proposalIds.length) return [];
  const batches = await Promise.all(
    chunk(voters, HUB_BATCH_SIZE).map(batch =>
      graphql<{
        votes: { voter: string; proposal: { id: string }; choice: Choice }[];
      }>(
        POLL_HUB_URL,
        `
          query ($voters: [String], $proposals: [String]) {
            votes(
              first: 1000
              where: { voter_in: $voters, proposal_in: $proposals }
            ) {
              voter
              proposal {
                id
              }
              choice
            }
          }
        `,
        { voters: batch, proposals: proposalIds }
      )
    )
  );
  return batches.flatMap(data => data.votes);
}

/**
 * Voting records for `voters` on the given recent proposals. Addresses are
 * matched lowercased and zero-padded, as both indexers store them.
 */
export async function loadVotingRecords(
  voters: string[],
  proposals: Proposal[]
): Promise<Record<string, VotingRecord>> {
  const normalized = [...new Set(voters.map(v => v.toLowerCase()))];
  const isVote = (p: Proposal) => p.network === VOTE_SPACE.network;
  const proposalKey = (p: Proposal) =>
    isVote(p) ? p.proposal_id.toString() : p.id;

  const [onchainVotes, offchainVotes] = await Promise.all([
    loadOnchainVotes(normalized, proposals.filter(isVote).map(proposalKey)),
    loadOffchainVotes(
      normalized,
      proposals.filter(p => p.network === POLL_SPACE.network).map(p => p.id)
    )
  ]);

  const choices = new Map<string, Choice>();
  const keyOf = (voter: string, network: string, proposalId: string) =>
    `${voter.toLowerCase()}|${network}|${proposalId}`;
  for (const vote of onchainVotes) {
    choices.set(
      keyOf(vote.voter.id, VOTE_SPACE.network, vote.proposal),
      vote.choice
    );
  }
  for (const vote of offchainVotes) {
    choices.set(
      keyOf(vote.voter, POLL_SPACE.network, vote.proposal.id),
      vote.choice
    );
  }

  return Object.fromEntries(
    normalized.map(voter => {
      const entries = proposals.map((proposal): RecordEntry => ({
        proposal,
        kind: isVote(proposal) ? VOTE_SPACE.kind : POLL_SPACE.kind,
        choice:
          choices.get(keyOf(voter, proposal.network, proposalKey(proposal))) ??
          null
      }));
      return [
        voter,
        {
          entries,
          cast: entries.filter(entry => entry.choice !== null).length,
          total: entries.length
        }
      ];
    })
  );
}
