// @vitest-environment happy-dom
import { QueryClient, VueQueryPlugin } from '@tanstack/vue-query';
import { flushPromises, mount } from '@vue/test-utils';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import ValidatorPicker from '@/components/StakedDelegation/ValidatorPicker.vue';
import Validators from '@/components/StakedDelegation/Validators.vue';
import {
  getValidatorConfigs,
  getVotingPowers
} from '@/helpers/stakedVoteDelegation';
import { loadVotingRecords } from '@/helpers/stakedVoteDelegation/votingRecord';

const STAKER = `0x${'1'.repeat(63)}`;

vi.mock('@/helpers/stakedVoteDelegation', async importOriginal => ({
  ...(await importOriginal<object>()),
  hasVotingPower: () => true,
  getPools: () => ({ block: 1, generatedAt: '', validators: [] }),
  getValidators: () => [
    {
      staker: STAKER,
      name: 'Validator',
      own: 10n ** 18n,
      delegated: 10n ** 18n,
      pools: [],
      commission: 0
    }
  ],
  getValidatorConfigs: vi.fn(),
  getVotingPowers: vi.fn()
}));
vi.mock('@/helpers/stakedVoteDelegation/votingRecord', async original => ({
  ...(await original<object>()),
  loadVotingRecords: vi.fn()
}));
vi.mock('@/helpers/stamp', async original => ({
  ...(await original<object>()),
  getNames: async () => ({})
}));
vi.mock('@/queries/proposals', async original => ({
  ...(await original<object>()),
  useProposalsSummaryQuery: () => ({ data: ref([]), isPending: ref(false) })
}));
vi.mock('@/composables/useSnapshotProfiles', () => ({
  useSnapshotProfiles: () => ({ request: () => {}, getProfile: () => null })
}));

const row = {
  props: ['votingPower', 'record'],
  template: '<i>power:{{ votingPower }} cast:{{ record?.cast }}</i>'
};

// The infinite scroll needs it
vi.stubGlobal(
  'IntersectionObserver',
  class {
    observe() {}
    unobserve() {}
    disconnect() {}
  }
);

let queryClient: QueryClient;

beforeEach(() => {
  queryClient = new QueryClient({
    defaultOptions: { queries: { retryDelay: 0 } }
  });
  vi.mocked(getValidatorConfigs).mockResolvedValue([
    { acceptsDefaultDelegations: true, voteReceiver: STAKER }
  ]);
  vi.mocked(getVotingPowers).mockResolvedValue({ [STAKER]: 1234 });
  vi.mocked(loadVotingRecords).mockResolvedValue({
    [STAKER]: { cast: 7 }
  } as any);
});
afterEach(() => queryClient.clear());

async function settle() {
  for (let i = 0; i < 20; i++) {
    await flushPromises();
    await new Promise(resolve => setTimeout(resolve, 1));
  }
}

async function render(component: any, props: object) {
  const wrapper = mount(component, {
    props,
    global: {
      plugins: [[VueQueryPlugin, { queryClient }]],
      stubs: {
        ValidatorRow: row,
        UiStamp: true
      }
    }
  });
  await settle();
  return wrapper;
}

const failures = [
  ['settings', getValidatorConfigs],
  ['voting power', getVotingPowers]
] as const;

it.each(failures)(
  'validators tab: drops the old numbers when the %s refresh fails',
  async (name, read) => {
    const wrapper = await render(Validators, { account: '' });
    expect(wrapper.text()).toContain('power:1234 cast:7');

    vi.mocked<any>(read).mockRejectedValue(new Error('down'));
    await queryClient.invalidateQueries();
    await settle();

    expect(wrapper.text()).toContain('Could not load');
    expect(wrapper.text()).not.toContain('1234');
    // Records only depend on the settings
    expect(wrapper.text().includes('cast:7')).toBe(name === 'voting power');
    wrapper.unmount();
  }
);

it.each(failures)(
  'picker: drops the old numbers when the %s refresh fails',
  async (_name, read) => {
    const wrapper = await render(ValidatorPicker, { searchValue: '' });
    expect(wrapper.text()).toContain('STRK');

    vi.mocked<any>(read).mockRejectedValue(new Error('down'));
    await queryClient.invalidateQueries();
    await settle();

    expect(wrapper.text()).toContain('Could not load voting power');
    expect(wrapper.text()).toContain('Validator');
    expect(wrapper.text()).not.toContain('STRK');
    wrapper.unmount();
  }
);
