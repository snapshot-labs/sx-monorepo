// @vitest-environment happy-dom
import { createAgent } from '@ui-sdk/vue/agent';
import { mount } from '@vue/test-utils';
import { expect, it } from 'vitest';
import { nextTick } from 'vue';
import InputArray from '@/components/Ui/InputArray.vue';

const definition = {
  type: 'array',
  title: 'Choices',
  sortable: true,
  items: { type: 'string', title: 'Choice' }
};

// Keys an agent read stay on their choice while others move
it('moves the choices an agent read, by their keys, in one step after another', async () => {
  const wrapper = mount(InputArray as any, {
    attachTo: document.body,
    props: {
      definition,
      modelValue: ['Alice', 'Bob', 'Carol'],
      'onUpdate:modelValue': (value: string[]) =>
        wrapper.setProps({ modelValue: value })
    }
  });
  await nextTick();
  const agent = createAgent();

  const [list] = (await agent.query({ within: 'Choices' })) as {
    items: { value: string; label: string }[];
  }[];
  const key = (name: string) =>
    list!.items.find(item => item.label === name)!.value;
  const result = await agent.act({
    steps: [
      { ref: 'Choices', action: 'move', args: [key('Carol'), 0] },
      { ref: 'Choices', action: 'move', args: [key('Bob'), 1] }
    ]
  });

  expect(result.ok, result.error?.message).toBe(true);
  expect((wrapper.props() as { modelValue: string[] }).modelValue).toEqual([
    'Carol',
    'Bob',
    'Alice'
  ]);
  wrapper.unmount();
});
