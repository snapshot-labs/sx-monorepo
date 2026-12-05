import { spaceChildrenRoutes } from './common';
import { orgRoute } from './organization';

const App = () => import('@/views/App.vue');
const CreateSpaceSnapshot = () => import('@/views/CreateSpaceSnapshot.vue');
const CreateSpaceSnapshotX = () => import('@/views/CreateSpaceSnapshotX.vue');
const Ecosystem = () => import('@/views/Ecosystem.vue');
const Landing = () => import('@/views/Landing.vue');
const Explore = () => import('@/views/My/Explore.vue');
const Home = () => import('@/views/My/Home.vue');
const Notifications = () => import('@/views/My/Notifications.vue');
const My = () => import('@/views/My.vue');
const Network = () => import('@/views/Network.vue');
const Policy = () => import('@/views/Policy.vue');
const Aliases = () => import('@/views/Settings/Aliases.vue');
const ApiKeys = () => import('@/views/Settings/ApiKeys.vue');
const Authorize = () => import('@/views/Settings/Authorize.vue');
const Contacts = () => import('@/views/Settings/Contacts.vue');
const SettingsNotifications = () =>
  import('@/views/Settings/Notifications.vue');
const SettingsSpaces = () => import('@/views/Settings/Spaces.vue');
const Settings = () => import('@/views/Settings.vue');
const Site = () => import('@/views/Site.vue');
const SpaceUpgrade = () => import('@/views/Space/Upgrade.vue');
const Space = () => import('@/views/Space.vue');
const Terms = () => import('@/views/Terms.vue');
const User = () => import('@/views/User.vue');

export default [
  {
    path: '/about',
    name: 'site',
    component: Site,
    children: [
      { path: '/about', name: 'site-landing', component: Landing },
      { path: '/network', name: 'site-network', component: Network },
      { path: '/ecosystem', name: 'site-ecosystem', component: Ecosystem },
      { path: '/ecosystem/:app', name: 'site-app', component: App },
      { path: '/terms-of-use', name: 'site-terms', component: Terms },
      { path: '/privacy-policy', name: 'site-policy', component: Policy }
    ]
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
