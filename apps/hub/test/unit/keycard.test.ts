const PUBLIC_KEY = 'p'.repeat(64);
const mockLogReq = jest.fn();

jest.mock('@snapshot-labs/keycard', () => ({
  Keycard: jest.fn(() => ({ configured: true, logReq: mockLogReq }))
}));

// Set first: the helper reads it when it loads
process.env.PUBLIC_API_KEY = PUBLIC_KEY;
const { checkKeycard } = jest.requireActual('../../src/helpers/keycard');

function run(apiKey?: string) {
  const res = {
    locals: {},
    set: jest.fn(),
    status: jest.fn().mockReturnThis(),
    json: jest.fn().mockReturnThis()
  };
  const next = jest.fn();
  checkKeycard({ headers: {}, query: { apiKey } }, res, next);
  return { res, next };
}

describe('checkKeycard', () => {
  it('counts the requests without a key under the public key, without limits', () => {
    mockLogReq.mockReturnValue({ valid: true, rateLimited: true, limit: 1 });
    const { res, next } = run();

    expect(mockLogReq).toHaveBeenCalledWith(PUBLIC_KEY);
    expect(next).toHaveBeenCalled();
    expect(res.locals).toEqual({});
    expect(res.set).not.toHaveBeenCalled();
  });

  it('keeps the limits of a valid key', () => {
    const keycardData = { valid: true, limit: 10, remaining: 9, reset: 1 };
    mockLogReq.mockReturnValue(keycardData);
    const { res, next } = run('abc');

    expect(mockLogReq).toHaveBeenCalledWith('abc');
    expect(next).toHaveBeenCalled();
    expect(res.locals).toEqual({ keycardData });
    expect(res.set).toHaveBeenCalledWith('X-Api-Key-Remaining', 9);
  });

  it('rejects an invalid key', () => {
    mockLogReq.mockReturnValue({ valid: false });
    const { res, next } = run('wrong');

    expect(res.status).toHaveBeenCalledWith(401);
    expect(next).not.toHaveBeenCalled();
  });
});
