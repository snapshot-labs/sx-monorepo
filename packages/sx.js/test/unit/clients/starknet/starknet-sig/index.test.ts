import { Account } from 'starknet';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { StarknetSig } from '../../../../../src/clients/starknet/starknet-sig';
import { starknetNetworks, starknetSepolia } from '../../../../../src/networks';
import {
  ETH_RPC_URL,
  MANA_URL,
  WHITELIST_SERVER_URL
} from '../../../../constants';
import { starkProvider } from '../../../helpers';

describe('StarknetSig', () => {
  const address =
    '0x7d2f37b75a5e779f7da01c22acee1b66c39e8ba470ee5448f05e1462afcedb4';
  const privateKey = '0xcd613e30d8f16adf91b7584a2265b1f5';

  const account = new Account({
    provider: starkProvider,
    address,
    signer: privateKey
  });

  const client = new StarknetSig({
    starkProvider,
    networkConfig: starknetSepolia,
    ethUrl: ETH_RPC_URL,
    manaUrl: MANA_URL,
    whitelistServerUrl: WHITELIST_SERVER_URL
  });

  beforeAll(() => {
    vi.spyOn(client, 'generateSalt').mockImplementation(() => '0x0');
  });

  afterAll(() => {
    vi.restoreAllMocks();
  });

  const { StarkSig } = starknetNetworks['sn-sep'].Authenticators;
  const { MerkleWhitelist } = starknetNetworks['sn-sep'].Strategies;

  it('should create propose envelope', async () => {
    const envelope = await client.propose({
      signer: account,
      data: {
        space:
          '0x06330d3e48f59f5411c201ee2e9e9ccdc738fb3bb192b0e77e4eda26fa1a22f8',
        authenticator: StarkSig,
        strategies: [
          {
            address: MerkleWhitelist,
            index: 0,
            params: '0x'
          }
        ],
        executionStrategy: {
          addr: '0x040de235a2b53e921d37c2ea2b160750ca2e94f01d709f78f870963559de8fbe',
          params: ['0x101']
        },
        metadataUri: 'ipfs://QmNrm6xKuib1THtWkiN5CKtBEerQCDpUtmgDqiaU2xDmca'
      }
    });

    expect(envelope).toMatchSnapshot();
  });

  it('should create update proposal envelope', async () => {
    const envelope = await client.updateProposal({
      signer: account,
      data: {
        space:
          '0x06330d3e48f59f5411c201ee2e9e9ccdc738fb3bb192b0e77e4eda26fa1a22f8',
        authenticator: StarkSig,
        executionStrategy: {
          addr: '0x040de235a2b53e921d37c2ea2b160750ca2e94f01d709f78f870963559de8fbe',
          params: ['0x101']
        },
        proposal: 1,
        metadataUri: 'ipfs://QmNrm6xKuib1THtWkiN5CKtBEerQCDpUtmgDqiaU2xDmca'
      }
    });

    expect(envelope).toMatchSnapshot();
  });

  it('should create vote envelope', async () => {
    const envelope = await client.vote({
      signer: account,
      data: {
        space:
          '0x06330d3e48f59f5411c201ee2e9e9ccdc738fb3bb192b0e77e4eda26fa1a22f8',
        authenticator: StarkSig,
        strategies: [
          {
            address: MerkleWhitelist,
            index: 0,
            params: '0x'
          }
        ],
        metadataUri: 'ipfs://QmNrm6xKuib1THtWkiN5CKtBEerQCDpUtmgDqiaU2xDmca',
        proposal: 1,
        choice: 1
      }
    });

    expect(envelope).toMatchSnapshot();
  });

  it('should return the relayer result, and throw when it fails', async () => {
    const result = { transaction_hash: '0x1' };
    const error = { code: 500, data: {} };
    vi.spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce(Response.json({ result }))
      .mockResolvedValueOnce(Response.json({ error }, { status: 500 }));

    await expect(client.send({} as any)).resolves.toEqual(result);
    await expect(client.send({} as any)).rejects.toMatchObject({
      message: 'Relayer failed to send the transaction',
      cause: error
    });
  });
});
