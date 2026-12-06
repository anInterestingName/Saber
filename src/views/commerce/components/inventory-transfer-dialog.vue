<template>
  <app-dialog
    v-model="visible"
    size="sm"
    :title="t('commerce.inventory.transferDialogTitle')"
    :submitting="submitting"
    :dirty="dirty"
    @close="handleClose"
  >
    <div class="transfer-dialog-body">
      <el-alert
        :title="t('commerce.inventory.transferReencryptHint')"
        type="info"
        :closable="false"
        show-icon
      />

      <div class="transfer-summary-card">
        <span class="transfer-summary-card__text saber-mono">
          {{ t('commerce.inventory.transferSourceSummary', { count: cardIds.length }) }}
        </span>
      </div>

      <el-form
        ref="formRef"
        :model="form"
        label-position="top"
        :disabled="submitting"
      >
        <el-form-item
          :label="t('commerce.inventory.transferTargetSku')"
          prop="target_sku_id"
          :rules="targetSkuRules"
        >
          <el-select
            v-model="form.target_sku_id"
            filterable
            class="transfer-sku-select"
            :placeholder="t('commerce.inventory.transferTargetSkuPlaceholder')"
          >
            <el-option-group
              v-for="group in groupedTargetSkus"
              :key="group.product_id"
              :label="group.product_code ? `${group.product_name} (${group.product_code})` : group.product_name"
            >
              <el-option
                v-for="opt in group.options"
                :key="opt.sku_id"
                :value="opt.sku_id"
                :label="`${group.product_name} / ${opt.sku_name} (${opt.sku_code})`"
                :disabled="Boolean(singleSourceSkuId && opt.sku_id === singleSourceSkuId)"
              >
                <div class="transfer-sku-option">
                  <span class="transfer-sku-option__main">
                    <span class="transfer-sku-option__name">{{ opt.sku_name }}</span>
                    <span class="transfer-sku-option__code saber-mono">{{ opt.sku_code }}</span>
                  </span>
                  <span class="transfer-sku-option__stock saber-mono">
                    {{ t('commerce.inventory.skuStockCount', { count: formatPoints(opt.available_count) }) }}
                  </span>
                </div>
              </el-option>
            </el-option-group>
          </el-select>
        </el-form-item>

        <el-form-item :label="t('commerce.inventory.transferSourceNameLabel')">
          <el-input
            v-model="form.source_name"
            maxlength="100"
            show-word-limit
            clearable
            :placeholder="t('commerce.inventory.transferSourceNamePlaceholder')"
          />
        </el-form-item>
      </el-form>
    </div>

    <template #footer="{ close }">
      <el-button :disabled="submitting" @click="close">{{ t('common.cancel') }}</el-button>
      <el-button
        type="primary"
        :loading="submitting"
        :disabled="cardIds.length === 0"
        @click="submitTransfer"
      >
        {{ t('commerce.inventory.confirmTransferBtn') }}
      </el-button>
    </template>
  </app-dialog>
</template>

<script setup lang="ts">
import { computed, nextTick, ref, watch } from 'vue';
import { useI18n } from 'vue-i18n';
import { ElMessage, type FormInstance } from 'element-plus';
import {
  transferCards,
  type BatchCardOperationResult,
  type InventorySkuOption,
} from '@/api/commerce/inventory';
import AppDialog from '@/components/app-dialog/main.vue';
import { getAuthSession, isSessionCurrent } from '@/utils/session';
import { positiveInt64 } from '../adminInput';
import { formatPoints } from '../selfServicePresentation';

interface TransferDialogProps {
  modelValue: boolean;
  cardIds: string[];
  sourceSkuIds: string[];
  skuOptions: InventorySkuOption[];
}

interface TransferSkuGroup {
  product_id: string;
  product_name: string;
  product_code: string;
  options: InventorySkuOption[];
}

const props = defineProps<TransferDialogProps>();

const emit = defineEmits<{
  'update:modelValue': [visible: boolean];
  transferred: [result: BatchCardOperationResult];
}>();

const { t } = useI18n();
const formRef = ref<FormInstance>();
const submitting = ref(false);
const form = ref({
  target_sku_id: '',
  source_name: '',
});

const visible = computed({
  get: () => props.modelValue,
  set: value => emit('update:modelValue', value),
});

const singleSourceSkuId = computed(() => {
  const unique = Array.from(new Set(props.sourceSkuIds.filter(Boolean)));
  return unique.length === 1 ? unique[0] : '';
});

const groupedTargetSkus = computed<TransferSkuGroup[]>(() => {
  const map = new Map<string, TransferSkuGroup>();
  for (const item of props.skuOptions) {
    let group = map.get(item.product_id);
    if (!group) {
      group = {
        product_id: item.product_id,
        product_name: item.product_name,
        product_code: item.product_code,
        options: [],
      };
      map.set(item.product_id, group);
    }
    group.options.push(item);
  }
  return Array.from(map.values());
});

const dirty = computed(
  () => !submitting.value && Boolean(form.value.target_sku_id || form.value.source_name.trim())
);

const targetSkuRules = computed(() => [
  {
    required: true,
    validator: (_rule: object, value: string, callback: (error?: Error) => void) => {
      const trimmed = (value ?? '').trim();
      if (!positiveInt64(trimmed)) {
        callback(new Error(t('commerce.inventory.transferTargetSkuRequired')));
        return;
      }
      if (singleSourceSkuId.value && trimmed === singleSourceSkuId.value) {
        callback(new Error(t('commerce.inventory.transferSameSkuError')));
        return;
      }
      callback();
    },
  },
]);

const resetForm = () => {
  form.value = {
    target_sku_id: '',
    source_name: '',
  };
  void nextTick().then(() => formRef.value?.clearValidate());
};

const handleClose = () => {
  if (!submitting.value) resetForm();
};

watch(
  () => props.modelValue,
  open => {
    if (open) resetForm();
  }
);

const submitTransfer = async () => {
  if (submitting.value || props.cardIds.length === 0 || !formRef.value) return;
  const valid = await formRef.value.validate().catch(() => false);
  if (!valid) return;
  const generation = getAuthSession()?.generation;
  if (!generation) return;

  submitting.value = true;
  try {
    const result = await transferCards({
      ids: props.cardIds,
      target_sku_id: form.value.target_sku_id,
      source_name: form.value.source_name.trim() || t('commerce.inventory.transferSourceNameDefault'),
    });
    if (!isSessionCurrent(generation)) return;
    visible.value = false;
    ElMessage.success(
      t('commerce.inventory.transferSuccess', {
        count: result.succeeded_count,
        batchId: result.transfer_batch_id || '—',
      })
    );
    emit('transferred', result);
  } catch {
    // 错误已由 Axios 统一提示，保留弹窗内容便于修正或重试
  } finally {
    submitting.value = false;
  }
};
</script>

<style scoped>
.transfer-dialog-body {
  display: grid;
  gap: var(--saber-space-4);
}

.transfer-summary-card {
  padding: var(--saber-space-3);
  border: 1px solid var(--saber-border);
  border-radius: var(--saber-radius-control);
  background: var(--saber-surface-muted);
}

.transfer-summary-card__text {
  color: var(--saber-text-primary);
  font-size: var(--saber-font-size-sm);
  font-weight: 500;
}

.transfer-sku-select {
  width: 100%;
}

.transfer-sku-option {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--saber-space-3);
  min-width: 0;
}

.transfer-sku-option__main {
  display: inline-flex;
  align-items: center;
  gap: var(--saber-space-2);
  min-width: 0;
  overflow: hidden;
}

.transfer-sku-option__name {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.transfer-sku-option__code,
.transfer-sku-option__stock {
  color: var(--saber-text-secondary);
  font-size: var(--saber-font-size-xs);
  flex-shrink: 0;
}
</style>
