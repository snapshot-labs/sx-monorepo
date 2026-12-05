import { RouteRecordRaw } from 'vue-router';
import { spaceChildrenRoutes } from './common';

const Contacts = () => import('@/views/Settings/Contacts.vue');
const Settings = () => import('@/views/Settings.vue');
const Space = () => import('@/views/Space.vue');

const whiteLabelRoutes: RouteRecordRaw[] = [
  {
    path: '/',
    name: 'space',
    component: Space,
    children: spaceChildrenRoutes
  },
  {
    path: '/contacts',
    name: 'settings',
    component: Settings,
    children: [{ path: '', name: 'settings-contacts', component: Contacts }]
  }
];

export default whiteLabelRoutes;
