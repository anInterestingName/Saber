<template>
  <div class="card-format-editor" :class="{ 'card-format-editor--compact': compact }">
    <div class="card-format-editor__head">
      <el-segmented
        :model-value="currentFormat.mode"
        :options="modeOptions"
        size="small"
        :disabled="disabled"
        @change="val => handleModeChange(val as CardFormatMode)"
      />

      <div class="card-format-editor__presets">
        <span class="card-format-editor__preset-label">
          {{ t('commerce.cardFormat.presetLabel') }}
        </span>
        <el-button
          v-for="preset in presetOptions"
          :key="preset.key"
          size="small"
          plain
          :disabled="disabled"
          @click="applyPreset(preset.key)"
        >
          {{ preset.label }}
        </el-button>
      </div>
    </div>

    <div class="field-hint">{{ t('commerce.cardFormat.sectionHint') }}</div>

    <el-alert
      v-if="hasExistingStock"
      type="info"
      :closable="false"
      show-icon
      :title="
        t('commerce.cardFormat.existingStockCompatHint', {
          count: formatPoints(existingStock),
        })
      "
    />

    <template v-if="currentFormat.mode === 'structured'">
      <div class="card-format-editor__delimiter">
        <label class="card-format-editor__label">
          {{ t('commerce.cardFormat.delimiterLabel') }}
        </label>
        <el-input
          :model-value="currentFormat.delimiter"
          maxlength="16"
          :disabled="disabled"
          :placeholder="t('commerce.cardFormat.delimiterPlaceholder')"
          @update:model-value="updateDelimiter"
        />
        <div class="field-hint">{{ t('commerce.cardFormat.delimiterHint') }}</div>
      </div>

      <div class="card-format-editor__fields">
        <div class="card-format-editor__fields-head">
          <span class="card-format-editor__label">
            {{ t('commerce.cardFormat.fieldsLabel') }}
          </span>
          <el-button
            size="small"
            plain
            :icon="Plus"
            :disabled="disabled || fields.length >= 8"
            @click="addField"
          >
            {{ t('commerce.cardFormat.addField') }}
          </el-button>
        </div>
        <div class="field-hint">{{ t('commerce.cardFormat.fieldsHint') }}</div>

        <div class="card-format-field-list">
          <div
            v-for="(field, idx) in fields"
            :key="idx"
            class="card-format-field-row"
          >
            <span class="card-format-field-row__index saber-mono">#{{ idx + 1 }}</span>
            <el-input
              :model-value="field.label"
              maxlength="32"
              size="small"
              :disabled="disabled"
              :placeholder="t('commerce.cardFormat.fieldLabelPlaceholder')"
              class="card-format-field-row__input"
              @update:model-value="val => updateField(idx, { label: val })"
            />
            <div class="card-format-field-row__toggles">
              <el-checkbox
                :model-value="field.required"
                :disabled="disabled"
                @change="val => updateField(idx, { required: Boolean(val) })"
              >
                {{ t('commerce.cardFormat.fieldRequired') }}
              </el-checkbox>
              <el-checkbox
                :model-value="field.sensitive"
                :disabled="disabled"
                @change="val => updateField(idx, { sensitive: Boolean(val) })"
              >
                {{ t('commerce.cardFormat.fieldSensitive') }}
              </el-checkbox>
            </div>
            <el-button
              size="small"
              type="danger"
              link
              :icon="Delete"
              :disabled="disabled || fields.length <= 2"
              :aria-label="t('commerce.cardFormat.removeField')"
              @click="removeField(idx)"
            >
              {{ t('commerce.cardFormat.removeField') }}
            </el-button>
          </div>
        </div>
      </div>

      <el-alert
        v-if="validationError"
        type="warning"
        :closable="false"
        show-icon
        :title="validationError"
      />

      <div class="card-format-preview">
        <div class="card-format-preview__label">
          {{ t('commerce.cardFormat.previewExampleLabel') }}
        </div>
        <div v-if="sampleText" class="card-format-preview__code saber-mono">
          {{ sampleText }}
        </div>
        <div v-else class="field-hint">
          {{ t('commerce.cardFormat.previewExampleEmpty') }}
        </div>
        <div v-if="fields.length >= 2" class="card-format-preview__tags">
          <el-tag
            v-for="(field, idx) in fields"
            :key="idx"
            size="small"
            :type="field.required ? 'primary' : 'info'"
            effect="plain"
          >
            {{ field.label.trim() || `#${idx + 1}` }} ·
            {{
              field.required
                ? t('commerce.cardFormat.fieldRequiredTag')
                : t('commerce.cardFormat.fieldOptionalTag')
            }}
            <template v-if="field.sensitive">
              · {{ t('commerce.cardFormat.fieldSensitiveTag') }}
            </template>
          </el-tag>
        </div>
      </div>
    </template>
  </div>
</template>

<script setup lang="ts">
import { computed } from 'vue';
import { useI18n } from 'vue-i18n';
import { Delete, Plus } from '@element-plus/icons-vue';
import type { CardFormat, CardFormatField, CardFormatMode } from '@/api/commerce/selfService';
import {
  getCardFormatPreset,
  validateCardFormat,
  type CardFormatPresetKey,
} from '../cardUsagePresentation';
import { formatPoints } from '../selfServicePresentation';

const props = withDefaults(
  defineProps<{
    modelValue?: CardFormat | null;
    disabled?: boolean;
    existingStock?: string;
    compact?: boolean;
  }>(),
  {
    modelValue: undefined,
    disabled: false,
    existingStock: '',
    compact: false,
  }
);

const emit = defineEmits<{
  'update:modelValue': [value: CardFormat];
}>();

const { t } = useI18n();

const currentFormat = computed<CardFormat>(() => {
  const raw = props.modelValue;
  if (!raw || raw.mode !== 'structured') {
    return { mode: 'plain', delimiter: '', fields: [] };
  }
  return {
    mode: 'structured',
    delimiter: raw.delimiter ?? '',
    fields: (raw.fields ?? []).map(field => ({
      label: field.label ?? '',
      required: Boolean(field.required),
      sensitive: Boolean(field.sensitive),
    })),
  };
});

const fields = computed<CardFormatField[]>(() => currentFormat.value.fields ?? []);

const modeOptions = computed<Array<{ label: string; value: CardFormatMode }>>(() => [
  { value: 'plain', label: t('commerce.cardFormat.modePlain') },
  { value: 'structured', label: t('commerce.cardFormat.modeStructured') },
]);

const presetOptions = computed<Array<{ key: CardFormatPresetKey; label: string }>>(() => [
  { key: 'plain', label: t('commerce.cardFormat.presetPlain') },
  { key: 'account_password', label: t('commerce.cardFormat.presetAccountPassword') },
  { key: 'card_pin', label: t('commerce.cardFormat.presetCardPin') },
  { key: 'finished_account_4', label: t('commerce.cardFormat.presetFinishedAccount4') },
]);

const hasExistingStock = computed(() => {
  const raw = (props.existingStock ?? '').trim();
  if (!/^\d+$/.test(raw)) return false;
  try {
    return BigInt(raw) > 0n;
  } catch {
    return false;
  }
});

const cloneFormat = (format: CardFormat): CardFormat => ({
  mode: format.mode,
  delimiter: format.delimiter ?? '',
  fields: (format.fields ?? []).map(field => ({
    label: field.label,
    required: Boolean(field.required),
    sensitive: Boolean(field.sensitive),
  })),
});

const handleModeChange = (mode: CardFormatMode) => {
  if (props.disabled) return;
  if (mode === 'plain') {
    emit('update:modelValue', { mode: 'plain', delimiter: '', fields: [] });
    return;
  }
  if (fields.value.length >= 2) {
    emit('update:modelValue', {
      mode: 'structured',
      delimiter: currentFormat.value.delimiter || '----',
      fields: fields.value.map(field => ({ ...field })),
    });
    return;
  }
  emit('update:modelValue', cloneFormat(getCardFormatPreset('account_password')));
};

const applyPreset = (preset: CardFormatPresetKey) => {
  if (props.disabled) return;
  emit('update:modelValue', cloneFormat(getCardFormatPreset(preset)));
};

const updateDelimiter = (delimiter: string) => {
  if (props.disabled) return;
  emit('update:modelValue', {
    mode: 'structured',
    delimiter,
    fields: fields.value.map(field => ({ ...field })),
  });
};

const updateField = (index: number, patch: Partial<CardFormatField>) => {
  if (props.disabled) return;
  const nextFields = fields.value.map((field, idx) =>
    idx === index ? { ...field, ...patch } : { ...field }
  );
  emit('update:modelValue', {
    mode: 'structured',
    delimiter: currentFormat.value.delimiter ?? '',
    fields: nextFields,
  });
};

const addField = () => {
  if (props.disabled || fields.value.length >= 8) return;
  emit('update:modelValue', {
    mode: 'structured',
    delimiter: currentFormat.value.delimiter || '----',
    fields: [
      ...fields.value.map(field => ({ ...field })),
      { label: '', required: false, sensitive: false },
    ],
  });
};

const removeField = (index: number) => {
  if (props.disabled || fields.value.length <= 2) return;
  emit('update:modelValue', {
    mode: 'structured',
    delimiter: currentFormat.value.delimiter ?? '',
    fields: fields.value.filter((_, idx) => idx !== index).map(field => ({ ...field })),
  });
};

const validationResult = computed(() => validateCardFormat(currentFormat.value));

const validationError = computed(() => {
  const result = validationResult.value;
  if (result.valid) return '';
  switch (result.reason) {
    case 'INVALID_DELIMITER':
      return t('commerce.cardFormat.errInvalidDelimiter');
    case 'INVALID_FIELD_COUNT':
      return t('commerce.cardFormat.errInvalidFieldCount');
    case 'EMPTY_FIELD_LABEL':
      return t('commerce.cardFormat.errEmptyFieldLabel');
    case 'FIELD_LABEL_TOO_LONG':
      return t('commerce.cardFormat.errFieldLabelTooLong');
    case 'DUPLICATE_FIELD_LABEL':
      return t('commerce.cardFormat.errDuplicateFieldLabel');
    case 'NO_REQUIRED_FIELD':
      return t('commerce.cardFormat.errNoRequiredField');
    default:
      return '';
  }
});

const sampleText = computed(() => {
  if (currentFormat.value.mode !== 'structured') return '';
  const delimiter = currentFormat.value.delimiter ?? '';
  if (!delimiter.trim() || fields.value.length < 2) return '';
  const labels = fields.value.map(field => field.label.trim());
  if (labels.some(label => !label)) return '';
  return labels.join(delimiter);
});
</script>

<style scoped lang="scss">
.card-format-editor {
  display: grid;
  gap: var(--saber-space-3);
  width: 100%;
  padding: var(--saber-space-3);
  border: 1px solid var(--saber-border);
  border-radius: var(--saber-radius-control);
  background: var(--saber-surface-muted);
}

.card-format-editor--compact {
  padding: var(--saber-space-2) var(--saber-space-3);
  background: var(--saber-surface);
}

.card-format-editor__head {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: var(--saber-space-2);
}

.card-format-editor__presets {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--saber-space-1);
}

.card-format-editor__presets .el-button + .el-button {
  margin-left: 0;
}

.card-format-editor__preset-label {
  font-size: var(--saber-font-size-xs);
  color: var(--saber-text-tertiary);
}

.card-format-editor__delimiter,
.card-format-editor__fields {
  display: grid;
  gap: var(--saber-space-2);
}

.card-format-editor__fields-head {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: var(--saber-space-2);
}

.card-format-editor__label {
  font-size: var(--saber-font-size-xs);
  font-weight: 600;
  color: var(--saber-text-primary);
}

.card-format-field-list {
  display: grid;
  gap: var(--saber-space-2);
}

.card-format-field-row {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--saber-space-2);
  padding: var(--saber-space-2);
  border: 1px solid var(--saber-border);
  border-radius: var(--saber-radius-xs);
  background: var(--saber-surface);
}

.card-format-field-row__index {
  font-size: var(--saber-font-size-xs);
  font-weight: 600;
  color: var(--saber-text-tertiary);
  min-width: var(--saber-space-5);
}

.card-format-field-row__input {
  flex: 1 1 160px;
  min-width: 0;
}

.card-format-field-row__toggles {
  display: inline-flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--saber-space-3);
}

.card-format-preview {
  display: grid;
  gap: var(--saber-space-2);
  padding: var(--saber-space-2) var(--saber-space-3);
  border: 1px dashed var(--saber-border-strong);
  border-radius: var(--saber-radius-xs);
  background: var(--saber-surface);
}

.card-format-preview__label {
  font-size: var(--saber-font-size-xs);
  color: var(--saber-text-tertiary);
}

.card-format-preview__code {
  font-size: var(--saber-font-size-xs);
  font-weight: 600;
  color: var(--saber-text-primary);
  word-break: break-all;
}

.card-format-preview__tags {
  display: flex;
  flex-wrap: wrap;
  gap: var(--saber-space-1);
}

.field-hint {
  font-size: var(--saber-font-size-xs);
  color: var(--saber-text-tertiary);
  line-height: var(--saber-line-height-normal);
}
</style>
