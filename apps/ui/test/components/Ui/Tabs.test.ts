// @vitest-environment happy-dom
import { createAgent } from '@ui-sdk/vue/agent';
import { mount } from '@vue/test-utils';
import { afterEach, expect, it } from 'vitest';
import { h, nextTick, ref } from 'vue';
import { UiTab, UiTabs } from '@snapshot-labs/tune';

const agent = createAgent();
const mounted: { unmount: () => void }[] = [];
afterEach(() => mounted.splice(0).forEach(wrapper => wrapper.unmount()));

function tabs(isRoute: boolean) {
  const value = ref<string | number | null | undefined>('overview');
  const clicks: string[] = [];
  const wrapper = mount(
    {
      render: () =>
        h(
          UiTabs,
          {
            modelValue: value.value,
            // Route tabs follow the route, one way, like in the app
            ...(!isRoute && {
              'onUpdate:modelValue': (
                next: string | number | null | undefined
              ) => (value.value = next)
            }),
            'aria-label': 'Proposal'
          },
          () =>
            ['overview', 'votes'].map(tab =>
              h(
                UiTab,
                {
                  value: tab,
                  to: isRoute ? `#/${tab}` : undefined,
                  onClickCapture: (event: Event) => {
                    event.preventDefault();
                    clicks.push(tab);
                  }
                },
                () => (tab === 'overview' ? 'Overview' : 'Votes')
              )
            )
        )
    },
    { attachTo: document.body }
  );
  mounted.push(wrapper);
  return { value: () => value.value, clicks };
}

// Like a proposal's Overview and Votes: reading the page must not open them
it('keeps an agent from selecting route tabs, so its reads never navigate', async () => {
  const route = tabs(true);
  await nextTick();

  await agent.query({ closed: true });
  const picked = await agent.act({
    steps: [{ ref: 'Proposal', action: 'setValue', args: ['votes'] }]
  });

  expect(picked.ok).toBe(false);
  expect(route.clicks).toEqual([]);
  expect(
    document.querySelector('[role=tab][aria-selected=true]')?.textContent
  ).toBe('Overview');
});

it('lets an agent select tabs that are not links', async () => {
  const plain = tabs(false);
  await nextTick();

  const picked = await agent.act({
    steps: [{ ref: 'Proposal', action: 'setValue', args: ['votes'] }]
  });

  expect(picked.ok, picked.error?.message).toBe(true);
  expect(plain.value()).toBe('votes');
});
