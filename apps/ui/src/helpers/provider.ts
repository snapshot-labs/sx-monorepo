import { StaticJsonRpcProvider } from '@ethersproject/providers';

const BROVIDER_URL = 'https://rpc.brovider.xyz';
// Keycard key of the UI, so brovider counts its requests. Public: it ships in
// the bundle, so deleting it would break every visitor's RPC calls
const BROVIDER_API_KEY = import.meta.env.VITE_BROVIDER_API_KEY;

export function getRpcUrl(path: string | number): string {
  return `${BROVIDER_URL}/${path}?client=ui${
    BROVIDER_API_KEY ? `&apiKey=${BROVIDER_API_KEY}` : ''
  }`;
}

const providers: Record<number, StaticJsonRpcProvider | undefined> = {};

export function getProvider(networkId: number): StaticJsonRpcProvider {
  const url = getRpcUrl(networkId);

  let provider = providers[networkId];

  if (!provider) {
    provider = new StaticJsonRpcProvider({ url, timeout: 25000 }, networkId);
    providers[networkId] = provider;
  }

  return provider;
}
