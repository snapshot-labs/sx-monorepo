// Read when the provider helper loads
process.env.KEYCARD_API_KEY = 'key';

const mockGetSpaceUri = jest.fn();
const mockGetSpaceController = jest.fn();

jest.mock('@snapshot-labs/snapshot.js', () => {
  const originalModule = jest.requireActual('@snapshot-labs/snapshot.js');

  return {
    ...originalModule,
    utils: {
      ...originalModule.utils,
      getSpaceUri: (...args: unknown[]) => mockGetSpaceUri(...args),
      getSpaceController: (...args: unknown[]) =>
        mockGetSpaceController(...args)
    }
  };
});

jest.mock('@snapshot-labs/snapshot-sentry', () => ({
  capture: jest.fn()
}));

import poke from '../../../src/helpers/poke';
import {
  EvmProvider,
  getProvider,
  PROVIDER_OPTIONS,
  StarknetProvider
} from '../../../src/helpers/provider';
import { getSpaceController } from '../../../src/helpers/utils';

describe('getProvider()', () => {
  it('sends the Keycard key with EVM requests', () => {
    const { url, headers } = (getProvider('1') as EvmProvider).connection;

    expect(url).toMatch(/\/1$/);
    expect(headers).toEqual({ 'x-api-key': 'key' });
  });

  it('sends the Keycard key with Starknet requests', () => {
    const { nodeUrl, headers } = (
      getProvider('0x534e5f4d41494e') as StarknetProvider
    ).channel;

    expect(nodeUrl).toMatch(/\/sn$/);
    expect(headers).toMatchObject({ 'x-api-key': 'key' });
  });
});

describe('PROVIDER_OPTIONS call sites', () => {
  const DEFAULT_NETWORK = process.env.DEFAULT_NETWORK ?? '1';

  it('poke() sends the Keycard key with the ENS space URI lookup', async () => {
    mockGetSpaceUri.mockRejectedValueOnce(new Error('boom'));

    await expect(poke('test.eth')).rejects.toMatch(
      'unable to resolve space uri'
    );
    expect(mockGetSpaceUri).toHaveBeenCalledWith(
      'test.eth',
      DEFAULT_NETWORK,
      PROVIDER_OPTIONS
    );
  });

  it('getSpaceController() sends the Keycard key with the space controller lookup', async () => {
    mockGetSpaceController.mockResolvedValueOnce('0xcontroller');

    await expect(getSpaceController('test.eth')).resolves.toBe('0xcontroller');
    expect(mockGetSpaceController).toHaveBeenCalledWith(
      'test.eth',
      DEFAULT_NETWORK,
      PROVIDER_OPTIONS
    );
  });

  it.each(['aavegotchi.eth', 'AAVEGOTCHI.ETH'])(
    'getSpaceController() returns no controller for the locked space %s',
    async space => {
      mockGetSpaceController.mockClear();

      await expect(getSpaceController(space)).resolves.toBe(
        '0x0000000000000000000000000000000000000000'
      );
      expect(mockGetSpaceController).not.toHaveBeenCalled();
    }
  );
});
