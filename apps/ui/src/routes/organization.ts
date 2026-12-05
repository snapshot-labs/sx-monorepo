import { RouteRecordRaw } from 'vue-router';

const OrganizationOverview = () => import('@/views/Organization/Overview.vue');
const Organization = () => import('@/views/Organization.vue');
const ProposalExecution = () => import('@/views/Proposal/Execution.vue');
const ProposalOverview = () => import('@/views/Proposal/Overview.vue');
const ProposalVotes = () => import('@/views/Proposal/Votes.vue');
const Proposal = () => import('@/views/Proposal.vue');
const Contacts = () => import('@/views/Settings/Contacts.vue');
const Settings = () => import('@/views/Settings.vue');
const SpaceDelegates = () => import('@/views/Space/Delegates.vue');
const SpaceDiscussions = () => import('@/views/Space/Discussions.vue');
const SpaceEditor = () => import('@/views/Space/Editor.vue');
const SpaceProposals = () => import('@/views/Space/Proposals.vue');
const SpaceTreasury = () => import('@/views/Space/Treasury.vue');
const SpaceUserProposals = () => import('@/views/SpaceUser/Proposals.vue');
const SpaceUserStatement = () => import('@/views/SpaceUser/Statement.vue');
const SpaceUserVotes = () => import('@/views/SpaceUser/Votes.vue');
const SpaceUser = () => import('@/views/SpaceUser.vue');
const Topic = () => import('@/views/Topic.vue');

function createOrgChildren(prefix: 'org' | 'space'): RouteRecordRaw[] {
  return [
    { path: '', name: `${prefix}-overview`, component: OrganizationOverview },
    {
      path: ':space/create/:key?',
      name: `${prefix}-editor`,
      component: SpaceEditor
    },
    {
      path: ':space/proposals',
      name: `${prefix}-proposals`,
      component: SpaceProposals
    },
    {
      path: ':space/proposal/:proposal?',
      name: `${prefix}-proposal`,
      component: Proposal,
      children: [
        {
          path: '',
          name: `${prefix}-proposal-overview`,
          component: ProposalOverview
        },
        {
          path: 'votes',
          name: `${prefix}-proposal-votes`,
          component: ProposalVotes
        },
        {
          path: 'execution',
          name: `${prefix}-proposal-execution`,
          component: ProposalExecution
        },
        {
          path: 'discussion',
          name: `${prefix}-proposal-discussion`,
          component: Topic
        }
      ]
    },
    {
      path: ':space/discussions',
      name: `${prefix}-discussions`,
      component: SpaceDiscussions
    },
    {
      path: ':space/discussions/:topic',
      name: `${prefix}-discussions-topic`,
      component: Topic
    },
    {
      path: ':space/delegates',
      name: `${prefix}-delegates`,
      component: SpaceDelegates
    },
    {
      path: 'treasury/:index?/:tab?',
      name: `${prefix}-treasury-root`,
      component: SpaceTreasury
    },
    {
      path: ':space/treasury/:index?/:tab?',
      name: `${prefix}-treasury`,
      component: SpaceTreasury
    },
    {
      path: 'profile/:user',
      name: `${prefix}-user`,
      component: SpaceUser,
      children: [
        {
          path: '',
          name: `${prefix}-user-statement`,
          component: SpaceUserStatement
        },
        {
          path: 'proposals',
          name: `${prefix}-user-proposals`,
          component: SpaceUserProposals
        },
        {
          path: 'votes',
          name: `${prefix}-user-votes`,
          component: SpaceUserVotes
        }
      ]
    }
  ];
}

// For default routes: /org/:org
export const orgRoute: RouteRecordRaw = {
  path: '/org/:org',
  name: 'org',
  component: Organization,
  children: createOrgChildren('org')
};

// For whitelabel routes: / (root)
export const orgRootRoutes: RouteRecordRaw[] = [
  {
    path: '/',
    name: 'org',
    component: Organization,
    children: createOrgChildren('space')
  },
  {
    path: '/contacts',
    name: 'settings',
    component: Settings,
    children: [{ path: '', name: 'settings-contacts', component: Contacts }]
  }
];
