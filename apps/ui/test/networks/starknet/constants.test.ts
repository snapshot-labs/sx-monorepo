import { describe, expect, it } from 'vitest';
import { createConstants } from '@/networks/starknet/constants';
import { StrategyTemplate } from '@/networks/types';

describe('Starknet Constants', () => {
  const constants = createConstants('sn', 'eth', 1);
  const input = `0x04ecc83848a519cc22b0d0ffb70e65ec8dde85d3d13439eff7145d4063cf6b4d:1,0x395ed61716b48dc904140b515e9f682e33330154:2,0x395ed61716b48dc904140b515e9f682e33330154:3,
      0x395ed61716b48dc904140b515e9f682e33330154:4

      0x04ecc83848a519cc22b0d0ffb70e65ec8dde85d3d13439eff7145d4063cf6b4d:5,
,
  `;

  describe('EDITOR_VOTING_STRATEGIES', () => {
    describe('whitelist', () => {
      const strategy = constants.EDITOR_VOTING_STRATEGIES.find(
        s => s.name === 'Whitelist'
      )!;

      describe('generateSummary', () => {
        it('should return the correct number of addresses', () => {
          const summary = strategy.generateSummary!({
            whitelist: input
          });

          expect(summary).toEqual('(5 addresses)');
        });
      });

      describe('generateParams', () => {
        // NOTE: skiping because this calls mana, but this endpoint is not available on prod
        it.skip('should return the encoded value of the whitelist tree root', async () => {
          const summary = await strategy.generateParams!({
            whitelist: input
          });

          expect(summary).toEqual([
            '0x4d1cfb0a286a8f340bf7a0108359a796c5763cf540b55bcc1d049d0ef8f18e8'
          ]);
        });
      });
    });
  });

  describe.each([
    ['sn', 'eth', 1],
    ['sn-sep', 'sep', 11155111]
  ] as const)(
    'Herodotus storage proof strategies on %s',
    (networkId, baseNetworkId, baseChainId) => {
      const constants = createConstants(networkId, baseNetworkId, baseChainId);

      it('should not be supported', () => {
        expect(constants.STORAGE_PROOF_STRATEGIES_TYPES).toHaveLength(6);

        for (const address of constants.STORAGE_PROOF_STRATEGIES_TYPES) {
          expect(constants.SUPPORTED_STRATEGIES[address]).toBeUndefined();
        }
      });

      it('should be hidden from the add-strategy picker', () => {
        const strategies: StrategyTemplate[] =
          constants.EDITOR_VOTING_STRATEGIES;
        const deprecated = strategies.filter(strategy => strategy.deprecated);

        expect(deprecated.map(strategy => strategy.address).sort()).toEqual(
          [...constants.STORAGE_PROOF_STRATEGIES_TYPES].sort()
        );
        expect(deprecated.every(strategy => strategy.warning)).toBe(true);
        expect(
          strategies
            .filter(strategy => !strategy.deprecated)
            .map(strategy => strategy.name)
        ).toEqual(['Whitelist', 'ERC-20 Votes (EIP-5805)']);
      });
    }
  );
});
