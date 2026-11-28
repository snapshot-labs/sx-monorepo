import {
  parseInput,
  proposalInput,
  queryTool,
  toJsonSchema,
  voteTool
} from '@snapshot-labs/mcp-tools';
import { RouteLocationRaw } from 'vue-router';
import { Choice, Draft, Proposal } from '@/types';

type Tools = {
  // The connected account, bound to `$user` in queries
  account: () => string;
  hubUrl: string;
  // The offchain network of the spaces, like `s`
  networkId: string;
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

const TIMEOUT = 20_000;

// The choice by name, so an agent sees what's ready without reading the page
function choiceNames(names: string[], choice: Choice) {
  const name = (index: number | string) => names[Number(index) - 1] ?? index;
  if (typeof choice === 'number') return name(choice);
  if (Array.isArray(choice)) return choice.map(name).join(', ');
  if (typeof choice === 'object') {
    return Object.entries(choice)
      .map(([index, weight]) => `${name(index)}: ${weight}`)
      .join(', ');
  }
  return choice;
}

// Snapshot's own tools for browser agents (WebMCP), with the inputs of the
// Snapshot MCP server's: an agent prepares a proposal or a vote in one call,
// and the person publishes or confirms it, like any other
export function registerSnapshotTools(tools: Tools, signal: AbortSignal) {
  const context = (document as unknown as { modelContext: ModelContext })
    .modelContext;

  const definitions = [
    {
      name: queryTool.name,
      title: queryTool.title,
      description: queryTool.description,
      inputSchema: toJsonSchema(queryTool.inputSchema),
      annotations: { readOnlyHint: true, untrustedContentHint: true },
      async execute(input: unknown) {
        const { query, variables } = parseInput(queryTool.inputSchema, input);
        const user = tools.account();
        const res = await fetch(tools.hubUrl, {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({
            query,
            variables: user ? { ...variables, user } : variables
          }),
          signal: AbortSignal.timeout(TIMEOUT)
        });
        if (!res.ok) throw new Error(`Snapshot API error: ${res.status}`);
        return res.json();
      }
    },
    {
      name: 'snapshot-prepare-vote',
      title: 'Prepare a vote',
      description:
        'Opens a Snapshot proposal with its vote dialog filled in, the choice and the reason, for the person to check and confirm. Confirming signs the vote, and voting again replaces it. The proposal must be active.',
      inputSchema: toJsonSchema(voteTool.inputSchema),
      annotations: { untrustedContentHint: true },
      async execute(input: unknown) {
        const {
          space,
          proposal: id,
          choice,
          reason
        } = parseInput(voteTool.inputSchema, input);
        const proposal = await tools.loadProposal(space, id);
        if (!proposal) throw new Error(`Proposal not found: ${id}`);
        if (proposal.state !== 'active') {
          throw new Error(
            `The proposal is ${proposal.state}, not open for votes.`
          );
        }
        tools.prepareVote({
          proposal: `${proposal.network}:${proposal.id}`,
          choice,
          reason
        });
        await tools.push({
          name: 'space-proposal-overview',
          params: { space: `${tools.networkId}:${space}`, proposal: id }
        });
        return {
          ready: {
            proposal: proposal.title,
            choice: choiceNames(proposal.choices, choice),
            reason
          },
          next: 'The vote dialog is open: the person checks it and clicks Confirm.',
          links: { proposal: location.href }
        };
      }
    },
    {
      name: 'snapshot-draft-proposal',
      title: 'Draft a proposal',
      description:
        "Drafts a Snapshot proposal and opens it in the space's editor, for the person to review and publish. Only `space` and `title` are required. Without `type`, the space's default voting type is used, and a type the space doesn't allow is replaced by an allowed one when the editor opens. `choices` default to For, Against and Abstain for basic voting. The draft stays in this browser until it's published.",
      inputSchema: toJsonSchema(proposalInput),
      annotations: { untrustedContentHint: true },
      async execute(input: unknown) {
        const { space, ...fields } = parseInput(proposalInput, input);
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
