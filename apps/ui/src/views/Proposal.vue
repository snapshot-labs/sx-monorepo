<script setup lang="ts">
import { DOCS_URL, FLAGS } from '@/helpers/constants';
import { loadSingleTopic, TopicWithPosts } from '@/helpers/discourse';
import { toDefaultRouteName } from '@/helpers/organizations';
import { getFormattedVotingPower, sanitizeUrl } from '@/helpers/utils';
import { useProposalQuery } from '@/queries/proposals';
import { useProposalVotingPowerQuery } from '@/queries/votingPower';
import { Choice, Space } from '@/types';
import { TOTAL_NAV_HEIGHT } from '../../tailwind.config';

const props = defineProps<{
  space: Space;
}>();

defineOptions({ inheritAttrs: false });

const route = useRoute();
const { setTitle } = useTitle();
const { web3 } = useWeb3();
const { modalAccountOpen } = useModal();
const termsStore = useTermsStore();

const modalOpenVote = ref(false);
const modalOpenTerms = ref(false);
const selectedChoice = ref<Choice | null>(null);
const { preparedVote } = usePreparedVote();
const preparedReason = ref<string>();
const { votes } = useAccount();
const editMode = ref(false);
const discourseTopic: Ref<TopicWithPosts | null> = ref(null);

const id = computed(() => route.params.proposal as string);

// Getters: the page stays mounted when a link opens another space's proposal
const { data: proposal, isPending } = useProposalQuery(
  () => props.space.network,
  () => props.space.id,
  id
);

const router = useRouter();

// The selected tab: org pages and custom routes name these routes
// org-… or space-offchain-…
const activeTab = computed(() =>
  toDefaultRouteName(String(route.name), 'proposal')
);

const {
  data: votingPower,
  error: votingPowerError,
  isPending: isVotingPowerPending,
  isError: isVotingPowerError,
  refetch: fetchVotingPower
} = useProposalVotingPowerQuery(
  toRef(() => web3.value.account),
  toRef(() => proposal.value),
  toRef(() => ['active', 'pending'].includes(proposal.value?.state || ''))
);

const discussion = computed(() => {
  if (!proposal.value) return null;

  return sanitizeUrl(proposal.value.discussion);
});

const votingPowerDecimals = computed(() => proposal.value?.vp_decimals ?? 0);

const currentVote = computed(
  () =>
    proposal.value &&
    votes.value[`${proposal.value.network}:${proposal.value.id}`]
);

const withoutContentInBottom = computed(() =>
  String(route.name).endsWith('proposal-votes')
);

const hasVoteSection = computed(
  () =>
    !!proposal.value &&
    ((!proposal.value.cancelled &&
      ['pending', 'active'].includes(proposal.value.state)) ||
      !!currentVote.value)
);

async function handleVoteClick(choice: Choice | null) {
  if (!web3.value.account) {
    modalAccountOpen.value = true;
    return;
  }

  selectedChoice.value = choice;

  if (props.space.terms && !termsStore.areAccepted(props.space)) {
    modalOpenTerms.value = true;
    return;
  }

  modalOpenVote.value = true;
}

function handleAcceptTerms() {
  termsStore.accept(props.space);
  handleVoteClick(selectedChoice.value);
}

async function handleVoteSubmitted() {
  selectedChoice.value = null;
  editMode.value = false;
}

watch(id, () => {
  modalOpenVote.value = false;
  preparedReason.value = undefined;
  editMode.value = false;
});

// A vote a browser agent prepared opens here, for the person to confirm
watch(
  [proposal, preparedVote],
  ([proposal, vote]) => {
    if (!proposal || vote?.proposal !== `${proposal.network}:${proposal.id}`) {
      return;
    }
    preparedVote.value = null;
    preparedReason.value = vote.reason;
    handleVoteClick(vote.choice);
  },
  { immediate: true }
);

watch(
  [id, proposal, isPending],
  async ([, proposal, isPending]) => {
    discourseTopic.value = null;

    if (!isPending && !proposal) {
      router.push({
        name: 'space-overview',
        params: { space: `${props.space.network}:${props.space.id}` }
      });
      return;
    }

    if (!proposal) return;

    if (discussion.value) {
      loadSingleTopic(discussion.value).then(result => {
        discourseTopic.value = result;
      });
    }
  },
  { immediate: true }
);

watchEffect(() => {
  if (!proposal.value) return;

  setTitle(
    (proposal.value.flag_code !== FLAGS.DMCA && proposal.value.title) ||
      `Proposal #${proposal.value.proposal_id}`
  );
});

// Named by its label and its value, like "Voting power: 1.2K ARB"
const votingPowerLabelId = useId();
const votingPowerButtonId = useId();
</script>

<template>
  <div class="flex items-stretch md:flex-row flex-col w-full h-full">
    <UiLoading v-if="isPending" class="ml-4 mt-3" />
    <template v-else-if="proposal">
      <div
        :class="[
          'flex-1 grow min-w-0',
          { 'max-md:pb-0': !withoutContentInBottom }
        ]"
        v-bind="$attrs"
      >
        <UiScrollerHorizontal
          class="z-40 sticky top-header-height-with-offset lg:top-header-height"
          with-buttons
          gradient="xxl"
          data-testid="proposal-tabs"
        >
          <UiTabs
            :model-value="activeTab"
            aria-label="Proposal"
            class="flex px-4 bg-skin-bg border-b space-x-3 min-w-max"
          >
            <UiTab
              v-slot="{ selected }"
              value="space-proposal-overview"
              :to="{
                name: 'space-proposal-overview',
                params: {
                  proposal: proposal.proposal_id,
                  space: `${proposal.network}:${proposal.space.id}`
                }
              }"
            >
              <UiLabel :is-active="selected" text="Overview" />
            </UiTab>
            <UiTab
              v-if="proposal.vote_count"
              v-slot="{ selected }"
              value="space-proposal-votes"
              :to="{
                name: 'space-proposal-votes',
                params: {
                  proposal: proposal.proposal_id,
                  space: `${proposal.network}:${proposal.space.id}`
                }
              }"
              class="flex items-center"
            >
              <UiLabel
                :is-active="selected"
                :count="proposal.vote_count"
                text="Votes"
                class="inline-block"
              />
            </UiTab>
            <UiTab
              v-if="proposal.executions?.length"
              v-slot="{ selected }"
              value="space-proposal-execution"
              :to="{
                name: 'space-proposal-execution',
                params: {
                  proposal: proposal.proposal_id,
                  space: `${proposal.network}:${proposal.space.id}`
                }
              }"
              class="flex items-center"
            >
              <UiLabel
                :is-active="selected"
                :count="
                  proposal.executions
                    .map(execution => execution.transactions.length)
                    .reduce((a, b) => a + b, 0)
                "
                text="Execution"
                class="inline-block"
              />
            </UiTab>
            <template v-if="discussion">
              <UiTab
                v-if="discourseTopic?.posts_count"
                v-slot="{ selected }"
                value="space-proposal-discussion"
                :to="{
                  name: 'space-proposal-discussion',
                  params: {
                    proposal: proposal.proposal_id,
                    space: `${proposal.network}:${proposal.space.id}`
                  }
                }"
                class="flex items-center"
              >
                <UiLabel
                  :is-active="selected"
                  :count="discourseTopic.posts_count"
                  text="Discussion"
                  class="inline-block"
                />
              </UiTab>
              <AppLink v-else :to="discussion" class="flex items-center">
                <UiEyebrow class="text-skin-text">Discussion</UiEyebrow>
                <IH-arrow-sm-right class="-rotate-45 text-skin-text" />
              </AppLink>
            </template>
          </UiTabs>
        </UiScrollerHorizontal>
        <router-view :proposal="proposal" />
      </div>

      <UiResizableHorizontal
        id="proposal-sidebar"
        :default="340"
        :max="440"
        :min="340"
        :class="[
          'shrink-0 md:h-full z-40 border-l-0 md:border-l bg-skin-bg',
          {
            'hidden md:block': withoutContentInBottom
          }
        ]"
      >
        <UiAffix
          data-testid="proposal-sidebar"
          :top="TOTAL_NAV_HEIGHT"
          :bottom="64"
        >
          <div v-bind="$attrs" class="flex flex-col gap-4 p-4 pb-0 !h-auto">
            <div v-if="hasVoteSection" class="max-md:hidden">
              <UiEyebrow class="mb-2.5 flex items-center space-x-2">
                <template v-if="editMode">
                  <IH-cursor-click />
                  <span>Edit your vote</span>
                </template>
                <template v-else-if="currentVote">
                  <IH-check-circle />
                  <span>Your vote</span>
                </template>
                <template v-else>
                  <IH-cursor-click />
                  <span>Cast your vote</span>
                </template>
              </UiEyebrow>
              <div class="space-y-2">
                <IndicatorVotingPower
                  v-if="
                    (!currentVote || editMode) &&
                    ['pending', 'active'].includes(proposal.state)
                  "
                  v-slot="votingPowerProps"
                  :network-id="proposal.network"
                  :voting-power="votingPower"
                  :is-loading="isVotingPowerPending"
                  :is-error="isVotingPowerError"
                  @fetch="fetchVotingPower"
                >
                  <div v-if="votingPowerError?.message === 'NOT_READY_YET'">
                    <IH-exclamation-circle
                      class="mr-1 -mt-1 inline-block h-[27px]"
                    />
                    Please allow a few minutes for the voting power to be
                    computed.
                  </div>
                  <div v-else class="flex gap-1.5 items-center">
                    <span :id="votingPowerLabelId" class="shrink-0">
                      Voting power:
                    </span>
                    <UiButton
                      :id="votingPowerButtonId"
                      plain
                      :aria-labelledby="`${votingPowerLabelId} ${votingPowerButtonId}`"
                      class="truncate"
                      :disabled="isVotingPowerPending"
                      :class="{
                        'cursor-not-allowed': isVotingPowerPending
                      }"
                      @click="votingPowerProps.onClick"
                    >
                      <UiLoading v-if="isVotingPowerPending" />
                      <IH-exclamation
                        v-else-if="isVotingPowerError"
                        class="inline-block text-rose-500"
                      />
                      <span
                        v-else
                        class="text-skin-link"
                        v-text="getFormattedVotingPower(votingPower)"
                      />
                    </UiButton>
                    <AppLink
                      v-if="
                        votingPower?.votingPowers?.every(v => v.value === 0n)
                      "
                      :to="`${DOCS_URL}/faq#why-is-my-voting-power-equal-to-0`"
                    >
                      <IH-question-mark-circle />
                    </AppLink>
                  </div>
                </IndicatorVotingPower>
                <ProposalVote
                  v-if="proposal"
                  :proposal="proposal"
                  :edit-mode="editMode"
                  @enter-edit-mode="editMode = true"
                >
                  <ProposalVoteForm
                    :proposal="proposal"
                    :default-choice="currentVote?.choice"
                    @vote="handleVoteClick"
                  />
                </ProposalVote>
              </div>
            </div>
            <div v-if="!proposal.cancelled">
              <UiEyebrow class="mb-2.5 flex items-center gap-2">
                <IH-chart-square-bar />
                Results
              </UiEyebrow>
              <ProposalResults
                with-details
                :proposal="proposal"
                :decimals="votingPowerDecimals"
              />
            </div>
            <div v-if="space.labels?.length && proposal.labels?.length">
              <UiEyebrow class="mb-2.5 flex items-center gap-2">
                <IH-tag />
                Labels
              </UiEyebrow>
              <ProposalLabels
                :space-id="`${space.network}:${space.id}`"
                :space-labels="space.labels"
                :labels="proposal.labels"
                with-link
              />
            </div>
            <div>
              <UiEyebrow class="mb-2.5 flex items-center gap-2">
                <IH-clock />
                Timeline
              </UiEyebrow>
              <ProposalTimeline :data="proposal" />
            </div>
          </div>
        </UiAffix>
      </UiResizableHorizontal>
      <div
        v-if="hasVoteSection"
        class="md:hidden sticky bottom-0 z-40 border-t bg-skin-bg p-3"
      >
        <ProposalVote
          :proposal="proposal"
          @enter-edit-mode="handleVoteClick(null)"
        >
          <template #waiting>
            <TimeRelative
              v-slot="{ relativeTime }"
              :time="proposal.start"
              without-suffix
            >
              Voting starts
              {{ relativeTime === 'now' ? 'soon' : `in ${relativeTime}` }}
            </TimeRelative>
          </template>
          <UiButton
            primary
            class="w-full"
            :size="48"
            @click="handleVoteClick(null)"
          >
            Vote
          </UiButton>
        </ProposalVote>
      </div>
    </template>
    <teleport to="#modal">
      <ModalTerms
        v-if="space.terms"
        :open="modalOpenTerms"
        :space="space"
        @close="modalOpenTerms = false"
        @accept="handleAcceptTerms"
      />
      <ModalVote
        v-if="proposal"
        :choice="selectedChoice"
        :reason="preparedReason"
        :proposal="proposal"
        :open="modalOpenVote"
        @close="
          modalOpenVote = false;
          preparedReason = undefined;
        "
        @voted="handleVoteSubmitted"
      />
    </teleport>
  </div>
</template>
