import { keccak256 } from '@ethersproject/keccak256';
import { StaticJsonRpcProvider } from '@ethersproject/providers';
import { Wallet } from '@ethersproject/wallet';
import { NETWORK_IDS } from './rpc';

const WALLET_SECRET = process.env.WALLET_SECRET || '';
// Keycard key of this service, so brovider knows the requests are ours
const BROVIDER_API_KEY = process.env.BROVIDER_API_KEY;

export function generateSpaceEvmWallet(
  networkId: string,
  spaceAddress: string
) {
  // Combine the space address and wallet secret to create a unique seed
  const seed = `${networkId}:${spaceAddress}:${WALLET_SECRET}`;
  const privateKey = keccak256(Buffer.from(seed));
  return new Wallet(privateKey);
}

export const createWalletProxy = (chainId: number) => {
  const signers = new Map<string, Wallet>();
  const provider = new StaticJsonRpcProvider(
    {
      url: `https://rpc.brovider.xyz/${chainId}?client=mana`,
      // A header: ethers puts the URL in its error messages
      headers: BROVIDER_API_KEY ? { 'x-api-key': BROVIDER_API_KEY } : undefined
    },
    chainId
  );

  return {
    provider,
    getWallet: (spaceAddress: string) => {
      const normalizedSpaceAddress = spaceAddress.toLowerCase();

      if (!signers.has(normalizedSpaceAddress)) {
        const networkId = NETWORK_IDS.get(chainId);
        if (!networkId) throw new Error(`Unsupported chainId ${chainId}`);
        const wallet = generateSpaceEvmWallet(
          networkId,
          normalizedSpaceAddress
        );
        signers.set(normalizedSpaceAddress, wallet.connect(provider));
      }

      return signers.get(normalizedSpaceAddress) as Wallet;
    }
  };
};
