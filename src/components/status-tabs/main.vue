<template>
  <el-tabs v-model="activeTab" class="status-tabs">
    <el-tab-pane
      v-for="tab in items"
      :key="tab.name"
      :name="tab.name"
      :disabled="disabled || tab.disabled"
    >
      <template #label>
        <span class="status-tabs__label">
          <span
            v-if="showDot(tab)"
            class="status-tabs__dot"
            :class="`status-tabs__dot--${tab.tone || 'neutral'}`"
            aria-hidden="true"
          />
          <span class="status-tabs__text">{{ tab.label }}</span>
          <span
            v-if="tab.count !== undefined"
            class="status-tabs__badge saber-mono"
            :class="[
              `status-tabs__badge--${tab.tone || 'neutral'}`,
              {
                'is-active': activeTab === tab.name,
                'is-highlight': tab.highlight,
                'is-zero': isZeroCount(tab),
              },
            ]"
          >
            {{ tab.count }}
          </span>
        </span>
      </template>
    </el-tab-pane>
  </el-tabs>
</template>

<script setup lang="ts">
import { computed } from 'vue';
import type { StatusTabItem } from '@/types/primitives';

interface StatusTabsProps {
  modelValue: string;
  items: StatusTabItem[];
  disabled?: boolean;
}

const props = withDefaults(defineProps<StatusTabsProps>(), {
  disabled: false,
});

const emit = defineEmits<{
  'update:modelValue': [value: string];
  change: [value: string];
}>();

const activeTab = computed({
  get: () => props.modelValue,
  set: value => {
    emit('update:modelValue', value);
    emit('change', value);
  },
});

const isZeroCount = (tab: StatusTabItem) =>
  tab.count === 0 || (typeof tab.count === 'string' && tab.count.trim() === '0');

const showDot = (tab: StatusTabItem) => {
  if (tab.dot === false || isZeroCount(tab)) return false;
  return Boolean(tab.dot || (tab.tone && tab.tone !== 'neutral'));
};
</script>

<style scoped lang="scss">
.status-tabs {
  min-width: 0;
  max-width: 100%;
}

.status-tabs__label {
  display: inline-flex;
  align-items: center;
  gap: var(--saber-space-2);
}

.status-tabs__dot {
  width: 7px;
  height: 7px;
  flex: 0 0 auto;
  border-radius: var(--saber-radius-round);
  background: var(--saber-text-tertiary);
}

.status-tabs__dot--success {
  background: var(--saber-status-success-dot);
}

.status-tabs__dot--warning {
  background: var(--saber-status-warning-dot);
}

.status-tabs__dot--danger {
  background: var(--saber-status-danger-dot);
}

.status-tabs__dot--info {
  background: var(--saber-status-info-dot);
}

.status-tabs__dot--primary {
  background: var(--el-color-primary);
}

.status-tabs__badge {
  --badge-bg: var(--saber-surface-subtle);
  --badge-border: transparent;
  --badge-text: var(--saber-text-secondary);
  --badge-highlight-bg: var(--saber-surface-subtle);
  --badge-highlight-text: var(--saber-text-secondary);
  display: inline-flex;
  align-items: center;
  justify-content: center;
  min-width: 20px;
  height: 20px;
  padding: 0 var(--saber-space-2);
  border: 1px solid var(--badge-border);
  border-radius: var(--saber-radius-round);
  background: var(--badge-bg);
  color: var(--badge-text);
  font-size: var(--saber-font-size-xs);
  font-weight: 500;
  line-height: 1;
}

.status-tabs__badge--success {
  --badge-highlight-bg: var(--saber-status-success-soft);
  --badge-highlight-text: var(--saber-status-success-text);
}

.status-tabs__badge--warning {
  --badge-highlight-bg: var(--saber-status-warning-soft);
  --badge-highlight-text: var(--saber-status-warning-text);
}

.status-tabs__badge--danger {
  --badge-highlight-bg: var(--saber-status-danger-soft);
  --badge-highlight-text: var(--saber-status-danger-text);
}

.status-tabs__badge--info {
  --badge-highlight-bg: var(--saber-status-info-soft);
  --badge-highlight-text: var(--saber-status-info-text);
}

.status-tabs__badge--primary {
  --badge-highlight-bg: var(--saber-accent-soft);
  --badge-highlight-text: var(--saber-accent-text);
}

.status-tabs__badge.is-zero:not(.is-active) {
  --badge-text: var(--saber-text-tertiary);
}

.status-tabs__badge.is-active {
  --badge-bg: var(--saber-accent-soft);
  --badge-border: transparent;
  --badge-text: var(--saber-accent-text);
  font-weight: 600;
}

.status-tabs__badge.is-highlight:not(.is-active):not(.is-zero) {
  --badge-bg: var(--badge-highlight-bg);
  --badge-border: transparent;
  --badge-text: var(--badge-highlight-text);
  font-weight: 600;
}
</style>
