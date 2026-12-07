<template>
  <div
    class="product-workspace"
    :class="{
      'product-workspace--tree-expanded': !treeCollapsed,
    }"
  >
    <category-tree-panel
      :categories="categories"
      :selected-id="filters.category_id"
      :include-descendants="Boolean(filters.include_descendants)"
      :collapsed="treeCollapsed"
      :can-edit="canEdit"
      :busy="busy || batchBusy"
      @select="selectCategory"
      @update:include-descendants="toggleIncludeDescendants"
      @update:collapsed="val => (treeCollapsed = val)"
      @add-root="openCategoryForm()"
      @add-child="parentId => openCategoryForm(undefined, parentId)"
      @edit="row => openCategoryForm(row)"
    />

    <div class="product-workspace__main">
      <list-panel title="" :failed="failed" :loading="loading" @retry="refresh">
        <div class="product-workspace__toolbar-head">
          <status-tabs
            :model-value="statusTab"
            :items="productStatusTabItems"
            :disabled="batchBusy"
            @update:model-value="value => selectStatusTab(value as ProductStatusTabKey)"
          />

          <el-segmented
            v-model="viewMode"
            :options="viewModeOptions"
            size="small"
            class="product-view-switch"
          >
            <template #default="{ item }">
              <span class="product-view-switch__item">
                <el-icon><component :is="item.icon" /></el-icon>
                <span>{{ item.label }}</span>
              </span>
            </template>
          </el-segmented>
        </div>

        <product-filter-toolbar
          :selected-count="selectedRows.length"
          :busy="busy"
          :batch-busy="batchBusy"
          :can-publish="canPublish"
          :can-edit="canEdit"
          :can-delete="canDelete"
          :keyword="filters.keyword"
          :category-id="filters.category_id || ''"
          :category-select-options="categorySelectOptions"
          :delivery-type="filters.delivery_type || ''"
          :sort-by="filters.sort_by || ''"
          :active-category-path="activeCategoryPath"
          :include-descendants="Boolean(filters.include_descendants)"
          :has-active-filters="hasActiveFilters"
          :batch-failure-summary="batchFailureSummary"
          :restock-uncertain="restockUncertain"
          @batch-status="executeBatchStatus"
          @open-batch-move="openBatchMoveDialog"
          @batch-delete="executeBatchDelete"
          @clear-selection="clearTableSelection"
          @update:keyword="val => (filters.keyword = val)"
          @keyword-input="handleKeywordInput"
          @keyword-immediate="handleKeywordImmediate"
          @keyword-clear="handleKeywordClear"
          @select-category="selectCategory"
          @select-delivery-type="selectDeliveryType"
          @update:sort-by="val => (filters.sort_by = val)"
          @sort-change="runSearch"
          @reset-filters="resetFilters"
          @clear-batch-failure="clearBatchFailureSummary"
          @resume-restock="resumeRestock"
        />

        <el-table
          v-show="viewMode === 'table'"
          ref="tableRef"
          v-loading="loading"
          :data="data"
          row-key="id"
          :expand-row-keys="expandedRowKeys"
          @expand-change="handleExpandChange"
          @selection-change="handleSelectionChange"
        >
          <el-table-column type="selection" width="46" :selectable="() => !batchBusy" />
          <el-table-column type="expand" width="46">
            <template #default="{ row }">
              <product-sku-expand
                :product="row as Product"
                :skus="expandedStates[row.id]?.detail?.skus ?? []"
                :loading="Boolean(expandedStates[row.id]?.loading)"
                :failed="Boolean(expandedStates[row.id]?.failed)"
                :can-edit="canEdit"
                :can-bind="canBind"
                :can-import="canImport"
                :can-view-inventory="canViewInventory"
                :busy="busy || batchBusy || Boolean(restockPreparingId)"
                :saving-price-sku-ids="skuPriceSaving"
                :conflict-price-sku-ids="skuPriceConflict"
                :price-save-seq-by-sku="skuPriceSaveSeq"
                :price-reload-seq-by-sku="skuPriceReloadSeq"
                :toggling-status-ids="skuStatusToggling"
                @retry="loadExpandedDetail(row.id, true)"
                @add-sku="product => openOneStopEdit(product.id, 'skus', 'add-sku')"
                @open-workbench="id => openOneStopEdit(id, 'skus')"
                @edit-sku="(product, sku) => openOneStopEdit(product.id, 'skus', undefined, sku.id)"
                @bind-file="
                  (product, sku) => openOneStopEdit(product.id, 'skus', undefined, sku.id)
                "
                @restock="(product, sku) => handleQuickRestock(product, sku)"
                @view-inventory="(_product, sku) => openInventoryForSku(sku.id)"
                @save-price="(product, sku, val) => handleSaveExpandSkuPrice(product, sku, val)"
                @reload-sku="(product, sku) => handleReloadExpandSku(product, sku)"
                @toggle-status="
                  (product, sku, enabled) => handleToggleSkuStatus(product, sku, enabled)
                "
              />
            </template>
          </el-table-column>

          <el-table-column :label="t('commerce.product.colProductInfo')" min-width="260">
            <template #default="{ row }">
              <div class="product-cell-row">
                <product-cover-thumb
                  :cover-url="row.cover_url"
                  :delivery-type="row.delivery_type"
                  :alt="row.name"
                  size="md"
                  decorative
                />
                <div class="product-cell">
                  <button
                    v-if="canEdit"
                    type="button"
                    class="product-cell__name-btn"
                    :disabled="busy || batchBusy"
                    @click="openProduct(row as Product)"
                  >
                    {{ row.name }}
                  </button>
                  <span v-else class="product-cell__name">{{ row.name }}</span>
                  <div class="product-cell__meta">
                    <copy-chip :value="row.code" size="small" />
                    <el-tag
                      v-if="row.highlights?.length"
                      size="small"
                      effect="plain"
                      type="info"
                      class="product-cell__highlight"
                    >
                      {{ row.highlights[0] }}
                    </el-tag>
                  </div>
                </div>
              </div>
            </template>
          </el-table-column>

          <el-table-column
            :label="t('commerce.product.categoryLabel')"
            min-width="150"
            show-overflow-tooltip
          >
            <template #default="{ row }">
              {{ categoryPaths.get(row.category_id) || row.category_id }}
            </template>
          </el-table-column>

          <el-table-column :label="t('commerce.product.colDeliveryHealth')" min-width="225">
            <template #default="{ row }">
              <product-health-cell :product="row as Product" />
            </template>
          </el-table-column>

          <el-table-column :label="t('commerce.product.colSkuPrice')" min-width="175">
            <template #default="{ row }">
              <div v-if="(row.sku_count ?? 0) === 1" class="sku-summary-cell saber-mono">
                <product-inline-price
                  size="small"
                  :points-price="singleSkuPriceValue(row as Product)"
                  :editable="canEdit && !busy && !batchBusy"
                  :disabled="busy || batchBusy"
                  :saving="Boolean(inlinePriceSaving[mainPriceKey(row.id)])"
                  :conflict="Boolean(inlinePriceConflict[mainPriceKey(row.id)])"
                  :save-seq="inlinePriceSaveSeq[mainPriceKey(row.id)] ?? 0"
                  :reload-seq="inlinePriceReloadSeq[mainPriceKey(row.id)] ?? 0"
                  @save="val => handleSaveMainRowPrice(row as Product, val)"
                  @reload-latest="handleReloadMainRowPrice(row as Product)"
                />
                <span class="sku-summary-cell__count">{{
                  t('commerce.product.singleSkuTag')
                }}</span>
              </div>
              <div v-else-if="(row.sku_count ?? 0) > 1" class="sku-summary-cell saber-mono">
                <div class="sku-summary-cell__price-line">
                  <strong class="sku-summary-cell__price-value">
                    {{ formatMainPriceRange(row as Product) }}
                  </strong>
                </div>
                <span class="sku-summary-cell__count">
                  {{ t('commerce.product.multiSkuTotalTag', { count: row.sku_count ?? 0 }) }}
                </span>
              </div>
              <div v-else class="sku-summary-cell saber-mono">
                <span class="sku-summary-cell__price-value">—</span>
                <span class="sku-summary-cell__empty">
                  {{ t('commerce.product.skuSummaryEmpty') }}
                </span>
              </div>
            </template>
          </el-table-column>

          <el-table-column :label="t('commerce.product.colPublishStatus')" min-width="135">
            <template #default="{ row }">
              <div v-if="canPublish" class="product-publish-cell">
                <el-tooltip
                  :content="
                    row.status === 2
                      ? t('commerce.product.quickUnpublishTooltip')
                      : t('commerce.product.quickPublishTooltip')
                  "
                  placement="top"
                >
                  <el-switch
                    size="small"
                    :model-value="row.status === 2"
                    :loading="Boolean(publishingIds[row.id])"
                    :disabled="busy || batchBusy || Boolean(publishingIds[row.id])"
                    :aria-label="row.name"
                    @change="val => handleQuickPublishSwitch(row as Product, Boolean(val))"
                  />
                </el-tooltip>
                <span class="product-publish-cell__label">
                  {{ productStates[row.status] || String(row.status) }}
                </span>
              </div>
              <status-tag
                v-else
                :type="productStateTones[row.status] ?? 'info'"
                :label="productStates[row.status] || String(row.status)"
              />
            </template>
          </el-table-column>

          <el-table-column :label="t('common.actions')" width="200" fixed="right" align="center">
            <template #default="{ row }">
              <row-actions
                :show-edit="canEdit"
                :show-delete="false"
                :disabled="busy || batchBusy || Boolean(restockPreparingId)"
                :max-inline="2"
                :actions="productRowActions(row as Product)"
                @edit="openProduct(row as Product)"
                @action="key => handleProductAction(key, row as Product)"
              />
            </template>
          </el-table-column>
          <template #empty>
            <el-empty
              :description="
                hasActiveFilters
                  ? t('commerce.product.emptyFilteredTitle')
                  : t('commerce.product.emptyAllTitle')
              "
            >
              <el-button v-if="hasActiveFilters" @click="resetFilters">
                {{ t('commerce.product.clearAllFilters') }}
              </el-button>
            </el-empty>
          </template>
        </el-table>

        <product-card-grid
          v-show="viewMode === 'grid'"
          :products="data"
          :category-paths="categoryPaths"
          :skus-by-product-id="loadedSkusByProductId"
          :selected-ids="selectedIds"
          :loading="loading"
          :busy="busy || batchBusy || Boolean(restockPreparingId)"
          :can-edit="canEdit"
          :can-import="canImport"
          :can-publish="canPublish"
          :publishing-ids="publishingIds"
          :has-active-filters="hasActiveFilters"
          @toggle-select="handleCardToggleSelect"
          @toggle-publish="handleQuickPublishSwitch"
          @preview="openBuyerPreview"
          @edit="openProduct"
          @restock="handleQuickRestock"
          @clear-filters="resetFilters"
          @create="openOneStopCreate"
        />

        <template #footer>
          <list-pagination
            v-model:current-page="page.currentPage"
            v-model:page-size="page.pageSize"
            :total="page.total"
            :disabled="loading || batchBusy"
            @change="handlePageChange"
          />
        </template>
      </list-panel>
    </div>
  </div>

  <app-dialog
    v-model="moveCategoryVisible"
    size="sm"
    :title="t('commerce.product.batchMoveConfirmTitle')"
    :dirty="Boolean(moveTargetCategoryId) && !batchBusy"
    :submitting="batchBusy"
    @close="moveTargetCategoryId = ''"
  >
    <el-form label-position="top" :disabled="batchBusy">
      <el-form-item :label="t('commerce.product.batchSelectTargetCategory')">
        <el-tree-select
          v-model="moveTargetCategoryId"
          class="batch-move-select"
          :data="categorySelectOptions"
          :placeholder="t('commerce.product.batchSelectTargetCategory')"
          check-strictly
          filterable
          default-expand-all
          :render-after-expand="false"
        />
      </el-form-item>
    </el-form>
    <template #footer="{ close }">
      <el-button :disabled="batchBusy" @click="close">{{ t('common.cancel') }}</el-button>
      <el-button
        type="primary"
        :disabled="!moveTargetCategoryId || batchBusy"
        :loading="batchBusy"
        @click="executeBatchMoveCategory"
      >
        {{ t('common.confirm') }}
      </el-button>
    </template>
  </app-dialog>

  <category-form-dialog
    ref="categoryDialogRef"
    :categories="categories"
    :can-edit="canEdit"
    @saved="handleCategorySaved"
  />

  <product-preview-dialog
    v-model:visible="previewVisible"
    v-model:sku-id="previewSkuId"
    :loading="previewLoading"
    :failed="previewFailed"
    :detail="previewDetail"
    :active-sku="previewActiveSku"
    :category-paths="categoryPaths"
    :default-notice="previewDefaultNotice"
    :stock-display-mode="previewStockDisplayMode"
    :low-stock-threshold="previewLowStockThreshold"
    @retry="reloadBuyerPreview"
    @close="resetBuyerPreview"
  />

  <card-import-dialog
    ref="cardImportDialogRef"
    @update:uncertain="val => (restockUncertain = val)"
    @imported="handleCardImported"
  />

  <batch-result-dialog
    v-model="batchResultDialogVisible"
    :title="batchFailureSummary?.title"
    :items="batchResultItems"
    :total="batchResultTotal"
    :success-count="batchResultSuccessCount"
  />
</template>

<script setup lang="ts">
import {
  computed,
  nextTick,
  onBeforeUnmount,
  onDeactivated,
  onMounted,
  reactive,
  ref,
  watch,
} from 'vue';
import { useI18n } from 'vue-i18n';
import { useRoute, useRouter, type LocationQueryRaw } from 'vue-router';
import type { NotificationHandle, TableInstance, TagProps } from 'element-plus';
import { Grid, Menu } from '@element-plus/icons-vue';
import { BladeBusinessError } from '@/axios';
import { useUserStore } from '@/store/user';
import {
  confirmAction,
  notifyAction,
  showErrorMessage,
  showSuccessMessage,
  showWarningMessage,
} from '@/utils/feedback';
import { hasActionPermission } from '@/utils/permission';
import { getAuthSession, isSessionCurrent } from '@/utils/session';
import {
  batchMoveProductCategory,
  batchRemoveProducts,
  batchSetProductStatus,
  duplicateProduct,
  getCategories,
  getProduct,
  getProducts,
  removeProduct,
  saveSku,
  setProductStatus,
  type BatchProductMutationResult,
  type Category,
  type Product,
  type ProductPageResult,
  type ProductQuery,
  type ProductStatusCounts,
  type Sku,
  type SkuInput,
} from '@/api/commerce/catalog';
import type { BatchSummary } from '@/api/commerce/inventory';
import { getBuyerShopPolicy, type StockDisplayMode } from '@/api/commerce/selfService';
import { getShopPolicy } from '@/api/commerce/settings';
import AppDialog from '@/components/app-dialog/main.vue';
import BatchResultDialog, { type BatchResultItem } from '@/components/batch-result-dialog/main.vue';
import CopyChip from '@/components/copy-chip/main.vue';
import ListPanel from '@/components/list-panel/main.vue';
import ListPagination from '@/components/list-pagination/main.vue';
import RowActions from '@/components/row-actions/main.vue';
import StatusTag from '@/components/status-tag/main.vue';
import { usePagedList } from '@/composables/usePagedList';
import { positiveInt64 } from '../adminInput';
import { useCommerceAction, useConfirmedAction, versionConflict } from '../adminSupport';
import { toProductStatusTabs, type ProductStatusTabKey } from '../catalogPresentation';
import { buildCategoryTree, toCategorySelectOptions } from '../categoryTree';
import {
  DEFAULT_LOW_STOCK_THRESHOLD,
  DEFAULT_STOCK_DISPLAY_MODE,
  formatBalanceMoney,
  normalizeLowStockThreshold,
  normalizeStockDisplayMode,
} from '../selfServicePresentation';
import CardImportDialog from './card-import-dialog.vue';
import CategoryFormDialog from './category-form-dialog.vue';
import CategoryTreePanel from './category-tree-panel.vue';
import StatusTabs from '@/components/status-tabs/main.vue';
import ProductCardGrid from './product-card-grid.vue';
import ProductCoverThumb from './product-cover-thumb.vue';
import ProductFilterToolbar, {
  type ProductBatchFailureSummary as BatchFailureSummary,
} from './product-filter-toolbar.vue';
import ProductHealthCell from './product-health-cell.vue';
import ProductInlinePrice from './product-inline-price.vue';
import ProductPreviewDialog from './product-preview-dialog.vue';
import ProductSkuExpand from './product-sku-expand.vue';

interface ExpandedProductState {
  loading: boolean;
  failed: boolean;
  detail: { product: Product; skus: Sku[] } | null;
}

const props = withDefaults(
  defineProps<{
    selectedCategoryId?: string;
    catalogVersion?: number;
  }>(),
  {
    selectedCategoryId: '',
    catalogVersion: 0,
  }
);

const emit = defineEmits<{
  'update:selectedCategoryId': [id: string];
  categoriesChanged: [];
  'update:header-state': [state: { loading: boolean; busy: boolean }];
  'update:statusCounts': [counts: ProductStatusCounts | undefined];
  'update:categories': [categories: Category[]];
}>();

const { t } = useI18n();
const route = useRoute();
const router = useRouter();
const canView = useCommerceAction('catalog:view');
const canEdit = useCommerceAction('catalog:edit');
const canDelete = useCommerceAction('catalog:delete');
const canPublish = useCommerceAction('catalog:publish');
const canImport = useCommerceAction('inventory:import');
const canViewInventory = useCommerceAction('inventory:view');
const user = useUserStore();
const canBind = useCommerceAction('catalog:file');
const canViewSettings = computed(() => user.permission?.['commerce:settings:view'] === true);
const canViewShop = computed(() =>
  hasActionPermission(user.permission ?? {}, 'commerce:shop:view', Boolean(user.isAdmin))
);
const { busy, run } = useConfirmedAction();

const treeCollapsed = ref(false);
const categories = ref<Category[]>([]);
watch(categories, value => emit('update:categories', value), { immediate: true });
const categoryTree = computed(() => buildCategoryTree(categories.value));
const categoryPaths = computed(() => categoryTree.value.pathMap);
const categorySelectOptions = computed(() => toCategorySelectOptions(categoryTree.value.roots));
const categoryDialogRef = ref<InstanceType<typeof CategoryFormDialog>>();

const statusTab = ref<ProductStatusTabKey>('all');
const productStatusTabItems = computed(() => toProductStatusTabs(statusCounts.value));
const viewMode = ref<'table' | 'grid'>('table');
const tableRef = ref<TableInstance>();
const selectedRows = ref<Product[]>([]);
const selectedIds = computed(() => new Set(selectedRows.value.map(row => row.id)));
const batchBusy = ref(false);
const batchFailureSummary = ref<BatchFailureSummary | null>(null);
const batchResultDialogVisible = ref(false);
const batchResultItems = ref<BatchResultItem[]>([]);
const batchResultTotal = ref(0);
const batchResultSuccessCount = ref(0);
let batchFailureNotification: NotificationHandle | undefined;
const moveCategoryVisible = ref(false);
const moveTargetCategoryId = ref('');

const viewModeOptions = computed(() => [
  { value: 'table' as const, label: t('commerce.product.viewTable'), icon: Menu },
  { value: 'grid' as const, label: t('commerce.product.viewGrid'), icon: Grid },
]);

const productStates = computed<Record<number, string>>(() => ({
  1: t('commerce.product.stateDraft'),
  2: t('commerce.product.statePublished'),
  3: t('commerce.product.stateUnpublished'),
}));
const productStateTones: Record<number, TagProps['type']> = {
  1: 'info',
  2: 'success',
  3: 'warning',
};

const initialQuery = (): ProductQuery => ({
  category_id: props.selectedCategoryId || '',
  keyword: '',
  status: 0,
  include_descendants: true,
  delivery_type: '',
  alert_only: false,
  sort_by: '',
});
let productScopeVersion = 0;
let categoryRequestSeq = 0;

const emptyProductPage = (current = 1, size = 10): ProductPageResult => ({
  records: [],
  total: 0,
  size,
  current,
  pages: 0,
  status_counts: undefined,
});

const statusCounts = ref<ProductStatusCounts>();
const filters = ref<ProductQuery>(initialQuery());
const { data, page, loading, failed, load, search, reset, refresh } = usePagedList<
  Product,
  ProductQuery,
  { scope: number; result: ProductPageResult }
>({
  createInitialQuery: initialQuery,
  fetcher: async (current, size, params) => {
    const scope = productScopeVersion;
    if (!canView.value) {
      return { scope, result: emptyProductPage(current, size) };
    }
    const result = await getProducts(current, size, params);
    return { scope, result };
  },
  resolveResponse: ({ scope, result }) => {
    if (scope !== productScopeVersion || !canView.value) {
      statusCounts.value = undefined;
      return emptyProductPage();
    }
    statusCounts.value = result.status_counts;
    return result;
  },
});
watch(statusCounts, value => emit('update:statusCounts', value), { immediate: true });

const activeCategoryPath = computed(() =>
  filters.value.category_id
    ? categoryPaths.value.get(filters.value.category_id) || filters.value.category_id
    : ''
);

const hasActiveFilters = computed(
  () =>
    Boolean(filters.value.category_id) ||
    Boolean(filters.value.keyword.trim()) ||
    Boolean(filters.value.delivery_type) ||
    Boolean(filters.value.sort_by) ||
    statusTab.value !== 'all'
);

const loadCategories = async () => {
  const seq = ++categoryRequestSeq;
  const scope = productScopeVersion;
  if (!canView.value || typeof getCategories !== 'function') return;
  try {
    const result = await getCategories();
    if (seq !== categoryRequestSeq || scope !== productScopeVersion || !canView.value) return;
    categories.value = result.records;
  } catch {}
};

const clearTableSelection = () => {
  selectedRows.value = [];
  tableRef.value?.clearSelection?.();
};

const clearBatchFailureSummary = () => {
  batchFailureSummary.value = null;
  batchResultDialogVisible.value = false;
  batchResultItems.value = [];
  batchResultTotal.value = 0;
  batchResultSuccessCount.value = 0;
  batchFailureNotification?.close();
  batchFailureNotification = undefined;
};

const handleSelectionChange = (rows: Product[]) => {
  selectedRows.value = rows;
};

const handleCardToggleSelect = (row: Product) => {
  const nextSelected = !selectedIds.value.has(row.id);
  if (tableRef.value?.toggleRowSelection) {
    tableRef.value.toggleRowSelection(row, nextSelected);
    return;
  }
  selectedRows.value = nextSelected
    ? [...selectedRows.value, row]
    : selectedRows.value.filter(item => item.id !== row.id);
};

let keywordTimer: ReturnType<typeof setTimeout> | undefined;
let ignoreNextEmptyInput = false;
const clearKeywordTimer = () => {
  if (keywordTimer !== undefined && typeof clearTimeout === 'function') {
    clearTimeout(keywordTimer);
    keywordTimer = undefined;
  }
};

const handleKeywordInput = (value?: string) => {
  if (ignoreNextEmptyInput && value === '') {
    ignoreNextEmptyInput = false;
    return;
  }
  ignoreNextEmptyInput = false;
  clearKeywordTimer();
  if (typeof setTimeout === 'function') {
    keywordTimer = setTimeout(() => {
      keywordTimer = undefined;
      void runSearch();
    }, 300);
  }
};

const handleKeywordImmediate = () => {
  clearKeywordTimer();
  void runSearch();
};

const handleKeywordClear = () => {
  ignoreNextEmptyInput = true;
  handleKeywordImmediate();
  if (typeof queueMicrotask === 'function') {
    queueMicrotask(() => {
      ignoreNextEmptyInput = false;
    });
  } else {
    ignoreNextEmptyInput = false;
  }
};

const selectDeliveryType = (deliveryType: '' | 'CARD' | 'SERVICE' | 'FILE') => {
  if (batchBusy.value) return;
  if ((filters.value.delivery_type || '') === deliveryType) return;
  filters.value.delivery_type = deliveryType;
  void runSearch();
};

const selectStatusTab = (tab: ProductStatusTabKey) => {
  if (batchBusy.value) return;
  statusTab.value = tab;
  if (tab === 'alert') {
    filters.value.status = 0;
    filters.value.alert_only = true;
  } else if (tab === 'all') {
    filters.value.status = 0;
    filters.value.alert_only = false;
  } else {
    filters.value.status = Number(tab);
    filters.value.alert_only = false;
  }
  clearKeywordTimer();
  clearBatchFailureSummary();
  return runSearch();
};

const handlePageChange = () => {
  if (batchBusy.value) return;
  clearTableSelection();
  return refresh();
};

const cardImportDialogRef = ref<InstanceType<typeof CardImportDialog>>();
const restockPreparingId = ref('');
const restockUncertain = ref(false);
let restockUncertainNotification: NotificationHandle | undefined;
let restockRequestSeq = 0;

const resumeRestock = () => {
  if (!canImport.value || !restockUncertain.value) return;
  cardImportDialogRef.value?.resumePending();
};

watch(restockUncertain, uncertain => {
  if (uncertain) {
    restockUncertainNotification = notifyAction({
      key: 'commerce-product-restock-uncertain',
      type: 'warning',
      duration: 0,
      title: t('commerce.inventory.importUncertain'),
      message: t('commerce.inventory.importUncertain'),
      actions: [
        {
          label: t('commerce.inventory.resumeImport'),
          onClick: () => resumeRestock(),
        },
      ],
    });
    return;
  }
  restockUncertainNotification?.close();
  restockUncertainNotification = undefined;
});

const handleQuickRestock = async (row: Product, sku?: Sku) => {
  if (
    !canImport.value ||
    busy.value ||
    batchBusy.value ||
    restockPreparingId.value ||
    row.delivery_type !== 'CARD'
  ) {
    return;
  }
  if (restockUncertain.value) {
    cardImportDialogRef.value?.resumePending();
    return;
  }
  const cached = expandedStates[row.id];
  if (cached && !cached.loading && !cached.failed && cached.detail) {
    if (cached.detail.skus.length === 0) {
      showWarningMessage(t('commerce.inventory.quickRestockNoCardSku'));
      return;
    }
    const targetSkuId = sku?.id || pickAlertSkuForProduct(cached.detail.skus);
    cardImportDialogRef.value?.openForProduct(
      cached.detail.product || row,
      cached.detail.skus,
      targetSkuId
    );
    return;
  }
  const generation = getAuthSession()?.generation;
  if (!generation) return;
  const seq = ++restockRequestSeq;
  const scope = productScopeVersion;
  restockPreparingId.value = row.id;
  try {
    const fetched = await getProduct(row.id);
    if (
      seq !== restockRequestSeq ||
      scope !== productScopeVersion ||
      !isSessionCurrent(generation) ||
      !canImport.value
    ) {
      return;
    }
    expandedStates[row.id] = { loading: false, failed: false, detail: fetched };
    if (fetched.skus.length === 0) {
      showWarningMessage(t('commerce.inventory.quickRestockNoCardSku'));
      return;
    }
    const targetSkuId = sku?.id || pickAlertSkuForProduct(fetched.skus);
    cardImportDialogRef.value?.openForProduct(fetched.product || row, fetched.skus, targetSkuId);
  } catch {
  } finally {
    if (seq === restockRequestSeq && restockPreparingId.value === row.id) {
      restockPreparingId.value = '';
    }
  }
};

const refreshCatalogKeepingValidPage = async () => {
  await refresh();
  if (page.value.currentPage > 1 && data.value.length === 0 && page.value.total > 0) {
    page.value.currentPage -= 1;
    await refresh();
  }
};

const handleCardImported = async (payload: {
  productId?: string;
  skuId: string;
  batch: BatchSummary;
}) => {
  const targetId = payload.productId || '';
  if (targetId) {
    await syncAfterSkuMutation(targetId);
  } else {
    await refreshCatalogKeepingValidPage();
  }
};

const expandedRowKeys = ref<string[]>([]);
const expandedStates = reactive<Record<string, ExpandedProductState>>({});

const loadedSkusByProductId = computed<Record<string, Sku[]>>(() => {
  const map: Record<string, Sku[]> = {};
  for (const [id, state] of Object.entries(expandedStates)) {
    if (state?.detail?.skus) {
      map[id] = state.detail.skus;
    }
  }
  return map;
});

watch(
  () => [viewMode.value, data.value] as const,
  ([mode, rows]) => {
    if (mode !== 'grid' || !canView.value) return;
    for (const row of rows) {
      if ((row.sku_count ?? 0) > 1 && !expandedStates[row.id]) {
        void loadExpandedDetail(row.id);
      }
    }
  }
);

const loadExpandedDetail = async (id: string, force = false) => {
  const existing = expandedStates[id];
  if (!force && existing && (existing.loading || existing.detail)) return;
  const scope = productScopeVersion;
  expandedStates[id] = { loading: true, failed: false, detail: existing?.detail ?? null };
  try {
    const result = await getProduct(id);
    if (scope !== productScopeVersion || !canView.value) return;
    expandedStates[id] = { loading: false, failed: false, detail: result };
  } catch {
    if (scope !== productScopeVersion || !canView.value) return;
    expandedStates[id] = { loading: false, failed: true, detail: null };
  }
};

const handleExpandChange = (row: Product, expandedOrRows: Product[] | boolean) => {
  if (Array.isArray(expandedOrRows)) {
    expandedRowKeys.value = expandedOrRows.map(item => item.id);
  } else if (expandedOrRows) {
    if (!expandedRowKeys.value.includes(row.id)) {
      expandedRowKeys.value = [...expandedRowKeys.value, row.id];
    }
  } else {
    expandedRowKeys.value = expandedRowKeys.value.filter(id => id !== row.id);
  }
  if (expandedRowKeys.value.includes(row.id)) {
    void loadExpandedDetail(row.id);
  }
};

const toggleExpandRow = (row: Product) => {
  if (expandedRowKeys.value.includes(row.id)) {
    expandedRowKeys.value = expandedRowKeys.value.filter(id => id !== row.id);
    return;
  }
  expandedRowKeys.value = [...expandedRowKeys.value, row.id];
  void loadExpandedDetail(row.id);
};

const refreshExpandedIfOpen = async (id: string) => {
  if (!id) return;
  if (expandedRowKeys.value.includes(id) || expandedStates[id]?.detail) {
    await loadExpandedDetail(id, true);
  }
};

const runSearch = () => {
  if (batchBusy.value) return;
  clearTableSelection();
  emit('update:selectedCategoryId', filters.value.category_id || '');
  return search({
    ...filters.value,
    keyword: filters.value.keyword.trim(),
    category_id: filters.value.category_id || '',
  });
};

const reload = () => {
  if (batchBusy.value) return;
  clearTableSelection();
  const openIds = new Set(expandedRowKeys.value);
  for (const key of Object.keys(expandedStates)) {
    if (!openIds.has(key)) {
      delete expandedStates[key];
    }
  }
  return Promise.all([
    refresh(),
    loadCategories(),
    ...[...openIds].map(id => loadExpandedDetail(id, true)),
  ]);
};

const resetFilters = () => {
  if (batchBusy.value) return;
  clearKeywordTimer();
  statusTab.value = 'all';
  filters.value = {
    category_id: '',
    keyword: '',
    status: 0,
    include_descendants: true,
    delivery_type: '',
    alert_only: false,
    sort_by: '',
  };
  clearTableSelection();
  clearBatchFailureSummary();
  emit('update:selectedCategoryId', '');
  return reset();
};

const selectCategory = (id: string) => {
  if (batchBusy.value) return;
  filters.value.category_id = id;
  return runSearch();
};

const toggleIncludeDescendants = (value: boolean) => {
  if (batchBusy.value) return;
  filters.value.include_descendants = value;
  if (filters.value.category_id) {
    return runSearch();
  }
};

const runBatchMutation = async (
  confirmText: string,
  action: (
    items: Array<{ id: string; lock_version: string }>
  ) => Promise<BatchProductMutationResult>,
  options?: {
    onCompleted?: () => void;
    removeExpandedOnSuccess?: boolean;
    danger?: boolean;
  }
) => {
  if (batchBusy.value || busy.value || selectedRows.value.length === 0) return;
  if (selectedRows.value.length > 50) {
    showWarningMessage(t('commerce.product.batchLimitWarning'));
    return;
  }
  const generation = getAuthSession()?.generation;
  if (!generation) return;

  const confirmed = await confirmAction({
    title: t('commerce.common.confirmAction'),
    message: confirmText,
    type: 'warning',
    danger: options?.danger,
  });
  if (!confirmed || !isSessionCurrent(generation)) return;

  const snapshotRows = [...selectedRows.value];
  const nameById = new Map(snapshotRows.map(row => [row.id, row.name]));
  const items = snapshotRows.map(row => ({ id: row.id, lock_version: row.lock_version }));

  clearKeywordTimer();
  batchBusy.value = true;
  try {
    const result = await action(items);
    if (!isSessionCurrent(generation)) return;
    options?.onCompleted?.();

    if (result.succeeded_count > 0) {
      if (options?.removeExpandedOnSuccess) {
        const deletedIds = new Set(result.succeeded_ids);
        expandedRowKeys.value = expandedRowKeys.value.filter(id => !deletedIds.has(id));
        for (const id of result.succeeded_ids) {
          delete expandedStates[id];
        }
      } else {
        for (const id of result.succeeded_ids) {
          if (expandedRowKeys.value.includes(id) || expandedStates[id]?.detail) {
            void refreshExpandedIfOpen(id);
          }
        }
      }
    }

    if (result.failed_count === 0) {
      clearBatchFailureSummary();
      clearTableSelection();
      showSuccessMessage(
        t('commerce.product.batchResultAllSuccess', { count: result.succeeded_count })
      );
      await Promise.all([refreshCatalogKeepingValidPage(), loadCategories()]);
      return;
    }

    const title =
      result.succeeded_count > 0
        ? t('commerce.product.batchResultPartial', {
            succeeded: result.succeeded_count,
            failed: result.failed_count,
          })
        : t('commerce.product.batchResultAllFailed', { failed: result.failed_count });
    batchFailureSummary.value = {
      title,
      items: result.failures.map(failure => ({
        id: failure.id,
        text: t('commerce.product.batchFailureItem', {
          id: nameById.get(failure.id) || failure.id,
          reason: failure.message,
        }),
      })),
    };
    batchResultItems.value = result.failures.map(failure => ({
      id: failure.id,
      label: nameById.get(failure.id) || failure.id,
      reason: failure.message,
    }));
    batchResultTotal.value = items.length;
    batchResultSuccessCount.value = result.succeeded_count;
    batchFailureNotification = notifyAction({
      key: 'commerce-product-batch-failure',
      type: 'warning',
      duration: 0,
      title,
      message: t('commerce.product.batchFailureNotifyMessage'),
      actions: [
        {
          label: t('common.viewDetails'),
          onClick: () => {
            batchResultDialogVisible.value = true;
          },
        },
      ],
    });

    await Promise.all([refreshCatalogKeepingValidPage(), loadCategories()]);
    if (!isSessionCurrent(generation)) return;
    const failedIdSet = new Set(result.failures.map(failure => failure.id));
    await nextTick();
    tableRef.value?.clearSelection?.();
    const failedRows = data.value.filter(row => failedIdSet.has(row.id));
    for (const row of failedRows) {
      tableRef.value?.toggleRowSelection?.(row, true);
    }
    selectedRows.value = failedRows;
  } catch {
    // Keep current selection intact so the operator can retry after transient failure.
  } finally {
    batchBusy.value = false;
  }
};

const executeBatchStatus = (status: 2 | 3) => {
  if (!canPublish.value) return;
  const confirmKey =
    status === 2
      ? 'commerce.product.batchPublishConfirm'
      : 'commerce.product.batchUnpublishConfirm';
  return runBatchMutation(t(confirmKey, { count: selectedRows.value.length }), items =>
    batchSetProductStatus(status, items)
  );
};

const openBatchMoveDialog = () => {
  if (!canEdit.value || batchBusy.value || busy.value || selectedRows.value.length === 0) return;
  if (selectedRows.value.length > 50) {
    showWarningMessage(t('commerce.product.batchLimitWarning'));
    return;
  }
  moveTargetCategoryId.value = '';
  moveCategoryVisible.value = true;
};

const executeBatchMoveCategory = () => {
  if (!canEdit.value || !moveTargetCategoryId.value) return;
  const targetId = moveTargetCategoryId.value;
  const targetLabel = categoryPaths.value.get(targetId) || targetId;
  return runBatchMutation(
    t('commerce.product.batchMoveConfirm', {
      count: selectedRows.value.length,
      category: targetLabel,
    }),
    items => batchMoveProductCategory(targetId, items),
    {
      onCompleted: () => {
        moveCategoryVisible.value = false;
      },
    }
  );
};

const executeBatchDelete = () => {
  if (!canDelete.value) return;
  return runBatchMutation(
    t('commerce.product.batchDeleteConfirm', { count: selectedRows.value.length }),
    items => batchRemoveProducts(items),
    { removeExpandedOnSuccess: true, danger: true }
  );
};

const openCategoryForm = (row?: Category, parentId = '') => {
  categoryDialogRef.value?.open(row, parentId);
};

const handleCategorySaved = async () => {
  await loadCategories();
  emit('categoriesChanged');
  await refresh();
};

const MAX_INT64 = 9223372036854775807n;

const parsePositivePrice = (raw?: string): bigint | null => {
  const text = (raw ?? '').trim();
  if (!positiveInt64(text)) return null;
  try {
    const value = BigInt(text);
    return value > 0n && value <= MAX_INT64 ? value : null;
  } catch {
    return null;
  }
};

const singleSkuPriceValue = (row: Product) => {
  const minVal = parsePositivePrice(row.min_points_price);
  if (minVal !== null) return minVal.toString();
  const maxVal = parsePositivePrice(row.max_points_price);
  return maxVal !== null ? maxVal.toString() : '';
};

const hasValidPriceRange = (row: Product) =>
  parsePositivePrice(row.min_points_price) !== null ||
  parsePositivePrice(row.max_points_price) !== null;

const formatMainPriceRange = (row: Product) => {
  const minVal = parsePositivePrice(row.min_points_price);
  const maxVal = parsePositivePrice(row.max_points_price);
  if (minVal === null && maxVal === null) return '—';
  if (minVal === null || maxVal === null || minVal === maxVal) {
    return formatBalanceMoney(((minVal ?? maxVal) as bigint).toString());
  }
  const low = minVal <= maxVal ? minVal : maxVal;
  const high = minVal <= maxVal ? maxVal : minVal;
  return t('commerce.product.priceRangeOnly', {
    min: formatBalanceMoney(low.toString()),
    max: formatBalanceMoney(high.toString()),
  });
};

const publishingIds = reactive<Record<string, boolean>>({});
const inlinePriceSaving = reactive<Record<string, boolean>>({});
const inlinePriceConflict = reactive<Record<string, boolean>>({});
const inlinePriceSaveSeq = reactive<Record<string, number>>({});
const inlinePriceReloadSeq = reactive<Record<string, number>>({});
const skuPriceSaving = reactive<Record<string, boolean>>({});
const skuPriceConflict = reactive<Record<string, boolean>>({});
const skuPriceSaveSeq = reactive<Record<string, number>>({});
const skuPriceReloadSeq = reactive<Record<string, number>>({});
const skuStatusToggling = reactive<Record<string, boolean>>({});

const mainPriceKey = (productIdValue: string) => `p:${productIdValue}`;

const clearRecordMap = (target: Record<string, boolean | number>) => {
  for (const key of Object.keys(target)) {
    delete target[key];
  }
};

// 构造合法的 saveSku 写入载荷，严禁透传只读字段，并强制透传 cover_attach_id 避免行内改价/启停误清 SKU 封面
const buildSkuSavePayload = (
  product: Product,
  sku: Sku,
  overrides: Partial<Pick<SkuInput, 'points_price' | 'status'>>
): { ok: true; payload: SkuInput } | { ok: false } => {
  const payload: SkuInput = {
    id: sku.id,
    lock_version: sku.lock_version,
    product_id: sku.product_id || product.id,
    code: sku.code,
    name: sku.name,
    points_price: overrides.points_price ?? sku.points_price,
    status: overrides.status ?? sku.status,
    sort: sku.sort ?? 0,
    cover_attach_id: sku.cover_attach_id || '',
  };
  if (product.delivery_type === 'SERVICE') {
    const providerCode = (sku.provider_code ?? '').trim();
    const versionId = (
      sku.entitlement_version?.version_id ??
      sku.entitlement_version_id ??
      ''
    ).trim();
    if (!providerCode || !versionId) {
      showWarningMessage(t('commerce.product.unboundVersionHint'));
      return { ok: false };
    }
    payload.provider_code = providerCode;
    payload.entitlement_version_id = versionId;
  }
  if (product.delivery_type === 'CARD') {
    if (sku.usage_button_text !== undefined) payload.usage_button_text = sku.usage_button_text;
    if (sku.redeem_url !== undefined) payload.redeem_url = sku.redeem_url;
    if (sku.usage_guide_mode !== undefined) payload.usage_guide_mode = sku.usage_guide_mode;
    if (sku.usage_guide !== undefined) payload.usage_guide = sku.usage_guide;
    if (sku.notice_mode !== undefined) payload.notice_mode = sku.notice_mode;
    if (sku.exchange_notice !== undefined) payload.exchange_notice = sku.exchange_notice;
    if (sku.card_format_mode !== undefined) payload.card_format_mode = sku.card_format_mode;
    if (sku.card_format !== undefined) payload.card_format = sku.card_format;
  }
  return { ok: true, payload };
};

const syncAfterSkuMutation = async (productIdValue: string) => {
  const tasks: Array<Promise<unknown>> = [refreshCatalogKeepingValidPage()];
  if (expandedRowKeys.value.includes(productIdValue) || expandedStates[productIdValue]?.detail) {
    tasks.push(loadExpandedDetail(productIdValue, true));
  }
  await Promise.all(tasks);
};

// 主表单规格原地改价：若本地无完整 SKU 明细，按需先调用 getProduct 获取最新 lock_version 与绑定字段
const handleSaveMainRowPrice = async (row: Product, nextPrice: string) => {
  const key = mainPriceKey(row.id);
  if (!canEdit.value || busy.value || batchBusy.value || inlinePriceSaving[key]) return;
  const generation = getAuthSession()?.generation;
  if (!generation) return;
  const scope = productScopeVersion;

  inlinePriceSaving[key] = true;
  let fetchedDetailReady = false;
  try {
    let detailData = expandedStates[row.id]?.detail;
    if (!detailData || detailData.skus.length !== 1) {
      const fetched = await getProduct(row.id);
      if (!isSessionCurrent(generation) || scope !== productScopeVersion) return;
      expandedStates[row.id] = { loading: false, failed: false, detail: fetched };
      detailData = fetched;
    }
    if (detailData.skus.length !== 1) {
      showWarningMessage(t('commerce.product.reloadSkuWarning'));
      await refresh();
      return;
    }
    const sku = detailData.skus[0];
    const built = buildSkuSavePayload(detailData.product || row, sku, { points_price: nextPrice });
    if (!built.ok) return;

    fetchedDetailReady = true;
    await saveSku(built.payload);
    if (!isSessionCurrent(generation) || scope !== productScopeVersion) return;

    inlinePriceConflict[key] = false;
    inlinePriceSaveSeq[key] = (inlinePriceSaveSeq[key] ?? 0) + 1;
    showSuccessMessage(
      t('commerce.product.inlinePriceSaved', {
        name: row.name,
        price: formatBalanceMoney(nextPrice),
      })
    );
    await syncAfterSkuMutation(row.id);
  } catch (error) {
    if (!isSessionCurrent(generation) || scope !== productScopeVersion) return;
    if (!fetchedDetailReady) return;
    if (versionConflict(error)) {
      inlinePriceConflict[key] = true;
      showWarningMessage(t('commerce.product.inlinePriceConflict'));
    } else {
      showErrorMessage(
        error instanceof BladeBusinessError ? error.message : t('commerce.product.saveUnconfirmed')
      );
    }
  } finally {
    inlinePriceSaving[key] = false;
  }
};

const handleReloadMainRowPrice = async (row: Product) => {
  const key = mainPriceKey(row.id);
  if (inlinePriceSaving[key]) return;
  const generation = getAuthSession()?.generation;
  if (!generation) return;
  const scope = productScopeVersion;

  inlinePriceSaving[key] = true;
  try {
    const latest = await getProduct(row.id);
    if (!isSessionCurrent(generation) || scope !== productScopeVersion) return;
    expandedStates[row.id] = { loading: false, failed: false, detail: latest };
    inlinePriceConflict[key] = false;
    await refresh();
    if (!isSessionCurrent(generation) || scope !== productScopeVersion) return;
    inlinePriceReloadSeq[key] = (inlinePriceReloadSeq[key] ?? 0) + 1;
  } catch {
  } finally {
    inlinePriceSaving[key] = false;
  }
};

const handleSaveExpandSkuPrice = async (product: Product, sku: Sku, nextPrice: string) => {
  if (!canEdit.value || busy.value || batchBusy.value || skuPriceSaving[sku.id]) return;
  const generation = getAuthSession()?.generation;
  if (!generation) return;
  const scope = productScopeVersion;

  const built = buildSkuSavePayload(product, sku, { points_price: nextPrice });
  if (!built.ok) return;

  skuPriceSaving[sku.id] = true;
  try {
    await saveSku(built.payload);
    if (!isSessionCurrent(generation) || scope !== productScopeVersion) return;
    skuPriceConflict[sku.id] = false;
    skuPriceSaveSeq[sku.id] = (skuPriceSaveSeq[sku.id] ?? 0) + 1;
    showSuccessMessage(
      t('commerce.product.inlinePriceSaved', {
        name: sku.name,
        price: formatBalanceMoney(nextPrice),
      })
    );
    await syncAfterSkuMutation(product.id);
  } catch (error) {
    if (!isSessionCurrent(generation) || scope !== productScopeVersion) return;
    if (versionConflict(error)) {
      skuPriceConflict[sku.id] = true;
      showWarningMessage(t('commerce.product.inlinePriceConflict'));
    } else {
      showErrorMessage(
        error instanceof BladeBusinessError ? error.message : t('commerce.product.saveUnconfirmed')
      );
    }
  } finally {
    skuPriceSaving[sku.id] = false;
  }
};

const handleReloadExpandSku = async (product: Product, sku: Sku) => {
  if (skuPriceSaving[sku.id]) return;
  const generation = getAuthSession()?.generation;
  if (!generation) return;
  const scope = productScopeVersion;

  skuPriceSaving[sku.id] = true;
  try {
    await loadExpandedDetail(product.id, true);
    if (
      !isSessionCurrent(generation) ||
      scope !== productScopeVersion ||
      expandedStates[product.id]?.failed
    ) {
      return;
    }
    skuPriceConflict[sku.id] = false;
    skuPriceReloadSeq[sku.id] = (skuPriceReloadSeq[sku.id] ?? 0) + 1;
    await refresh();
  } catch {
  } finally {
    skuPriceSaving[sku.id] = false;
  }
};

const handleToggleSkuStatus = async (product: Product, sku: Sku, enabled: boolean) => {
  if (!canEdit.value || busy.value || batchBusy.value || skuStatusToggling[sku.id]) return;
  const nextStatus = enabled ? 1 : 2;
  if (sku.status === nextStatus) return;
  const generation = getAuthSession()?.generation;
  if (!generation) return;
  const scope = productScopeVersion;

  const built = buildSkuSavePayload(product, sku, { status: nextStatus });
  if (!built.ok) return;

  skuStatusToggling[sku.id] = true;
  try {
    await saveSku(built.payload);
    if (!isSessionCurrent(generation) || scope !== productScopeVersion) return;
    showSuccessMessage(
      t(enabled ? 'commerce.product.skuToggleEnabled' : 'commerce.product.skuToggleDisabled', {
        name: sku.name,
      })
    );
    await syncAfterSkuMutation(product.id);
  } catch (error) {
    if (!isSessionCurrent(generation) || scope !== productScopeVersion) return;
    if (versionConflict(error)) {
      showWarningMessage(t('commerce.product.conflictAlert'));
      await syncAfterSkuMutation(product.id);
    } else {
      showErrorMessage(
        error instanceof BladeBusinessError ? error.message : t('commerce.product.saveUnconfirmed')
      );
    }
  } finally {
    skuStatusToggling[sku.id] = false;
  }
};

// 主表快捷上下架开关：上架前做健康度预检提示，下架前弹出简短确认，失败时状态由单向绑定自动回弹
const handleQuickPublishSwitch = async (row: Product, nextPublished: boolean) => {
  if (!canPublish.value || busy.value || batchBusy.value || publishingIds[row.id]) return;
  if ((nextPublished && row.status === 2) || (!nextPublished && row.status !== 2)) return;
  const generation = getAuthSession()?.generation;
  if (!generation) return;
  const scope = productScopeVersion;

  if (nextPublished) {
    const noActiveSku =
      row.active_sku_count === 0 || (row.active_sku_count === undefined && row.sku_count === 0);
    const hasUnbound = row.delivery_type !== 'CARD' && (row.unbound_sku_count ?? 0) > 0;
    if (noActiveSku || hasUnbound) {
      showWarningMessage(t('commerce.product.quickPublishBlockedHint'));
      return;
    }
  } else {
    const confirmed = await confirmAction({
      title: t('commerce.common.confirmAction'),
      message: t('commerce.product.confirmUnpublish', { name: row.name }),
      type: 'warning',
    });
    if (!confirmed || !isSessionCurrent(generation) || scope !== productScopeVersion) return;
  }

  publishingIds[row.id] = true;
  try {
    await setProductStatus(row, nextPublished ? 2 : 3);
    if (!isSessionCurrent(generation) || scope !== productScopeVersion) return;
    showSuccessMessage(t('common.operationSuccess'));
    await syncAfterSkuMutation(row.id);
  } catch {
    // setProductStatus 未启用 silentError，失败提示已由 axios 统一处理
  } finally {
    publishingIds[row.id] = false;
  }
};

const previewVisible = ref(false);
const previewLoading = ref(false);
const previewFailed = ref(false);
const previewProductId = ref('');
const previewSkuId = ref('');
const previewDetail = ref<{ product: Product; skus: Sku[] } | null>(null);
const previewDefaultNotice = ref('');
const previewStockDisplayMode = ref<StockDisplayMode>(DEFAULT_STOCK_DISPLAY_MODE);
const previewLowStockThreshold = ref<number>(DEFAULT_LOW_STOCK_THRESHOLD);
let previewRequestSeq = 0;
let previewPolicyRequestSeq = 0;

const previewActiveSku = computed(
  () =>
    previewDetail.value?.skus.find(sku => sku.id === previewSkuId.value) ??
    previewDetail.value?.skus[0]
);

const loadBuyerPreviewPolicy = async () => {
  const seq = ++previewPolicyRequestSeq;
  const generation = getAuthSession()?.generation;
  const scope = productScopeVersion;
  if (!canViewSettings.value && !canViewShop.value) {
    previewDefaultNotice.value = '';
    previewStockDisplayMode.value = DEFAULT_STOCK_DISPLAY_MODE;
    previewLowStockThreshold.value = DEFAULT_LOW_STOCK_THRESHOLD;
    return;
  }
  try {
    const policy = canViewSettings.value ? await getShopPolicy() : await getBuyerShopPolicy();
    if (
      seq !== previewPolicyRequestSeq ||
      scope !== productScopeVersion ||
      (generation && !isSessionCurrent(generation))
    ) {
      return;
    }
    previewDefaultNotice.value = policy?.default_exchange_notice?.trim()
      ? policy.default_exchange_notice
      : policy?.effective_exchange_notice ?? '';
    previewStockDisplayMode.value = normalizeStockDisplayMode(policy?.stock_display_mode);
    previewLowStockThreshold.value = normalizeLowStockThreshold(policy?.low_stock_threshold);
  } catch {
    if (
      seq !== previewPolicyRequestSeq ||
      scope !== productScopeVersion ||
      (generation && !isSessionCurrent(generation))
    ) {
      return;
    }
    previewDefaultNotice.value = '';
    previewStockDisplayMode.value = DEFAULT_STOCK_DISPLAY_MODE;
    previewLowStockThreshold.value = DEFAULT_LOW_STOCK_THRESHOLD;
  }
};

const loadBuyerPreviewDetail = async (id: string) => {
  if (!id) return;
  const seq = ++previewRequestSeq;
  const generation = getAuthSession()?.generation;
  const scope = productScopeVersion;
  previewLoading.value = true;
  previewFailed.value = false;
  try {
    const [res] = await Promise.all([getProduct(id), loadBuyerPreviewPolicy()]);
    if (
      seq !== previewRequestSeq ||
      scope !== productScopeVersion ||
      (generation && !isSessionCurrent(generation))
    ) {
      return;
    }
    previewDetail.value = res;
    previewSkuId.value = res.skus.find(sku => sku.status === 1)?.id || res.skus[0]?.id || '';
  } catch {
    if (
      seq !== previewRequestSeq ||
      scope !== productScopeVersion ||
      (generation && !isSessionCurrent(generation))
    ) {
      return;
    }
    previewFailed.value = true;
    previewDetail.value = null;
  } finally {
    if (seq === previewRequestSeq && scope === productScopeVersion) {
      previewLoading.value = false;
    }
  }
};

const openBuyerPreview = (row: Product) => {
  if (!canView.value || batchBusy.value) return;
  previewProductId.value = row.id;
  previewSkuId.value = '';
  previewDetail.value = null;
  previewFailed.value = false;
  previewVisible.value = true;
  void loadBuyerPreviewDetail(row.id);
};

const reloadBuyerPreview = () => loadBuyerPreviewDetail(previewProductId.value);

const resetBuyerPreview = () => {
  previewRequestSeq += 1;
  previewPolicyRequestSeq += 1;
  previewVisible.value = false;
  previewLoading.value = false;
  previewFailed.value = false;
  previewProductId.value = '';
  previewSkuId.value = '';
  previewDefaultNotice.value = '';
  previewDetail.value = null;
  previewStockDisplayMode.value = DEFAULT_STOCK_DISPLAY_MODE;
  previewLowStockThreshold.value = DEFAULT_LOW_STOCK_THRESHOLD;
};

const oneStopProductId = ref('');

const pushWorkbenchRoute = (queryPatch: Record<string, string>) => {
  if (typeof router.push !== 'function') return;
  const nextQuery: LocationQueryRaw = { ...(route?.query ?? {}) };
  delete nextQuery.view;
  delete nextQuery.id;
  delete nextQuery.focus;
  delete nextQuery.action;
  delete nextQuery.skuId;
  delete nextQuery.categoryId;
  delete nextQuery.editProductId;
  void router.push({
    path: route?.path || '/commerce/catalog',
    query: { ...nextQuery, ...queryPatch },
  });
};

const openOneStopCreate = () => {
  if (!canEdit.value || batchBusy.value) return;
  oneStopProductId.value = '';
  const query: Record<string, string> = { view: 'create' };
  if (filters.value.category_id) {
    query.categoryId = filters.value.category_id;
  }
  pushWorkbenchRoute(query);
};

const openInventoryForSku = (skuId: string) => {
  if (!canViewInventory.value || !skuId) return;
  void router.push({ path: '/commerce/inventory', query: { sku_id: skuId } });
};

const pickAlertSkuForProduct = (skus: Sku[]): string => {
  const parseStock = (raw?: string): number => {
    const num = Number((raw ?? '').trim());
    return Number.isFinite(num) ? num : 0;
  };
  const zeroSku = skus.find(item => parseStock(item.available_stock) <= 0);
  if (zeroSku?.id) return zeroSku.id;
  const lowSku = skus.find(item => parseStock(item.available_stock) <= DEFAULT_LOW_STOCK_THRESHOLD);
  if (lowSku?.id) return lowSku.id;
  const enabledSku = skus.find(item => item.status === 1);
  return enabledSku?.id || skus[0]?.id || '';
};

const openOneStopEdit = (
  id: string,
  focus: 'basic' | 'skus' = 'basic',
  action?: 'add-sku',
  focusSkuId = ''
) => {
  if (!canView.value || batchBusy.value || !id) return;
  oneStopProductId.value = id;
  const query: Record<string, string> = { view: 'editor', id };
  if (focus === 'skus') {
    query.focus = 'skus';
  }
  if (action === 'add-sku') {
    query.action = 'add-sku';
  }
  if (focusSkuId) {
    query.skuId = focusSkuId;
  }
  pushWorkbenchRoute(query);
};

const handleOneStopSaved = async (savedProductId?: string) => {
  const targetId = savedProductId || oneStopProductId.value;
  if (targetId) {
    await refreshExpandedIfOpen(targetId);
  }
  await Promise.all([refreshCatalogKeepingValidPage(), loadCategories()]);
};

const openProduct = (row?: Product) => {
  if (!canEdit.value || batchBusy.value) return;
  if (!row) {
    openOneStopCreate();
    return;
  }
  openOneStopEdit(row.id, 'basic');
};

const productRowActions = (row: Product) => {
  const actions: Array<{
    key: string;
    label: string;
    danger?: boolean;
    disabled?: boolean;
    loading?: boolean;
  }> = [];
  const isCardRestock = row.delivery_type === 'CARD' && canImport.value;
  const isMultiSkuExpand = !isCardRestock && (row.sku_count ?? 0) > 1;

  if (isCardRestock) {
    actions.push({
      key: 'restock',
      label: t('commerce.product.quickRestock'),
      loading: restockPreparingId.value === row.id,
      disabled: Boolean(restockPreparingId.value),
    });
  } else if (isMultiSkuExpand) {
    actions.push({
      key: 'expand',
      label: t('commerce.product.skuActionWithCount', { count: row.sku_count ?? 0 }),
    });
  } else {
    actions.push({ key: 'preview', label: t('commerce.product.previewAction') });
  }

  if (canPublish.value) {
    actions.push({
      key: 'publish',
      label: row.status === 2 ? t('commerce.product.unpublish') : t('commerce.product.publish'),
    });
  }
  if (canEdit.value) {
    actions.push({ key: 'duplicate', label: t('commerce.product.duplicateAsDraft') });
  }
  if (isCardRestock || isMultiSkuExpand) {
    actions.push({ key: 'preview', label: t('commerce.product.buyerPreviewAction') });
  }
  if (canDelete.value) {
    actions.push({
      key: 'delete',
      label: row.status === 2 ? t('commerce.product.publishedDisabledDelete') : t('common.delete'),
      danger: true,
      disabled: row.status === 2,
    });
  }
  return actions;
};

const handleDuplicateProduct = async (row: Product) => {
  if (!canEdit.value || busy.value || batchBusy.value) return;
  try {
    const res = await duplicateProduct({ id: row.id, lock_version: row.lock_version });
    showSuccessMessage(t('commerce.product.duplicateSuccess', { name: row.name }));
    await Promise.all([refresh(), loadCategories()]);
    if (res?.id) {
      openOneStopEdit(res.id);
    }
  } catch (error) {
    showErrorMessage(
      error instanceof BladeBusinessError ? error.message : t('commerce.product.saveUnconfirmed')
    );
  }
};

const handleProductAction = (key: string, row: Product) => {
  if (key === 'restock') handleQuickRestock(row);
  else if (key === 'expand') toggleExpandRow(row);
  else if (key === 'preview') openBuyerPreview(row);
  else if (key === 'duplicate') void handleDuplicateProduct(row);
  else if (key === 'publish') void publish(row);
  else if (key === 'delete') void deleteProduct(row);
};

const publish = (row: Product) => {
  if (!canPublish.value || batchBusy.value) return;
  const status = row.status === 2 ? 3 : 2;
  return run(
    t(status === 3 ? 'commerce.product.confirmUnpublish' : 'commerce.product.confirmPublish', {
      name: row.name,
    }),
    async () => {
      await setProductStatus(row, status);
      await refreshExpandedIfOpen(row.id);
      await refreshCatalogKeepingValidPage();
    }
  );
};

const deleteProduct = (row: Product) => {
  if (!canDelete.value || batchBusy.value || row.status === 2) return;
  return run(t('commerce.product.confirmDeleteProduct', { name: row.name }), async () => {
    await removeProduct(row);
    expandedRowKeys.value = expandedRowKeys.value.filter(id => id !== row.id);
    delete expandedStates[row.id];
    clearTableSelection();
    await Promise.all([refreshCatalogKeepingValidPage(), loadCategories()]);
  });
};

watch(
  () => props.selectedCategoryId,
  value => {
    const next = value || '';
    if (next !== (filters.value.category_id || '')) {
      clearKeywordTimer();
      clearTableSelection();
      clearBatchFailureSummary();
      filters.value.category_id = next;
      if (canView.value) {
        void search({
          ...filters.value,
          keyword: filters.value.keyword.trim(),
          category_id: next,
        });
      }
    }
  }
);

watch(
  () => props.catalogVersion,
  () => {
    void loadCategories();
  }
);

watch(
  () => [loading.value, busy.value, batchBusy.value] as const,
  ([nextLoading, nextBusy, nextBatchBusy]) => {
    emit('update:header-state', { loading: nextLoading, busy: nextBusy || nextBatchBusy });
  },
  { immediate: true }
);

watch(
  () => [user.tenantId, user.userInfo?.userId],
  () => {
    productScopeVersion += 1;
    categoryRequestSeq += 1;
    restockRequestSeq += 1;
    restockPreparingId.value = '';
    restockUncertain.value = false;
    clearKeywordTimer();
    statusCounts.value = undefined;
    clearTableSelection();
    clearBatchFailureSummary();
    moveCategoryVisible.value = false;
    moveTargetCategoryId.value = '';
    resetBuyerPreview();
    clearRecordMap(publishingIds);
    clearRecordMap(inlinePriceSaving);
    clearRecordMap(inlinePriceConflict);
    clearRecordMap(inlinePriceSaveSeq);
    clearRecordMap(inlinePriceReloadSeq);
    clearRecordMap(skuPriceSaving);
    clearRecordMap(skuPriceConflict);
    clearRecordMap(skuPriceSaveSeq);
    clearRecordMap(skuPriceReloadSeq);
    clearRecordMap(skuStatusToggling);
    categories.value = [];
    expandedRowKeys.value = [];
    for (const key of Object.keys(expandedStates)) {
      delete expandedStates[key];
    }
    data.value = [];
    page.value.total = 0;
    if (canView.value) {
      void resetFilters();
      void loadCategories();
    } else {
      statusTab.value = 'all';
      filters.value = {
        ...initialQuery(),
        category_id: '',
      };
      emit('update:selectedCategoryId', '');
      void reset();
    }
  }
);

onMounted(() => {
  if (canView.value) {
    void load();
    void loadCategories();
  }
});

onDeactivated(clearKeywordTimer);
onBeforeUnmount(clearKeywordTimer);

defineExpose({
  openCreate: () => openOneStopCreate(),
  openOneStopCreate,
  openOneStopEdit,
  handleOneStopSaved,
  handleDuplicateProduct,
  selectStatusTab,
  reload,
});
</script>

<style scoped lang="scss">
.product-workspace {
  display: flex;
  align-items: flex-start;
  gap: var(--saber-space-4);
  min-width: 0;
}

.product-workspace--tree-expanded {
  --saber-search-column-width: clamp(204px, 25%, 340px);
}

.product-workspace__main {
  flex: 1 1 auto;
  min-width: 0;
}

.product-workspace__toolbar-head {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: var(--saber-space-3);
  margin-bottom: var(--saber-space-3);
}

.product-view-switch {
  flex: 0 0 auto;
}

.product-view-switch__item {
  display: inline-flex;
  align-items: center;
  gap: var(--saber-space-1);
}

.batch-move-select {
  width: 100%;
}

.product-cell-row {
  display: flex;
  align-items: flex-start;
  gap: var(--saber-space-3);
  min-width: 0;
}

.product-cell,
.sku-summary-cell {
  display: flex;
  flex-direction: column;
  gap: var(--saber-space-1);
  min-width: 0;
}

.product-cell__name,
.product-cell__name-btn {
  margin: 0;
  padding: 0;
  border: 0;
  background: transparent;
  color: var(--saber-text-primary);
  font-weight: 600;
  line-height: var(--saber-line-height-tight);
  text-align: left;
  overflow-wrap: anywhere;
}

.product-cell__name-btn {
  cursor: pointer;

  &:hover:not(:disabled) {
    color: var(--saber-accent-text);
  }

  &:focus-visible {
    outline: none;
    box-shadow: var(--saber-focus-ring);
    border-radius: var(--saber-radius-xs);
  }
}

.product-cell__meta {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--saber-space-1);
  min-width: 0;
}

.product-cell__highlight {
  max-width: 100%;
  overflow: hidden;
  text-overflow: ellipsis;
}

.sku-summary-cell__price-line {
  display: flex;
  align-items: baseline;
  gap: var(--saber-space-1);
  min-width: 0;
}

.sku-summary-cell__price-value {
  color: var(--saber-text-primary);
  font-weight: 600;
  line-height: var(--saber-line-height-tight);
}

.sku-summary-cell__count,
.sku-summary-cell__empty {
  color: var(--saber-text-tertiary);
  font-size: var(--saber-font-size-xs);
}

.product-publish-cell {
  display: inline-flex;
  align-items: center;
  gap: var(--saber-space-2);
}

.product-publish-cell__label {
  color: var(--saber-text-secondary);
  font-size: var(--saber-font-size-xs);
}
</style>
