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
import { createMemoryHistory, createRouter } from 'vue-router';
import { reloadOnStaleBuild } from '@/helpers/staleBuild';

const router = createRouter({
  history: createMemoryHistory(),
  routes: [
    { path: '/', component: {} },
    // A page whose code is still loading
    { path: '/proposal', component: () => new Promise(() => {}) }
  ]
});

const reload = vi.fn();
const replaceState = vi.spyOn(history, 'replaceState');
const preloadError = () => window.dispatchEvent(new Event('vite:preloadError'));
const setOnline = (value: boolean) =>
  Object.defineProperty(navigator, 'onLine', { value, configurable: true });

describe('reloadOnStaleBuild', () => {
  beforeAll(async () => {
    vi.stubGlobal('location', { ...window.location, reload });
    reloadOnStaleBuild(router);
    await router.push('/');
  });

  afterAll(() => {
    vi.unstubAllGlobals();
  });

  beforeEach(() => {
    sessionStorage.clear();
    reload.mockClear();
    replaceState.mockClear();
    setOnline(true);
  });

  it('reloads on the page that was opening', async () => {
    router.push('/proposal');
    await vi.waitFor(() => expect(router.currentRoute.value.path).toBe('/'));
    await new Promise(resolve => setTimeout(resolve));
    preloadError();
    expect(replaceState).toHaveBeenCalledWith(history.state, '', '/proposal');
    expect(reload).toHaveBeenCalledOnce();
    await router.push('/');
  });

  it('reloads the current page when no page is opening', () => {
    preloadError();
    expect(replaceState).not.toHaveBeenCalled();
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
