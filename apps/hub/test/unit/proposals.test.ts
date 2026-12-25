import fetchProposals from '../../src/graphql/operations/proposals';
import db from '../../src/helpers/mysql';

jest.mock('../../src/helpers/mysql', () => ({
  __esModule: true,
  default: { queryAsync: jest.fn() }
}));

const queryAsync = db.queryAsync as jest.Mock;

describe('proposals resolver query', () => {
  beforeEach(() => queryAsync.mockReset());

  it('filters, sorts and limits on ids before reading full rows', async () => {
    queryAsync.mockResolvedValueOnce([]);

    await fetchProposals(null, {
      first: 20,
      skip: 40,
      orderBy: 'end',
      orderDirection: 'asc',
      where: {
        space_in: ['ens.eth', 'gmx.eth'],
        title_contains: 'Grant',
        space_verified: true
      }
    });

    const [sql, params] = queryAsync.mock.lastCall;
    const [, page, rest] = sql
      .replace(/\s+/g, ' ')
      .match(
        /FROM \( (SELECT p\.id, p\.end AS sortValue FROM .*) \) page (.*)/
      );

    expect(page).toContain('AND p.space IN (?)');
    expect(page).toContain('AND LOWER(p.title) LIKE ?');
    expect(page).toContain('AND spaces.verified = 1');
    expect(page).toMatch(/ORDER BY p\.end ASC, p\.id ASC LIMIT \?, \?$/);
    expect(params).toEqual([['ens.eth', 'gmx.eth'], '%grant%', 40, 20]);

    // The join does not keep the order of the page, and sorting on p.* columns
    // would copy full rows again.
    expect(rest).toMatch(/ORDER BY page\.sortValue ASC, page\.id ASC $/);
    expect(rest).not.toContain('?');
  });

  it('reports a database failure instead of an empty list', async () => {
    queryAsync.mockRejectedValueOnce(new Error('db down'));

    await expect(fetchProposals(null, { first: 20, skip: 0 })).rejects.toThrow(
      'request failed'
    );
  });
});
