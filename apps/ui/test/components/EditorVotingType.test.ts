// @vitest-environment happy-dom
import { mount } from '@vue/test-utils';
import { expect, it } from 'vitest';
import { nextTick, reactive } from 'vue';
import EditorVotingType from '@/components/EditorVotingType.vue';
import { Draft } from '@/types';

// Drafts are reactive in the editor, and the voting type changes in place
const draft = (type: Draft['type'], choices: string[]) =>
  reactive({ type, choices }) as Draft;

function mountWith(modelValue: Draft) {
  return mount(EditorVotingType, {
    props: { modelValue, votingTypes: ['basic', 'single-choice'] },
    global: { stubs: { teleport: true, ModalSelectVotingType: true } }
  });
}

it('resets the choices when the voting type changes', async () => {
  const proposal = draft('single-choice', ['Yes', 'No']);
  mountWith(proposal);

  proposal.type = 'basic';
  await nextTick();

  expect(proposal.choices).toEqual(['For', 'Against', 'Abstain']);
});

it("keeps another draft's choices when the editor opens it", async () => {
  const wrapper = mountWith(draft('basic', ['For', 'Against', 'Abstain']));
  const other = draft('single-choice', ['Docs site', 'Videos']);

  await wrapper.setProps({ modelValue: other });
  await nextTick();

  expect(other.choices).toEqual(['Docs site', 'Videos']);
});
