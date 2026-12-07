<template>
  <span
    v-if="hasValue"
    class="copy-chip"
    :class="[`copy-chip--${size}`, { 'copy-chip--plain': plain, 'copy-chip--mono': mono }]"
  >
    <el-tooltip v-if="truncate" :content="stringValue" placement="top">
      <span class="copy-chip__value" :style="valueStyle">{{ stringValue }}</span>
    </el-tooltip>
    <span v-else class="copy-chip__value" :style="valueStyle">{{ stringValue }}</span>
    <el-tooltip :content="copied ? t('common.copied') : t('common.copy')" placement="top">
      <button
        type="button"
        class="copy-chip__btn"
        :class="{ 'is-copied': copied }"
        :aria-label="copyAriaLabel"
        @click.stop="handleCopy"
      >
        <el-icon><Check v-if="copied" /><CopyDocument v-else /></el-icon>
      </button>
    </el-tooltip>
  </span>
  <span v-else class="copy-chip__empty">{{ emptyText }}</span>
</template>

<script setup lang="ts">
import { computed, onBeforeUnmount, ref } from 'vue';
import { useI18n } from 'vue-i18n';
import { Check, CopyDocument } from '@element-plus/icons-vue';
import { copyText, copyWithToast } from '@/utils/clipboard';

interface CopyChipProps {
  value?: string | number | null;
  label?: string;
  emptyText?: string;
  maxWidth?: string;
  truncate?: boolean;
  mono?: boolean;
  size?: 'small' | 'default';
  plain?: boolean;
  toast?: boolean;
  successMessage?: string;
}

const props = withDefaults(defineProps<CopyChipProps>(), {
  value: undefined,
  label: undefined,
  emptyText: '—',
  maxWidth: undefined,
  truncate: true,
  mono: true,
  size: 'small',
  plain: false,
  toast: true,
  successMessage: undefined,
});

const emit = defineEmits<{
  copy: [value: string, success: boolean];
}>();

const { t } = useI18n();
const copied = ref(false);
let feedbackTimer: ReturnType<typeof setTimeout> | undefined;

const hasValue = computed(
  () => props.value !== undefined && props.value !== null && props.value !== ''
);
const stringValue = computed(() => (hasValue.value ? String(props.value) : ''));
const copyAriaLabel = computed(() =>
  props.label ? t('common.fieldValue.copyAria', { label: props.label }) : t('common.copy')
);
const valueStyle = computed(() =>
  props.maxWidth ? { maxWidth: props.maxWidth } : undefined
);

const handleCopy = async () => {
  if (!hasValue.value) return;
  const target = stringValue.value;
  const ok = props.toast
    ? await copyWithToast(target, props.successMessage)
    : await copyText(target);
  if (ok) {
    copied.value = true;
    if (feedbackTimer) clearTimeout(feedbackTimer);
    feedbackTimer = setTimeout(() => {
      copied.value = false;
    }, 1500);
  }
  emit('copy', target, ok);
};

onBeforeUnmount(() => {
  if (feedbackTimer) clearTimeout(feedbackTimer);
});
</script>

<style scoped lang="scss">
.copy-chip {
  display: inline-flex;
  align-items: center;
  max-width: 100%;
  min-width: 0;
  gap: var(--saber-space-1);
  padding: 0 var(--saber-space-2);
  border: 1px solid var(--saber-border);
  border-radius: var(--saber-radius-xs);
  background: var(--saber-surface-muted);
  color: var(--saber-text-primary);
  font-variant-numeric: tabular-nums;
  line-height: var(--saber-line-height-tight);
  vertical-align: middle;
}

.copy-chip--small {
  min-height: 24px;
  font-size: var(--saber-font-size-xs);
}

.copy-chip--default {
  min-height: 28px;
  font-size: var(--saber-font-size-sm);
}

.copy-chip--plain {
  padding: 0;
  border-color: transparent;
  background: transparent;
}

.copy-chip--mono .copy-chip__value {
  font-family: var(--saber-font-mono);
  font-feature-settings: normal;
  font-variant-numeric: tabular-nums;
}

.copy-chip__value {
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.copy-chip__btn {
  display: inline-flex;
  flex: 0 0 auto;
  align-items: center;
  justify-content: center;
  width: 20px;
  height: 20px;
  padding: 0;
  border: 0;
  border-radius: var(--saber-radius-xs);
  background: transparent;
  color: var(--saber-text-tertiary);
  cursor: pointer;
  transition:
    color var(--saber-motion-fast),
    background-color var(--saber-motion-fast);

  &:hover,
  &:focus-visible {
    color: var(--saber-accent-text);
    background: var(--saber-accent-soft);
  }

  &.is-copied {
    color: var(--saber-status-success-text);
  }
}

.copy-chip__empty {
  color: var(--saber-text-tertiary);
}
</style>
