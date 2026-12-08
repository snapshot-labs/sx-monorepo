import { createPublicClient, http, PublicClient } from 'viem';
import { describe, expect, it } from 'vitest';
import { PartialConfig } from '../../src/evm/types';
import {
  applyConfig,
  applyProtocolPrefixToWriters,
  getTimestampFromBlock
} from '../../src/evm/utils';

describe('applyProtocolPrefixToWriters', () => {
  it('should apply prefix to writer keys', () => {
    const writers = { createProposal: async () => {}, vote: async () => {} };

    const result = applyProtocolPrefixToWriters('snapshotX', writers);

    expect(Object.keys(result)).toEqual([
      'snapshotX_createProposal',
      'snapshotX_vote'
    ]);
  });
});

describe('applyConfig', () => {
  const mockEvent = { name: 'TestEvent', fn: 'handleTest' };

  it('should merge and prefix sources', () => {
    const target: PartialConfig = {
      sources: [
        {
          start: 0,
          contract: '0x0',
          events: [{ name: 'Existing', fn: 'handleExisting' }]
        }
      ],
      templates: {
        Existing: { events: [{ name: 'Existing', fn: 'handleExisting' }] }
      },
      abis: {}
    };

    const config = {
      sources: [{ start: 0, contract: '0x0', events: [mockEvent] }],
      templates: { NewTemplate: { events: [mockEvent] } },
      abis: { TestAbi: [] }
    };

    const result = applyConfig(target, 'snapshotX', config);

    expect(result).toEqual({
      abis: {
        TestAbi: []
      },
      sources: [
        {
          start: 0,
          contract: '0x0',
          events: [
            {
              fn: 'handleExisting',
              name: 'Existing'
            }
          ]
        },
        {
          start: 0,
          contract: '0x0',
          events: [
            {
              fn: 'snapshotX_handleTest',
              name: 'TestEvent'
            }
          ]
        }
      ],
      templates: {
        Existing: {
          events: [
            {
              fn: 'handleExisting',
              name: 'Existing'
            }
          ]
        },
        NewTemplate: {
          events: [
            {
              fn: 'snapshotX_handleTest',
              name: 'TestEvent'
            }
          ]
        }
      }
    });
  });
});

describe('getTimestampFromBlock', () => {
  it('should return real onchain timestamp for past blocks on native-block chains', async () => {
    const client = createPublicClient({
      transport: http('https://rpc.brovider.xyz/1')
    });

    const actual = await getTimestampFromBlock({
      networkId: 'eth',
      blockNumber: 22294892,
      currentBlockNumber: 22287746,
      currentTimestamp: 1744881215,
      client
    });

    expect(actual).toBe(1744967303n);
  });

  it('should return real onchain timestamp for past blocks on non-native-block chains', async () => {
    const client = createPublicClient({
      transport: http('https://rpc.brovider.xyz/42161')
    });

    const actual = await getTimestampFromBlock({
      networkId: 'arb1',
      blockNumber: 22997779,
      currentBlockNumber: 361494473,
      currentTimestamp: 1753466114,
      client
    });

    expect(actual).toBe(1753466099n);
  });

  it('should estimate the timestamp of a block that does not exist yet from the network block time', async () => {
    const client = {
      getBlock: () => Promise.reject(new Error('block not found'))
    } as unknown as PublicClient;

    // Base Sepolia proposal: 600 blocks of voting, the end block landed 120s after the start block
    const actual = await getTimestampFromBlock({
      networkId: 'basesep',
      blockNumber: 68738869,
      currentBlockNumber: 68738269,
      currentTimestamp: 1796669522,
      client
    });

    expect(actual).toBe(1796669642n);
  });
});
