// @vitest-environment happy-dom
import {
  afterAll,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi
} from 'vitest';
import { reloadOnStaleBuild } from '@/helpers/staleBuild';

const reload = vi.fn();
const preloadError = () => window.dispatchEvent(new Event('vite:preloadError'));
const setOnline = (value: boolean) =>
  Object.defineProperty(navigator, 'onLine', { value, configurable: true });

describe('reloadOnStaleBuild', () => {
  beforeAll(() => {
    vi.stubGlobal('location', { ...window.location, reload });
    reloadOnStaleBuild();
  });

  afterAll(() => {
    vi.unstubAllGlobals();
  });

  beforeEach(() => {
    sessionStorage.clear();
    reload.mockClear();
    setOnline(true);
  });

  it('reloads into the new build', () => {
    preloadError();
    expect(reload).toHaveBeenCalledOnce();
  });

  it('reloads at most once a minute, so a broken deploy can not loop', () => {
    vi.useFakeTimers({ now: 1_000_000 });
    preloadError();
    vi.setSystemTime(1_000_000 + 59_000);
    preloadError();
    expect(reload).toHaveBeenCalledOnce();
    vi.setSystemTime(1_000_000 + 61_000);
    preloadError();
    expect(reload).toHaveBeenCalledTimes(2);
    vi.useRealTimers();
  });

  it('never reloads while offline', () => {
    setOnline(false);
    preloadError();
    expect(reload).not.toHaveBeenCalled();
  });
});
