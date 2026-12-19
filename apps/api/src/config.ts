export const UI_URL = process.env.UI_URL || 'https://snapshot.box';

export const MANA_URL =
  process.env.VITE_MANA_URL || 'https://mana.snapshot.box';

const BROVIDER_URL = 'https://rpc.brovider.xyz';
// Keycard key of this service, so brovider knows the requests are ours
const BROVIDER_API_KEY = process.env.BROVIDER_API_KEY;

export const getRpcUrl = (id: string | number) =>
  `${BROVIDER_URL}/${id}?client=api${
    BROVIDER_API_KEY ? `&apiKey=${BROVIDER_API_KEY}` : ''
  }`;

/**
 * Array of enabled networks. Can be defined using ENABLED_NETWORKS environment variable
 * with comma-separated list of network names.
 */
export const ENABLED_NETWORKS = process.env.ENABLED_NETWORKS
  ? process.env.ENABLED_NETWORKS.split(',')
  : null;
