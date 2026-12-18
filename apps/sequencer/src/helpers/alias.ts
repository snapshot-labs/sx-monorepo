import db from './mysql';

const DEFAULT_ALIAS_EXPIRY_DAYS = 90;

const TYPES_EXECUTABLE_BY_ALIAS: readonly string[] = [
  'follow',
  'unfollow',
  'subscribe',
  'unsubscribe',
  'profile',
  'statement',
  'vote',
  'vote-array',
  'vote-string',
  'proposal'
];

// Starknet wallets can't sign these offchain messages, so their alias has to.
// EVM accounts sign them with the wallet: a leaked alias key can't edit a pending
// proposal (e.g. swap its treasury transactions) or hide proposals.
const TYPES_EXECUTABLE_BY_STARKNET_ALIAS: readonly string[] = [
  'update-proposal',
  'flag-proposal',
  'delete-proposal'
];

function isStarknetAddress(address: string): boolean {
  return /^0x[0-9a-fA-F]{64}$/.test(address);
}

export async function isExistingAlias(
  address: string,
  alias: string,
  expiryDays = DEFAULT_ALIAS_EXPIRY_DAYS
): Promise<boolean> {
  const results = await db.queryAsync(
    `SELECT 1
      FROM aliases
      WHERE address = ? AND alias = ?
        AND created > UNIX_TIMESTAMP(DATE_SUB(NOW(), INTERVAL ? DAY))
      LIMIT 1`,
    [address, alias, expiryDays]
  );
  return results.length > 0;
}

export async function verifyAlias(type: string, body: any): Promise<void> {
  const { message } = body.data;

  if (body.address === message.from) return;

  const allowed =
    TYPES_EXECUTABLE_BY_ALIAS.includes(type) ||
    (isStarknetAddress(message.from) &&
      TYPES_EXECUTABLE_BY_STARKNET_ALIAS.includes(type));

  if (!allowed) {
    return Promise.reject(`alias not allowed for the type: ${type}`);
  }

  if (!(await isExistingAlias(message.from, body.address))) {
    return Promise.reject('wrong alias');
  }
}
