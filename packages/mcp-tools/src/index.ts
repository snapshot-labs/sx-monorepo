import { z } from 'zod';

// Tools offered both by the Snapshot MCP server and by snapshot.box to
// browser agents (WebMCP): the same names, words and inputs

const VOTE_TYPES = [
  'basic',
  'single-choice',
  'approval',
  'ranked-choice',
  'weighted',
  'quadratic'
] as const;

export const queryTool = {
  name: 'snapshot-query',
  title: 'Query Snapshot data',
  description:
    'Runs a GraphQL query against the Snapshot Hub GraphQL API (docs: https://docs.snapshot.box/tools/api). The connected user\'s address is bound to the `$user` variable (declared as `$user: String!`), and any `user` passed in `variables` is overwritten. Useful fields: `spaces(where: { search })` finds spaces by name (ids are slugs like "ens.eth", not names); `proposals(where: { space_in, state })` and `proposals(where: { title_contains })` list proposals; `vp(voter: $user, space, proposal)` returns voting power; `user(id: $user) { name about }` returns the user\'s profile. Timestamps are unix seconds UTC.',
  inputSchema: {
    query: z.string().describe('GraphQL query string'),
    variables: z
      .record(z.string(), z.unknown())
      .optional()
      .describe('GraphQL variables')
  }
};

export const voteTool = {
  name: 'snapshot-vote',
  title: 'Vote on a proposal',
  // Each side adds how the vote gets signed
  description:
    'Casts a vote on a Snapshot proposal. Voting again on the same proposal replaces the previous vote. The proposal\'s `type` and `privacy` are fetched and applied automatically; on Shutter-encrypted proposals the reason is dropped. The proposal must be active (`state: "active"`) and the user must have voting power (`vp(voter: $user, space, proposal).vp > 0`).',
  inputSchema: {
    space: z.string().describe('Space ID (e.g. "ens.eth")'),
    proposal: z.string().describe('Proposal ID (hex string)'),
    choice: z
      .union([
        z.number(),
        z.array(z.number()),
        z.record(z.string(), z.number())
      ])
      .describe(
        'Vote choice. Number for single-choice/basic, array for approval/ranked-choice, object for weighted/quadratic'
      ),
    reason: z
      .string()
      .default('')
      .describe('Reason for the vote (ignored on shutter-encrypted proposals)')
  }
};

/** The inputs of a proposal: the MCP publishes it, snapshot.box drafts it */
export const proposalInput = {
  space: z.string().describe('Space ID slug (e.g. "ens.eth")'),
  title: z.string().min(1).describe('Proposal title'),
  body: z.string().default('').describe('Proposal body (markdown)'),
  discussion: z.string().default('').describe('Discussion link (optional)'),
  type: z
    .enum(VOTE_TYPES)
    .optional()
    .describe(
      'Voting type. Defaults to the space\'s enforced type, or "basic" if the space allows any.'
    ),
  choices: z
    .array(z.string().min(1))
    .optional()
    .describe(
      'Vote choices. Defaults to ["For","Against","Abstain"] for "basic". Required for other types.'
    ),
  labels: z
    .array(z.string())
    .default([])
    .describe('Proposal label IDs (optional)')
};

/** The JSON Schema of a tool's inputs, for WebMCP: those with a default are optional */
export function toJsonSchema(shape: z.ZodRawShape) {
  return z.toJSONSchema(z.object(shape), { io: 'input' });
}

/** A WebMCP call's inputs, checked and with their defaults */
export function parseInput<T extends z.ZodRawShape>(shape: T, input: unknown) {
  return z.object(shape).parse(input);
}
