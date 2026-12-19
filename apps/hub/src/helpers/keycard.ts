import { Keycard } from '@snapshot-labs/keycard';
import { sendError } from './utils';

const keycard = new Keycard({
  app: 'snapshot-hub',
  secret: process.env.KEYCARD_SECRET || '',
  URL: process.env.KEYCARD_URL || 'https://keycard.snapshot.org'
});
// Our `public` key in Keycard: requests without a key are counted under it
const PUBLIC_API_KEY = process.env.PUBLIC_API_KEY ?? '';

const checkKeycard = async (req, res, next) => {
  const apiKey = req.headers['x-api-key'] || req.query.apiKey;
  // Count only: the per-IP rate limit still applies to them
  if (!apiKey) keycard.logReq(PUBLIC_API_KEY);
  if (apiKey && keycard.configured) {
    const keycardData = keycard.logReq(apiKey);
    if (!keycardData.valid) return sendError(res, 'invalid api key', 401);

    res.locals.keycardData = keycardData;
    res.set('X-Api-Key-Limit', keycardData.limit);
    res.set('X-Api-Key-Remaining', keycardData.remaining);
    res.set('X-Api-Key-Reset', keycardData.reset);
  }
  return next();
};

export { checkKeycard };
