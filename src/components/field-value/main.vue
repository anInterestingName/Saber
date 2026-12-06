<template>
  <div
    class="field-value"
    :class="[
      `field-value--span-${span}`,
      {
        'field-value--multiline': multiline,
        'field-value--masked': isMasked,
        'field-value--mono': mono,
      },
    ]"
  >
    <dt class="field-value__label">{{ label }}</dt>
    <dd class="field-value__content">
      <el-tooltip
        v-if="truncate && hasValue && !$slots.default"
        :content="displayValue"
        placement="top"
      >
        <span class="field-value__text field-value__text--truncate">{{ displayValue }}</span>
      </el-tooltip>
      <span v-else-if="!$slots.default" class="field-value__text">{{ displayValue }}</span>
      <div v-else class="field-value__slot">
        <slot :value="value" :display-value="displayValue" :masked="isMasked" :revealed="revealed" />
      </div>
      <el-tooltip
        v-if="masked && hasValue && !$slots.default"
        :content="revealed ? t('common.fieldValue.hide') : t('common.fieldValue.reveal')"
        placement="top"
      >
        <el-button
          class="field-value__action"
          type="primary"
          link
          :icon="revealed ? Hide : View"
          :aria-label="
            revealed
              ? t('common.fieldValue.hideAria', { label })
              : t('common.fieldValue.revealAria', { label })
          "
          :aria-pressed="revealed"
          @click="toggleReveal"
        />
      </el-tooltip>
      <el-tooltip v-if="copyable && hasValue" :content="t('common.fieldValue.copy')" placement="top">
        <el-button
          class="field-value__copy field-value__action"
          type="primary"
          link
          :icon="CopyDocument"
          :aria-label="t('common.fieldValue.copyAria', { label })"
          @click="copyValue"
        />
      </el-tooltip>
    </dd>
  </div>
</template>

<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import { useI18n } from 'vue-i18n';
import { CopyDocument, Hide, View } from '@element-plus/icons-vue';
import { copyWithToast } from '@/utils/clipboard';

type FieldValuePrimitive = string | number | boolean | null | undefined;

interface FieldValueProps {
  label: string;
  value?: FieldValuePrimitive;
  emptyText?: string;
  copyable?: boolean;
  masked?: boolean;
  maskMode?: 'partial' | 'full';
  mono?: boolean;
  multiline?: boolean;
  truncate?: boolean;
  span?: 1 | 2 | 3 | 'full';
}

const props = withDefaults(defineProps<FieldValueProps>(), {
  value: undefined,
  emptyText: '—',
  copyable: false,
  masked: false,
  maskMode: 'partial',
  mono: false,
  multiline: false,
  truncate: false,
  span: 1,
});

const { t } = useI18n();
const revealed = ref(false);

watch(
  () => [props.value, props.masked] as const,
  () => {
    revealed.value = false;
  }
);

const hasValue = computed(
  () => props.value !== undefined && props.value !== null && props.value !== ''
);

const maskText = (raw: string) => {
  if (props.maskMode === 'full' || raw.length <= 8) return '••••••';
  if (raw.length <= 12) return `${raw.slice(0, 2)}••••••${raw.slice(-2)}`;
  return `${raw.slice(0, 4)}••••••${raw.slice(-4)}`;
};

const isMasked = computed(() => Boolean(props.masked && hasValue.value && !revealed.value));

const displayValue = computed(() => {
  if (!hasValue.value) return props.emptyText;
  const raw = String(props.value);
  return isMasked.value ? maskText(raw) : raw;
});

const toggleReveal = () => {
  revealed.value = !revealed.value;
};

const copyValue = () => {
  if (!hasValue.value) return;
  void copyWithToast(String(props.value));
};
</script>

<style scoped lang="scss">
.field-value {
  display: grid;
  min-width: 0;
  padding: var(--saber-space-2) 0;
  border-bottom: 1px solid var(--saber-border);
  gap: var(--saber-space-2);
  grid-template-columns: minmax(96px, 32%) minmax(0, 1fr);
}

.field-value--span-2 {
  grid-column: span 2;
}

.field-value--span-3,
.field-value--span-full {
  grid-column: 1 / -1;
}

.field-value__label,
.field-value__content {
  min-width: 0;
  margin: 0;
  line-height: var(--saber-line-height-normal);
}

.field-value__label {
  color: var(--saber-text-secondary);
  font-size: var(--saber-font-size-sm);
  font-weight: 500;
}

.field-value__content {
  display: flex;
  align-items: flex-start;
  color: var(--saber-text-primary);
  font-size: var(--saber-font-size-base);
  gap: var(--saber-space-1);
}

.field-value__text,
.field-value__slot {
  min-width: 0;
  flex: 1 1 auto;
  font-variant-numeric: tabular-nums;
  overflow-wrap: anywhere;
}

.field-value__text--truncate {
  display: block;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.field-value--multiline .field-value__text,
.field-value--multiline .field-value__slot {
  white-space: pre-wrap;
}

.field-value--mono .field-value__text,
.field-value--mono .field-value__slot,
.field-value--masked .field-value__text {
  font-family: var(--saber-font-mono);
  font-feature-settings: normal;
  font-variant-numeric: tabular-nums;
  letter-spacing: 0;
}

.field-value__action {
  flex: 0 0 auto;
  width: 24px;
  height: 24px;
  min-height: 24px;
  margin-left: 0;
  padding: 0;
  border-radius: var(--saber-radius-xs);
}

@container (max-width: 520px) {
  .field-value--span-2,
  .field-value--span-3,
  .field-value--span-full {
    grid-column: auto;
  }
}

@media (max-width: 479px) {
  .field-value {
    gap: var(--saber-space-1);
    grid-template-columns: minmax(0, 1fr);
  }
}
</style>
