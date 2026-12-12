// @vitest-environment happy-dom
import { mount } from '@vue/test-utils';
import { expect, it } from 'vitest';
import { h, nextTick, ref } from 'vue';
import { UiButton, UiTooltip } from '@snapshot-labs/tune';

it('keeps a button that turns disabled, so it keeps focus', async () => {
  const isDisabled = ref(false);
  const wrapper = mount(
    {
      render: () =>
        h(UiTooltip, { title: 'Save' }, () =>
          h(UiButton, { 'aria-label': 'Save', disabled: isDisabled.value })
        )
    },
    { attachTo: document.body }
  );
  await nextTick();
  const button = document.querySelector('button[aria-label=Save]');

  isDisabled.value = true;
  await nextTick();
  expect(document.querySelector('button[aria-label=Save]')).toBe(button);
  isDisabled.value = false;
  await nextTick();
  expect(document.querySelector('button[aria-label=Save]')).toBe(button);

  wrapper.unmount();
});
