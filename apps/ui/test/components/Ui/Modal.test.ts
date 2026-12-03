// @vitest-environment happy-dom
import { mount } from '@vue/test-utils';
import { expect, it } from 'vitest';
import { h, nextTick } from 'vue';
import { UiModal } from '@snapshot-labs/tune';

it('puts the caller class on the modal, like hidden behind another one', async () => {
  const wrapper = mount(
    { render: () => h(UiModal, { open: true, class: 'hidden' }, () => 'Body') },
    { attachTo: document.body }
  );
  await nextTick();

  expect(
    document.querySelector('[data-testid=modal]')?.classList.contains('hidden')
  ).toBe(true);

  wrapper.unmount();
});
