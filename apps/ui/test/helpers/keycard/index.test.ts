import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import {
  buildUsage,
  filterUsage,
  getActiveSeries,
  getMonthRequests,
  getUsageTotal
} from '@/helpers/keycard';

beforeAll(() => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date('2026-08-25T12:00:00Z'));
});

afterAll(() => {
  vi.useRealTimers();
});

describe('buildUsage', () => {
  it('zero-fills every bucket when there are no rows', () => {
    const daily = buildUsage([], 30, 'day');
    const monthly = buildUsage([], 12, 'month');

    expect(daily).toHaveLength(30);
    expect(monthly).toHaveLength(12);
    expect(daily.every(bucket => bucket.hub === 0 && bucket.score === 0)).toBe(
      true
    );
    expect(daily.at(-1)?.label).toBe('Aug 25');
    expect(monthly.at(-1)?.label).toBe('Aug');
  });

  it('sums rows sharing a period, as returned for multiple keys', () => {
    const buckets = buildUsage(
      [
        { app: 'snapshot-hub', period: '25-08-2026', total: 2 },
        { app: 'snapshot-hub', period: '25-08-2026', total: 3 },
        { app: 'score-api', period: '25-08-2026', total: 7 },
        { app: 'brovider', period: '25-08-2026', total: 11 }
      ],
      30,
      'day'
    );

    expect(buckets.at(-1)).toMatchObject({ hub: 5, score: 7, brovider: 11 });
  });

  it('ignores unknown apps and periods outside the window', () => {
    const buckets = buildUsage(
      [
        { app: 'other-api', period: '25-08-2026', total: 100 },
        { app: 'snapshot-hub', period: '01-01-2020', total: 100 }
      ],
      30,
      'day'
    );

    expect(
      buckets.every(bucket => bucket.hub === 0 && bucket.score === 0)
    ).toBe(true);
  });

  it('matches the API period strings for both units', () => {
    const daily = buildUsage(
      [{ app: 'snapshot-hub', period: '27-07-2026', total: 4 }],
      30,
      'day'
    );
    const monthly = buildUsage(
      [{ app: 'score-api', period: '09-2025', total: 9 }],
      12,
      'month'
    );

    expect(daily[0]).toMatchObject({ label: 'Jul 27', hub: 4 });
    expect(monthly[0]).toMatchObject({ label: 'Sep', score: 9 });
  });
});

describe('getMonthRequests', () => {
  it('sums the current month requests of each key', () => {
    expect(
      getMonthRequests([
        { key: 'a', app: 'snapshot-hub', period: '08-2026', total: 2 },
        { key: 'a', app: 'score-api', period: '08-2026', total: 3 },
        { key: 'b', app: 'snapshot-hub', period: '08-2026', total: 7 },
        { key: 'b', app: 'snapshot-hub', period: '07-2026', total: 100 },
        { key: 'b', app: 'other-api', period: '08-2026', total: 100 },
        { key: 'c', app: 'brovider', period: '08-2026', total: 4 }
      ])
    ).toEqual({ a: 5, b: 7, c: 4 });
  });
});

describe('getUsageTotal', () => {
  it('adds the requests of every app', () => {
    expect(getUsageTotal({ hub: 1, score: 2, brovider: 3 })).toBe(6);
  });
});

describe('getActiveSeries', () => {
  it('keeps the series with requests in any bucket, in chart order', () => {
    expect(
      getActiveSeries([
        { hub: 0, score: 0, brovider: 4 },
        { hub: 2, score: 0, brovider: 0 }
      ]).map(({ key }) => key)
    ).toEqual(['hub', 'brovider']);
    expect(getActiveSeries([{ hub: 0, score: 0, brovider: 0 }])).toEqual([]);
  });
});

describe('filterUsage', () => {
  const rows = [
    { key: 'a', app: 'snapshot-hub', period: '08-2026', total: 1 },
    { key: 'a', app: 'brovider', period: '08-2026', total: 2 },
    { key: 'b', app: 'brovider', period: '08-2026', total: 3 }
  ];

  it('keeps every row for all apps and no keys', () => {
    expect(filterUsage(rows, 'all')).toEqual(rows);
  });

  it('keeps the rows of one app', () => {
    expect(filterUsage(rows, 'brovider')).toEqual(rows.slice(1));
  });

  it('keeps the rows of the given keys only', () => {
    expect(filterUsage(rows, 'all', new Set(['a']))).toEqual(rows.slice(0, 2));
    expect(filterUsage(rows, 'brovider', new Set(['a']))).toEqual([rows[1]]);
    expect(filterUsage(rows, 'all', new Set())).toEqual([]);
  });
});
