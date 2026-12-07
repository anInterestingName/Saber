<template>
  <span
    class="status-tag"
    :class="[
      `status-tag--${resolvedTone}`,
      `status-tag--variant-${resolvedVariant}`,
      `status-tag--${size}`,
      `status-tag--${effect}`,
      { 'status-tag--round': round },
    ]"
  >
    <span v-if="showDot" class="status-tag__dot" aria-hidden="true" />
    <span class="status-tag__text">
      <slot>{{ label }}</slot>
    </span>
  </span>
</template>

<script setup lang="ts">
import { computed } from 'vue';
import type { StatusTagVariant, StatusTone } from '@/types/primitives';

export interface StatusTagProps {
  label?: string;
  tone?: StatusTone;
  type?: StatusTone;
  variant?: StatusTagVariant;
  dot?: boolean;
  size?: 'small' | 'default' | 'large';
  effect?: 'light' | 'plain';
  round?: boolean;
}

const props = withDefaults(defineProps<StatusTagProps>(), {
  label: '',
  tone: undefined,
  type: undefined,
  variant: 'auto',
  dot: true,
  size: 'small',
  effect: 'light',
  round: false,
});

const resolvedTone = computed<StatusTone>(() => props.tone ?? props.type ?? 'neutral');

const resolvedVariant = computed<'minimal' | 'soft' | 'category' | 'plain'>(() => {
  const variant = props.variant ?? 'auto';
  const effect = props.effect ?? 'light';
  const dot = props.dot ?? true;
  if (variant !== 'auto') return variant;
  if (effect === 'plain') return 'plain';
  if (!dot) return 'soft';
  if (resolvedTone.value === 'danger' || resolvedTone.value === 'warning') return 'soft';
  return 'minimal';
});

const showDot = computed(() => {
  if (resolvedVariant.value === 'category') return false;
  if (resolvedVariant.value === 'minimal') return true;
  return props.dot ?? true;
});
</script>

<style scoped lang="scss">
.status-tag {
  --status-bg: var(--saber-surface-subtle);
  --status-border: var(--saber-border);
  --status-text: var(--saber-text-secondary);
  --status-dot: var(--saber-text-tertiary);
  display: inline-flex;
  align-items: center;
  max-width: 100%;
  border: 1px solid var(--status-border);
  border-radius: var(--saber-radius-xs);
  background: var(--status-bg);
  color: var(--status-text);
  font-weight: 500;
  font-variant-numeric: tabular-nums;
  line-height: var(--saber-line-height-tight);
  white-space: nowrap;
  vertical-align: middle;
}

.status-tag--small {
  min-height: 22px;
  padding: 0 var(--saber-space-2);
  gap: var(--saber-space-1);
  font-size: var(--saber-font-size-xs);
}

.status-tag--default {
  min-height: 26px;
  padding: var(--saber-space-1) var(--saber-space-2);
  gap: var(--saber-space-2);
  font-size: var(--saber-font-size-sm);
}

.status-tag--large {
  min-height: 30px;
  padding: var(--saber-space-1) var(--saber-space-3);
  gap: var(--saber-space-2);
  font-size: var(--saber-font-size-base);
}

.status-tag--round {
  border-radius: var(--saber-radius-round);
}

.status-tag--variant-plain {
  background: transparent;
}

.status-tag--success {
  --status-bg: var(--saber-status-success-soft);
  --status-border: var(--saber-status-success-border);
  --status-text: var(--saber-status-success-text);
  --status-dot: var(--saber-status-success-dot);
}

.status-tag--warning {
  --status-bg: var(--saber-status-warning-soft);
  --status-border: var(--saber-status-warning-border);
  --status-text: var(--saber-status-warning-text);
  --status-dot: var(--saber-status-warning-dot);
}

.status-tag--danger {
  --status-bg: var(--saber-status-danger-soft);
  --status-border: var(--saber-status-danger-border);
  --status-text: var(--saber-status-danger-text);
  --status-dot: var(--saber-status-danger-dot);
}

.status-tag--info {
  --status-bg: var(--saber-status-info-soft);
  --status-border: var(--saber-status-info-border);
  --status-text: var(--saber-status-info-text);
  --status-dot: var(--saber-status-info-dot);
}

.status-tag--primary {
  --status-bg: var(--saber-accent-soft);
  --status-border: var(--saber-accent-border);
  --status-text: var(--saber-accent-text);
  --status-dot: var(--saber-accent-text);
}

.status-tag--variant-soft {
  --status-border: transparent;
}

.status-tag--variant-minimal {
  padding: 0;
  border: 0;
  background: transparent;
  color: var(--saber-text-primary);
}

.status-tag--neutral.status-tag--variant-minimal {
  color: var(--saber-text-secondary);
}

.status-tag--variant-category {
  --status-bg: var(--saber-surface-muted);
  --status-border: var(--saber-border);
  --status-text: var(--saber-text-secondary);
}

.status-tag__dot {
  width: 6px;
  height: 6px;
  flex: 0 0 auto;
  border-radius: var(--saber-radius-round);
  background: var(--status-dot);
}

.status-tag__text {
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
}
</style>
