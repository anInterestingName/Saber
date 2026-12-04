<template>
  <div v-if="matrix" class="vpn-qr-code">
    <svg
      class="vpn-qr-code__svg"
      :viewBox="`0 0 ${viewSize} ${viewSize}`"
      role="img"
      :aria-label="label"
    >
      <path :d="pathData" fill="currentColor" />
    </svg>
  </div>
</template>

<script setup lang="ts">
import { computed } from 'vue';
import { generateQrMatrix } from '@/utils/qrCode';

const props = defineProps<{
  value: string;
  label?: string;
}>();

const quietZone = 2;
const matrix = computed(() => generateQrMatrix(props.value));
const viewSize = computed(() => (matrix.value ? matrix.value.length + quietZone * 2 : 0));
const pathData = computed(() => {
  if (!matrix.value) return '';
  const segments: string[] = [];
  matrix.value.forEach((row, r) => {
    row.forEach((cell, c) => {
      if (cell) segments.push(`M${c + quietZone},${r + quietZone}h1v1h-1z`);
    });
  });
  return segments.join('');
});
</script>

<style scoped>
.vpn-qr-code {
  display: inline-flex;
  padding: var(--saber-space-3);
  border: 1px solid var(--saber-border);
  border-radius: var(--saber-radius-surface);
  background: var(--saber-surface);
  color: var(--saber-text-primary);
}

.vpn-qr-code__svg {
  width: 176px;
  height: 176px;
  display: block;
}
</style>
