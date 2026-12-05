import { Router } from 'vue-router';

const RELOADED_AT_KEY = 'stale-build-reloaded-at';
const RELOAD_INTERVAL = 60_000;

/**
 * After a deploy, a tab opened before it can't load the old build's files any
 * more, so opening a page it hasn't loaded yet fails. On Vite's preload error,
 * this reloads into the new build, on the page the tab was opening. Never
 * while offline, and at most once a minute, so a broken deploy can't loop.
 */
export function reloadOnStaleBuild(router: Router) {
  let pendingPath: string | undefined;
  router.beforeEach(to => {
    pendingPath = to.fullPath;
  });
  router.afterEach(() => {
    pendingPath = undefined;
  });

  window.addEventListener('vite:preloadError', () => {
    if (!navigator.onLine) return;
    try {
      const reloadedAt = Number(sessionStorage.getItem(RELOADED_AT_KEY));
      if (Date.now() - reloadedAt < RELOAD_INTERVAL) return;
      sessionStorage.setItem(RELOADED_AT_KEY, String(Date.now()));
    } catch {
      return;
    }

    if (pendingPath) {
      history.replaceState(history.state, '', router.resolve(pendingPath).href);
    }
    window.location.reload();
  });
}
