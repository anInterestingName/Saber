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

const showDot = (tab: StatusTabItem) => {
  if (tab.dot === false) return false;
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
  --badge-border: var(--saber-border);
  --badge-text: var(--saber-text-secondary);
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
  --badge-bg: var(--saber-status-success-soft);
  --badge-border: var(--saber-status-success-border);
  --badge-text: var(--saber-status-success-text);
}

.status-tabs__badge--warning {
  --badge-bg: var(--saber-status-warning-soft);
  --badge-border: var(--saber-status-warning-border);
  --badge-text: var(--saber-status-warning-text);
}

.status-tabs__badge--danger {
  --badge-bg: var(--saber-status-danger-soft);
  --badge-border: var(--saber-status-danger-border);
  --badge-text: var(--saber-status-danger-text);
}

.status-tabs__badge--info {
  --badge-bg: var(--saber-status-info-soft);
  --badge-border: var(--saber-status-info-border);
  --badge-text: var(--saber-status-info-text);
}

.status-tabs__badge--primary {
  --badge-bg: var(--saber-accent-soft);
  --badge-border: var(--saber-settings-accent-border);
  --badge-text: var(--el-color-primary);
}

.status-tabs__badge.is-active {
  border-color: var(--el-color-primary);
  background: var(--el-color-primary);
  color: var(--saber-text-on-primary);
  font-weight: 600;
}

.status-tabs__badge.is-highlight:not(.is-active) {
  font-weight: 600;
}
</style>
