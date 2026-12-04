// @vitest-environment happy-dom
import { flushPromises, mount } from '@vue/test-utils';
import { expect, it } from 'vitest';
import { h } from 'vue';
import { UiButton } from '@snapshot-labs/tune';

it("lets the caller's style win over its own size, like a native button", () => {
  const button = mount({
    render: () => h(UiButton, { style: { height: '20px' } }, () => 'Go')
  });
  const link = mount({
    render: () =>
      h(UiButton, { to: '/x', style: { height: '20px' } }, () => 'Go')
  });

  expect((button.element as HTMLElement).style.height).toBe('20px');
  expect((link.element as HTMLElement).style.height).toBe('20px');
});

it('reports a failing click handler and still runs the next press', async () => {
  const errors: unknown[] = [];
  let presses = 0;
  const onClick = () => {
    presses++;
    if (presses === 1) throw new Error('thrown');
    return Promise.reject(new Error('rejected'));
  };
  const wrapper = mount(
    { render: () => h(UiButton, { onClick }, () => 'Go') },
    { global: { config: { errorHandler: err => errors.push(err) } } }
  );

  await wrapper.trigger('click');
  await wrapper.trigger('click');
  await flushPromises();

  expect(presses).toBe(2);
  expect(errors.map(err => (err as Error).message)).toEqual([
    'thrown',
    'rejected'
  ]);
  expect(wrapper.attributes('data-pending')).toBeUndefined();
});
