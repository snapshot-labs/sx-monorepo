// @vitest-environment happy-dom
import { mount } from '@vue/test-utils';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { h, nextTick } from 'vue';
import {
  UiButton,
  UiDropdown,
  UiDropdownItem,
  UiTab,
  UiTabs
} from '@snapshot-labs/tune';
import { registerAgentTools } from '@/helpers/agent';

type Tool = {
  name: string;
  execute: (input: object) => Promise<{ ok: boolean; error?: object }>;
};

const { createAgent } = vi.hoisted(() => ({ createAgent: vi.fn() }));
vi.mock('@ui-sdk/vue/agent', async importOriginal => {
  const actual = await importOriginal<{ createAgent: () => unknown }>();
  createAgent.mockImplementation(actual.createAgent);
  return { ...actual, createAgent };
});

// happy-dom has no idle callbacks: run them right away
const idleNow = (run: () => void) => setTimeout(run);
vi.stubGlobal('requestIdleCallback', idleNow);

function withModelContext() {
  const tools: Record<string, Tool> = {};
  Object.assign(document, {
    modelContext: {
      registerTool: async (tool: Tool) => {
        tools[tool.name] = tool;
      }
    }
  });
  return tools;
}

describe('registerAgentTools', () => {
  afterEach(() => {
    Reflect.deleteProperty(document, 'modelContext');
    createAgent.mockClear();
    vi.stubGlobal('requestIdleCallback', idleNow);
  });

  it('does nothing in a browser without WebMCP', async () => {
    await registerAgentTools();
    Object.assign(document, { modelContext: {} });
    await registerAgentTools();

    expect(createAgent).not.toHaveBeenCalled();
  });

  it('registers without idle callbacks too', async () => {
    vi.stubGlobal('requestIdleCallback', undefined);
    const tools = withModelContext();

    await registerAgentTools();
    expect(Object.keys(tools).sort()).toEqual(['act', 'query', 'snapshot']);
  });

  it('waits until the browser is idle, so the first page comes first', async () => {
    const idle: (() => void)[] = [];
    vi.stubGlobal('requestIdleCallback', (run: () => void) => idle.push(run));
    const tools = withModelContext();

    const registering = registerAgentTools();
    await new Promise(resolve => setTimeout(resolve, 20));
    expect(createAgent).not.toHaveBeenCalled();
    expect(tools).toEqual({});

    idle.forEach(run => run());
    await registering;
    expect(Object.keys(tools).sort()).toEqual(['act', 'query', 'snapshot']);
  });

  it('lets an agent press buttons, except the ones left to the person', async () => {
    const tools = withModelContext();
    await registerAgentTools();
    await nextTick();
    expect(Object.keys(tools).sort()).toEqual(['act', 'query', 'snapshot']);

    const onSave = vi.fn();
    const onDelete = vi.fn();
    const wrapper = mount(
      {
        render: () => [
          h(UiButton, { onClick: onSave }, () => 'Save'),
          h(
            UiButton,
            { 'data-agent-confirm': 'Deletes it for good', onClick: onDelete },
            () => 'Delete'
          )
        ]
      },
      { attachTo: document.body }
    );
    await nextTick();

    const press = (ref: string) =>
      tools.act.execute({ steps: [{ ref, action: 'press' }] });

    expect(await press('Save')).toMatchObject({ ok: true });
    expect(onSave).toHaveBeenCalledOnce();
    expect(await press('Delete')).toMatchObject({
      ok: false,
      error: { step: 0, message: expect.stringContaining('refused') }
    });
    expect(onDelete).not.toHaveBeenCalled();

    wrapper.unmount();
  });
});

describe('marked menu items', () => {
  afterEach(() => {
    Reflect.deleteProperty(document, 'modelContext');
  });

  it('leaves a marked menu item, like Cancel proposal, to the person', async () => {
    // happy-dom has no Web Animations, which the menu waits on to close
    Element.prototype.getAnimations ??= () => [];
    const tools = withModelContext();
    await registerAgentTools();
    await nextTick();

    const onShare = vi.fn();
    const onCancel = vi.fn();
    const wrapper = mount(
      {
        render: () =>
          h(UiDropdown, null, {
            button: () => h(UiButton, { 'aria-label': 'More' }, () => '…'),
            items: () => [
              h(UiDropdownItem, { onClick: onShare }, () => 'Share'),
              h(
                UiDropdownItem,
                {
                  'data-agent-confirm': 'Cancels this proposal for good',
                  onClick: onCancel
                },
                () => 'Cancel proposal'
              )
            ]
          })
      },
      { attachTo: document.body }
    );
    await nextTick();

    const act = (steps: object[]) => tools.act.execute({ steps });
    expect(
      await act([
        { ref: 'More', action: 'press' },
        { ref: 'Share', action: 'press' }
      ])
    ).toMatchObject({ ok: true });
    expect(onShare).toHaveBeenCalledOnce();
    expect(
      await act([
        { ref: 'More', action: 'press' },
        { ref: 'Cancel proposal', action: 'press' }
      ])
    ).toMatchObject({
      ok: false,
      error: { step: 1, message: expect.stringContaining('refused') }
    });
    expect(onCancel).not.toHaveBeenCalled();

    wrapper.unmount();
  });
});

describe('route tabs', () => {
  afterEach(() => {
    Reflect.deleteProperty(document, 'modelContext');
  });

  // A proposal's Overview and Votes: reading them must not wait on each one
  it('refuses link tabs at once, so a read of closed tabs never waits', async () => {
    // Frames take time, like in a browser: the bridge waits for some
    vi.stubGlobal('requestAnimationFrame', (run: FrameRequestCallback) =>
      setTimeout(() => run(performance.now()), 20)
    );
    const tools = withModelContext();
    await registerAgentTools();
    const wrapper = mount(
      {
        render: () =>
          h(UiTabs, { modelValue: 'overview', 'aria-label': 'Proposal' }, () =>
            ['overview', 'votes', 'execution'].map(tab =>
              h(UiTab, { value: tab, to: `#/${tab}` }, () => tab)
            )
          )
      },
      { attachTo: document.body }
    );
    await nextTick();

    const started = performance.now();
    await tools.query.execute({ closed: true });
    expect(performance.now() - started).toBeLessThan(200);
    expect(
      await tools.act.execute({
        steps: [{ ref: 'Proposal', action: 'setValue', args: ['votes'] }]
      })
    ).toMatchObject({ ok: false, error: { step: 0 } });

    wrapper.unmount();
    vi.unstubAllGlobals();
    vi.stubGlobal('requestIdleCallback', idleNow);
  });
});
