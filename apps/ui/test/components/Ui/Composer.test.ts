// @vitest-environment happy-dom
import { mount } from '@vue/test-utils';
import { afterEach, expect, it } from 'vitest';
import Composer from '@/components/Ui/Composer.vue';

afterEach(() => localStorage.clear());

const mountComposer = () =>
  mount(Composer, {
    props: { modelValue: '', definition: {} },
    global: {
      stubs: { ComposerMarkdown: true, ComposerVisual: true, Markdown: true }
    }
  });

// lsGet returns {} for a missing key, which isn't a nullish default
it('opens the Markdown editor with Write and Preview when no editor is saved', () => {
  const wrapper = mountComposer();

  expect(wrapper.text()).toContain('Write');
  expect(wrapper.text()).toContain('Preview');
  expect(wrapper.find('[aria-label="Switch to visual editor"]').exists()).toBe(
    true
  );
});

it('keeps the saved editor choice', () => {
  localStorage.setItem('ui.editor', JSON.stringify('visual'));
  const wrapper = mountComposer();

  expect(wrapper.text()).not.toContain('Write');
  expect(
    wrapper.find('[aria-label="Switch to Markdown editor"]').exists()
  ).toBe(true);
});
