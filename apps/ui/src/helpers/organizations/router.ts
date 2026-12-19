import {
  NavigationGuard,
  RouteLocationRaw,
  RouteParams,
  Router,
  RouteRecordRaw
} from 'vue-router';
import { stripInvalidSpaceParam } from '@/helpers/router';
import {
  getCustomRoute,
  getOrganizationConfigByDomain,
  getOrganizationConfigById,
  isOrgSpace,
  OrganizationConfig,
  SpaceRoute
} from './config';

type NamedRoute = RouteRecordRaw & { name: string };

function toCustomRouteName(routeName: string, routePath: string): string {
  const [namespace, ...rest] = routeName.split('-');

  return [namespace, routePath, ...rest].join('-');
}

/**
 * The default route name for a route of an org page or of a custom route, from
 * `segment` on: org-proposal-votes and space-offchain-proposal-votes give
 * space-proposal-votes for "proposal"
 */
export function toDefaultRouteName(routeName: string, segment: string): string {
  const start = routeName.lastIndexOf(`${segment}-`);

  return start === -1 ? routeName : `space-${routeName.slice(start)}`;
}

function toCustomRoute(
  route: NamedRoute,
  spaceRoute: SpaceRoute
): RouteRecordRaw {
  return {
    ...route,
    name: toCustomRouteName(route.name, spaceRoute.path),
    meta: { ...route.meta, ...spaceRoute.meta, customPath: spaceRoute.path },
    children: route.children?.map(c =>
      toCustomRoute(c as NamedRoute, spaceRoute)
    )
  } as RouteRecordRaw;
}

export function createCustomRoutes(
  org: OrganizationConfig,
  defaultChildren: RouteRecordRaw[]
): RouteRecordRaw[] {
  if (!org.routes) return [];

  return org.routes.flatMap(spaceRoute => {
    return spaceRoute.children.flatMap(child => {
      const source = defaultChildren.find(r => r.name === child.name);
      if (!source) return [];

      return [
        {
          ...toCustomRoute(source as NamedRoute, spaceRoute),
          path: child.path
            ? `${spaceRoute.path}/${child.path}`
            : spaceRoute.path
        }
      ];
    });
  });
}

function resolveCustomRoute(
  org: OrganizationConfig | null,
  routeName: string,
  params: RouteParams
): { name: string; params: RouteParams } | null {
  const space = params.space;
  if (!org || !isOrgSpace(org, space)) return null;

  const customRoute = getCustomRoute(org, space);
  if (!customRoute) return null;

  const isChildRoute = customRoute.children.some(
    c => routeName === c.name || routeName.startsWith(`${c.name}-`)
  );
  if (!isChildRoute) return null;

  const cleanParams = { ...params };
  delete cleanParams.space;

  return {
    name: toCustomRouteName(routeName, customRoute.path),
    params: cleanParams
  };
}

function toWhiteLabelLocation(
  org: OrganizationConfig,
  name: string,
  params: RouteParams,
  router: Router
): { name: string; params: RouteParams } | null {
  const custom = resolveCustomRoute(org, name, params);
  if (custom) return custom;

  const stripped = stripInvalidSpaceParam(name, params, router);
  if (stripped) return stripped;

  return null;
}

function toOrgLocation(
  name: string,
  params: RouteParams,
  router: Router
): { name: string; params: RouteParams } | null {
  if (String(router.currentRoute.value.matched[0]?.name) !== 'org') return null;

  const orgId = router.currentRoute.value.params.org as string;
  const orgConfig = getOrganizationConfigById(orgId);
  if (!orgConfig) return null;

  if (params.space && !isOrgSpace(orgConfig, params.space)) return null;

  const toParams = { ...params, org: orgId };

  if (name.startsWith('space-')) {
    const orgRouteName = name.replace('space-', 'org-');
    if (!router.hasRoute(orgRouteName)) return null;

    const stripped = stripInvalidSpaceParam(orgRouteName, toParams, router);

    return stripped ?? { name: orgRouteName, params: toParams };
  }

  if (name === 'user') {
    return { name: 'org-user-statement', params: toParams };
  }

  return null;
}

/**
 * Transforms programmatic navigation (router.push/resolve) for org context.
 * Only applies to default route names — custom routes (e.g. /offchain) are
 * matched directly by Vue Router and don't pass through here.
 */
export function resolveOrgLocation(
  to: RouteLocationRaw,
  router: Router,
  whiteLabelOrg?: OrganizationConfig | null
): RouteLocationRaw {
  if (
    typeof to === 'string' ||
    !('name' in to) ||
    typeof to.name !== 'string'
  ) {
    return to;
  }

  const params = (to.params ?? {}) as RouteParams;
  whiteLabelOrg ??= getOrganizationConfigByDomain(window.location.hostname);

  if (whiteLabelOrg) {
    const rewritten = toWhiteLabelLocation(
      whiteLabelOrg,
      to.name,
      params,
      router
    );

    return rewritten ? { ...to, ...rewritten } : to;
  }

  const rewritten = toOrgLocation(to.name, params, router);

  return rewritten ? { ...to, ...rewritten } : to;
}

/** Navigation guard (beforeEach). */
export function onOrgNavigate(router: Router): NavigationGuard {
  return to => {
    const whiteLabelOrg = getOrganizationConfigByDomain(
      window.location.hostname
    );

    // Staked STRK delegation is Starknet only, other orgs go to their overview
    if (
      /^(org|space)-delegation/.test(String(to.name)) &&
      (whiteLabelOrg?.id ?? to.params.org) !== 'starknet'
    ) {
      return to.params.org
        ? { name: 'org-overview', params: { org: to.params.org } }
        : { name: 'space-overview' };
    }

    const custom = resolveCustomRoute(
      whiteLabelOrg,
      String(to.name),
      to.params as RouteParams
    );

    if (custom) return { ...custom, query: to.query, hash: to.hash };

    const raw = { name: String(to.name), params: { ...to.params } };
    const resolved = resolveOrgLocation(raw, router, whiteLabelOrg);

    if (
      resolved === raw ||
      typeof resolved === 'string' ||
      !('name' in resolved)
    ) {
      return;
    }

    return {
      name: resolved.name,
      params: resolved.params,
      query: to.query,
      hash: to.hash
    };
  };
}
