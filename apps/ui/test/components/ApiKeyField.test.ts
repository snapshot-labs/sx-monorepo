// @vitest-environment happy-dom
import { createAgent } from '@ui-sdk/vue/agent';
import { mount } from '@vue/test-utils';
import { expect, it } from 'vitest';
import { h, nextTick } from 'vue';
import { UiButton, UiModal } from '@snapshot-labs/tune';
import ApiKeyField from '@/components/ApiKeyField.vue';

// Like the modal that shows a new key: an agent reads the dialog's text
it('keeps an API key out of what a browser agent reads or presses', async () => {
  const key = 'sk-agent-secret-0123456789';
  const wrapper = mount(
    {
      render: () =>
        h(
          UiModal,
          { open: true },
          {
            header: () => h('h3', 'API key'),
            default: () => h(ApiKeyField, { value: key }),
            footer: () => h(UiButton, () => 'Done')
          }
        )
    },
    { attachTo: document.body }
  );
  await nextTick();
  const agent = createAgent();

  const seen = JSON.stringify(agent.snapshot());
  expect(seen).toContain('Done');
  expect(seen).not.toContain(key);
  expect(seen).not.toContain('Copy API key');
  expect(JSON.stringify(await agent.query({ text: key }))).not.toContain(key);
  const copy = await agent.act({
    steps: [{ ref: 'Copy API key', action: 'press' }]
  });
  expect(copy.ok).toBe(false);

  wrapper.unmount();
});
