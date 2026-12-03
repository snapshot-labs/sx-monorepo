<script setup lang="ts">
import { StrategyWithTreasury } from '@/composables/useTreasuries';
import {
  parseSafeImportFile,
  SafeImportError
} from '@/helpers/safe/transactions';
import { simulate } from '@/helpers/tenderly';
import { getExecutionName } from '@/helpers/ui';
import { getChainIdKind, shorten } from '@/helpers/utils';
import { getNetwork } from '@/networks';
import { Contact, Space, Transaction as TransactionType } from '@/types';

const model = defineModel<TransactionType[]>({
  required: true
});

const props = defineProps<{
  space: Space;
  disabled?: boolean;
  strategy: StrategyWithTreasury;
  importTransactions: (transactions: TransactionType[]) => boolean;
  extraContacts?: Contact[];
}>();

const uiStore = useUiStore();
const { treasury } = useTreasury(props.strategy.treasury);

const editedTx: Ref<number | null> = ref(null);
const modalState: Ref<{
  sendToken?: any;
  sendNft?: any;
  stakeToken?: any;
  contractCall?: any;
}> = ref({});
const modalOpen = ref({
  sendToken: false,
  sendNft: false,
  stakeToken: false,
  contractCall: false
});
const simulationState: Ref<
  'SIMULATING' | 'SIMULATION_SUCCEDED' | 'SIMULATION_FAILED' | null
> = ref(null);
const isImportingFile = ref(false);
const fileInput = ref<HTMLInputElement | null>(null);
let isDisposed = false;

onScopeDispose(() => {
  isDisposed = true;
});

const network = computed(() => getNetwork(props.space.network));
// Tenderly runs every transaction as a call.
const hasDelegatecall = computed(() => model.value.some(isDelegatecall));

function addTx(tx: TransactionType) {
  const newValue = [...model.value];

  if (editedTx.value !== null) {
    newValue[editedTx.value] = tx;
  } else {
    newValue.push(tx);
  }

  model.value = newValue;
}

function removeTx(index: number) {
  model.value = [
    ...model.value.slice(0, index),
    ...model.value.slice(index + 1)
  ];
}

function openModal(
  type: 'sendToken' | 'sendNft' | 'stakeToken' | 'contractCall'
) {
  editedTx.value = null;
  modalState.value[type] = null;
  modalOpen.value[type] = true;
}

async function handleImportFile(event: Event) {
  const input = event.target as HTMLInputElement;
  const file = input.files?.[0];
  input.value = '';
  if (!file || !treasury.value || props.disabled || isImportingFile.value) {
    return;
  }

  const { importTransactions } = props;
  const chainId = treasury.value.network;
  const allowDelegatecall = props.strategy.type === 'safeSnap';
  isImportingFile.value = true;

  try {
    const { transactions, warnings } = await parseSafeImportFile(
      await file.text(),
      chainId,
      { allowDelegatecall }
    );

    if (isDisposed || props.disabled || !importTransactions(transactions)) {
      return;
    }
    uiStore.addNotification(
      'success',
      `Imported ${transactions.length} transaction${transactions.length === 1 ? '' : 's'}`
    );
    warnings.forEach(warning => uiStore.addNotification('warning', warning));
  } catch (err) {
    if (err instanceof SafeImportError) {
      uiStore.addNotification('error', err.message);
    } else {
      console.error(err);
      uiStore.addNotification('error', 'Failed to import Safe file');
    }
  } finally {
    isImportingFile.value = false;
  }
}

function isDelegatecall(tx: TransactionType) {
  return tx.operation === '1';
}

function getEditDisabledReason(tx: TransactionType) {
  if (tx._type === 'raw') return 'Editing raw transactions is not supported';
  if (isDelegatecall(tx)) {
    return 'Editing delegatecall transactions is not supported';
  }

  return '';
}

function editTx(index: number) {
  const tx = model.value[index];
  // The modal rebuilds the transaction without its operation.
  if (tx._type === 'raw' || isDelegatecall(tx)) return;

  editedTx.value = index;
  modalState.value[tx._type] = tx._form;
  modalOpen.value[tx._type] = true;
}

async function handleSimulateClick() {
  if (
    simulationState.value !== null ||
    !treasury.value ||
    getChainIdKind(treasury.value.network) !== 'evm' ||
    hasDelegatecall.value
  ) {
    return;
  }

  simulationState.value = 'SIMULATING';

  const valid = await simulate(
    Number(treasury.value.network),
    treasury.value.wallet,
    model.value
  );

  if (valid) {
    simulationState.value = 'SIMULATION_SUCCEDED';
    uiStore.addNotification('success', 'Execution simulation succeeded');
  } else {
    simulationState.value = 'SIMULATION_FAILED';
    uiStore.addNotification('error', 'Execution simulation failed');
  }
}

watch(
  () => model.value,
  () => {
    simulationState.value = null;
  }
);
</script>
<template>
  <div class="space-y-3">
    <div class="overflow-hidden border rounded-lg">
      <div
        v-if="treasury && network"
        class="w-full flex justify-between items-center px-4 py-3"
      >
        <UiBadgeNetwork
          :chain-id="treasury.network"
          class="mr-3 shrink-0 size-fit"
          :class="{
            'opacity-40': disabled
          }"
        >
          <UiStamp
            :id="treasury.wallet"
            type="avatar"
            :size="32"
            class="rounded-md"
          />
        </UiBadgeNetwork>
        <div class="flex-1 leading-[22px] overflow-hidden">
          <h4
            class="text-skin-link truncate"
            :class="{
              'text-skin-border': disabled
            }"
            v-text="treasury.name || shorten(treasury.wallet)"
          />
          <div
            class="text-skin-text text-[17px] truncate"
            :class="{
              'text-skin-border': disabled
            }"
            v-text="getExecutionName(props.space.network, strategy.type)"
          />
        </div>
        <div class="flex gap-2 shrink-0">
          <UiTooltip title="Send token">
            <UiButton
              aria-label="Send token"
              :disabled="!treasury || disabled || !treasury.supportsTokens"
              uniform
              @click="openModal('sendToken')"
            >
              <IH-cash />
            </UiButton>
          </UiTooltip>
          <UiTooltip title="Send NFT">
            <UiButton
              aria-label="Send NFT"
              :disabled="!treasury || disabled || !treasury.supportsNfts"
              uniform
              @click="openModal('sendNft')"
            >
              <IH-photograph />
            </UiButton>
          </UiTooltip>
          <UiTooltip title="Contract call">
            <UiButton
              aria-label="Contract call"
              :disabled="!treasury || disabled"
              uniform
              @click="openModal('contractCall')"
            >
              <IH-code />
            </UiButton>
          </UiTooltip>
          <UiTooltip title="Import Safe file">
            <UiButton
              aria-label="Import Safe file"
              :disabled="
                !treasury ||
                disabled ||
                getChainIdKind(treasury.network) !== 'evm'
              "
              :loading="isImportingFile"
              uniform
              @click="fileInput?.click()"
            >
              <IH-upload />
            </UiButton>
          </UiTooltip>
        </div>
      </div>
      <template v-if="model.length > 0 && treasury">
        <UiSectionHeader label="Transactions" class="border-t" />
        <div>
          <UiReorderList
            v-model="model"
            :aria-label="`Transactions from ${treasury.name || shorten(treasury.wallet)}`"
            handle=".handle"
            :item-key="(tx: TransactionType) => tx"
          >
            <template #item="{ element: tx, index: i }">
              <TransactionsListItem :tx="tx" :chain-id="treasury.network">
                <template v-if="model.length > 1" #left>
                  <div
                    class="handle touch-none text-skin-link cursor-pointer opacity-50 hover:opacity-100"
                  >
                    <IH-switch-vertical />
                  </div>
                </template>
                <template #right>
                  <div class="flex gap-3">
                    <UiTooltip :title="getEditDisabledReason(tx)">
                      <button
                        type="button"
                        aria-label="Edit transaction"
                        :disabled="!!getEditDisabledReason(tx)"
                        class="flex disabled:cursor-not-allowed disabled:opacity-40"
                        @click.stop="editTx(i)"
                      >
                        <IH-pencil />
                      </button>
                    </UiTooltip>
                    <button
                      type="button"
                      aria-label="Remove transaction"
                      @click.stop="removeTx(i)"
                    >
                      <IH-trash />
                    </button>
                  </div>
                </template>
              </TransactionsListItem>
            </template>
          </UiReorderList>
          <div
            class="border-t px-4 py-2 space-x-2 flex items-center justify-between"
          >
            <div class="flex items-center max-w-[70%]">
              {{ model.length }}
              {{ model.length === 1 ? 'transaction' : 'transactions' }}
            </div>
            <UiTooltip
              v-if="!network?.supportsSimulation"
              title="Simulation not supported on this network"
            >
              <IH-shield-exclamation />
            </UiTooltip>
            <UiTooltip
              v-else-if="hasDelegatecall"
              title="Simulation unavailable for delegatecall transactions"
            >
              <IH-shield-exclamation />
            </UiTooltip>
            <UiTooltip
              v-else-if="simulationState === null"
              title="Simulate execution"
            >
              <button
                type="button"
                class="flex"
                aria-label="Simulate execution"
                @click="handleSimulateClick"
              >
                <IH-shield-check class="text-skin-link" />
              </button>
            </UiTooltip>
            <UiLoading v-else-if="simulationState === 'SIMULATING'" />
            <UiTooltip
              v-if="simulationState === 'SIMULATION_SUCCEDED'"
              title="Execution simulation succeeded"
            >
              <IH-shield-check class="text-skin-success" />
            </UiTooltip>
            <UiTooltip
              v-if="simulationState === 'SIMULATION_FAILED'"
              title="Execution simulation failed"
            >
              <IH-shield-check class="text-skin-danger" />
            </UiTooltip>
          </div>
        </div>
      </template>
    </div>

    <teleport to="#modal">
      <ModalSendToken
        v-if="treasury && treasury.supportsTokens"
        :open="modalOpen.sendToken"
        :address="treasury.wallet"
        :network="treasury.network"
        :extra-contacts="extraContacts"
        :initial-state="modalState.sendToken"
        @close="modalOpen.sendToken = false"
        @add="addTx"
      />
      <ModalSendNft
        v-if="treasury && treasury.supportsNfts"
        :open="modalOpen.sendNft"
        :address="treasury.wallet"
        :network="treasury.network"
        :extra-contacts="extraContacts"
        :initial-state="modalState.sendNft"
        @close="modalOpen.sendNft = false"
        @add="addTx"
      />
      <ModalStakeToken
        v-if="treasury && treasury.supportsTokens"
        :open="modalOpen.stakeToken"
        :address="treasury.wallet"
        :network="treasury.network"
        :initial-state="modalState.stakeToken"
        @close="modalOpen.stakeToken = false"
        @add="addTx"
      />
      <ModalTransaction
        v-if="treasury"
        :open="modalOpen.contractCall"
        :network="treasury.network"
        :extra-contacts="extraContacts"
        :initial-state="modalState.contractCall"
        @close="modalOpen.contractCall = false"
        @add="addTx"
      />
    </teleport>

    <input
      ref="fileInput"
      type="file"
      accept=".json"
      class="hidden"
      @change="handleImportFile"
    />
  </div>
</template>
