<template>
  <span v-if="!hasValue" class="commerce-id-empty saber-mono">{{ emptyText }}</span>
  <el-tooltip v-else-if="copyable && resolvedTooltip" :content="resolvedTooltip" placement="top">
    <button
      type="button"
      class="commerce-id-chip saber-mono"
      :aria-label="resolvedAriaLabel"
      @click.stop="handleCopy"
    >
      <span class="commerce-id-chip__text">{{ displayValue }}</span>
      <el-icon><CopyDocument /></el-icon>
    </button>
  </el-tooltip>
  <button
    v-else-if="copyable"
    type="button"
    class="commerce-id-chip saber-mono"
    :aria-label="resolvedAriaLabel"
    @click.stop="handleCopy"
  >
    <span class="commerce-id-chip__text">{{ displayValue }}</span>
    <el-icon><CopyDocument /></el-icon>
  </button>
  <el-tooltip v-else-if="resolvedTooltip" :content="resolvedTooltip" placement="top">
    <span class="commerce-id-plain saber-mono">{{ displayValue }}</span>
  </el-tooltip>
  <span v-else class="commerce-id-plain saber-mono">{{ displayValue }}</span>
</template>

<script setup lang="ts">
import { computed } from 'vue';
import { useI18n } from 'vue-i18n';
import { CopyDocument } from '@element-plus/icons-vue';
import { copyCommerceText } from '../clipboard';
import { shortenSnowflakeId } from '../selfServicePresentation';

const props = withDefaults(
  defineProps<{
    value?: string | null;
    prefix?: string;
    shorten?: boolean;
    tooltip?: string;
    copyable?: boolean;
    copiedMessage?: string;
    emptyText?: string;
  }>(),
  {
    value: '',
    prefix: '',
    shorten: false,
    tooltip: undefined,
    copyable: true,
    copiedMessage: undefined,
    emptyText: '—',
  }
);

const { t } = useI18n();
const rawValue = computed(() => props.value?.trim() ?? '');
const hasValue = computed(() => rawValue.value.length > 0);
const bodyText = computed(() =>
  props.shorten ? shortenSnowflakeId(rawValue.value) : rawValue.value
);
const displayValue = computed(() =>
  props.prefix ? `${props.prefix} ${bodyText.value}` : bodyText.value
);
const resolvedTooltip = computed(() => {
  if (props.tooltip) return props.tooltip;
  if (!hasValue.value) return '';
  if (props.shorten && rawValue.value.length > 12) {
    return t('commerce.common.copyIdTooltip', { id: rawValue.value });
  }
  return props.copyable ? t('common.copy') : '';
});
const resolvedAriaLabel = computed(() =>
  resolvedTooltip.value || t('common.copy')
);

const handleCopy = () => {
  void copyCommerceText(rawValue.value, props.copiedMessage);
};
</script>

<style scoped>
.commerce-id-empty,
.commerce-id-plain {
  color: var(--saber-text-secondary);
  font-size: var(--saber-font-size-xs);
  overflow-wrap: anywhere;
}

.commerce-id-chip {
  display: inline-flex;
  max-width: 100%;
  align-items: center;
  gap: var(--saber-space-1);
  padding: 0 var(--saber-space-2);
  border: 1px solid var(--saber-border);
  border-radius: var(--saber-radius-xs);
  background: var(--saber-surface-muted);
  color: var(--saber-text-secondary);
  font-size: var(--saber-font-size-xs);
  line-height: var(--saber-line-height-normal);
  cursor: pointer;
  transition: color var(--saber-motion-fast), border-color var(--saber-motion-fast);
}

.commerce-id-chip:hover {
  color: var(--el-color-primary);
  border-color: var(--el-color-primary-light-5);
}

.commerce-id-chip__text {
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
</style>
