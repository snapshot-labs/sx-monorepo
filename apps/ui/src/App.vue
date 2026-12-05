<script setup lang="ts">
import ElectronTitlebar from '@/components/ElectronTitlebar.vue';
import {
  createCustomRoutes,
  getOrganizationConfigByDomain
} from '@/helpers/organizations';
import defaultRoutes from '@/routes/default';
import { orgRootRoutes } from '@/routes/organization';
import whiteLabelRoutes from '@/routes/whiteLabel';

const route = useRoute();
const router = useRouter();
const { app } = useApp();
const {
  init: initWhiteLabel,
  isWhiteLabel,
  isCustomDomain,
  space: whiteLabelSpace,
  resolved: whiteLabelResolved,
  failed: whiteLabelFailed
} = useWhiteLabel();
const { setTitle } = useTitle();
// Hub options (limits, Plus fees), used across the app
useSettings();

const routeName = computed(() => String(route.matched[0]?.name));

function getCustomDomainRoutes() {
  if (!isWhiteLabel.value) return defaultRoutes;

  const orgConfig = getOrganizationConfigByDomain(window.location.hostname);
  if (!whiteLabelSpace.value && orgConfig) {
    const orgRoute = orgRootRoutes.find(r => r.name === 'org');
    if (!orgRoute) return orgRootRoutes;

    const defaultChildren = orgRoute.children ?? [];
    const customRoutes = createCustomRoutes(orgConfig, defaultChildren);

    return [
      ...orgRootRoutes.filter(r => r !== orgRoute),
      { ...orgRoute, children: [...defaultChildren, ...customRoutes] }
    ];
  }

  return whiteLabelRoutes;
}

function mountCustomDomainRoutes() {
  getCustomDomainRoutes().forEach(r => router.addRoute(r));
  router.removeRoute('splash');
}

watchEffect(() => setTitle(app.value.app_name));

watch(
  whiteLabelResolved,
  resolved => {
    if (!resolved) return;

    if (isCustomDomain.value && !whiteLabelFailed.value) {
      mountCustomDomainRoutes();
    }
  },
  { immediate: true }
);

onMounted(() => initWhiteLabel());
</script>

<template>
  <div class="max-w-maximum mx-auto">
    <ElectronTitlebar />
    <!-- On custom domains, until the first page's code is in -->
    <LayoutSplash v-if="!whiteLabelResolved || route.name === 'splash'" />
    <LayoutSite v-else-if="routeName === 'site'" />
    <LayoutApp v-else />
    <AppFooter />
  </div>
</template>
