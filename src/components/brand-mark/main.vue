<template>
  <svg
    class="brand-mark"
    xmlns="http://www.w3.org/2000/svg"
    viewBox="0 0 48 48"
    focusable="false"
    :role="label ? 'img' : undefined"
    :aria-label="label || undefined"
    :aria-hidden="label ? undefined : 'true'"
  >
    <path fill="currentColor" d="M24 0 30 18 48 24 30 30 24 48 18 30 0 24 18 18Z" />
  </svg>
</template>

<script setup lang="ts">
withDefaults(
  defineProps<{
    label?: string;
  }>(),
  {
    label: '',
  }
);
</script>

<style lang="scss" scoped>
.brand-mark {
  display: block;
}
</style>
