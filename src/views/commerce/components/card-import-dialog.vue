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
            isProductLocked || canSelectSku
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

          <div v-else-if="canSelectSku" class="import-sku-field">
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

          <div v-if="draft.sku_id && activeSkuSummaryVisible" class="sku-format-banner">
            <div class="sku-format-banner__row">
              <span class="sku-format-banner__label">
                {{ t('commerce.inventory.skuEffectiveFormatLabel') }}
              </span>
              <el-tag
                :type="isStructuredFormat ? 'primary' : 'info'"
                size="small"
                effect="light"
              >
                {{
                  isStructuredFormat
                    ? t('commerce.product.structuredFormatBadge', {
                        count: activeCardFormat.fields?.length ?? 0,
                      })
                    : t('commerce.product.plainFormatBadge')
                }}
              </el-tag>
              <span class="sku-format-banner__value saber-mono">
                {{ formatCardFormatSummary(activeCardFormat) }}
              </span>
            </div>
            <div v-if="activeRedeemUrl" class="sku-format-banner__row">
              <span class="sku-format-banner__label">
                {{ t('commerce.inventory.skuEffectiveUrlLabel') }}
              </span>
              <span class="sku-format-banner__url saber-mono">{{ activeRedeemUrl }}</span>
            </div>
          </div>
        </el-form-item>

        <el-form-item
          :label="t('commerce.inventory.sourceNameLabel')"
          prop="source_name"
          :rules="sourceNameRules"
        >
          <el-input
            v-model="draft.source_name"
            maxlength="100"
            show-word-limit
            clearable
            :placeholder="t('commerce.inventory.sourceNamePlaceholder')"
            @input="invalidate"
          />
        </el-form-item>

        <el-form-item :label="t('commerce.inventory.importMode')">
          <el-radio-group v-model="importMode" @change="invalidate">
            <el-radio-button value="manual">
              {{ t('commerce.inventory.modeManual') }}
            </el-radio-button>
            <el-radio-button value="csv">
              {{ t('commerce.inventory.selectCardFile') }}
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
              accept=".csv,.txt,text/csv,text/plain"
              :auto-upload="false"
              :show-file-list="false"
              :disabled="importing || uncertain"
              :on-change="selectFile"
            >
              <el-button :icon="Upload">{{ t('commerce.inventory.selectCardFile') }}</el-button>
            </el-upload>
            <span v-if="file" class="import-file-chip saber-mono">
              {{ file.name ? `${file.name} · ` : ''
              }}{{ t('commerce.inventory.selectedFileSize', { size: Math.ceil(file.size / 1024) }) }}
            </span>
          </div>
        </el-form-item>

        <section class="cleaner-panel">
          <div class="cleaner-panel__head">
            <span class="cleaner-panel__title">{{ t('commerce.inventory.cleanerTitle') }}</span>
            <el-button
              link
              type="primary"
              size="small"
              :disabled="importing || uncertain"
              @click="cleanerExpanded = !cleanerExpanded"
            >
              {{
                cleanerExpanded
                  ? t('commerce.inventory.cleanerToggleCollapse')
                  : t('commerce.inventory.cleanerToggleExpand')
              }}
            </el-button>
          </div>

          <div v-if="cleanerExpanded" class="cleaner-panel__body">
            <div class="cleaner-panel__row">
              <div class="cleaner-panel__control">
                <span class="cleaner-panel__label">
                  {{ t('commerce.inventory.cleanerSourceDelimiter') }}
                </span>
                <el-select v-model="cleanerSourceDelimiter" size="small" class="cleaner-select">
                  <el-option
                    v-for="item in cleanerDelimiterOptions"
                    :key="item.value"
                    :value="item.value"
                    :label="item.label"
                  />
                </el-select>
              </div>
              <div class="cleaner-panel__actions">
                <el-button size="small" @click="applyReplaceDelimiter">
                  {{ t('commerce.inventory.cleanerApplyReplace') }}
                </el-button>
                <el-button size="small" @click="applyStripPrefixes">
                  {{ t('commerce.inventory.cleanerStripPrefixes') }}
                </el-button>
                <el-button size="small" @click="applyMergeBlocks">
                  {{ t('commerce.inventory.cleanerMergeBlocks') }}
                </el-button>
              </div>
            </div>
          </div>

          <div v-if="isStructuredFormat" class="mapping-preview">
            <div class="mapping-preview__head">
              <span class="mapping-preview__title">
                {{ t('commerce.inventory.mappingPreviewTitle') }}
              </span>
              <el-tag
                v-if="!mappingPreview.hasSample"
                size="small"
                type="info"
                effect="plain"
              >
                {{ t('commerce.inventory.mappingPreviewEmpty') }}
              </el-tag>
              <el-tag
                v-else
                size="small"
                :type="mappingPreview.valid ? 'success' : 'warning'"
                effect="light"
              >
                {{
                  mappingPreview.valid
                    ? t('commerce.inventory.mappingPreviewValid', {
                        count: mappingPreview.segmentCount,
                      })
                    : t('commerce.inventory.mappingPreviewInvalid', {
                        count: mappingPreview.segmentCount,
                        min: mappingPreview.expectedMin,
                        max: mappingPreview.expectedMax,
                      })
                }}
              </el-tag>
            </div>

            <div v-if="mappingPreview.hasSample" class="mapping-preview__grid">
              <div
                v-for="item in mappingPreview.mappings"
                :key="item.index"
                class="mapping-preview__item"
                :class="{ 'is-missing': item.missing }"
              >
                <div class="mapping-preview__item-head">
                  <span class="mapping-preview__item-label">{{ item.label }}</span>
                  <el-tag
                    size="small"
                    :type="item.required ? 'danger' : 'info'"
                    effect="plain"
                  >
                    {{
                      item.required
                        ? t('commerce.cardFormat.fieldRequiredTag')
                        : t('commerce.cardFormat.fieldOptionalTag')
                    }}
                  </el-tag>
                  <el-tag v-if="item.sensitive" size="small" type="warning" effect="plain">
                    {{ t('commerce.cardFormat.fieldSensitiveTag') }}
                  </el-tag>
                </div>
                <div class="mapping-preview__item-val saber-mono">
                  <template v-if="item.value">
                    {{ item.sensitive ? maskCardCode(item.value) : item.value }}
                  </template>
                  <span v-else class="mapping-preview__empty-val">
                    {{
                      item.missing
                        ? t('commerce.inventory.mappingMissingRequired')
                        : '—'
                    }}
                  </span>
                </div>
              </div>
            </div>

            <div v-if="mappingPreview.extraSegments.length > 0" class="mapping-preview__extra">
              {{
                t('commerce.inventory.mappingExtraSegments', {
                  segments: mappingPreview.extraSegments.join(' | '),
                })
              }}
            </div>
          </div>
        </section>

        <section class="import-options-card">
          <div class="import-option-row">
            <div class="import-option-row__main">
              <span class="import-option-row__title">
                {{ t('commerce.inventory.skipDuplicatesLabel') }}
              </span>
              <span class="import-option-row__hint">
                {{ t('commerce.inventory.skipDuplicatesHint') }}
              </span>
            </div>
            <el-switch v-model="skipDuplicates" @change="invalidate" />
          </div>

          <div class="import-option-row import-option-row--stacked">
            <div class="import-option-row__main">
              <span class="import-option-row__title">
                {{ t('commerce.inventory.strictFormatLabel') }}
              </span>
              <span class="import-option-row__hint">
                {{ t('commerce.inventory.strictFormatHint') }}
              </span>
            </div>
            <el-radio-group v-model="strictFormat" size="small" @change="invalidate">
              <el-radio-button :value="true">
                {{ t('commerce.inventory.strictFormatStrictOption') }}
              </el-radio-button>
              <el-radio-button :value="false">
                {{ t('commerce.inventory.strictFormatRelaxedOption') }}
              </el-radio-button>
            </el-radio-group>
          </div>
        </section>
      </el-form>

      <el-alert
        v-if="message"
        :title="message"
        :type="uncertain ? 'warning' : 'error'"
        :closable="false"
        show-icon
      />

      <section v-if="preview" class="import-preview-card">
        <div class="import-preview-card__stats">
          <el-tag size="small" type="info" effect="plain" class="saber-mono">
            {{ t('commerce.inventory.previewStatsSubmitted', { count: preview.count }) }}
          </el-tag>
          <el-tag
            size="small"
            :type="previewAcceptedCount > 0 ? 'success' : 'danger'"
            effect="light"
            class="saber-mono"
          >
            {{ t('commerce.inventory.previewStatsAccepted', { count: previewAcceptedCount }) }}
          </el-tag>
          <el-tag
            v-if="(preview.skipped_duplicate_count ?? 0) > 0"
            size="small"
            type="warning"
            effect="plain"
            class="saber-mono"
          >
            {{
              t('commerce.inventory.previewStatsSkippedDup', {
                count: preview.skipped_duplicate_count,
              })
            }}
          </el-tag>
          <el-tag
            v-if="(preview.skipped_exists_count ?? 0) > 0"
            size="small"
            type="warning"
            effect="plain"
            class="saber-mono"
          >
            {{
              t('commerce.inventory.previewStatsSkippedExists', {
                count: preview.skipped_exists_count,
              })
            }}
          </el-tag>
          <el-tag
            v-if="(preview.relaxed_fallback_count ?? 0) > 0"
            size="small"
            type="primary"
            effect="plain"
            class="saber-mono"
          >
            {{
              t('commerce.inventory.previewStatsRelaxedFallback', {
                count: preview.relaxed_fallback_count,
              })
            }}
          </el-tag>
          <el-tag
            v-if="preview.error_count > 0"
            size="small"
            type="danger"
            effect="light"
            class="saber-mono"
          >
            {{ t('commerce.inventory.previewStatsErrors', { count: preview.error_count }) }}
          </el-tag>
        </div>

        <el-alert
          v-if="!preview.valid && preview.error_count === 0"
          :title="t('commerce.inventory.previewZeroAcceptedError')"
          type="error"
          :closable="false"
          show-icon
        />
        <el-alert
          v-else-if="!preview.valid"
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
        v-if="!canConfirmImport"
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
import dayjs from 'dayjs';
import { Upload } from '@element-plus/icons-vue';
import { ElMessage, type FormInstance, type UploadFile, type UploadInstance } from 'element-plus';
import { BladeBusinessError } from '@/axios';
import type { Product, Sku } from '@/api/commerce/catalog';
import {
  getInventorySkuOptions,
  importCards,
  previewCards,
  type BatchSummary,
  type CardPreview,
  type InventorySkuOption,
  type PreviewInput,
} from '@/api/commerce/inventory';
import type { CardFormat } from '@/api/commerce/selfService';
import AppDialog from '@/components/app-dialog/main.vue';
import { useRemoteOptions } from '@/composables/useRemoteOptions';
import { getAuthSession, isSessionCurrent, subscribeAuthSession } from '@/utils/session';
import { newRequestId, parseCardFile, parseCardLines, positiveInt64 } from '../adminInput';
import { useCommerceAction } from '../adminSupport';
import {
  cleanMergeBlankBlocks,
  cleanReplaceDelimiter,
  cleanStripLinePrefixes,
  previewCardFormatMapping,
  type CleanerDelimiterSource,
} from '../cardImportCleaner';
import { formatCardFormatSummary, maskCardCode } from '../cardUsagePresentation';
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
  effective_redeem_url?: string;
  effective_card_format?: CardFormat;
  has_custom_delivery?: boolean;
  has_custom_format?: boolean;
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
const canViewInventory = useCommerceAction('inventory:view');
const canViewCatalog = useCommerceAction('catalog:view');
const canSelectSku = computed(() => canViewInventory.value || canViewCatalog.value);

const errorLabels = computed<Record<string, string>>(() => ({
  EMPTY: t('commerce.inventory.errEmpty'),
  INVALID: t('commerce.inventory.errInvalid'),
  DUPLICATE: t('commerce.inventory.errDuplicate'),
  EXISTS: t('commerce.inventory.errExists'),
  FORMAT_MISMATCH: t('commerce.inventory.errFormatMismatch'),
}));

const defaultSourceName = () =>
  `${dayjs().format('YYYY-MM-DD')} ${t('commerce.inventory.sourceNameDefaultPrefix')}`;

const groupInventorySkuOptions = (records: InventorySkuOption[]): CardSkuGroup[] => {
  const groupMap = new Map<string, CardSkuGroup>();
  for (const item of records) {
    let group = groupMap.get(item.product_id);
    if (!group) {
      group = {
        product_id: item.product_id,
        product_name: item.product_name,
        product_code: item.product_code,
        options: [],
      };
      groupMap.set(item.product_id, group);
    }
    group.options.push({
      id: item.sku_id,
      product_id: item.product_id,
      product_name: item.product_name,
      product_code: item.product_code,
      sku_code: item.sku_code,
      sku_name: item.sku_name,
      status: item.sku_status,
      available_stock: String(item.available_count ?? 0),
      effective_redeem_url: item.effective_redeem_url,
      effective_card_format: item.effective_card_format,
      has_custom_delivery: item.has_custom_delivery,
      has_custom_format: item.has_custom_format,
    });
  }
  return Array.from(groupMap.values()).filter(group => group.options.length > 0);
};

const fetchCardSkuGroups = async (): Promise<CardSkuGroup[]> => {
  const result = await getInventorySkuOptions();
  return groupInventorySkuOptions(result?.records ?? []);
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
const draft = ref({ sku_id: '', source_name: defaultSourceName() });
const skuKeyword = ref('');
const importMode = ref<ImportMode>('manual');
const manualText = ref('');
const file = shallowRef<File>();
const filePreviewLines = ref<string[]>([]);
const skipDuplicates = ref(true);
const strictFormat = ref(true);
const cleanerExpanded = ref(false);
const cleanerSourceDelimiter = ref<CleanerDelimiterSource>('pipe');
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

const activeLockedSku = computed(() => singleLockedSku.value ?? selectedLockedSku.value);
const activeCardFormat = computed<CardFormat>(() => {
  if (isProductLocked.value) {
    const sku = activeLockedSku.value;
    if (sku?.effective_card_format) return sku.effective_card_format;
    if (sku?.card_format_mode === 'custom' && sku.card_format) return sku.card_format;
    if (lockedProduct.value?.card_format) return lockedProduct.value.card_format;
    return { mode: 'plain', delimiter: '', fields: [] };
  }
  return selectedSkuOption.value?.effective_card_format ?? {
    mode: 'plain',
    delimiter: '',
    fields: [],
  };
});
const activeRedeemUrl = computed(() => {
  if (isProductLocked.value) {
    const sku = activeLockedSku.value;
    return (
      sku?.effective_redeem_url ||
      sku?.redeem_url ||
      lockedProduct.value?.redeem_url ||
      ''
    ).trim();
  }
  return (selectedSkuOption.value?.effective_redeem_url || '').trim();
});
const activeSkuSummaryVisible = computed(() =>
  Boolean(activeLockedSku.value || selectedSkuOption.value)
);
const isStructuredFormat = computed(() => activeCardFormat.value.mode === 'structured');
const targetCleanerDelimiter = computed(() =>
  isStructuredFormat.value && activeCardFormat.value.delimiter
    ? activeCardFormat.value.delimiter
    : '----'
);

const cleanerDelimiterOptions = computed(() => [
  { value: 'pipe', label: t('commerce.inventory.cleanerSourcePipe') },
  { value: 'double_dash', label: t('commerce.inventory.cleanerSourceDoubleDash') },
  { value: 'tab', label: t('commerce.inventory.cleanerSourceTab') },
  { value: 'spaces', label: t('commerce.inventory.cleanerSourceSpaces') },
  { value: 'comma', label: t('commerce.inventory.cleanerSourceComma') },
]);

const mappingPreview = computed(() =>
  previewCardFormatMapping(
    importMode.value === 'csv' ? filePreviewLines.value : manualText.value,
    activeCardFormat.value
  )
);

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
const previewAcceptedCount = computed(() => {
  if (!preview.value) return 0;
  return preview.value.accepted_count ?? (preview.value.valid ? preview.value.count : 0);
});
const canConfirmImport = computed(
  () => Boolean(preview.value?.valid && previewAcceptedCount.value > 0)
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
      isProductLocked.value || canSelectSku.value
        ? t('commerce.inventory.targetSkuRequired')
        : t('commerce.inventory.validSkuIdRequired'),
  },
]);
const sourceNameRules = computed(() => [
  {
    required: true,
    validator: (_rule: object, value: string) => {
      const trimmed = (value ?? '').trim();
      return trimmed.length >= 1 && trimmed.length <= 100;
    },
    message: t('commerce.inventory.sourceNameRequired'),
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
  filePreviewLines.value = [];
  upload.value?.clearFiles();
  lockedProduct.value = null;
  lockedSkus.value = [];
  cleanerExpanded.value = false;
  skipDuplicates.value = true;
  strictFormat.value = true;
};

const openGlobal = (initialSkuId = '') => {
  if (!canImport.value) return;
  if (!uncertain.value) {
    invalidate();
    lockedProduct.value = null;
    lockedSkus.value = [];
    draft.value = {
      sku_id: typeof initialSkuId === 'string' ? initialSkuId.trim() : '',
      source_name: defaultSourceName(),
    };
    skuKeyword.value = '';
    if (canSelectSku.value) void loadSkuOptions();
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
  filePreviewLines.value = [];
  upload.value?.clearFiles();
  lockedProduct.value = { ...product };
  lockedSkus.value = [...skus];
  const matched = initialSkuId ? skus.find(item => item.id === initialSkuId) : undefined;
  const preferred = matched ?? skus.find(item => item.status === 1) ?? skus[0];
  draft.value = { sku_id: preferred?.id ?? '', source_name: defaultSourceName() };
  visible.value = true;
  void nextTick().then(() => form.value?.clearValidate());
};

const resumePending = () => {
  if (!canImport.value) return;
  visible.value = true;
};

const readFileLinesForMapping = async (selectedFile: File) => {
  try {
    if (selectedFile.size < 1 || selectedFile.size > 3 * 1024 * 1024) {
      filePreviewLines.value = [];
      return;
    }
    const bytes = await selectedFile.arrayBuffer();
    if (file.value !== selectedFile) return;
    filePreviewLines.value = parseCardFile(selectedFile.name || 'cards.csv', bytes);
  } catch {
    if (file.value === selectedFile) filePreviewLines.value = [];
  }
};

const selectFile = (selected: UploadFile) => {
  if (importing.value || uncertain.value) return;
  invalidate();
  importMode.value = 'csv';
  file.value = selected.raw;
  filePreviewLines.value = [];
  upload.value?.clearFiles();
  if (selected.raw) {
    void readFileLinesForMapping(selected.raw);
  }
};

const getCleanableText = async (): Promise<string | null> => {
  if (importMode.value === 'manual') {
    if (!manualText.value.trim()) {
      ElMessage.warning(t('commerce.inventory.cleanerNothingToClean'));
      return null;
    }
    return manualText.value;
  }
  if (!file.value) {
    ElMessage.warning(t('commerce.inventory.cleanerNothingToClean'));
    return null;
  }
  if (filePreviewLines.value.length > 0) {
    return filePreviewLines.value.join('\n');
  }
  try {
    const bytes = await file.value.arrayBuffer();
    const lines = parseCardFile(file.value.name || 'cards.csv', bytes);
    return lines.join('\n');
  } catch (error) {
    message.value =
      error instanceof Error ? error.message : t('commerce.inventory.fileReadError');
    return null;
  }
};

const commitCleanedText = (cleaned: string) => {
  importMode.value = 'manual';
  manualText.value = cleaned;
  invalidate();
  ElMessage.success(t('commerce.inventory.cleanerAppliedToast'));
};

const applyReplaceDelimiter = async () => {
  const source = await getCleanableText();
  if (source === null) return;
  commitCleanedText(
    cleanReplaceDelimiter(source, cleanerSourceDelimiter.value, targetCleanerDelimiter.value)
  );
};

const applyStripPrefixes = async () => {
  const source = await getCleanableText();
  if (source === null) return;
  const fieldLabels = (activeCardFormat.value.fields ?? []).map(item => item.label);
  commitCleanedText(
    cleanStripLinePrefixes(source, targetCleanerDelimiter.value, fieldLabels)
  );
};

const applyMergeBlocks = async () => {
  const source = await getCleanableText();
  if (source === null) return;
  commitCleanedText(cleanMergeBlankBlocks(source, targetCleanerDelimiter.value));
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
  const sourceName = draft.value.source_name.trim();
  previewTask = task;
  previewing.value = true;
  try {
    if (!(await form.value.validate().catch(() => false)) || task.signal.aborted) return;
    let contents: string[];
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
        contents = parseCardFile(selected.name || 'cards.csv', bytes);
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
    }
    if (task.signal.aborted) return;
    const input: PreviewInput = {
      sku_id: draft.value.sku_id,
      contents,
      source_name: sourceName || defaultSourceName(),
      skip_duplicates: skipDuplicates.value,
      strict_format: strictFormat.value,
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
    const acceptedCount = result.accepted_count ?? (result.valid ? result.count : 0);
    if (result.valid && acceptedCount > 0) prepared = input;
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
    filePreviewLines.value = [];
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
  draft.value = { sku_id: '', source_name: defaultSourceName() };
  invalidate();
  clearImport();
});

onUnmounted(() => {
  unsubscribe();
  invalidate();
  manualText.value = '';
  file.value = undefined;
  filePreviewLines.value = [];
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

.sku-format-banner {
  display: grid;
  gap: var(--saber-space-1);
  padding: var(--saber-space-2) var(--saber-space-3);
  border: 1px solid var(--saber-border);
  border-radius: var(--saber-radius-control);
  background: var(--saber-surface-muted);
}

.sku-format-banner__row {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--saber-space-2);
  min-width: 0;
}

.sku-format-banner__label {
  color: var(--saber-text-secondary);
  font-size: var(--saber-font-size-xs);
  flex-shrink: 0;
}

.sku-format-banner__value,
.sku-format-banner__url {
  color: var(--saber-text-primary);
  font-size: var(--saber-font-size-xs);
  overflow-wrap: anywhere;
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

.cleaner-panel {
  display: grid;
  gap: var(--saber-space-3);
  padding: var(--saber-space-3);
  border: 1px solid var(--saber-border);
  border-radius: var(--saber-radius-surface);
  background: var(--saber-surface-muted);
}

.cleaner-panel__head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--saber-space-2);
}

.cleaner-panel__title {
  color: var(--saber-text-primary);
  font-size: var(--saber-font-size-sm);
  font-weight: 600;
}

.cleaner-panel__body {
  display: grid;
  gap: var(--saber-space-2);
}

.cleaner-panel__row {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: var(--saber-space-2);
}

.cleaner-panel__control {
  display: inline-flex;
  align-items: center;
  gap: var(--saber-space-2);
}

.cleaner-panel__label {
  color: var(--saber-text-secondary);
  font-size: var(--saber-font-size-xs);
  white-space: nowrap;
}

.cleaner-select {
  width: 156px;
}

.cleaner-panel__actions {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--saber-space-2);
}

.mapping-preview {
  display: grid;
  gap: var(--saber-space-2);
  padding-top: var(--saber-space-2);
  border-top: 1px solid var(--saber-border);
}

.mapping-preview__head {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: var(--saber-space-2);
}

.mapping-preview__title {
  color: var(--saber-text-secondary);
  font-size: var(--saber-font-size-xs);
  font-weight: 600;
}

.mapping-preview__grid {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(150px, 1fr));
  gap: var(--saber-space-2);
}

.mapping-preview__item {
  display: grid;
  gap: var(--saber-space-1);
  padding: var(--saber-space-2);
  border: 1px solid var(--saber-border);
  border-radius: var(--saber-radius-control);
  background: var(--saber-surface);
}

.mapping-preview__item.is-missing {
  border-color: var(--el-color-danger-light-5);
  background: var(--saber-status-danger-soft);
}

.mapping-preview__item-head {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--saber-space-1);
}

.mapping-preview__item-label {
  color: var(--saber-text-secondary);
  font-size: var(--saber-font-size-xs);
  font-weight: 500;
}

.mapping-preview__item-val {
  color: var(--saber-text-primary);
  font-size: var(--saber-font-size-xs);
  overflow-wrap: anywhere;
}

.mapping-preview__empty-val {
  color: var(--el-color-danger);
}

.mapping-preview__extra {
  color: var(--saber-status-warning-text);
  font-size: var(--saber-font-size-xs);
}

.import-options-card {
  display: grid;
  gap: var(--saber-space-3);
  padding: var(--saber-space-3);
  border: 1px solid var(--saber-border);
  border-radius: var(--saber-radius-surface);
  background: var(--saber-surface);
}

.import-option-row {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: var(--saber-space-3);
}

.import-option-row--stacked {
  padding-top: var(--saber-space-2);
  border-top: 1px solid var(--saber-border);
}

.import-option-row__main {
  display: grid;
  gap: var(--saber-space-1);
  flex: 1 1 auto;
  min-width: 0;
}

.import-option-row__title {
  color: var(--saber-text-primary);
  font-size: var(--saber-font-size-sm);
  font-weight: 500;
}

.import-option-row__hint {
  color: var(--saber-text-secondary);
  font-size: var(--saber-font-size-xs);
  line-height: 1.4;
}

.import-preview-card {
  display: grid;
  gap: var(--saber-space-3);
  padding: var(--saber-space-4);
  border: 1px solid var(--saber-border);
  border-radius: var(--saber-radius-surface);
  background: var(--saber-surface-muted);
}

.import-preview-card__stats {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--saber-space-2);
}
</style>
