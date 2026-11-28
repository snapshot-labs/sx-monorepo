// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { registerSnapshotTools } from '@/helpers/snapshotAgentTools';
import { Proposal } from '@/types';

type Tool = {
  name: string;
  inputSchema: { properties: Record<string, unknown> };
  execute: (input: unknown) => Promise<unknown>;
};

const proposal = {
  id: '0x1',
  network: 's',
  state: 'active',
  title: 'Pick a mascot',
  choices: ['Alice', 'Bob', 'Carol']
} as unknown as Proposal;

function setup() {
  const tools: Record<string, Tool> = {};
  const registerTool = vi.fn<
    (tool: Tool, options: { signal: AbortSignal }) => Promise<void>
  >(async tool => {
    tools[tool.name] = tool;
  });
  Object.assign(document, { modelContext: { registerTool } });
  const deps = {
    account: vi.fn(() => '0xabc'),
    hubUrl: 'https://hub.test/graphql',
    networkId: 's',
    loadProposal: vi.fn(async () => proposal),
    prepareVote: vi.fn(),
    createDraft: vi.fn(async () => 'key1'),
    push: vi.fn(async () => undefined)
  };
  const controller = new AbortController();
  registerSnapshotTools(deps, controller.signal);
  return { tools, deps, registerTool, controller };
}

describe('registerSnapshotTools', () => {
  beforeEach(() => {
    vi.stubGlobal('fetch', vi.fn());
    // happy-dom has no AbortSignal.timeout, which browsers have
    AbortSignal.timeout ??= () => new AbortController().signal;
  });
  afterEach(() => {
    vi.unstubAllGlobals();
    Reflect.deleteProperty(document, 'modelContext');
  });

  it('registers the three tools with JSON schemas, until aborted', () => {
    const { tools, registerTool, controller } = setup();

    expect(Object.keys(tools).sort()).toEqual([
      'snapshot-draft-proposal',
      'snapshot-prepare-vote',
      'snapshot-query'
    ]);
    expect(
      Object.keys(tools['snapshot-prepare-vote']!.inputSchema.properties)
    ).toEqual(['space', 'proposal', 'choice', 'reason']);
    expect(registerTool.mock.calls[0]![1]).toEqual({
      signal: controller.signal
    });
  });

  it('drafts a proposal and opens it in the editor', async () => {
    const { tools, deps } = setup();

    const result = await tools['snapshot-draft-proposal']!.execute({
      space: 'ens.eth',
      title: 'Fund the docs',
      type: 'single-choice',
      choices: ['Yes', 'No']
    });

    expect(deps.createDraft).toHaveBeenCalledWith('s:ens.eth', {
      title: 'Fund the docs',
      body: '',
      discussion: '',
      type: 'single-choice',
      choices: ['Yes', 'No'],
      labels: []
    });
    expect(deps.push).toHaveBeenCalledWith({
      name: 'space-editor',
      params: { space: 's:ens.eth', key: 'key1' }
    });
    expect(result).toMatchObject({ draft: 'key1' });
  });

  it('refuses a draft without a title or with an unknown voting type', async () => {
    const { tools, deps } = setup();
    const draft = tools['snapshot-draft-proposal']!;

    await expect(draft.execute({ space: 'ens.eth' })).rejects.toThrow();
    await expect(
      draft.execute({ space: 'ens.eth', title: 'A', type: 'lottery' })
    ).rejects.toThrow();
    expect(deps.createDraft).not.toHaveBeenCalled();
  });

  it('opens the proposal with the vote ready for the person to confirm', async () => {
    const { tools, deps } = setup();

    const result = await tools['snapshot-prepare-vote']!.execute({
      space: 'ens.eth',
      proposal: '0x1',
      choice: [2, 1]
    });

    expect(deps.loadProposal).toHaveBeenCalledWith('ens.eth', '0x1');
    expect(deps.prepareVote).toHaveBeenCalledWith({
      proposal: 's:0x1',
      choice: [2, 1],
      reason: ''
    });
    expect(deps.push).toHaveBeenCalledWith({
      name: 'space-proposal-overview',
      params: { space: 's:ens.eth', proposal: '0x1' }
    });
    expect(result).toMatchObject({
      ready: { proposal: 'Pick a mascot', choice: 'Bob, Alice', reason: '' }
    });
  });

  it('refuses a missing or closed proposal', async () => {
    const { tools, deps } = setup();
    const prepare = tools['snapshot-prepare-vote']!;
    const input = { space: 'ens.eth', proposal: '0x1', choice: 1 };

    deps.loadProposal.mockResolvedValueOnce(null as unknown as Proposal);
    await expect(prepare.execute(input)).rejects.toThrow('Proposal not found');
    deps.loadProposal.mockResolvedValueOnce({
      ...proposal,
      state: 'closed'
    } as Proposal);
    await expect(prepare.execute(input)).rejects.toThrow('not open for votes');
    expect(deps.prepareVote).not.toHaveBeenCalled();
  });

  it('queries the hub with the account bound to $user', async () => {
    const { tools } = setup();
    vi.mocked(fetch).mockResolvedValue(
      new Response(JSON.stringify({ data: { ok: true } }))
    );

    const result = await tools['snapshot-query']!.execute({
      query: 'query ($user: String!) { user(id: $user) { name } }',
      variables: { user: 'someone else', first: 1 }
    });

    expect(result).toEqual({ data: { ok: true } });
    const [url, init] = vi.mocked(fetch).mock.calls[0]!;
    expect(url).toBe('https://hub.test/graphql');
    expect(JSON.parse(init!.body as string).variables).toEqual({
      user: '0xabc',
      first: 1
    });
  });

  it('reports a hub error instead of an empty answer', async () => {
    const { tools } = setup();
    vi.mocked(fetch).mockResolvedValue(new Response('', { status: 502 }));

    await expect(
      tools['snapshot-query']!.execute({ query: '{ spaces { id } }' })
    ).rejects.toThrow('502');
  });
});
