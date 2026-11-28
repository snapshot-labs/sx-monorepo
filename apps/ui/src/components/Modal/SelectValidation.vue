<script lang="ts">
type EnumOption = { const: string; title: string };

type ValidationDetails = {
  key:
    | 'any'
    | 'only-members'
    | 'basic'
    | 'passport-gated'
    | 'karma-eas-attestation';
  schema: Record<string, any> | null;
  proposalValidationOnly?: boolean;
};

const validations = ref([] as ValidationDetails[]);
</script>

<script setup lang="ts">
import { VALIDATION_TYPES_INFO } from '@/helpers/constants';
import { clone } from '@/helpers/utils';
import { getValidator } from '@/helpers/validation';
import { StrategyConfig } from '@/networks/types';
import { ChainId, NetworkID, Validation } from '@/types';

const SCORE_API_URL = 'https://score.snapshot.org/api/validations';
const STRATEGIES_WITHOUT_PARAMS: ValidationDetails['key'][] = [
  'any',
  'only-members'
];

const props = withDefaults(
  defineProps<{
    open: boolean;
    networkId: NetworkID;
    defaultChainId: ChainId;
    spaceId: string;
    votingPowerSymbol: string;
    type: 'voting' | 'proposal';
    current?: Validation;
    skipMenu?: boolean;
  }>(),
  { skipMenu: false }
);

const emit = defineEmits<{
  (e: 'save', type: Validation): void;
  (e: 'close'): void;
}>();

const isLoading = ref(false);
const hasError = ref(false);
const selectedValidation = ref(null as ValidationDetails | null);
const form = ref({} as Record<string, any>);
const rawParams = ref('{}');
const customStrategies = ref([] as StrategyConfig[]);
const isTestStrategiesModalOpen = ref(false);
const testedStrategies: Ref<StrategyConfig[]> = ref([]);

async function fetchValidations() {
  if (isLoading.value || validations.value.length) return;

  isLoading.value = true;
  hasError.value = false;

  try {
    const response = await fetch(SCORE_API_URL);
    validations.value = Object.values(await response.json());
  } catch (err) {
    console.log('failed to load validations', err);
    hasError.value = true;
  } finally {
    isLoading.value = false;
  }
}

const filteredValidations = computed(() => {
  const apiValidations = validations.value.filter(validation => {
    if (props.type === 'proposal') return true;

    return !validation.proposalValidationOnly;
  });

  if (props.type === 'proposal') {
    return [
      {
        key: 'only-members' as const,
        schema: null
      },
      ...apiValidations
    ];
  }

  return [
    {
      key: 'any' as const,
      schema: null
    },
    ...apiValidations
  ];
});

const definition = computed(() => {
  if (!selectedValidation.value) return null;

  const current =
    selectedValidation.value.schema?.definitions?.Validation ?? null;

  if (!current) return null;

  const updated = clone(current);
  for (const key in updated.properties) {
    if (updated.properties[key].description) {
      updated.properties[key].tooltip = updated.properties[key].description;
      delete updated.properties[key].description;
    }

    if (updated.properties[key].anyOf) {
      updated.properties[key].enum = updated.properties[key].anyOf.map(
        (item: EnumOption) => item.const
      );
      updated.properties[key].options = updated.properties[key].anyOf.map(
        (item: EnumOption) => ({
          id: item.const,
          name: item.title
        })
      );
      delete updated.properties[key].anyOf;
    }

    if (updated.properties[key].items?.anyOf) {
      updated.properties[key].items.enum = updated.properties[
        key
      ].items.anyOf.map((item: EnumOption) => item.const);
      updated.properties[key].options = updated.properties[key].items.anyOf.map(
        (item: EnumOption) => ({
          id: item.const,
          name: item.title
        })
      );
      delete updated.properties[key].items.anyOf;
    }
  }

  if (form.value.operator === 'NONE') {
    delete updated.properties.stamps;
  }

  if (selectedValidation.value.key === 'basic') {
    updated.properties.minScore.examples = ['e.g. 1.23'];
    delete updated.properties.strategies;

    if (props.type === 'proposal') delete updated.properties.useLatestBlock;
  }

  return updated;
});

const formErrors = computed(() => {
  let errors = {} as Record<string | symbol, string>;

  if (!definition.value) {
    try {
      JSON.parse(rawParams.value);
      return {};
    } catch {
      return { rawParams: 'Invalid JSON' };
    }
  }

  const validator = getValidator(definition.value);

  return {
    ...errors,
    ...validator.validate(form.value, {
      skipEmptyOptionalFields: true
    })
  };
});

function handleSelect(validationDetails: ValidationDetails) {
  if (STRATEGIES_WITHOUT_PARAMS.includes(validationDetails.key)) {
    emit('save', { name: validationDetails.key, params: {} });
    emit('close');
    return;
  }

  selectedValidation.value = validationDetails;
  if (selectedValidation.value.key !== props.current?.name) {
    form.value = {};
    rawParams.value = '{}';
  }

  if (selectedValidation.value.key === 'basic') {
    if (form.value.strategies) {
      customStrategies.value = form.value.strategies.map(
        (strategy: {
          network: string;
          name: string;
          params: Record<string, any>;
        }) => ({
          id: crypto.randomUUID(),
          chainId: strategy.network,
          address: strategy.name,
          name: strategy.name,
          paramsDefinition: null,
          params: clone(strategy.params)
        })
      );
    }

    form.value.strategies ??= [];
  } else if (selectedValidation.value.key === 'passport-gated') {
    form.value.scoreThreshold ??= 0;
    form.value.operator ??= 'NONE';
    form.value.stamps ??= [];

    // Remove unsupported options
    form.value.stamps =
      definition.value.properties?.stamps?.options
        ?.filter((option: { id: string }) =>
          form.value.stamps.includes(option.id)
        )
        ?.map((option: { id: string }) => option.id) ?? form.value.stamps;
  }
}

function getValidationInfo(key: ValidationDetails['key']) {
  return VALIDATION_TYPES_INFO[key === 'any' ? 'any-voting' : key];
}

function handleApply() {
  if (!selectedValidation.value) return;

  const params = definition.value ? form.value : JSON.parse(rawParams.value);

  if (selectedValidation.value.key === 'basic') {
    if (customStrategies.value.length) {
      params.strategies = customStrategies.value.map(strategy => ({
        name: strategy.name,
        network: strategy.chainId,
        params: strategy.params
      }));
    } else {
      delete params.strategies;
    }

    if (params.useLatestBlock === false) delete params.useLatestBlock;
  }

  emit('save', { name: selectedValidation.value.key, params });
  emit('close');
}

function handleTestStrategies(strategies: StrategyConfig[]) {
  testedStrategies.value = strategies;
  isTestStrategiesModalOpen.value = true;
}

watch(
  () => props.open,
  async value => {
    if (value) {
      selectedValidation.value = null;
      await fetchValidations();

      if (props.current) {
        form.value = clone(props.current.params);
        rawParams.value = JSON.stringify(props.current.params, null, 2);

        if (props.skipMenu) {
          const selectedValidationDetail = filteredValidations.value.find(
            v => v.key === props.current!.name
          );
          if (selectedValidationDetail) {
            handleSelect(selectedValidationDetail);
          }
        }
      }
    }
  },
  { immediate: true }
);
</script>

<template>
  <UiModal :open="open" @close="emit('close')">
    <template #header>
      <h3>
        <template v-if="selectedValidation">Configure validation</template>
        <template v-else>Select validation</template>
      </h3>
    </template>
    <div class="p-4 flex flex-col gap-2.5">
      <UiLoading v-if="isLoading" class="m-auto" />
      <UiStateWarning v-else-if="hasError" class="justify-center">
        Failed to load strategies.
      </UiStateWarning>
      <div v-else-if="selectedValidation" class="s-box">
        <UiForm
          v-if="definition"
          v-model="form"
          :error="formErrors"
          :definition="definition"
        />
        <UiTextarea
          v-else
          v-model:model-value="rawParams"
          :definition="{
            type: 'string',
            title: 'Strategy parameters'
          }"
          :error="formErrors.rawParams"
        />
        <template v-if="selectedValidation.key === 'basic'">
          <div class="flex items-center justify-between gap-1 mb-2 mt-4">
            <div class="flex items-center gap-1">
              <UiEyebrow class="font-medium">Custom strategies</UiEyebrow>
              <UiTooltip
                title="Calculate the score with a different configuration of Voting Strategies"
              >
                <IH-question-mark-circle class="shrink-0" />
              </UiTooltip>
            </div>
            <UiTooltip
              class="flex items-center"
              title="Test all custom strategies"
            >
              <button
                :disabled="!customStrategies.length"
                class="text-skin-link"
                @click="handleTestStrategies(customStrategies)"
              >
                <IH-play />
              </button>
            </UiTooltip>
          </div>
          <UiStrategiesConfiguratorOffchain
            v-model="customStrategies"
            class="mt-3"
            allow-duplicates
            :network-id="networkId"
            :default-chain-id="defaultChainId"
            @test-strategies="handleTestStrategies"
          >
            <template #empty>
              <div class="p-3 border border-dashed rounded-lg text-center">
                No custom strategies added, space voting strategies will be used
                to compute score.
              </div>
            </template>
          </UiStrategiesConfiguratorOffchain>
        </template>
      </div>
      <UiSelectorGroup
        v-else
        :model-value="current?.name"
        aria-label="Validation"
        class="flex flex-col gap-2.5"
        @select="
          key => handleSelect(filteredValidations.find(v => v.key === key)!)
        "
      >
        <UiSelector
          v-for="validation in filteredValidations"
          :key="validation.key"
          :value="validation.key"
          :is-active="current?.name === validation.key"
        >
          <div class="w-full">
            <div class="flex items-center gap-2 overflow-hidden">
              <h4
                class="text-skin-link truncate"
                v-text="getValidationInfo(validation.key).label"
              />
              <UiPill
                v-if="validation.key === 'passport-gated'"
                variant="secondary"
                label="Beta"
                data-agent-hidden
              />
            </div>
            <!-- An agent names the choice by its title alone -->
            <div
              data-agent-hidden
              v-text="getValidationInfo(validation.key).description"
            />
          </div>
        </UiSelector>
      </UiSelectorGroup>
    </div>
    <template v-if="selectedValidation" #footer>
      <UiButton
        class="w-full"
        :disabled="Object.keys(formErrors).length > 0"
        @click="handleApply"
      >
        Apply changes
      </UiButton>
    </template>
  </UiModal>
  <teleport to="#modal">
    <ModalTestStrategy
      :open="isTestStrategiesModalOpen"
      :network-id="networkId"
      :chain-id="defaultChainId"
      :space-id="spaceId"
      :voting-power-symbol="votingPowerSymbol"
      :strategies="testedStrategies"
      @close="isTestStrategiesModalOpen = false"
    />
  </teleport>
</template>
