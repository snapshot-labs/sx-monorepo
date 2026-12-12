<script setup lang="ts">
import { Switch, SwitchThumb } from '@ui-sdk/vue/switch';

const enabled = defineModel<boolean>({ required: true });

defineProps<{
  title?: string;
  tooltip?: string;
}>();
</script>

<template>
  <label class="flex items-center gap-2">
    <Switch
      v-model:checked="enabled"
      class="relative inline-flex h-[22px] w-[38px] shrink-0 cursor-pointer rounded-full border-2 border-transparent bg-skin-border data-[checked]:bg-skin-primary transition-colors duration-200 ease-in-out focus:outline-none focus-visible:ring-2 focus-visible:ring-white/75"
    >
      <SwitchThumb
        class="flex justify-center items-center pointer-events-none h-[18px] w-[18px] transform translate-x-0 data-[checked]:translate-x-[16px] rounded-full bg-skin-bg shadow-lg ring-0 transition duration-200 ease-in-out"
      >
        <IC-switch-enabled v-if="enabled" class="text-skin-primary" />
        <IC-switch-disabled v-else class="text-skin-text" />
      </SwitchThumb>
    </Switch>
    <span class="text-skin-link flex items-center gap-1">
      <template v-if="title">
        {{ title }}
        <UiTooltip v-if="tooltip" :title="tooltip">
          <IH-question-mark-circle class="shrink-0" />
        </UiTooltip>
      </template>
      <slot v-else />
    </span>
  </label>
</template>
