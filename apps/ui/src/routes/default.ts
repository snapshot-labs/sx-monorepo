import { DOCS_URL } from '@/helpers/constants';
import App from '@/views/App.vue';
import CreateSpaceSnapshot from '@/views/CreateSpaceSnapshot.vue';
import CreateSpaceSnapshotX from '@/views/CreateSpaceSnapshotX.vue';
import Ecosystem from '@/views/Ecosystem.vue';
import Landing from '@/views/Landing.vue';
import Explore from '@/views/My/Explore.vue';
import Home from '@/views/My/Home.vue';
import Notifications from '@/views/My/Notifications.vue';
import My from '@/views/My.vue';
import Policy from '@/views/Policy.vue';
import Aliases from '@/views/Settings/Aliases.vue';
import ApiKeys from '@/views/Settings/ApiKeys.vue';
import Authorize from '@/views/Settings/Authorize.vue';
import Contacts from '@/views/Settings/Contacts.vue';
import SettingsNotifications from '@/views/Settings/Notifications.vue';
import SettingsSpaces from '@/views/Settings/Spaces.vue';
import Settings from '@/views/Settings.vue';
import Site from '@/views/Site.vue';
import SpaceUpgrade from '@/views/Space/Upgrade.vue';
import Space from '@/views/Space.vue';
import Terms from '@/views/Terms.vue';
import User from '@/views/User.vue';
import { spaceChildrenRoutes } from './common';
import { orgRoute } from './organization';

export default [
  {
    path: '/about',
    name: 'site',
    component: Site,
    children: [
      { path: '/about', name: 'site-landing', component: Landing },
      { path: '/ecosystem', name: 'site-ecosystem', component: Ecosystem },
      { path: '/ecosystem/:app', name: 'site-app', component: App },
      { path: '/terms-of-use', name: 'site-terms', component: Terms },
      { path: '/privacy-policy', name: 'site-policy', component: Policy }
    ]
  },
  {
    // The network page moved to the docs, old links still land here.
    // The navigation stays pending so the router does not cancel the redirect.
    path: '/network',
    component: Site,
    beforeEnter: () =>
      new Promise<never>(() =>
        window.location.replace(`${DOCS_URL}/developer-guides/networks`)
      )
  },
  orgRoute,
  {
    path: '/:space',
    name: 'space',
    component: Space,
    children: spaceChildrenRoutes
  },
  {
    path: '/create',
    redirect: { name: 'create-space-snapshot' }
  },
  {
    path: '/create/snapshot-x',
    name: 'create-space-snapshot-x',
    component: CreateSpaceSnapshotX
  },
  {
    path: '/create/snapshot-x-inco',
    name: 'create-space-snapshot-x-inco',
    component: CreateSpaceSnapshotX,
    props: { spaceCreationNetworks: ['basesep'], protocol: 'snapshot-x-inco' }
  },
  {
    path: '/create/snapshot',
    name: 'create-space-snapshot',
    component: CreateSpaceSnapshot
  },
  {
    path: '/settings',
    name: 'settings',
    component: Settings,
    children: [
      { path: '', name: 'settings-spaces', component: SettingsSpaces },
      { path: 'contacts', name: 'settings-contacts', component: Contacts },
      { path: 'aliases', name: 'settings-aliases', component: Aliases },
      {
        path: 'notifications',
        name: 'settings-notifications',
        component: SettingsNotifications
      },
      { path: 'api-keys', name: 'settings-api-keys', component: ApiKeys },
      {
        path: 'alias/authorize/:address',
        name: 'settings-alias-authorize',
        component: Authorize
      }
    ]
  },
  {
    path: '/home',
    name: 'my',
    component: My,
    children: [
      {
        path: '/home',
        redirect: { name: 'my-home' }
      },
      { path: '/', name: 'my-home', component: Home },
      { path: '/explore', name: 'my-explore', component: Explore },
      {
        path: '/notifications',
        name: 'my-notifications',
        component: Notifications
      },
      { path: '/profile/:user', name: 'user', component: User },
      { path: '/upgrade', name: 'upgrade', component: SpaceUpgrade },
      { path: '/pro', redirect: { name: 'upgrade' } }
    ]
  }
];
