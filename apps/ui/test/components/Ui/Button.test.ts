// @vitest-environment happy-dom
import { mount } from '@vue/test-utils';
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
