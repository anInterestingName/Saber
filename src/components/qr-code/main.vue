<template>
  <div v-if="matrix" class="qr-code">
    <svg
      class="qr-code__svg"
      :style="svgStyle"
      :viewBox="`0 0 ${viewSize} ${viewSize}`"
      role="img"
      :aria-label="resolvedLabel"
    >
      <rect class="qr-code__bg" :width="viewSize" :height="viewSize" />
      <path class="qr-code__fg" :d="pathData" />
    </svg>
  </div>
  <slot v-else name="empty" />
</template>

<script setup lang="ts">
import { computed } from 'vue';
import { useI18n } from 'vue-i18n';
import { generateQrMatrix } from '@/utils/qrCode';

interface QrCodeProps {
  value: string;
  label?: string;
  size?: number;
  quietZone?: number;
}

const props = withDefaults(defineProps<QrCodeProps>(), {
  label: undefined,
  size: 176,
  quietZone: 4,
});

const { t } = useI18n();
const resolvedLabel = computed(() => props.label || t('common.qrCode.ariaLabel'));
const resolvedQuietZone = computed(() => Math.max(0, Math.floor(props.quietZone)));
const matrix = computed(() => generateQrMatrix(props.value));
const viewSize = computed(() =>
  matrix.value ? matrix.value.length + resolvedQuietZone.value * 2 : 0
);
const svgStyle = computed(() => {
  const px = `${Math.max(48, props.size)}px`;
  return { width: px, height: px };
});
const pathData = computed(() => {
  if (!matrix.value) return '';
  const pad = resolvedQuietZone.value;
  const segments: string[] = [];
  matrix.value.forEach((row, r) => {
    row.forEach((cell, c) => {
      if (cell) segments.push(`M${c + pad},${r + pad}h1v1h-1z`);
    });
  });
  return segments.join('');
});
</script>

<style scoped lang="scss">
.qr-code {
  display: inline-flex;
  padding: var(--saber-space-3);
  border: 1px solid var(--saber-border);
  border-radius: var(--saber-radius-surface);
  background: var(--saber-qr-bg);
  color: var(--saber-qr-fg);
}

:global(html.dark) .qr-code {
  border-color: var(--saber-border-strong);
  box-shadow: var(--saber-shadow);
}

.qr-code__svg {
  display: block;
}

.qr-code__bg {
  fill: var(--saber-qr-bg);
}

.qr-code__fg {
  fill: var(--saber-qr-fg);
}
</style>
