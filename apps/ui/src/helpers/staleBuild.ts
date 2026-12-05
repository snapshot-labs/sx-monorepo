const RELOADED_AT_KEY = 'stale-build-reloaded-at';
const RELOAD_INTERVAL = 60_000;

/**
 * After a deploy, a tab opened before it can't load the old build's files any
 * more, like the visual editor's, which loads on demand. On Vite's preload
 * error, this reloads into the new build. Never while offline, and at most
 * once a minute, so a broken deploy can't loop.
 */
export function reloadOnStaleBuild() {
  window.addEventListener('vite:preloadError', () => {
    if (!navigator.onLine) return;
    try {
      const reloadedAt = Number(sessionStorage.getItem(RELOADED_AT_KEY));
      if (Date.now() - reloadedAt < RELOAD_INTERVAL) return;
      sessionStorage.setItem(RELOADED_AT_KEY, String(Date.now()));
    } catch {
      return;
    }

    window.location.reload();
  });
}
