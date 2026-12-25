import fetchLeaderboards from '../../src/graphql/operations/leaderboards';
import db from '../../src/helpers/mysql';

jest.mock('../../src/helpers/mysql', () => ({
  __esModule: true,
  default: { queryAsync: jest.fn() }
}));

const queryAsync = db.queryAsync as jest.Mock;

async function getOrder(args) {
  queryAsync.mockResolvedValueOnce([]);

  await fetchLeaderboards(null, { first: 20, skip: 0, ...args });

  const [sql] = queryAsync.mock.lastCall;
  return sql.replace(/\s+/g, ' ').match(/ORDER BY (.*) LIMIT/)[1];
}

describe('leaderboards resolver order', () => {
  beforeEach(() => queryAsync.mockReset());

  it.each([
    ['DESC', {}],
    ['ASC', { orderDirection: 'asc' }]
  ])(
    'matches the space index within one space (%s)',
    async (direction, args) => {
      // Must stay the columns of idx_leaderboard_on_space_mixed, in one
      // direction, or MySQL sorts every user of the space.
      expect(await getOrder({ where: { space: 'ens.eth' }, ...args })).toBe(
        ['vote_count', 'proposal_count', 'last_vote', 'user']
          .map(field => `l.${field} ${direction}`)
          .join(', ')
      );
    }
  );

  it('still orders one space by vp_value when asked to', async () => {
    expect(
      await getOrder({ where: { space: 'ens.eth' }, orderBy: 'vp_value' })
    ).toBe(
      'l.vp_value DESC, l.vote_count DESC, l.proposal_count DESC, l.last_vote DESC, l.user DESC'
    );
  });

  it.each([
    ['no filter', {}],
    ['several spaces', { space_in: ['ens.eth', 'gmx.eth'] }]
  ])('keeps vp_value as the last tie-break with %s', async (_label, where) => {
    expect(await getOrder({ where })).toBe(
      'l.vote_count DESC, l.proposal_count DESC, l.last_vote DESC, l.user DESC, l.vp_value DESC'
    );
  });
});
