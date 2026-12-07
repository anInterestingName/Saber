<template>
  <div
    class="inline-hint"
    :class="[`inline-hint--${tone}`, { 'inline-hint--compact': compact }]"
    :role="tone === 'danger' ? 'status' : undefined"
  >
    <el-icon class="inline-hint__icon" aria-hidden="true">
      <component :is="resolvedIcon" />
    </el-icon>
    <div class="inline-hint__body">
      <span v-if="text" class="inline-hint__text">{{ text }}</span>
      <slot />
      <slot name="action">
        <el-button
          v-if="actionText"
          class="inline-hint__action"
          link
          type="primary"
          size="small"
          :loading="actionLoading"
          :disabled="actionDisabled || actionLoading"
          @click="emit('action')"
        >
          {{ actionText }}
        </el-button>
      </slot>
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed, type Component } from 'vue';
import {
  CircleCheckFilled,
  CircleCloseFilled,
  InfoFilled,
  WarningFilled,
} from '@element-plus/icons-vue';
import type { InlineHintTone } from '@/types/primitives';

export type { InlineHintTone };

interface InlineHintProps {
  tone?: InlineHintTone;
  text?: string;
  compact?: boolean;
  actionText?: string;
  actionLoading?: boolean;
  actionDisabled?: boolean;
}

const props = withDefaults(defineProps<InlineHintProps>(), {
  tone: 'info',
  text: undefined,
  compact: false,
  actionText: undefined,
  actionLoading: false,
  actionDisabled: false,
});

const emit = defineEmits<{
  action: [];
}>();

const iconMap: Record<InlineHintTone, Component> = {
  neutral: InfoFilled,
  info: InfoFilled,
  success: CircleCheckFilled,
  warning: WarningFilled,
  danger: CircleCloseFilled,
};

const resolvedIcon = computed(() => iconMap[props.tone ?? 'info']);
</script>

<style scoped lang="scss">
.inline-hint {
  --inline-hint-icon-color: var(--saber-status-info-text);
  display: inline-flex;
  min-width: 0;
  max-width: 100%;
  align-items: flex-start;
  gap: var(--saber-space-1);
  padding: 0;
  border: 0;
  border-radius: 0;
  background: transparent;
  color: var(--saber-text-secondary);
  font-size: var(--saber-font-size-xs);
  line-height: var(--saber-line-height-tight);
}

.inline-hint--compact {
  align-items: center;
}

.inline-hint--neutral {
  --inline-hint-icon-color: var(--saber-text-tertiary);
}

.inline-hint--info {
  --inline-hint-icon-color: var(--saber-status-info-text);
}

.inline-hint--success {
  --inline-hint-icon-color: var(--saber-status-success-text);
}

.inline-hint--warning {
  --inline-hint-icon-color: var(--saber-status-warning-text);
}

.inline-hint--danger {
  --inline-hint-icon-color: var(--saber-status-danger-text);
  color: var(--saber-status-danger-text);
}

.inline-hint__icon {
  flex: 0 0 auto;
  margin-top: var(--saber-space-1);
  color: var(--inline-hint-icon-color);
  font-size: var(--saber-font-size-sm);
}

.inline-hint--compact .inline-hint__icon {
  margin-top: 0;
}

.inline-hint__body {
  display: inline-flex;
  flex: 1 1 auto;
  min-width: 0;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--saber-space-1);
}

.inline-hint__text {
  min-width: 0;
  overflow-wrap: anywhere;
}

.inline-hint__action {
  height: auto;
  padding: 0;
  font-size: var(--saber-font-size-xs);
  line-height: inherit;
  vertical-align: baseline;
}
</style>
