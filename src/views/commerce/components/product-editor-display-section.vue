<template>
  <form-section
    :title="title || t('commerce.product.workbenchCardDisplayTitle')"
    :description="sectionDescription"
    :columns="1"
    :divided="false"
  >
    <inline-hint
      v-if="multiSkuEnabled && deliveryType === 'CARD'"
      tone="info"
      :text="t('commerce.product.spuDefaultNote')"
    />

    <el-form-item :label="t('commerce.product.highlightsLabel')">
      <div class="highlights-editor">
        <div class="highlights-editor__input-row">
          <el-input
            v-model.trim="highlightInput"
            maxlength="16"
            :placeholder="t('commerce.product.highlightsPlaceholder')"
            @keyup.enter.prevent="submitHighlightInput"
          />
          <el-button @click="submitHighlightInput">
            {{ t('commerce.product.highlightsAddBtn') }}
          </el-button>
        </div>

        <div class="highlights-editor__quick">
          <span class="field-hint">{{ t('commerce.product.highlightsQuickLabel') }}</span>
          <el-button
            v-for="preset in quickHighlightPresets"
            :key="preset"
            size="small"
            round
            plain
            :disabled="highlights.includes(preset) || highlights.length >= 6"
            @click="emit('add-highlight', preset)"
          >
            + {{ preset }}
          </el-button>
        </div>

        <div v-if="highlights.length" class="highlights-editor__tags">
          <el-tag
            v-for="(tag, idx) in highlights"
            :key="`${tag}-${idx}`"
            :closable="!readOnly"
            effect="light"
            type="info"
            @close="emit('remove-highlight', idx)"
          >
            {{ tag }}
          </el-tag>
        </div>
        <div class="field-hint">{{ t('commerce.product.highlightsLimitHint') }}</div>
      </div>
    </el-form-item>

    <el-form-item :label="t('commerce.product.description')">
      <el-input
        :model-value="description"
        type="textarea"
        :rows="4"
        maxlength="20000"
        show-word-limit
        :placeholder="t('commerce.product.descriptionPlaceholder')"
        @update:model-value="val => emit('update:description', val)"
      />
    </el-form-item>

    <el-form-item>
      <template #label>
        <div class="label-with-action">
          <span>{{ t('commerce.product.usageGuideAllLabel') }}</span>
          <el-button link type="primary" size="small" @click="emit('apply-usage-template')">
            {{ t('commerce.product.usageGuideApplyTemplate') }}
          </el-button>
        </div>
      </template>
      <el-input
        :model-value="usageGuide"
        type="textarea"
        :rows="4"
        maxlength="4000"
        show-word-limit
        :placeholder="t('commerce.product.usageGuideAllPlaceholder')"
        @update:model-value="val => emit('update:usageGuide', val)"
      />
    </el-form-item>

    <el-form-item :label="t('commerce.product.noticeModeLabel')">
      <div class="notice-editor">
        <el-segmented
          :model-value="noticeMode"
          :options="noticeModeOptions"
          size="small"
          @change="val => emit('update:noticeMode', val as NoticeMode)"
        />

        <div
          v-if="noticeMode === 'default' || noticeMode === 'prepend'"
          class="notice-default-box"
        >
          <div class="notice-default-box__label">
            {{ t('commerce.product.noticeDefaultReadonlyLabel') }}
          </div>
          <pre class="notice-default-box__content">{{ effectiveDefaultNotice }}</pre>
        </div>

        <div v-if="noticeMode !== 'default'" class="notice-custom-box">
          <div class="field-hint">{{ t('commerce.product.noticeCustomLabel') }}</div>
          <el-input
            :model-value="exchangeNotice"
            type="textarea"
            :rows="3"
            maxlength="2000"
            show-word-limit
            :placeholder="t('commerce.product.noticeCustomPlaceholder')"
            @update:model-value="val => emit('update:exchangeNotice', val)"
          />
        </div>
      </div>
    </el-form-item>
  </form-section>
</template>

<script setup lang="ts">
import { computed, ref } from 'vue';
import { useI18n } from 'vue-i18n';
import type { NoticeMode } from '@/api/commerce/selfService';
import FormSection from '@/components/form-section/main.vue';
import InlineHint from '@/components/inline-hint/main.vue';

const props = defineProps<{
  title?: string;
  sectionDescription?: string;
  highlights: string[];
  description: string;
  usageGuide: string;
  noticeMode: NoticeMode;
  exchangeNotice: string;
  effectiveDefaultNotice: string;
  quickHighlightPresets: string[];
  readOnly: boolean;
  multiSkuEnabled?: boolean;
  deliveryType?: 'CARD' | 'FILE' | 'SERVICE';
}>();

const emit = defineEmits<{
  'update:description': [value: string];
  'update:usageGuide': [value: string];
  'update:noticeMode': [value: NoticeMode];
  'update:exchangeNotice': [value: string];
  'add-highlight': [raw: string];
  'remove-highlight': [index: number];
  'apply-usage-template': [];
}>();

const { t } = useI18n();
const highlightInput = ref('');

const noticeModeOptions = computed<Array<{ label: string; value: NoticeMode }>>(() => [
  { value: 'default', label: t('commerce.product.noticeModeDefault') },
  { value: 'prepend', label: t('commerce.product.noticeModePrepend') },
  { value: 'override', label: t('commerce.product.noticeModeOverride') },
]);

const submitHighlightInput = () => {
  if (props.readOnly) return;
  const raw = highlightInput.value;
  highlightInput.value = '';
  emit('add-highlight', raw);
};
</script>

<style scoped lang="scss">
.highlights-editor {
  display: grid;
  gap: var(--saber-space-2);
  width: 100%;
}

.highlights-editor__input-row {
  display: flex;
  gap: var(--saber-space-2);
}

.highlights-editor__quick,
.highlights-editor__tags {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--saber-space-1);
}

.highlights-editor__quick .el-button + .el-button {
  margin-left: 0;
}

.label-with-action {
  display: flex;
  width: 100%;
  align-items: center;
  justify-content: space-between;
  gap: var(--saber-space-2);
}

.notice-editor {
  display: grid;
  gap: var(--saber-space-3);
  width: 100%;
}

.notice-default-box {
  display: grid;
  gap: var(--saber-space-1);
  padding: var(--saber-space-3);
  border: 1px solid var(--saber-border);
  border-radius: var(--saber-radius-control);
  background: var(--saber-surface-muted);
}

.notice-default-box__label {
  font-size: var(--saber-font-size-xs);
  color: var(--saber-text-tertiary);
}

.notice-default-box__content {
  margin: 0;
  font-family: inherit;
  font-size: var(--saber-font-size-xs);
  color: var(--saber-text-secondary);
  white-space: pre-wrap;
  line-height: var(--saber-line-height-normal);
}

.notice-custom-box {
  display: grid;
  gap: var(--saber-space-1);
}

.field-hint {
  font-size: var(--saber-font-size-xs);
  color: var(--saber-text-tertiary);
  line-height: var(--saber-line-height-normal);
}
</style>
