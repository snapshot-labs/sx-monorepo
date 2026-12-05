import { RouteRecordRaw } from 'vue-router';

const ProposalExecution = () => import('@/views/Proposal/Execution.vue');
const ProposalOverview = () => import('@/views/Proposal/Overview.vue');
const ProposalVotes = () => import('@/views/Proposal/Votes.vue');
const Proposal = () => import('@/views/Proposal.vue');
const SpaceDelegates = () => import('@/views/Space/Delegates.vue');
const SpaceDiscussions = () => import('@/views/Space/Discussions.vue');
const SpaceEditor = () => import('@/views/Space/Editor.vue');
const SpaceLeaderboard = () => import('@/views/Space/Leaderboard.vue');
const SpaceOverview = () => import('@/views/Space/Overview.vue');
const SpaceProposals = () => import('@/views/Space/Proposals.vue');
const SpaceSettings = () => import('@/views/Space/Settings.vue');
const SpaceTreasury = () => import('@/views/Space/Treasury.vue');
const SpaceUpgrade = () => import('@/views/Space/Upgrade.vue');
const SpaceUserDelegators = () => import('@/views/SpaceUser/Delegators.vue');
const SpaceUserProposals = () => import('@/views/SpaceUser/Proposals.vue');
const SpaceUserStatement = () => import('@/views/SpaceUser/Statement.vue');
const SpaceUserVotes = () => import('@/views/SpaceUser/Votes.vue');
const SpaceUser = () => import('@/views/SpaceUser.vue');
const Topic = () => import('@/views/Topic.vue');

export const spaceChildrenRoutes: RouteRecordRaw[] = [
  {
    path: 'create/:key?',
    name: 'space-editor',
    component: SpaceEditor
  },
  { path: '', name: 'space-overview', component: SpaceOverview },
  { path: 'about', redirect: { name: 'space-overview' } },
  { path: 'proposals', name: 'space-proposals', component: SpaceProposals },
  {
    path: 'proposal/:proposal?',
    name: 'space-proposal',
    component: Proposal,
    children: [
      {
        path: '',
        name: 'space-proposal-overview',
        component: ProposalOverview
      },
      { path: 'votes', name: 'space-proposal-votes', component: ProposalVotes },
      {
        path: 'execution',
        name: 'space-proposal-execution',
        component: ProposalExecution
      },
      {
        path: 'discussion',
        name: 'space-proposal-discussion',
        component: Topic
      }
    ]
  },
  {
    path: 'discussions',
    name: 'space-discussions',
    component: SpaceDiscussions
  },
  {
    path: 'discussions/:topic',
    name: 'space-discussions-topic',
    component: Topic
  },
  {
    path: 'settings/:tab?',
    name: 'space-settings',
    component: SpaceSettings
  },
  {
    path: 'treasury/:index?/:tab?',
    name: 'space-treasury',
    component: SpaceTreasury
  },
  { path: 'delegates', name: 'space-delegates', component: SpaceDelegates },
  {
    path: 'leaderboard',
    name: 'space-leaderboard',
    component: SpaceLeaderboard
  },
  {
    path: 'profile/:user',
    name: 'space-user',
    component: SpaceUser,
    children: [
      {
        path: '',
        name: 'space-user-statement',
        component: SpaceUserStatement
      },
      {
        path: 'delegators',
        name: 'space-user-delegators',
        component: SpaceUserDelegators
      },
      {
        path: 'proposals',
        name: 'space-user-proposals',
        component: SpaceUserProposals
      },
      { path: 'votes', name: 'space-user-votes', component: SpaceUserVotes }
    ]
  },
  { path: 'upgrade', name: 'space-upgrade', component: SpaceUpgrade },
  { path: 'pro', redirect: { name: 'space-upgrade' } }
];
