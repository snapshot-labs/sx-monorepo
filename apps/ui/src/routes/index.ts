import { createRouter, createWebHashHistory, RouteRecordRaw } from 'vue-router';
import Splash from '@/components/Layout/Splash.vue';
import aliases from '@/helpers/aliases.json';
import {
  getOrganizationConfigByDomain,
  onOrgNavigate
} from '@/helpers/organizations';
import { getHashUrl } from '@/helpers/utils';
import { metadataNetwork } from '@/networks';
import defaultRoutes from '@/routes/default';

const { resolved, isWhiteLabel } = useWhiteLabel();

const splashRoute = {
  path: '/:catchAll(.*)*',
  name: 'splash',
  component: Splash
};

const routes: RouteRecordRaw[] = !resolved.value
  ? [splashRoute]
  : defaultRoutes;

// Netlify answers a path link (snapshot.box/explore) with the app and a 404, so
// crawlers and agents see a real 404 (netlify/edge-functions/paths.ts). Move the
// path into the hash before the router reads it. Not in Electron, served from files
const hashUrl =
  import.meta.env.BASE_URL === '/' &&
  getHashUrl(window.location.pathname, window.location.search);
if (hashUrl) window.history.replaceState(null, '', hashUrl);

const router = createRouter({
  history: createWebHashHistory(),
  routes,
  scrollBehavior(to, from, savedPosition) {
    if (savedPosition) return savedPosition;
    if (to.params.retainScrollPosition) return {};
    if (
      to.name === 'space-treasury' &&
      to.params.index === from.params.index &&
      to.params.tab !== from.params.tab
    ) {
      return {};
    }
    if (to.hash) {
      return { el: to.hash, behavior: 'smooth' };
    }
    return { top: 0 };
  }
});

// Add a global navigation guard for URL redirection
router.beforeEach((to, _from, next) => {
  if (isWhiteLabel.value) return next();

  const [, space = '', ...rest] = to.path.split('/');

  let spaceName = space.startsWith(`${metadataNetwork}:`)
    ? space.substring(metadataNetwork.length + 1)
    : space;
  // skip if network is not metadataNetwork
  if (spaceName.includes(':')) return next();

  let redirectPath: string | null = null;

  // Redirect paths like "/safe.eth/settings" to "/s:safe.eth/settings"
  if (to.matched[0]?.name === 'space') {
    // if space has alias, change url to it
    spaceName = aliases[spaceName as keyof typeof aliases] || spaceName;
    const restPath = rest.length ? `/${rest.join('/')}` : '';
    redirectPath = `/${metadataNetwork}:${spaceName}${restPath}`;
  }

  // Match and redirect paths like "/delegate/safe.eth" to "/s:safe.eth/delegates"
  const delegateMatch = to.path.match(/^\/delegate\/([^:\/]+?\.[^:\/]+)$/);
  if (delegateMatch) {
    const domain = delegateMatch[1];
    redirectPath = `/${metadataNetwork}:${domain}/delegates`;
  }

  // Match and redirect "/strategy/*" or "/playground/*" to v1.snapshot.box
  if (to.path.startsWith('/strategy/') || to.path.startsWith('/playground/')) {
    const newPath = to.path.replace(/^\/(strategy|playground)/, '/#$1');
    window.location.href = `https://v1.snapshot.box${newPath}`;
    return;
  }

  // Perform the redirection if a match is found
  if (redirectPath && redirectPath !== to.path) {
    next({ path: redirectPath, replace: true });
  } else {
    next();
  }
});

router.beforeEach(onOrgNavigate(router));

// Staked STRK delegation is Starknet only, other orgs go to their overview
router.beforeEach(to => {
  if (!/^(org|space)-delegation/.test(String(to.name))) return;

  const org =
    getOrganizationConfigByDomain(window.location.hostname)?.id ??
    to.params.org;
  if (org === 'starknet') return;

  return to.params.org
    ? { name: 'org-overview', params: { org: to.params.org } }
    : { name: 'space-overview' };
});

export default router;
