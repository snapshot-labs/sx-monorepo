import { starknetNetworks } from '@snapshot-labs/sx';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { getNetwork } from '@/networks';

describe('Starknet actions', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  describe('getVotingPower', () => {
    it('should ignore the Herodotus storage proof strategies', async () => {
      const fetchSpy = vi.spyOn(globalThis, 'fetch');
      const { actions } = getNetwork('sn');
      const { OZVotesStorageProof, EVMSlotValueV2 } =
        starknetNetworks.sn.Strategies;
      const payload = JSON.stringify({
        contractAddress: '0xca14007eff0db1f8135f4c25b34de49ab0d42766',
        slotIndex: 8
      });
      const metadata = {
        id: '',
        name: '',
        description: '',
        decimals: 18,
        symbol: 'STRK',
        token: '0xca14007eff0db1f8135f4c25b34de49ab0d42766',
        payload
      };

      const votingPowers = await actions.getVotingPower(
        '0x009fedaf0d7a480d21a27683b0965c0f8ded35b3f1cac39827a25a06a8a682a4',
        [OZVotesStorageProof, EVMSlotValueV2],
        ['0xca14007eff0db1f8135f4c25b34de49ab0d42766,0x8,0x0', '0x0,0x0'],
        [metadata, metadata],
        '0xCDdE185Eb004E1cDb10444eEbcd3cf83D300080E',
        { at: 1796127265, chainId: 1 }
      );

      expect(votingPowers).toEqual(
        [OZVotesStorageProof, EVMSlotValueV2].map(address => ({
          address,
          value: 0n,
          cumulativeDecimals: 18,
          displayDecimals: 18,
          symbol: 'STRK',
          token: metadata.token
        }))
      );
      expect(fetchSpy).not.toHaveBeenCalled();
    });
  });
});
