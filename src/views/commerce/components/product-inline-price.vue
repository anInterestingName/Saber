<template>
  <div class="inline-price">
    <div v-if="!editing" class="inline-price__display">
      <span class="inline-price__value saber-mono">
        {{ displayPrice }}
      </span>
      <el-button
        v-if="editable"
        link
        type="primary"
        size="small"
        :icon="Edit"
        :disabled="disabled || saving"
        :aria-label="t('commerce.product.inlinePriceEdit')"
        :title="t('commerce.product.inlinePriceEdit')"
        @click.stop="startEdit"
      />
    </div>

    <div v-else class="inline-price__editor" @click.stop>
      <div class="inline-price__controls">
        <el-input
          ref="inputRef"
          v-model.trim="draft"
          class="inline-price__input saber-mono"
          :size="size"
          maxlength="14"
          inputmode="decimal"
          :disabled="saving"
          :aria-label="t('commerce.product.pointsPrice')"
          @keyup.enter.stop.prevent="confirmEdit"
          @keyup.esc.stop.prevent="cancelEdit"
        >
          <template #prefix>¥</template>
        </el-input>
        <el-button
          type="primary"
          size="small"
          :icon="Check"
          :loading="saving"
          :disabled="disabled || saving"
          :aria-label="t('commerce.product.inlinePriceSave')"
          :title="t('commerce.product.inlinePriceSave')"
          @click.stop="confirmEdit"
        />
        <el-button
          size="small"
          :icon="Close"
          :disabled="saving"
          :aria-label="t('commerce.product.inlinePriceCancel')"
          :title="t('commerce.product.inlinePriceCancel')"
          @click.stop="cancelEdit"
        />
      </div>

      <div v-if="validationError" class="inline-price__error" role="alert">
        {{ validationError }}
      </div>

      <div v-if="conflict" class="inline-price__conflict" role="status">
        <span>{{ t('commerce.product.inlinePriceConflict') }}</span>
        <el-button
          link
          type="warning"
          size="small"
          :disabled="saving"
          @click.stop="emit('reload-latest')"
        >
          {{ t('commerce.product.reloadLatest') }}
        </el-button>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed, nextTick, ref, watch } from 'vue';
import { useI18n } from 'vue-i18n';
import type { InputInstance } from 'element-plus';
import { Check, Close, Edit } from '@element-plus/icons-vue';
import { positiveInt64 } from '../adminInput';
import { fenToYuanInput, formatBalanceMoney, yuanTextToFen } from '../money';

const props = withDefaults(
  defineProps<{
    pointsPrice?: string;
    editable: boolean;
    disabled?: boolean;
    saving?: boolean;
    conflict?: boolean;
    saveSeq?: number;
    reloadSeq?: number;
    size?: 'default' | 'small';
  }>(),
  {
    pointsPrice: '',
    disabled: false,
    saving: false,
    conflict: false,
    saveSeq: 0,
    reloadSeq: 0,
    size: 'small',
  }
);

const emit = defineEmits<{
  save: [nextPrice: string];
  'reload-latest': [];
}>();

const { t } = useI18n();

const editing = ref(false);
const draft = ref('');
const validationError = ref('');
const inputRef = ref<InputInstance>();

const MAX_INT64 = 9223372036854775807n;

const normalizedPrice = computed(() => (props.pointsPrice ?? '').trim());
const hasValidPrice = computed(() => positiveInt64(normalizedPrice.value));
const displayPrice = computed(() =>
  hasValidPrice.value ? formatBalanceMoney(normalizedPrice.value) : '—'
);

const parseYuanDraft = (raw: string): string | null => {
  const fen = yuanTextToFen(raw);
  if (!fen) return null;
  return BigInt(fen) <= MAX_INT64 ? fen : null;
};

// 进入原地改价状态并聚焦输入框
const startEdit = async () => {
  if (!props.editable || props.disabled || props.saving) return;
  draft.value = hasValidPrice.value ? fenToYuanInput(normalizedPrice.value) : '';
  validationError.value = '';
  editing.value = true;
  await nextTick();
  inputRef.value?.focus();
};

const cancelEdit = () => {
  if (props.saving) return;
  editing.value = false;
  validationError.value = '';
};

const confirmEdit = () => {
  if (props.saving || props.disabled) return;
  const fen = parseYuanDraft(draft.value);
  if (!fen) {
    validationError.value = t('commerce.payment.customPolicy.invalidYuanAmount');
    return;
  }
  validationError.value = '';
  // 未发生价格变更且无并发冲突时直接收起编辑态
  if (!props.conflict && fen === normalizedPrice.value) {
    editing.value = false;
    return;
  }
  emit('save', fen);
};

// 仅在父组件保存成功递增 saveSeq 时自动收起，失败或冲突均保留用户输入
watch(
  () => props.saveSeq,
  () => {
    editing.value = false;
    validationError.value = '';
  }
);

// 发生并发冲突并刷新最新版本后，将草稿重置为最新价格便于重试
watch(
  () => props.reloadSeq,
  () => {
    if (!editing.value) return;
    draft.value = hasValidPrice.value ? fenToYuanInput(normalizedPrice.value) : '';
    validationError.value = '';
  }
);

// 权限撤销或外部切换上下文时自动收起未提交的编辑框
watch(
  () => props.editable,
  nextEditable => {
    if (!nextEditable && editing.value && !props.saving) {
      editing.value = false;
      validationError.value = '';
    }
  }
);
</script>

<style scoped lang="scss">
.inline-price {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  min-width: 0;
}

.inline-price__display {
  display: inline-flex;
  align-items: center;
  gap: var(--saber-space-1);
  max-width: 100%;
}

.inline-price__value {
  color: var(--saber-text-primary);
  font-weight: 600;
  line-height: var(--saber-line-height-tight);
}

.inline-price__editor {
  display: flex;
  flex-direction: column;
  gap: var(--saber-space-1);
  width: 100%;
}

.inline-price__controls {
  display: flex;
  align-items: center;
  gap: var(--saber-space-1);

  .el-button + .el-button {
    margin-left: 0;
  }
}

.inline-price__input {
  width: 112px;
  flex: 0 1 112px;
}

.inline-price__error {
  color: var(--saber-status-danger-text);
  font-size: var(--saber-font-size-xs);
  line-height: var(--saber-line-height-tight);
}

.inline-price__conflict {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--saber-space-1);
  color: var(--saber-status-warning-text);
  font-size: var(--saber-font-size-xs);
  line-height: var(--saber-line-height-tight);
}
</style>
