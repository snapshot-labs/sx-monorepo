// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { registerSnapshotTools } from '@/helpers/snapshotAgentTools';
import { getSdkChoice } from '@/networks/offchain/helpers';
import { Proposal } from '@/types';

type Tool = {
  name: string;
  inputSchema: { properties: Record<string, unknown>; required: string[] };
  execute: (input: unknown) => Promise<unknown>;
};

const proposal = {
  id: '0x1',
  network: 's',
  state: 'active',
  type: 'ranked-choice',
  privacy: 'none',
  title: 'Pick a mascot',
  choices: ['Alice', 'Bob', 'Carol']
} as unknown as Proposal;

function setup(options: { onlySpace?: string } = {}) {
  const tools: Record<string, Tool> = {};
  const registerTool = vi.fn<
    (tool: Tool, options: { signal: AbortSignal }) => Promise<void>
  >(async tool => {
    tools[tool.name] = tool;
  });
  Object.assign(document, { modelContext: { registerTool } });
  const deps = {
    account: vi.fn(async () => '0xabc'),
    hubUrl: 'https://hub.test/graphql',
    networkId: 's',
    ...options,
    loadProposal: vi.fn(async () => proposal),
    prepareVote: vi.fn(),
    createDraft: vi.fn(async () => 'key1'),
    push: vi.fn(async () => undefined)
  };
  const controller = new AbortController();
  registerSnapshotTools(deps, controller.signal);
  return { tools, deps, registerTool, controller };
}

function hubAnswers(body: unknown, status = 200) {
  vi.mocked(fetch).mockResolvedValue(
    new Response(JSON.stringify(body), { status })
  );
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
      'snapshot-propose',
      'snapshot-query',
      'snapshot-vote'
    ]);
    expect(Object.keys(tools['snapshot-vote']!.inputSchema.properties)).toEqual(
      ['space', 'proposal', 'choice', 'reason']
    );
    // Inputs with a default are optional
    expect(tools['snapshot-vote']!.inputSchema.required).toEqual([
      'space',
      'proposal',
      'choice'
    ]);
    expect(tools['snapshot-propose']!.inputSchema.required).toEqual([
      'space',
      'title'
    ]);
    expect(registerTool.mock.calls[0]![1]).toEqual({
      signal: controller.signal
    });
  });

  it('drafts a proposal and opens it in the editor', async () => {
    const { tools, deps } = setup();
    hubAnswers({ data: { space: { voting: { type: null } } } });

    const result = await tools['snapshot-propose']!.execute({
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
    const draft = tools['snapshot-propose']!;

    await expect(draft.execute({ space: 'ens.eth' })).rejects.toThrow();
    await expect(
      draft.execute({ space: 'ens.eth', title: 'A', type: 'lottery' })
    ).rejects.toThrow();
    expect(deps.createDraft).not.toHaveBeenCalled();
  });

  it("refuses a draft for a missing space or a type it doesn't allow", async () => {
    const { tools, deps } = setup();
    const draft = tools['snapshot-propose']!;

    hubAnswers({ data: { space: null } });
    await expect(draft.execute({ space: 'ENS', title: 'A' })).rejects.toThrow(
      'Space not found: ENS'
    );
    hubAnswers({ data: { space: { voting: { type: 'single-choice' } } } });
    await expect(
      draft.execute({ space: 'safe.eth', title: 'A', type: 'basic' })
    ).rejects.toThrow('enforces voting type "single-choice"');
    expect(deps.createDraft).not.toHaveBeenCalled();
  });

  it('opens the proposal with the vote ready for the person to confirm', async () => {
    const { tools, deps } = setup();

    const result = await tools['snapshot-vote']!.execute({
      space: 'ens.eth',
      proposal: '0x1',
      choice: [2, 1, 3],
      reason: 'Bob first.'
    });

    expect(deps.loadProposal).toHaveBeenCalledWith('ens.eth', '0x1');
    expect(deps.prepareVote).toHaveBeenCalledWith({
      proposal: 's:0x1',
      choice: [2, 1, 3],
      reason: 'Bob first.'
    });
    expect(deps.push).toHaveBeenCalledWith({
      name: 'space-proposal-overview',
      params: { space: 's:ens.eth', proposal: '0x1' }
    });
    expect(result).toMatchObject({
      ready: {
        proposal: 'Pick a mascot',
        choice: 'Bob, Alice, Carol',
        reason: 'Bob first.'
      }
    });
  });

  it('prepares a basic vote the way the app casts it', async () => {
    const { tools, deps } = setup();
    deps.loadProposal.mockResolvedValue({
      ...proposal,
      type: 'basic',
      choices: ['For', 'Against', 'Abstain']
    } as Proposal);

    for (const [choice, name, sdkChoice] of [
      [1, 'For', 1],
      [2, 'Against', 2],
      [3, 'Abstain', 3]
    ] as const) {
      const result = await tools['snapshot-vote']!.execute({
        space: 'ens.eth',
        proposal: '0x1',
        choice
      });
      const prepared = deps.prepareVote.mock.lastCall![0].choice;
      expect(getSdkChoice('basic', prepared)).toBe(sdkChoice);
      expect(result).toMatchObject({ ready: { choice: name } });
    }
  });

  it('refuses a choice the proposal would reject', async () => {
    const { tools, deps } = setup();
    const vote = (type: string, choice: unknown) => {
      deps.loadProposal.mockResolvedValueOnce({
        ...proposal,
        type
      } as Proposal);
      return tools['snapshot-vote']!.execute({
        space: 'ens.eth',
        proposal: '0x1',
        choice
      });
    };

    for (const [type, choice] of [
      ['basic', 4],
      ['single-choice', 0],
      ['single-choice', 1.5],
      ['single-choice', [1]],
      ['approval', [1, 1]],
      ['approval', [4]],
      ['ranked-choice', 2],
      ['ranked-choice', [2, 1]],
      ['copeland', [1, 2, 4]],
      ['weighted', { 4: 1 }],
      ['weighted', { 1: 0 }],
      ['quadratic', { 1: -1, 2: 2 }],
      ['quadratic', 1]
    ] as const) {
      await expect(vote(type, choice), `${type} ${choice}`).rejects.toThrow(
        'Its choices: 1. Alice, 2. Bob, 3. Carol'
      );
    }
    expect(deps.prepareVote).not.toHaveBeenCalled();

    for (const [type, choice] of [
      ['approval', []],
      ['copeland', [3, 1, 2]],
      ['weighted', { 1: 1, 3: 0 }]
    ] as const) {
      await expect(vote(type, choice)).resolves.toBeTruthy();
    }
  });

  it('drops the reason where the vote dialog has none', async () => {
    const { tools, deps } = setup();
    deps.loadProposal.mockResolvedValue({
      ...proposal,
      privacy: 'shutter'
    } as Proposal);

    const result = await tools['snapshot-vote']!.execute({
      space: 'ens.eth',
      proposal: '0x1',
      choice: [1, 2, 3],
      reason: 'Hidden.'
    });

    expect(deps.prepareVote.mock.lastCall![0].reason).toBe('');
    expect(result).toMatchObject({ ready: { reason: '' } });
  });

  it('refuses a missing or closed proposal, or no wallet', async () => {
    const { tools, deps } = setup();
    const prepare = tools['snapshot-vote']!;
    const input = { space: 'ens.eth', proposal: '0x1', choice: [1, 2, 3] };

    deps.loadProposal.mockResolvedValueOnce(null as unknown as Proposal);
    await expect(prepare.execute(input)).rejects.toThrow('Proposal not found');
    deps.loadProposal.mockResolvedValueOnce({
      ...proposal,
      state: 'closed'
    } as Proposal);
    await expect(prepare.execute(input)).rejects.toThrow('not open for votes');
    deps.account.mockResolvedValueOnce('');
    await expect(prepare.execute(input)).rejects.toThrow('No wallet');
    expect(deps.prepareVote).not.toHaveBeenCalled();
  });

  it("opens only its own space on a space's domain", async () => {
    const { tools, deps } = setup({ onlySpace: 's:ens.eth' });
    const input = { proposal: '0x1', choice: [1, 2, 3], title: 'A' };

    for (const name of ['snapshot-vote', 'snapshot-propose']) {
      await expect(
        tools[name]!.execute({ ...input, space: 'safe.eth' })
      ).rejects.toThrow('This site only opens s:ens.eth');
    }
    expect(fetch).not.toHaveBeenCalled();
    await expect(
      tools['snapshot-vote']!.execute({ ...input, space: 'ens.eth' })
    ).resolves.toBeTruthy();
    expect(deps.prepareVote).toHaveBeenCalledOnce();
  });

  it('queries the hub with the account bound to $user', async () => {
    const { tools } = setup();
    hubAnswers({ data: { ok: true } });

    const result = await tools['snapshot-query']!.execute({
      query: 'query ($user: String!) { user(id: $user) { name } }',
      variables: { user: 'someone else', first: 1 }
    });

    expect(result).toEqual({ ok: true });
    const [url, init] = vi.mocked(fetch).mock.calls[0]!;
    expect(url).toBe('https://hub.test/graphql');
    expect(JSON.parse(init!.body as string).variables).toEqual({
      user: '0xabc',
      first: 1
    });
  });

  it("reports the hub's error instead of an empty answer", async () => {
    const { tools } = setup();
    const query = () =>
      tools['snapshot-query']!.execute({ query: '{ spaces { idd } }' });

    hubAnswers({ errors: [{ message: 'Cannot query field "idd"' }] }, 400);
    await expect(query()).rejects.toThrow('Cannot query field "idd"');
    hubAnswers({ data: null, errors: [{ message: 'Too many requests' }] });
    await expect(query()).rejects.toThrow('Too many requests');
    vi.mocked(fetch).mockResolvedValue(
      new Response('<html>Bad gateway</html>', { status: 502 })
    );
    await expect(query()).rejects.toThrow('Snapshot API error: 502');
    vi.mocked(fetch).mockRejectedValue(new DOMException('', 'TimeoutError'));
    await expect(query()).rejects.toThrow();
  });
});
