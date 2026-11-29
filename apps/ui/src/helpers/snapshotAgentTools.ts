import {
  parseInput,
  proposalInput,
  queryTool,
  toJsonSchema,
  voteTool
} from '@snapshot-labs/mcp-tools';
import { RouteLocationRaw } from 'vue-router';
import { getChoiceText } from '@/helpers/utils';
import { Choice, Draft, Proposal } from '@/types';

type Tools = {
  // The connected account, bound to `$user` in queries
  account: () => Promise<string>;
  hubUrl: string;
  // The offchain network of the spaces, like `s`
  networkId: string;
  // On a space's own domain, the only space its pages can open
  onlySpace?: string;
  loadProposal: (space: string, id: string) => Promise<Proposal | null>;
  prepareVote: (vote: {
    proposal: string;
    choice: Choice;
    reason: string;
  }) => void;
  createDraft: (
    spaceId: string,
    payload: Omit<Partial<Draft>, 'originalProposal'>
  ) => Promise<string>;
  push: (to: RouteLocationRaw) => Promise<unknown>;
};

type ModelContext = {
  registerTool: (
    tool: Record<string, unknown>,
    options: { signal: AbortSignal }
  ) => Promise<void>;
};

type VoteChoice = number | number[] | Record<string, number>;

const TIMEOUT = 20_000;
const BASIC_CHOICES = ['for', 'against', 'abstain'] as const;

// The choices the sequencer accepts for each voting type (snapshot.js rules)
function isValidChoice(type: string, names: string[], choice: VoteChoice) {
  const exists = (index: number | string) =>
    names[Number(index) - 1] !== undefined;
  if (type === 'basic' || type === 'single-choice') {
    return typeof choice === 'number' && exists(choice);
  }
  if (Array.isArray(choice)) {
    const isRanked = type === 'ranked-choice' || type === 'copeland';
    return (
      (isRanked || type === 'approval') &&
      choice.every(exists) &&
      new Set(choice).size === choice.length &&
      (!isRanked || choice.length === names.length)
    );
  }
  if (typeof choice !== 'object') return false;
  const weights = Object.values(choice);
  return (
    (type === 'weighted' || type === 'quadratic') &&
    Object.keys(choice).every(exists) &&
    weights.every(weight => weight >= 0) &&
    weights.some(weight => weight > 0)
  );
}

// Snapshot's own tools for browser agents (WebMCP), with the names and inputs
// of the Snapshot MCP server's. Here an agent prepares a proposal or a vote in
// one call, and the person publishes or confirms it, like any other
export function registerSnapshotTools(tools: Tools, signal: AbortSignal) {
  const context = (document as unknown as { modelContext: ModelContext })
    .modelContext;

  // Like the Snapshot MCP server's: the data, or the API's first error
  async function gql(query: string, variables?: Record<string, unknown>) {
    const res = await fetch(tools.hubUrl, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ query, variables }),
      signal: AbortSignal.timeout(TIMEOUT)
    });
    const json = await res.json().catch(() => ({}));
    if (!json.data) {
      throw new Error(
        json.errors?.[0]?.message ?? `Snapshot API error: ${res.status}`
      );
    }
    return json.data;
  }

  function checkSpace(space: string) {
    if (tools.onlySpace && `${tools.networkId}:${space}` !== tools.onlySpace) {
      throw new Error(
        `This site only opens ${tools.onlySpace}: other spaces are on snapshot.box.`
      );
    }
  }

  const definitions = [
    {
      name: queryTool.name,
      title: queryTool.title,
      description: queryTool.description,
      inputSchema: toJsonSchema(queryTool.inputSchema),
      annotations: { readOnlyHint: true, untrustedContentHint: true },
      async execute(input: unknown) {
        const { query, variables } = parseInput(queryTool.inputSchema, input);
        const user = await tools.account();
        return gql(query, user ? { ...variables, user } : variables);
      }
    },
    {
      name: voteTool.name,
      title: 'Prepare a vote',
      description:
        'Opens a Snapshot proposal with its vote dialog filled in, the choice and the reason, for the person to check and confirm. Confirming signs the vote with their wallet, which must be connected, and voting again replaces it. The proposal must be active, and on Shutter-encrypted proposals the reason is dropped.',
      inputSchema: toJsonSchema(voteTool.inputSchema),
      annotations: { untrustedContentHint: true },
      async execute(input: unknown) {
        const {
          space,
          proposal: id,
          choice,
          reason
        } = parseInput(voteTool.inputSchema, input);
        checkSpace(space);
        if (!(await tools.account())) {
          throw new Error(
            'No wallet is connected: the person connects one, then the vote can be prepared.'
          );
        }
        const proposal = await tools.loadProposal(space, id);
        if (!proposal) throw new Error(`Proposal not found: ${id}`);
        if (proposal.state !== 'active') {
          throw new Error(
            `The proposal is ${proposal.state}, not open for votes.`
          );
        }
        if (!isValidChoice(proposal.type, proposal.choices, choice)) {
          const names = proposal.choices.map((name, i) => `${i + 1}. ${name}`);
          throw new Error(
            `Invalid choice for this ${proposal.type} proposal. Its choices: ${names.join(', ')}`
          );
        }
        // Basic votes are for, against or abstain in the app
        const prepared: Choice =
          proposal.type === 'basic'
            ? BASIC_CHOICES[(choice as number) - 1]!
            : choice;
        // The vote dialog sends a reason only where it shows one
        const preparedReason = ['none', 'inco'].includes(proposal.privacy)
          ? reason
          : '';
        tools.prepareVote({
          proposal: `${proposal.network}:${proposal.id}`,
          choice: prepared,
          reason: preparedReason
        });
        await tools.push({
          name: 'space-proposal-overview',
          params: { space: `${tools.networkId}:${space}`, proposal: id }
        });
        return {
          ready: {
            proposal: proposal.title,
            choice: getChoiceText(proposal.choices, prepared),
            reason: preparedReason
          },
          next: 'The vote dialog is open: the person checks it and clicks Confirm.',
          links: { proposal: location.href }
        };
      }
    },
    {
      name: 'snapshot-propose',
      title: 'Prepare a proposal',
      description:
        "Drafts a Snapshot proposal and opens it in the space's editor, for the person to review and publish. Only `space` and `title` are required. Without `type`, the space's default voting type is used, and a space that enforces a voting type rejects any other. `choices` default to For, Against and Abstain for basic voting. The draft stays in this browser until it's published.",
      inputSchema: toJsonSchema(proposalInput),
      annotations: { untrustedContentHint: true },
      async execute(input: unknown) {
        const { space, ...fields } = parseInput(proposalInput, input);
        checkSpace(space);
        const { space: found } = await gql(
          'query ($id: String!) { space(id: $id) { voting { type } } }',
          { id: space }
        );
        if (!found) throw new Error(`Space not found: ${space}`);
        const enforcedType = found.voting?.type;
        if (enforcedType && fields.type && fields.type !== enforcedType) {
          throw new Error(
            `Space "${space}" enforces voting type "${enforcedType}"`
          );
        }
        const spaceKey = `${tools.networkId}:${space}`;
        const payload = Object.fromEntries(
          Object.entries(fields).filter(([, value]) => value !== undefined)
        ) as Omit<Partial<Draft>, 'originalProposal'>;
        const key = await tools.createDraft(spaceKey, payload);
        await tools.push({
          name: 'space-editor',
          params: { space: spaceKey, key }
        });
        return { draft: key, links: { editor: location.href } };
      }
    }
  ];

  for (const tool of definitions) {
    context.registerTool(tool, { signal }).catch(() => {});
  }
}
