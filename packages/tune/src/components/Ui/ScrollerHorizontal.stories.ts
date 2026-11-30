import type { Meta, StoryObj } from '@storybook/vue3-vite';
import ScrollerHorizontal from './ScrollerHorizontal.vue';

const meta = {
  title: 'Ui/ScrollerHorizontal',
  component: ScrollerHorizontal,
  tags: ['autodocs'],
  argTypes: {
    withButtons: { control: 'boolean' },
    gradient: {
      control: 'select',
      options: [false, 'sm', 'md', 'xxl']
    }
  }
} satisfies Meta<typeof ScrollerHorizontal>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {
  render: args => ({
    components: { ScrollerHorizontal },
    setup() {
      return { args };
    },
    template: `<ScrollerHorizontal v-bind="args" style="width: 300px;">
      <div style="display: flex; gap: 8px; white-space: nowrap;">
        <span v-for="i in 20" :key="i" style="padding: 8px 16px; background: #f3f4f6; border-radius: 8px;">Item {{ i }}</span>
      </div>
    </ScrollerHorizontal>`
  })
};

export const WithButtons: Story = {
  args: {
    withButtons: true,
    gradient: 'xxl'
  },
  render: args => ({
    components: { ScrollerHorizontal },
    setup() {
      return { args };
    },
    template: `<ScrollerHorizontal v-bind="args" style="width: 300px;">
      <div style="display: flex; gap: 8px; white-space: nowrap;">
        <span v-for="i in 20" :key="i" style="padding: 8px 16px; background: #f3f4f6; border-radius: 8px;">Item {{ i }}</span>
      </div>
    </ScrollerHorizontal>`
  })
};

// Sticky like the proposal tabs: the caller's classes stay on the root
export const Sticky: Story = {
  render: () => ({
    components: { ScrollerHorizontal },
    template: `
      <div class="h-[300px] overflow-auto">
        <ScrollerHorizontal id="sticky" class="sticky" style="top: 20px" with-buttons gradient="xxl">
          <div class="flex space-x-3 min-w-max px-4 border-b">
            <span v-for="i in 20" :key="i" class="py-2">Tab {{ i }}</span>
          </div>
        </ScrollerHorizontal>
        <div class="h-[600px]" />
      </div>
    `
  })
};

// Like the votes table: a minimum width, and a long reason cut with an ellipsis
export const Table: Story = {
  render: () => ({
    components: { ScrollerHorizontal },
    template: `
      <ScrollerHorizontal>
        <div class="min-w-[300px]">
          <div class="flex">
            <span class="grow w-[40%] truncate">${'A long reason that goes on and on. '.repeat(20)}</span>
            <span id="date" class="w-[100px] shrink-0">Date</span>
          </div>
        </div>
      </ScrollerHorizontal>
    `
  })
};
