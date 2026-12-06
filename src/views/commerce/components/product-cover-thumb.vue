<template>
  <div
    class="product-cover-thumb"
    :class="[`product-cover-thumb--${size}`, `product-cover-thumb--${toneClass}`]"
    :aria-hidden="decorative ? 'true' : undefined"
  >
    <img
      v-if="safeUrl && !loadFailed"
      :src="safeUrl"
      :alt="alt"
      class="product-cover-thumb__img"
      @error="loadFailed = true"
    />
    <el-icon v-else :size="iconSize">
      <Ticket v-if="deliveryType === 'CARD'" />
      <Connection v-else-if="deliveryType === 'SERVICE'" />
      <Document v-else />
    </el-icon>
  </div>
</template>

<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import { Connection, Document, Ticket } from '@element-plus/icons-vue';
import { resolveSafeCoverUrl } from '../selfServicePresentation';

const props = withDefaults(
  defineProps<{
    coverUrl?: string | null;
    deliveryType?: string;
    alt?: string;
    size?: 'sm' | 'md' | 'lg';
    decorative?: boolean;
  }>(),
  {
    coverUrl: '',
    deliveryType: 'FILE',
    alt: '',
    size: 'md',
    decorative: true,
  }
);

const loadFailed = ref(false);
const safeUrl = computed(() => resolveSafeCoverUrl(props.coverUrl ?? undefined));

watch(safeUrl, () => {
  loadFailed.value = false;
});

const toneClass = computed(() => {
  if (props.deliveryType === 'CARD') return 'card';
  if (props.deliveryType === 'SERVICE') return 'service';
  return 'file';
});

const iconSize = computed(() => {
  if (props.size === 'lg') return 24;
  if (props.size === 'sm') return 18;
  return 20;
});
</script>

<style scoped lang="scss">
.product-cover-thumb {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
  overflow: hidden;
  border: 1px solid var(--saber-border);
  border-radius: var(--saber-radius-surface);
  background: var(--saber-surface-muted);
  color: var(--saber-text-secondary);
}

.product-cover-thumb--sm {
  width: var(--saber-control-height);
  height: var(--saber-control-height);
  border-radius: var(--saber-radius-control);
}

.product-cover-thumb--md {
  width: var(--saber-control-height-large);
  height: var(--saber-control-height-large);
}

.product-cover-thumb--lg {
  width: var(--saber-space-8);
  height: var(--saber-space-8);
}

.product-cover-thumb--card {
  color: var(--saber-status-success-text);
  background: var(--saber-status-success-soft);
  border-color: var(--saber-status-success-border);
}

.product-cover-thumb--service {
  color: var(--el-color-primary);
  background: var(--saber-accent-soft);
  border-color: var(--el-color-primary-light-7);
}

.product-cover-thumb--file {
  color: var(--saber-status-info-text);
  background: var(--saber-status-info-soft);
  border-color: var(--saber-status-info-border);
}

.product-cover-thumb__img {
  width: 100%;
  height: 100%;
  object-fit: cover;
  display: block;
}
</style>
