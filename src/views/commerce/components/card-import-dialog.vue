<template>
  <app-dialog
    v-model="visible"
    size="md"
    :title="dialogTitle"
    :subtitle="dialogSubtitle"
    :submitting="importing"
    :dirty="importDirty"
    @close="clearImport"
  >
    <template v-if="uncertain" #status>
      <el-tag type="warning" size="small" effect="light">
        {{ t('commerce.inventory.resumeImport') }}
      </el-tag>
    </template>

    <div class="import-dialog-body">
      <el-alert
        :title="
          importMode === 'manual'
            ? t('commerce.inventory.manualImportGuide')
            : t('commerce.inventory.importGuide', { header: t('commerce.inventory.csvHeader') })
        "
        type="info"
        :closable="false"
        show-icon
      />

      <el-form ref="form" :model="draft" label-position="top" :disabled="importing || uncertain">
        <el-form-item
          :label="
            isProductLocked || canViewCatalog
              ? t('commerce.inventory.targetSku')
              : t('commerce.inventory.targetSkuId')
          "
          prop="sku_id"
          :rules="idRules"
        >
          <div v-if="isProductLocked" class="import-sku-field">
            <div v-if="singleLockedSku" class="locked-sku-card">
              <div class="locked-sku-card__head">
                <span class="locked-sku-card__title saber-mono">
                  {{
                    t('commerce.inventory.quickRestockCurrentSkuStock', {
                      name: singleLockedSku.name,
                      count: formatPoints(singleLockedSku.available_stock || '0'),
                    })
                  }}
                </span>
                <el-tag
                  v-if="singleLockedSku.status !== 1"
                  type="warning"
                  size="small"
                  effect="light"
                >
                  {{ t('commerce.inventory.skuDisabledTag') }}
                </el-tag>
              </div>
              <div class="import-manual-hint saber-mono">
                {{
                  t('commerce.inventory.selectedSkuMeta', {
                    id: singleLockedSku.id,
                    code: singleLockedSku.code,
                  })
                }}
              </div>
            </div>
            <template v-else>
              <el-select
                v-model="draft.sku_id"
                class="import-sku-select"
                :placeholder="t('commerce.inventory.targetSkuPlaceholder')"
                @change="invalidate"
              >
                <el-option
                  v-for="sku in lockedSkus"
                  :key="sku.id"
                  :value="sku.id"
                  :label="formatLockedSkuLabel(sku)"
                >
                  <div class="sku-option">
                    <span class="sku-option__main">
                      <span class="sku-option__name">{{ sku.name }}</span>
                      <span class="sku-option__code saber-mono">{{ sku.code }}</span>
                      <span v-if="sku.status !== 1" class="sku-option__disabled">
                        {{ t('commerce.inventory.skuDisabledTag') }}
                      </span>
                    </span>
                    <span class="sku-option__stock saber-mono">
                      {{
                        t('commerce.inventory.skuStockCount', {
                          count: formatPoints(sku.available_stock || '0'),
                        })
                      }}
                    </span>
                  </div>
                </el-option>
              </el-select>
              <div v-if="selectedLockedSku" class="import-manual-hint saber-mono">
                {{
                  t('commerce.inventory.selectedSkuMeta', {
                    id: selectedLockedSku.id,
                    code: selectedLockedSku.code,
                  })
                }}
              </div>
            </template>
          </div>

          <div v-else-if="canViewCatalog" class="import-sku-field">
            <el-select
              v-model="draft.sku_id"
              class="import-sku-select"
              filterable
              clearable
              :value-on-clear="''"
              :filter-method="filterSkuOptions"
              :loading="skuOptionsLoading"
              :no-data-text="
                skuOptionsFailed
                  ? t('commerce.inventory.skuOptionsFailed')
                  : t('commerce.inventory.skuOptionsEmpty')
              "
              :placeholder="t('commerce.inventory.targetSkuPlaceholder')"
              @change="handleSkuChange"
              @visible-change="handleSkuDropdownVisible"
            >
              <el-option-group
                v-for="group in filteredSkuGroups"
                :key="group.product_id"
                :label="formatSkuGroupLabel(group)"
              >
                <el-option
                  v-for="opt in group.options"
                  :key="opt.id"
                  :value="opt.id"
                  :label="formatSkuOptionLabel(opt)"
                >
                  <div class="sku-option">
                    <span class="sku-option__main">
                      <span class="sku-option__name">{{ opt.sku_name }}</span>
                      <span class="sku-option__code saber-mono">{{ opt.sku_code }}</span>
                      <span v-if="opt.status !== 1" class="sku-option__disabled">
                        {{ t('commerce.inventory.skuDisabledTag') }}
                      </span>
                    </span>
                    <span class="sku-option__stock saber-mono">
                      {{
                        t('commerce.inventory.skuStockCount', {
                          count: formatPoints(opt.available_stock),
                        })
                      }}
                    </span>
                  </div>
                </el-option>
              </el-option-group>
            </el-select>
            <div v-if="selectedSkuOption" class="import-manual-hint saber-mono">
              {{
                t('commerce.inventory.selectedSkuMeta', {
                  id: selectedSkuOption.id,
                  code: selectedSkuOption.sku_code,
                })
              }}
            </div>
            <div v-if="skuOptionsFailed" class="import-sku-error">
              <span>{{ t('commerce.inventory.skuOptionsFailed') }}</span>
              <el-button
                link
                type="primary"
                size="small"
                :disabled="skuOptionsLoading"
                @click="loadSkuOptions"
              >
                {{ t('commerce.inventory.retryLoadSkus') }}
              </el-button>
            </div>
          </div>

          <el-input
            v-else
            v-model.trim="draft.sku_id"
            maxlength="19"
            :placeholder="t('commerce.inventory.targetSkuIdPlaceholder')"
            @update:model-value="invalidate"
          />
        </el-form-item>

        <el-form-item :label="t('commerce.inventory.importMode')">
          <el-radio-group v-model="importMode" @change="invalidate">
            <el-radio-button value="manual">
              {{ t('commerce.inventory.modeManual') }}
            </el-radio-button>
            <el-radio-button value="csv">
              {{ t('commerce.inventory.modeCsv') }}
            </el-radio-button>
          </el-radio-group>
        </el-form-item>

        <el-form-item
          v-if="importMode === 'manual'"
          :label="t('commerce.inventory.cardLinesLabel')"
        >
          <div class="import-manual-box">
            <el-input
              v-model="manualText"
              type="textarea"
              :rows="6"
              resize="vertical"
              autocomplete="off"
              spellcheck="false"
              :placeholder="t('commerce.inventory.manualPlaceholder')"
              @input="invalidate"
            />
            <div v-if="manualLineCount > 0" class="import-manual-hint saber-mono">
              {{ t('commerce.inventory.manualLineCount', { count: manualLineCount }) }}
            </div>
          </div>
        </el-form-item>

        <el-form-item v-else :label="t('commerce.inventory.cardFile')">
          <div class="import-upload-row">
            <el-upload
              ref="upload"
              accept=".csv,text/csv"
              :auto-upload="false"
              :show-file-list="false"
              :disabled="importing || uncertain"
              :on-change="selectFile"
            >
              <el-button :icon="Upload">{{ t('commerce.inventory.selectCsv') }}</el-button>
            </el-upload>
            <span v-if="file" class="import-file-chip saber-mono">
              {{ t('commerce.inventory.selectedFileSize', { size: Math.ceil(file.size / 1024) }) }}
            </span>
          </div>
        </el-form-item>
      </el-form>

      <el-alert
        v-if="message"
        :title="message"
        :type="uncertain ? 'warning' : 'error'"
        :closable="false"
        show-icon
      />

      <section v-if="preview" class="import-preview-card">
        <div class="import-preview-card__summary saber-mono">
          {{ t('commerce.inventory.previewSummary', { count: preview.count }) }}
        </div>
        <el-alert
          v-if="!preview.valid"
          :title="t('commerce.inventory.previewErrorBanner', { count: preview.error_count })"
          type="error"
          :closable="false"
          show-icon
        />
        <el-alert
          v-else
          :title="t('commerce.inventory.previewPassed')"
          type="success"
          :closable="false"
          show-icon
        />
        <el-table v-if="preview.errors.length" :data="preview.errors" max-height="300">
          <el-table-column
            :label="
              importMode === 'csv'
                ? t('commerce.inventory.csvRowNo')
                : t('commerce.inventory.lineNo')
            "
            min-width="100"
          >
            <template #default="{ row }">
              <span class="saber-mono">{{ importMode === 'csv' ? row.row + 1 : row.row }}</span>
            </template>
          </el-table-column>
          <el-table-column :label="t('commerce.inventory.cardCode')" min-width="96">
            <template #default>
              <span class="saber-mono">******</span>
            </template>
          </el-table-column>
          <el-table-column :label="t('commerce.inventory.errorColumn')" min-width="260">
            <template #default="{ row }">{{
              errorLabels[row.code] || t('commerce.inventory.validationFailed')
            }}</template>
          </el-table-column>
        </el-table>
      </section>
    </div>

    <template #footer="{ close }">
      <el-button :disabled="importing" @click="close">{{ t('common.close') }}</el-button>
      <el-button
        v-if="!preview?.valid"
        :loading="previewing"
        :disabled="!canPreview || !canImport"
        @click="runPreview"
      >
        {{ t('commerce.inventory.previewValidate') }}
      </el-button>
      <el-button
        v-else
        type="primary"
        :loading="importing"
        :disabled="!canImport"
        @click="confirmImport"
      >
        {{
          uncertain
            ? t('commerce.common.retryOriginalRequest')
            : t('commerce.inventory.confirmImport')
        }}
      </el-button>
    </template>
  </app-dialog>
</template>

<script setup lang="ts">
import { computed, nextTick, onUnmounted, ref, shallowRef, watch } from 'vue';
import { useI18n } from 'vue-i18n';
import { Upload } from '@element-plus/icons-vue';
import { ElMessage, type FormInstance, type UploadFile, type UploadInstance } from 'element-plus';
import { BladeBusinessError } from '@/axios';
import { getProduct, getProducts, type Product, type Sku } from '@/api/commerce/catalog';
import {
  importCards,
  previewCards,
  type BatchSummary,
  type CardPreview,
  type PreviewInput,
} from '@/api/commerce/inventory';
import AppDialog from '@/components/app-dialog/main.vue';
import { useRemoteOptions } from '@/composables/useRemoteOptions';
import { getAuthSession, isSessionCurrent, subscribeAuthSession } from '@/utils/session';
import { newRequestId, parseCardCsv, parseCardLines, positiveInt64 } from '../adminInput';
import { useCommerceAction } from '../adminSupport';
import { formatPoints } from '../selfServicePresentation';

type ImportMode = 'manual' | 'csv';

interface CardSkuOption {
  id: string;
  product_id: string;
  product_name: string;
  product_code: string;
  sku_code: string;
  sku_name: string;
  status: number;
  available_stock: string;
}

interface CardSkuGroup {
  product_id: string;
  product_name: string;
  product_code: string;
  options: CardSkuOption[];
}

const emit = defineEmits<{
  'update:uncertain': [value: boolean];
  imported: [payload: { productId?: string; skuId: string; batch: BatchSummary }];
}>();

const { t } = useI18n();
const canImport = useCommerceAction('inventory:import');
const canViewCatalog = useCommerceAction('catalog:view');

const errorLabels = computed<Record<string, string>>(() => ({
  EMPTY: t('commerce.inventory.errEmpty'),
  INVALID: t('commerce.inventory.errInvalid'),
  DUPLICATE: t('commerce.inventory.errDuplicate'),
  EXISTS: t('commerce.inventory.errExists'),
}));

const fetchCardSkuGroups = async (): Promise<CardSkuGroup[]> => {
  const page = await getProducts(1, 100, {
    category_id: '',
    keyword: '',
    status: 0,
    delivery_type: 'CARD',
  });
  const products = (page.records ?? []).filter((product: Product) => (product.sku_count ?? 1) > 0);
  if (!products.length) return [];
  const details = new Array<Awaited<ReturnType<typeof getProduct>>>(products.length);
  let cursor = 0;
  const workerCount = Math.min(6, products.length);
  await Promise.all(
    Array.from({ length: workerCount }, async () => {
      while (cursor < products.length) {
        const index = cursor++;
        details[index] = await getProduct(products[index].id);
      }
    })
  );
  return products
    .map((product: Product, index: number) => {
      const detail = details[index];
      const productName = detail?.product?.name || product.name;
      const productCode = detail?.product?.code || product.code || '';
      const skus = detail?.skus ?? [];
      return {
        product_id: product.id,
        product_name: productName,
        product_code: productCode,
        options: skus.map((sku: Sku) => ({
          id: sku.id,
          product_id: product.id,
          product_name: productName,
          product_code: productCode,
          sku_code: sku.code,
          sku_name: sku.name,
          status: sku.status,
          available_stock: sku.available_stock,
        })),
      };
    })
    .filter(group => group.options.length > 0);
};

const {
  options: skuGroups,
  loading: skuOptionsLoading,
  failed: skuOptionsFailed,
  load: loadSkuOptions,
  clear: clearSkuOptions,
} = useRemoteOptions(fetchCardSkuGroups);

const visible = ref(false);
const form = ref<FormInstance>();
const upload = ref<UploadInstance>();
const draft = ref({ sku_id: '' });
const skuKeyword = ref('');
const importMode = ref<ImportMode>('manual');
const manualText = ref('');
const file = shallowRef<File>();
const preview = ref<CardPreview>();
const previewing = ref(false);
const importing = ref(false);
const uncertain = ref(false);
const message = ref('');

const lockedProduct = ref<Product | null>(null);
const lockedSkus = ref<Sku[]>([]);

const isProductLocked = computed(() => Boolean(lockedProduct.value));
const singleLockedSku = computed(() =>
  isProductLocked.value && lockedSkus.value.length === 1 ? lockedSkus.value[0] : undefined
);
const selectedLockedSku = computed(() =>
  isProductLocked.value ? lockedSkus.value.find(sku => sku.id === draft.value.sku_id) : undefined
);
const dialogTitle = computed(() =>
  isProductLocked.value
    ? t('commerce.inventory.quickRestockTitle')
    : t('commerce.inventory.importCards')
);
const dialogSubtitle = computed(() => {
  if (!lockedProduct.value) return undefined;
  return lockedProduct.value.code
    ? t('commerce.inventory.quickRestockProductMeta', {
        name: lockedProduct.value.name,
        code: lockedProduct.value.code,
      })
    : lockedProduct.value.name;
});

watch(uncertain, value => {
  emit('update:uncertain', value);
});

const filterSkuOptions = (keyword: string) => {
  skuKeyword.value = keyword.trim().toLowerCase();
};
const filteredSkuGroups = computed<CardSkuGroup[]>(() => {
  const keyword = skuKeyword.value;
  if (!keyword) return skuGroups.value;
  return skuGroups.value
    .map(group => ({
      ...group,
      options: group.options.filter(
        opt =>
          opt.product_name.toLowerCase().includes(keyword) ||
          opt.product_code.toLowerCase().includes(keyword) ||
          opt.sku_name.toLowerCase().includes(keyword) ||
          opt.sku_code.toLowerCase().includes(keyword) ||
          opt.id.toLowerCase().includes(keyword)
      ),
    }))
    .filter(group => group.options.length > 0);
});
const selectedSkuOption = computed<CardSkuOption | undefined>(() => {
  const id = draft.value.sku_id;
  if (!id) return undefined;
  for (const group of skuGroups.value) {
    const match = group.options.find(opt => opt.id === id);
    if (match) return match;
  }
  return undefined;
});
const formatSkuOptionLabel = (opt: CardSkuOption) =>
  `${opt.product_name} / ${opt.sku_name} (${opt.sku_code})`;
const formatSkuGroupLabel = (group: CardSkuGroup) =>
  group.product_code ? `${group.product_name} (${group.product_code})` : group.product_name;
const formatLockedSkuLabel = (sku: Sku) => (sku.code ? `${sku.name} (${sku.code})` : sku.name);
const manualLineCount = computed(() => {
  const lines = manualText.value.split(/\r?\n/);
  while (lines.length > 0 && lines[lines.length - 1].trim() === '') {
    lines.pop();
  }
  return lines.length;
});
const canPreview = computed(() =>
  importMode.value === 'csv' ? Boolean(file.value) : manualText.value.trim().length > 0
);
const importDirty = computed(
  () =>
    !importing.value &&
    Boolean(
      uncertain.value ||
        preview.value ||
        (importMode.value === 'csv' ? file.value : manualText.value.trim())
    )
);
const idRules = computed(() => [
  {
    required: true,
    validator: (_rule: object, value: string) => positiveInt64(value || ''),
    message:
      isProductLocked.value || canViewCatalog.value
        ? t('commerce.inventory.targetSkuRequired')
        : t('commerce.inventory.validSkuIdRequired'),
  },
]);

let previewTask: AbortController | undefined;
let requestId = '';
let prepared: PreviewInput | undefined;

const invalidate = () => {
  previewTask?.abort();
  previewTask = undefined;
  previewing.value = false;
  preview.value = undefined;
  prepared = undefined;
  uncertain.value = false;
  message.value = '';
  requestId = '';
};
const handleSkuChange = () => {
  skuKeyword.value = '';
  invalidate();
};
const handleSkuDropdownVisible = (open: boolean) => {
  if (!open) skuKeyword.value = '';
};
const clearImport = () => {
  if (visible.value) return;
  if (uncertain.value) return;
  invalidate();
  skuKeyword.value = '';
  manualText.value = '';
  file.value = undefined;
  upload.value?.clearFiles();
  lockedProduct.value = null;
  lockedSkus.value = [];
};

const openGlobal = (initialSkuId = '') => {
  if (!canImport.value) return;
  if (!uncertain.value) {
    invalidate();
    lockedProduct.value = null;
    lockedSkus.value = [];
    draft.value = { sku_id: typeof initialSkuId === 'string' ? initialSkuId.trim() : '' };
    skuKeyword.value = '';
    if (canViewCatalog.value) void loadSkuOptions();
    void nextTick().then(() => form.value?.clearValidate());
  }
  visible.value = true;
};

const openForProduct = (product: Product, skus: Sku[], initialSkuId = '') => {
  if (!canImport.value) return;
  if (uncertain.value) {
    visible.value = true;
    return;
  }
  if (!skus || skus.length === 0) {
    ElMessage.warning(t('commerce.inventory.quickRestockNoCardSku'));
    return;
  }
  invalidate();
  clearSkuOptions();
  skuKeyword.value = '';
  manualText.value = '';
  file.value = undefined;
  upload.value?.clearFiles();
  lockedProduct.value = { ...product };
  lockedSkus.value = [...skus];
  const matched = initialSkuId ? skus.find(item => item.id === initialSkuId) : undefined;
  const preferred = matched ?? skus.find(item => item.status === 1) ?? skus[0];
  draft.value = { sku_id: preferred?.id ?? '' };
  visible.value = true;
  void nextTick().then(() => form.value?.clearValidate());
};

const resumePending = () => {
  if (!canImport.value) return;
  visible.value = true;
};

const selectFile = (selected: UploadFile) => {
  if (importing.value || uncertain.value) return;
  invalidate();
  importMode.value = 'csv';
  file.value = selected.raw;
  upload.value?.clearFiles();
};

const runPreview = async () => {
  if (
    !canImport.value ||
    !canPreview.value ||
    previewing.value ||
    importing.value ||
    uncertain.value ||
    !form.value
  )
    return;
  invalidate();
  const task = new AbortController();
  const mode = importMode.value;
  const rawText = manualText.value;
  const selected = file.value;
  previewTask = task;
  previewing.value = true;
  try {
    if (!(await form.value.validate().catch(() => false)) || task.signal.aborted) return;
    let contents: string[];
    let sourceName: string;
    if (mode === 'manual') {
      if (new TextEncoder().encode(rawText).length > 3 * 1024 * 1024) {
        message.value = t('commerce.inventory.manualSizeError');
        return;
      }
      try {
        contents = parseCardLines(rawText);
      } catch (error) {
        if (!task.signal.aborted) {
          message.value =
            error instanceof Error ? error.message : t('commerce.inventory.manualLinesRangeError');
        }
        return;
      }
      sourceName = t('commerce.inventory.manualImportSourceName');
    } else {
      if (!selected || selected.size < 1 || selected.size > 3 * 1024 * 1024) {
        message.value = t('commerce.inventory.fileSizeRangeError');
        return;
      }
      let bytes: ArrayBuffer;
      try {
        bytes = await selected.arrayBuffer();
      } catch {
        if (!task.signal.aborted) message.value = t('commerce.inventory.fileReadError');
        return;
      }
      if (task.signal.aborted) return;
      try {
        contents = parseCardCsv(bytes);
      } catch (error) {
        if (!task.signal.aborted)
          message.value =
            error instanceof TypeError
              ? t('commerce.inventory.utf8RequiredError')
              : error instanceof Error
              ? error.message
              : t('commerce.inventory.fileReadError');
        return;
      }
      sourceName = t('commerce.inventory.importSourceName');
    }
    if (task.signal.aborted) return;
    const input = {
      sku_id: draft.value.sku_id,
      contents,
      source_name: sourceName,
    };
    if (new TextEncoder().encode(JSON.stringify(input)).length > 4 * 1024 * 1024 - 512) {
      message.value = t('commerce.inventory.payloadTooLargeError');
      return;
    }
    const result = await previewCards(input, task.signal);
    if (task.signal.aborted) return;
    if (result.valid && !result.preview_digest) {
      message.value = t('commerce.inventory.previewDigestMissing');
      return;
    }
    preview.value = result;
    if (result.valid) prepared = input;
  } catch {
    if (!task.signal.aborted) message.value = t('commerce.inventory.previewFailed');
  } finally {
    if (previewTask === task) {
      previewTask = undefined;
      previewing.value = false;
    }
  }
};

const confirmImport = async () => {
  const input = prepared;
  const digest = preview.value?.preview_digest;
  const generation = getAuthSession()?.generation;
  if (!generation || !canImport.value || !input || !digest || importing.value) return;
  const importedProductId = lockedProduct.value?.id;
  const importedProductName = lockedProduct.value?.name;
  const importedSkuId = input.sku_id;
  importing.value = true;
  message.value = '';
  try {
    requestId ||= newRequestId();
    const result = await importCards(input, digest, requestId);
    if (!isSessionCurrent(generation)) return;
    invalidate();
    manualText.value = '';
    file.value = undefined;
    upload.value?.clearFiles();
    lockedProduct.value = null;
    lockedSkus.value = [];
    visible.value = false;
    ElMessage.success(
      importedProductName
        ? t('commerce.inventory.quickRestockSuccess', {
            name: importedProductName,
            count: result.card_count,
          })
        : t('commerce.inventory.importSuccess', { id: result.id, count: result.card_count })
    );
    emit('imported', {
      productId: importedProductId,
      skuId: importedSkuId,
      batch: result,
    });
  } catch (error) {
    if (!isSessionCurrent(generation)) return;
    if (
      !uncertain.value &&
      error instanceof BladeBusinessError &&
      [400, 403, 48203, 48213].includes(error.code)
    ) {
      invalidate();
      message.value = t('commerce.inventory.importRejected');
    } else {
      uncertain.value = true;
      message.value = t('commerce.inventory.importUncertain');
    }
  } finally {
    importing.value = false;
  }
};

const session = getAuthSession()?.generation;
const unsubscribe = subscribeAuthSession(current => {
  if (current?.generation === session) return;
  visible.value = false;
  clearSkuOptions();
  skuKeyword.value = '';
  lockedProduct.value = null;
  lockedSkus.value = [];
  draft.value = { sku_id: '' };
  invalidate();
  clearImport();
});

onUnmounted(() => {
  unsubscribe();
  invalidate();
  manualText.value = '';
  file.value = undefined;
  lockedProduct.value = null;
  lockedSkus.value = [];
});

defineExpose({
  openGlobal,
  openForProduct,
  resumePending,
  uncertain,
});
</script>

<style scoped>
.import-dialog-body {
  display: grid;
  gap: var(--saber-space-4);
}

.import-sku-field {
  display: grid;
  width: 100%;
  gap: var(--saber-space-2);
}

.import-sku-select {
  width: 100%;
}

.locked-sku-card {
  display: grid;
  gap: var(--saber-space-1);
  padding: var(--saber-space-3);
  border: 1px solid var(--saber-border);
  border-radius: var(--saber-radius-control);
  background: var(--saber-surface-muted);
}

.locked-sku-card__head {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: var(--saber-space-2);
}

.locked-sku-card__title {
  color: var(--saber-text-primary);
  font-size: var(--saber-font-size-sm);
  font-weight: 500;
}

.import-sku-error {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--saber-space-2);
  color: var(--el-color-danger);
  font-size: var(--saber-font-size-xs);
}

.sku-option {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--saber-space-3);
  min-width: 0;
}

.sku-option__main {
  display: inline-flex;
  align-items: center;
  gap: var(--saber-space-2);
  min-width: 0;
  overflow: hidden;
}

.sku-option__name {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.sku-option__code {
  color: var(--saber-text-secondary);
  font-size: var(--saber-font-size-xs);
  flex-shrink: 0;
}

.sku-option__disabled {
  color: var(--el-color-warning);
  font-size: var(--saber-font-size-xs);
  flex-shrink: 0;
}

.sku-option__stock {
  color: var(--saber-text-secondary);
  font-size: var(--saber-font-size-xs);
  flex-shrink: 0;
}

.import-manual-box {
  display: grid;
  width: 100%;
  gap: var(--saber-space-2);
}

.import-manual-hint {
  color: var(--saber-text-secondary);
  font-size: var(--saber-font-size-xs);
  line-height: 1.4;
}

.import-upload-row {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--saber-space-3);
}

.import-file-chip {
  display: inline-flex;
  align-items: center;
  padding: var(--saber-space-1) var(--saber-space-3);
  border: 1px solid var(--saber-border);
  border-radius: var(--saber-radius-control);
  background: var(--saber-surface-muted);
  color: var(--saber-text-secondary);
  font-size: var(--saber-font-size-xs);
}

.import-preview-card {
  display: grid;
  gap: var(--saber-space-3);
  padding: var(--saber-space-4);
  border: 1px solid var(--saber-border);
  border-radius: var(--saber-radius-surface);
  background: var(--saber-surface-muted);
}

.import-preview-card__summary {
  color: var(--saber-text-primary);
  font-size: var(--saber-font-size-sm);
  font-weight: 500;
}
</style>
