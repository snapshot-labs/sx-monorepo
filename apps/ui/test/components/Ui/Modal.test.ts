// @vitest-environment happy-dom
import { mount } from '@vue/test-utils';
import { expect, it } from 'vitest';
import { h, nextTick, ref } from 'vue';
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

it('Escape follows closeable while open, like Payment while it pays', async () => {
  const closeable = ref(true);
  let closes = 0;
  const wrapper = mount(
    {
      render: () =>
        h(
          UiModal,
          { open: true, closeable: closeable.value, onClose: () => closes++ },
          () => 'Body'
        )
    },
    { attachTo: document.body }
  );
  const pressEscape = async () => {
    (document.activeElement ?? document.body).dispatchEvent(
      new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })
    );
    await new Promise(resolve => setTimeout(resolve, 20));
  };
  await nextTick();

  await pressEscape();
  expect(closes).toBe(1);

  closeable.value = false;
  await nextTick();
  await pressEscape();
  expect(closes).toBe(1);

  closeable.value = true;
  await nextTick();
  await pressEscape();
  expect(closes).toBe(2);

  wrapper.unmount();
});
