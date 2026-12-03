import { starknetNetworks } from '@snapshot-labs/sx';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { getNetwork } from '@/networks';
import { createStrategyPicker } from '@/networks/common/helpers';

const { MerkleWhitelist, ERC20Votes, ...storageProofStrategies } =
  starknetNetworks.sn.Strategies;
const { StarkTx } = starknetNetworks.sn.Authenticators;
const VOTER = '0xCDdE185Eb004E1cDb10444eEbcd3cf83D300080E';
const TOKEN = '0xca14007eff0db1f8135f4c25b34de49ab0d42766';

function createMetadata(payload: unknown) {
  return {
    id: '',
    name: '',
    description: '',
    decimals: 18,
    symbol: 'STRK',
    token: TOKEN,
    payload: JSON.stringify(payload)
  };
}

describe('Starknet actions', () => {
  const { actions, helpers } = getNetwork('sn');

  afterEach(() => {
    vi.restoreAllMocks();
  });

  describe('getVotingPower', () => {
    it('should ignore the Herodotus storage proof strategies', async () => {
      const fetchSpy = vi.spyOn(globalThis, 'fetch');
      const strategies = Object.values(storageProofStrategies);
      const metadata = createMetadata({ contractAddress: TOKEN, slotIndex: 8 });

      const votingPowers = await actions.getVotingPower(
        '0x009fedaf0d7a480d21a27683b0965c0f8ded35b3f1cac39827a25a06a8a682a4',
        strategies,
        strategies.map(() => `${TOKEN},0x8,0x0`),
        strategies.map(() => metadata),
        VOTER,
        { at: 1796127265, chainId: 1 }
      );

      expect(strategies).toHaveLength(6);
      expect(votingPowers).toEqual(
        strategies.map(address => ({
          address,
          value: 0n,
          cumulativeDecimals: 18,
          displayDecimals: 18,
          symbol: 'STRK',
          token: TOKEN
        }))
      );
      expect(fetchSpy).not.toHaveBeenCalled();
    });

    it('should keep the voting power of the other strategies', async () => {
      const fetchSpy = vi.spyOn(globalThis, 'fetch');
      const whitelist = createMetadata({
        tree: [{ type: 1, address: VOTER, votingPower: '9259259260' }]
      });

      const votingPowers = await actions.getVotingPower(
        '0x009fedaf0d7a480d21a27683b0965c0f8ded35b3f1cac39827a25a06a8a682a4',
        [storageProofStrategies.OZVotesStorageProof, MerkleWhitelist],
        [`${TOKEN},0x8,0x0`, '0x1'],
        [createMetadata({ contractAddress: TOKEN, slotIndex: 8 }), whitelist],
        VOTER,
        { at: 1796127265, chainId: 1 }
      );

      expect(votingPowers.map(votingPower => votingPower.value)).toEqual([
        0n,
        9259259260n
      ]);
      expect(fetchSpy).not.toHaveBeenCalled();
    });
  });

  describe('pickAuthenticatorAndStrategies', () => {
    const pickAuthenticatorAndStrategies = createStrategyPicker({ helpers });
    const params = {
      authenticators: [StarkTx],
      connectorType: 'argentx' as const,
      isContract: false,
      hasReason: false
    };

    it('should leave the Herodotus strategies out and keep the indices of the others', () => {
      const { strategies } = pickAuthenticatorAndStrategies({
        ...params,
        strategies: [
          ERC20Votes,
          storageProofStrategies.OZVotesStorageProof,
          MerkleWhitelist,
          storageProofStrategies.EVMSlotValueV2,
          MerkleWhitelist
        ],
        strategiesIndices: [20, 21, 33, 34, 36]
      });

      expect(strategies).toEqual([
        { address: ERC20Votes, index: 20, paramsIndex: 0 },
        { address: MerkleWhitelist, index: 33, paramsIndex: 2 },
        { address: MerkleWhitelist, index: 36, paramsIndex: 4 }
      ]);
    });

    it('should not support a proposal with Herodotus strategies only', () => {
      expect(() =>
        pickAuthenticatorAndStrategies({
          ...params,
          strategies: Object.values(storageProofStrategies),
          strategiesIndices: [0, 1, 2, 3, 4, 5]
        })
      ).toThrow('Unsupported space');
    });
  });
});
