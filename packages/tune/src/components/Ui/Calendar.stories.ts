import dayjs from 'dayjs';
import type { Meta, StoryObj } from '@storybook/vue3-vite';
import { ref } from 'vue';
import Calendar from './Calendar.vue';

const meta = {
  title: 'Ui/Calendar',
  component: Calendar,
  tags: ['autodocs']
} satisfies Meta<typeof Calendar>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {
  args: {}
};

export const WithSelectedDate: Story = {
  args: {
    selected: dayjs().unix()
  }
};

export const WithMinimumDate: Story = {
  args: {
    min: dayjs().subtract(7, 'days').unix()
  }
};

export const WithSelectedAndMinimum: Story = {
  args: {
    selected: dayjs().add(3, 'days').unix(),
    min: dayjs().subtract(5, 'days').unix()
  }
};

// Shows the picked timestamp and how many picks, with a minimum on the 10th.
// The pick comes back as the selected day, like in the app's date dialog
export const Interactive: Story = {
  args: {},
  render: () => ({
    components: { Calendar },
    setup: () => ({
      picked: ref<number | undefined>(),
      picks: ref(0),
      min: Math.floor(new Date(2026, 10, 10).getTime() / 1000)
    }),
    template: `
      <div>
        <Calendar :min="min" :selected="picked" @pick="value => { picked = value; picks++ }" />
        <p id="picked" class="mt-3 text-center">Picked {{ picked }}</p>
        <p id="picks" class="text-center">{{ picks }} picks</p>
      </div>
    `
  })
};
