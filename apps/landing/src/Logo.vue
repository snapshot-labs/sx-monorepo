<script setup lang="ts">
import { LOGO_PATHS } from './logo';
</script>

<template>
  <a
    href="/"
    aria-label="Snapshot home"
    class="flex h-[66px] items-center px-5"
  >
    <svg width="38" height="38" viewBox="0 0 300 300" aria-hidden="true">
      <path v-for="d in LOGO_PATHS" :key="d" :d="d" />
    </svg>
  </a>
</template>
