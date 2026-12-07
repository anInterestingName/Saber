<template>
  <div class="metric-strip" :style="stripStyle">
    <button
      v-for="item in items"
      :key="item.key"
      type="button"
      class="metric-strip__card"
      :class="{
        'is-active': resolvedActiveKey === item.key,
        'is-interactive': interactive && !item.disabled,
      }"
      :aria-pressed="interactive ? resolvedActiveKey === item.key : undefined"
      :disabled="!interactive || item.disabled"
      @click="handleSelect(item)"
    >
      <div class="metric-strip__top">
        <span class="metric-strip__label">{{ item.label }}</span>
        <span
          v-if="item.tone"
          class="metric-strip__dot"
          :class="`metric-strip__dot--${item.tone}`"
          aria-hidden="true"
        />
      </div>
      <div class="metric-strip__value saber-mono">{{ item.value }}</div>
      <div v-if="item.trend || item.hint" class="metric-strip__footer">
        <span
          v-if="item.trend"
          class="metric-strip__trend saber-mono"
          :class="`metric-strip__trend--${item.trendTone || item.tone || 'neutral'}`"
        >
          {{ item.trend }}
        </span>
        <span v-if="item.hint" class="metric-strip__hint">{{ item.hint }}</span>
      </div>
    </button>
  </div>
</template>

<script setup lang="ts">
import { computed } from 'vue';
import type { MetricStripItem } from '@/types/primitives';

interface MetricStripProps {
  items: MetricStripItem[];
  modelValue?: string;
  activeKey?: string;
  interactive?: boolean;
  columns?: 1 | 2 | 3 | 4;
}

const props = withDefaults(defineProps<MetricStripProps>(), {
  modelValue: undefined,
  activeKey: undefined,
  interactive: true,
  columns: undefined,
});

const emit = defineEmits<{
  'update:modelValue': [key: string];
  select: [key: string];
}>();

const resolvedActiveKey = computed(() => props.modelValue ?? props.activeKey ?? '');
const resolvedColumns = computed(() => {
  if (props.columns) return props.columns;
  return Math.min(Math.max(props.items.length, 1), 4);
});
const stripStyle = computed(() => ({
  '--metric-strip-columns': String(resolvedColumns.value),
}));

const handleSelect = (item: MetricStripItem) => {
  if (!props.interactive || item.disabled) return;
  emit('update:modelValue', item.key);
  emit('select', item.key);
};
</script>

<style scoped lang="scss">
@use '@/styles/variables' as vars;

.metric-strip {
  display: grid;
  grid-template-columns: repeat(var(--metric-strip-columns, 4), minmax(0, 1fr));
  gap: var(--saber-space-3);
  margin-bottom: var(--saber-space-4);
}

.metric-strip__card {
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

  &:disabled:not(.is-interactive) {
    cursor: default;
  }
}

.metric-strip__card.is-interactive {
  cursor: pointer;

  &:hover {
    border-color: var(--saber-border-strong);
    background: var(--saber-surface-muted);
  }
}

.metric-strip__card.is-active {
  border-color: var(--el-color-primary);
  background: var(--saber-accent-soft);

  &:hover {
    border-color: var(--el-color-primary);
    background: var(--saber-accent-soft);
  }
}

.metric-strip__top {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--saber-space-2);
}

.metric-strip__label {
  color: var(--saber-text-secondary);
  font-size: var(--saber-font-size-xs);
  line-height: var(--saber-line-height-tight);
}

.metric-strip__dot {
  width: var(--saber-space-2);
  height: var(--saber-space-2);
  flex: 0 0 auto;
  border-radius: var(--saber-radius-round);
  background: var(--saber-text-tertiary);
}

.metric-strip__dot--primary {
  background: var(--el-color-primary);
}

.metric-strip__dot--success {
  background: var(--saber-status-success-dot);
}

.metric-strip__dot--warning {
  background: var(--saber-status-warning-dot);
}

.metric-strip__dot--danger {
  background: var(--saber-status-danger-dot);
}

.metric-strip__dot--info {
  background: var(--saber-status-info-dot);
}

.metric-strip__value {
  color: var(--saber-text-primary);
  font-size: var(--saber-font-size-2xl);
  font-weight: 600;
  line-height: var(--saber-line-height-tight);
}

.metric-strip__footer {
  display: flex;
  flex-wrap: wrap;
  align-items: baseline;
  gap: var(--saber-space-2);
}

.metric-strip__trend {
  font-size: var(--saber-font-size-xs);
  font-weight: 600;
  line-height: var(--saber-line-height-tight);
}

.metric-strip__trend--success {
  color: var(--saber-status-success-text);
}

.metric-strip__trend--warning {
  color: var(--saber-status-warning-text);
}

.metric-strip__trend--danger {
  color: var(--saber-status-danger-text);
}

.metric-strip__trend--info {
  color: var(--saber-status-info-text);
}

.metric-strip__trend--primary {
  color: var(--saber-accent-text);
}

.metric-strip__trend--neutral {
  color: var(--saber-text-secondary);
}

.metric-strip__hint {
  color: var(--saber-text-tertiary);
  font-size: var(--saber-font-size-xs);
  line-height: var(--saber-line-height-tight);
}

@media (max-width: vars.$breakpoint_lg) {
  .metric-strip {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
}

@media (max-width: vars.$breakpoint_xs) {
  .metric-strip {
    grid-template-columns: minmax(0, 1fr);
  }
}
</style>
