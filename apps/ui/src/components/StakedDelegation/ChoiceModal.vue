<script setup lang="ts">
import {
  getValidator,
  isSameAddress,
  Membership,
  normalizeAddress
} from '@/helpers/stakedVoteDelegation';
import IHSwitchHorizontal from '~icons/heroicons-outline/switch-horizontal';
import IHUser from '~icons/heroicons-outline/user';
import IHUserGroup from '~icons/heroicons-outline/user-group';

const props = defineProps<{
  open: boolean;
  account: string;
  delegatee: string | null | undefined;
  memberships?: Membership[];
}>();

const emit = defineEmits<{ (e: 'close'): void }>();

const { pendingAction, isReadOnly, delegate, keepOwnVote, resetDelegation } =
  useStakedDelegationActions();

const OPTIONS = [
  {
    id: 'default',
    title: 'Let my validators vote',
    description: 'Your validators vote for you.',
    icon: IHUserGroup
  },
  {
    id: 'self',
    title: 'Vote myself',
    description: 'You vote with all your stake.',
    icon: IHUser
  },
  {
    id: 'delegate',
    title: 'Delegate to someone',
    description: 'One address votes for you.',
    icon: IHSwitchHorizontal
  }
] as const;

type Option = (typeof OPTIONS)[number]['id'];

const current = computed<Option>(() => {
  if (!props.delegatee) return 'default';
  return isSameAddress(props.delegatee, props.account) ? 'self' : 'delegate';
});

const selected = ref<Option>('default');
/** The picked delegate, normalized, or '' until one is picked. */
const delegateTo = ref('');
const isPickerShown = ref(false);
const searchValue = ref('');
const searchRef = ref<{ searchInput: HTMLInputElement | null } | null>(null);
const delegateField = ref<HTMLElement | null>(null);
const previewRef = ref<HTMLElement | null>(null);

// Bring the delegate field into view when "Delegate" is picked. Focus stays
// on the option so arrow-key navigation keeps working.
watch(selected, async (value, previous) => {
  if (value !== 'delegate' || previous === 'delegate' || !props.open) return;
  await nextTick();
  delegateField.value?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
});
const radioRefs = ref<HTMLButtonElement[]>([]);

watch(
  () => props.open,
  isOpen => {
    if (!isOpen) return;
    isPickerShown.value = false;
    selected.value = current.value;
    delegateTo.value =
      current.value === 'delegate' ? normalizeAddress(props.delegatee!) : '';
  },
  { immediate: true }
);

const isOwnAddress = computed(() =>
  isSameAddress(delegateTo.value, props.account)
);

async function showPicker() {
  // The list starts at the top, not where the options were scrolled to. The
  // modal body scrolls, and its shell too on small screens.
  const body = delegateField.value?.closest('[data-testid="modal-body"]');
  [body, body?.parentElement].forEach(el => el?.scrollTo({ top: 0 }));
  searchValue.value = '';
  isPickerShown.value = true;
  await nextTick();
  searchRef.value?.searchInput?.focus();
}

async function hidePicker() {
  isPickerShown.value = false;
  await nextTick();
  delegateField.value?.scrollIntoView({ block: 'nearest' });
}

function pick(address: string) {
  delegateTo.value = normalizeAddress(address);
  hidePicker();
}

const isDirty = computed(
  () =>
    selected.value !== current.value ||
    (selected.value === 'delegate' &&
      !isSameAddress(delegateTo.value, props.delegatee))
);

/** Delegate to preview; `undefined` until a valid one is picked. */
const previewDelegatee = computed<string | null | undefined>(() => {
  if (selected.value === 'default') return null;
  if (selected.value === 'self') return props.account;
  return delegateTo.value && !isOwnAddress.value ? delegateTo.value : undefined;
});

const canSave = computed(
  () =>
    isDirty.value &&
    !pendingAction.value &&
    !isReadOnly.value &&
    previewDelegatee.value !== undefined
);

const saveLabel = computed(() => {
  if (!isDirty.value) return 'No changes';
  if (selected.value === 'default') return 'Go back to default';
  if (selected.value === 'self') return 'Vote myself';
  return 'Delegate';
});

/**
 * Set when the chosen delegate is a validator's staker address. The SNIP
 * applies an explicit delegate as given: the validator's vote receiver and
 * decline setting are skipped, so say so.
 */
const delegateValidatorNote = computed(() => {
  if (selected.value !== 'delegate' || !previewDelegatee.value) return '';
  if (!getValidator(previewDelegatee.value)) return '';
  const isMine = props.memberships?.some(m =>
    isSameAddress(m.validator.staker, previewDelegatee.value)
  );
  const rule =
    "Your vote goes straight to this staker address, skipping the validator's vote receiver and decline setting.";
  return isMine ? `It already gets your vote by default. ${rule}` : rule;
});

const isPreviewShown = computed(
  () =>
    isDirty.value &&
    !!props.memberships?.length &&
    previewDelegatee.value !== undefined
);

// Keep the "After you save" list in view when it appears or changes.
watch(
  () => [isPreviewShown.value, previewDelegatee.value] as const,
  async ([isShown]) => {
    if (!isShown || !props.open) return;
    await nextTick();
    previewRef.value?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  }
);

// Arrow keys move the selection, as in a native radio group.
function handleRadioKeydown(event: KeyboardEvent, index: number) {
  const step = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[
    event.key
  ];
  if (!step) return;
  event.preventDefault();
  const next = (index + step + OPTIONS.length) % OPTIONS.length;
  selected.value = OPTIONS[next].id;
  radioRefs.value[next]?.focus();
}

async function save() {
  if (!canSave.value) return;
  let ok: boolean;
  if (selected.value === 'default') ok = await resetDelegation();
  else if (selected.value === 'self') ok = await keepOwnVote();
  else ok = await delegate(delegateTo.value);
  if (ok) emit('close');
}
</script>

<template>
  <UiModal :open="open" :closeable="!pendingAction" @close="emit('close')">
    <template #header>
      <h3>Who votes with your stake?</h3>
      <template v-if="isPickerShown">
        <button
          type="button"
          class="absolute left-0 -top-1 p-4"
          aria-label="Back"
          @click="hidePicker"
        >
          <IH-arrow-narrow-left class="mr-2" />
        </button>
        <UiModalSearchInput
          ref="searchRef"
          v-model="searchValue"
          placeholder="Search validators or paste an address"
        />
      </template>
    </template>

    <StakedDelegationValidatorPicker
      v-if="isPickerShown"
      :search-value="searchValue"
      @pick="pick"
    />
    <div v-else class="p-4 flex flex-col gap-3">
      <div class="flex flex-col gap-2" role="radiogroup">
        <button
          v-for="(option, index) in OPTIONS"
          :key="option.id"
          ref="radioRefs"
          type="button"
          role="radio"
          :aria-checked="selected === option.id"
          :tabindex="selected === option.id ? 0 : -1"
          :disabled="!!pendingAction"
          class="text-left border rounded-lg px-3 py-2.5 flex items-center gap-3 transition-colors disabled:cursor-not-allowed focus:outline-none focus-visible:ring-2 focus-visible:ring-skin-link"
          :class="
            selected === option.id
              ? 'border-skin-link bg-skin-border/30'
              : 'hover:border-skin-text'
          "
          @click="selected = option.id"
          @keydown="handleRadioKeydown($event, index)"
        >
          <div
            class="size-[32px] shrink-0 rounded-full flex items-center justify-center"
            :class="
              selected === option.id
                ? 'bg-skin-link text-skin-bg'
                : 'bg-skin-border text-skin-link'
            "
          >
            <component :is="option.icon" class="size-[16px]" />
          </div>
          <div class="flex-1 min-w-0">
            <div class="flex items-center gap-2">
              <span
                class="text-skin-heading text-[19px]"
                v-text="option.title"
              />
              <UiPill v-if="current === option.id">Current</UiPill>
            </div>
            <div
              class="text-skin-text text-[17px] leading-6 truncate"
              v-text="option.description"
            />
          </div>
          <span
            class="size-[18px] shrink-0 rounded-full border-2 flex items-center justify-center"
            :class="
              selected === option.id ? 'border-skin-link' : 'border-skin-border'
            "
          >
            <span
              v-if="selected === option.id"
              class="size-[8px] rounded-full bg-skin-link"
            />
          </span>
        </button>
      </div>

      <div
        v-if="selected === 'delegate'"
        ref="delegateField"
        class="s-box s-input-pb-0 flex flex-col gap-1.5"
      >
        <div class="s-base !mb-0">
          <div class="s-label">Delegate</div>
          <button
            type="button"
            class="s-input text-left h-[61px]"
            @click="showPicker"
          >
            <div class="flex items-center gap-2">
              <StakedDelegationAddress
                v-if="delegateTo"
                :address="delegateTo"
                :size="24"
                :linked="false"
                compact
                class="flex-1"
              />
              <span v-else class="flex-1 truncate">
                Select a validator or an address
              </span>
              <IH-chevron-down class="shrink-0" />
            </div>
          </button>
        </div>
        <p v-if="isOwnAddress" class="text-skin-danger text-[17px] leading-6">
          That is your own address. Choose "Vote myself" instead.
        </p>
        <p
          v-if="delegateValidatorNote"
          class="text-skin-text text-[17px] leading-6"
          v-text="delegateValidatorNote"
        />
      </div>

      <div ref="previewRef" class="empty:hidden">
        <StakedDelegationVotingPowerPreview
          v-if="isPreviewShown"
          :account="account"
          :memberships="memberships!"
          :delegatee="previewDelegatee!"
        />
      </div>
      <p class="text-skin-text text-[17px] leading-6">
        Applies to new proposals, not open ones. You can change it anytime.
      </p>
    </div>

    <template v-if="!isPickerShown" #footer>
      <div class="flex flex-col gap-2.5">
        <UiButton
          primary
          class="w-full"
          :disabled="!canSave"
          :loading="!!pendingAction"
          @click="save"
        >
          {{ saveLabel }}
        </UiButton>
        <span v-if="pendingAction" class="text-skin-text text-[15px]">
          Confirm in your wallet, then wait for the transaction to be accepted.
        </span>
        <span v-else-if="isReadOnly" class="text-skin-text text-[15px]">
          Viewing as a guest. Connect this wallet to save.
        </span>
      </div>
    </template>
  </UiModal>
</template>
