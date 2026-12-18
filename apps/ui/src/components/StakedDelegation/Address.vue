<script setup lang="ts">
import {
  getValidator,
  getValidatorProfile
} from '@/helpers/stakedVoteDelegation';
import { getNames } from '@/helpers/stamp';
import { shortenAddress } from '@/helpers/utils';

const props = withDefaults(
  defineProps<{
    address: string;
    size?: number;
    label?: string;
    subtitle?: string;
    /** Link the name to the address's page. Off inside clickable rows. */
    linked?: boolean;
    /** Name only, no second line. */
    compact?: boolean;
  }>(),
  { size: 32, linked: true }
);

const name = ref('');
const { request: requestProfile, getProfile } = useSnapshotProfiles();

watch(
  () => props.address,
  async address => {
    name.value = '';
    requestProfile(address);
    if (!address) return;
    name.value = (await getNames([address]))[address] || '';
  },
  { immediate: true }
);

const validator = computed(() => getValidator(props.address));

const displayName = computed(
  () =>
    props.label ||
    validator.value?.name ||
    getProfile(props.address)?.name ||
    name.value ||
    shortenAddress(props.address)
);

// Validators have their page here, other addresses their profile page
const route = useRoute();
const page = computed(() => {
  const prefix = String(route.name).split('-')[0];
  return validator.value
    ? {
        name: `${prefix}-delegation-validator`,
        params: { address: props.address }
      }
    : { name: `${prefix}-user`, params: { user: props.address } };
});
</script>

<template>
  <div class="flex items-center gap-2.5 min-w-0">
    <!-- Snapshot profile picture, else Starknet ID picture, else generated -->
    <UiStamp :id="address" type="avatar" :size="size" class="shrink-0" />
    <div class="min-w-0 leading-[22px]">
      <div class="flex items-center gap-1.5 min-w-0">
        <!-- Names as in the validators table -->
        <AppLink
          v-if="linked"
          :to="page"
          class="text-skin-link truncate"
          :class="{ 'font-semibold text-[19px]': !compact }"
        >
          {{ displayName }}
        </AppLink>
        <span
          v-else
          class="text-skin-link truncate"
          :class="{ 'font-semibold text-[19px]': !compact }"
        >
          {{ displayName }}
        </span>
        <UiTooltip
          v-if="getValidatorProfile(address)?.verified"
          title="Profile verified by the Starknet Foundation"
        >
          <IS-badge-check class="size-[16px] text-skin-link shrink-0" />
        </UiTooltip>
        <slot name="badge" />
      </div>
      <div
        v-if="!compact"
        class="text-[17px] text-skin-text truncate"
        v-text="subtitle || shortenAddress(address)"
      />
    </div>
  </div>
</template>
