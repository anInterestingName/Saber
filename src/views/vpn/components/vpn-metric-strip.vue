<template>
  <div class="vpn-metric-strip">
    <button
      v-for="item in items"
      :key="item.key"
      type="button"
      class="vpn-metric-card"
      :class="{
        'vpn-metric-card--active': activeKey === item.key,
        'vpn-metric-card--interactive': interactive,
      }"
      :aria-pressed="interactive ? activeKey === item.key : undefined"
      :disabled="!interactive"
      @click="interactive && emit('select', item.key)"
    >
      <div class="vpn-metric-card__top">
        <span class="vpn-metric-card__label">{{ item.label }}</span>
        <span
          v-if="item.tone"
          class="vpn-metric-card__dot"
          :class="`vpn-metric-card__dot--${item.tone}`"
          aria-hidden="true"
        />
      </div>
      <div class="vpn-metric-card__value saber-mono">{{ item.value }}</div>
      <div v-if="item.hint" class="vpn-metric-card__hint">{{ item.hint }}</div>
    </button>
  </div>
</template>

<script setup lang="ts">
export interface VpnMetricItem {
  key: string;
  label: string;
  value: number | string;
  hint?: string;
  tone?: 'primary' | 'success' | 'warning' | 'danger' | 'info';
}

withDefaults(
  defineProps<{
    items: VpnMetricItem[];
    activeKey?: string;
    interactive?: boolean;
  }>(),
  {
    activeKey: '',
    interactive: true,
  }
);

const emit = defineEmits<{
  select: [key: string];
}>();
</script>

<style scoped lang="scss">
.vpn-metric-strip {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: var(--saber-space-3);
  margin-bottom: var(--saber-space-4);
}

.vpn-metric-card {
  display: flex;
  flex-direction: column;
  align-items: stretch;
  gap: var(--saber-space-1);
  min-width: 0;
  padding: var(--saber-space-4);
  border: 1px solid var(--saber-border);
  border-radius: var(--saber-radius-surface);
  background: var(--saber-surface);
  color: inherit;
  font: inherit;
  text-align: left;
  transition:
    border-color var(--saber-motion-fast) ease,
    background-color var(--saber-motion-fast) ease;
}

.vpn-metric-card--interactive {
  cursor: pointer;

  &:hover {
    border-color: var(--saber-border-strong);
    background: var(--saber-surface-muted);
  }
}

.vpn-metric-card--active {
  border-color: var(--el-color-primary);
  background: var(--saber-accent-soft);

  &:hover {
    border-color: var(--el-color-primary);
    background: var(--saber-accent-soft);
  }
}

.vpn-metric-card__top {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--saber-space-2);
}

.vpn-metric-card__label {
  color: var(--saber-text-secondary);
  font-size: var(--saber-font-size-xs);
  line-height: var(--saber-line-height-tight);
}

.vpn-metric-card__dot {
  width: var(--saber-space-2);
  height: var(--saber-space-2);
  flex: 0 0 auto;
  border-radius: var(--saber-radius-round);
  background: var(--el-color-info);
}

.vpn-metric-card__dot--primary {
  background: var(--el-color-primary);
}

.vpn-metric-card__dot--success {
  background: var(--el-color-success);
}

.vpn-metric-card__dot--warning {
  background: var(--el-color-warning);
}

.vpn-metric-card__dot--danger {
  background: var(--el-color-danger);
}

.vpn-metric-card__value {
  color: var(--saber-text-primary);
  font-size: var(--saber-font-size-2xl);
  font-weight: 600;
  line-height: var(--saber-line-height-tight);
}

.vpn-metric-card__hint {
  color: var(--saber-text-tertiary);
  font-size: var(--saber-font-size-xs);
  line-height: var(--saber-line-height-tight);
}

@media (max-width: 1024px) {
  .vpn-metric-strip {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
}

@media (max-width: 520px) {
  .vpn-metric-strip {
    grid-template-columns: minmax(0, 1fr);
  }
}
</style>
