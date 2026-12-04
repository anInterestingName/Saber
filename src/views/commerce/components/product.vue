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
      <list-panel title="">
        <div class="product-workspace__toolbar-head">
          <product-status-tabs
            v-model="statusTab"
            :counts="statusCounts"
            :disabled="batchBusy"
            @update:model-value="selectStatusTab"
          />

          <el-button-group class="product-view-switch" role="group">
            <el-button
              size="small"
              :type="viewMode === 'table' ? 'primary' : 'default'"
              :plain="viewMode !== 'table'"
              :icon="Menu"
              @click="viewMode = 'table'"
            >
              {{ t('commerce.product.viewTable') }}
            </el-button>
            <el-button
              size="small"
              :type="viewMode === 'grid' ? 'primary' : 'default'"
              :plain="viewMode !== 'grid'"
              :icon="Grid"
              @click="viewMode = 'grid'"
            >
              {{ t('commerce.product.viewGrid') }}
            </el-button>
          </el-button-group>
        </div>

        <div v-if="selectedRows.length > 0" class="product-batch-bar">
          <div class="product-batch-bar__summary">
            <el-tag type="primary" effect="dark" size="small" class="saber-mono">
              {{ t('commerce.product.batchSelectedCount', { count: selectedRows.length }) }}
            </el-tag>
            <el-tag v-if="selectedRows.length > 50" type="warning" size="small" effect="light">
              {{ t('commerce.product.batchLimitWarning') }}
            </el-tag>
          </div>

          <div class="product-batch-bar__actions">
            <el-button
              v-if="canPublish"
              size="small"
              type="success"
              plain
              :disabled="batchBusy || busy"
              @click="executeBatchStatus(2)"
            >
              {{ t('commerce.product.batchPublish') }}
            </el-button>
            <el-button
              v-if="canPublish"
              size="small"
              type="warning"
              plain
              :disabled="batchBusy || busy"
              @click="executeBatchStatus(3)"
            >
              {{ t('commerce.product.batchUnpublish') }}
            </el-button>
            <el-button
              v-if="canEdit"
              size="small"
              type="primary"
              plain
              :disabled="batchBusy || busy"
              @click="openBatchMoveDialog"
            >
              {{ t('commerce.product.batchMoveCategory') }}
            </el-button>
            <el-button
              v-if="canDelete"
              size="small"
              type="danger"
              plain
              :disabled="batchBusy || busy"
              @click="executeBatchDelete"
            >
              {{ t('commerce.product.batchDelete') }}
            </el-button>
            <el-button size="small" link :disabled="batchBusy" @click="clearTableSelection">
              {{ t('commerce.product.batchClearSelection') }}
            </el-button>
          </div>
        </div>

        <div v-else class="product-filter-bar">
          <el-input
            v-model="filters.keyword"
            class="product-filter-bar__keyword"
            maxlength="100"
            clearable
            :prefix-icon="Search"
            :placeholder="t('commerce.product.searchPlaceholderV2')"
            @input="handleKeywordInput"
            @keyup.enter="handleKeywordImmediate"
            @clear="handleKeywordClear"
          />

          <el-tree-select
            v-model="filters.category_id"
            class="product-filter-bar__mobile-category"
            :data="categorySelectOptions"
            :placeholder="t('commerce.product.allCategories')"
            check-strictly
            filterable
            clearable
            default-expand-all
            :render-after-expand="false"
            @change="val => selectCategory(val || '')"
          />

          <div
            class="product-delivery-pills"
            role="group"
            :aria-label="t('commerce.product.deliveryType')"
          >
            <button
              v-for="opt in deliveryFilterOptions"
              :key="opt.value || 'all'"
              type="button"
              class="product-delivery-pill"
              :class="{ 'is-active': (filters.delivery_type || '') === opt.value }"
              @click="selectDeliveryType(opt.value)"
            >
              {{ opt.label }}
            </button>
          </div>

          <el-select v-model="filters.sort_by" class="product-filter-bar__sort" @change="runSearch">
            <el-option value="" :label="t('commerce.product.sortDefault')" />
            <el-option value="price_asc" :label="t('commerce.product.sortPriceAsc')" />
            <el-option value="price_desc" :label="t('commerce.product.sortPriceDesc')" />
            <el-option value="stock_asc" :label="t('commerce.product.sortStockAsc')" />
          </el-select>

          <el-tag
            v-if="activeCategoryPath"
            closable
            type="primary"
            effect="light"
            @close="selectCategory('')"
          >
            {{ t('commerce.product.activeCategoryFilter', { path: activeCategoryPath }) }}
            <template v-if="filters.include_descendants">
              · {{ t('commerce.product.includeDescendantsTag') }}
            </template>
          </el-tag>

          <el-button v-if="hasActiveFilters" link type="primary" @click="resetFilters">
            {{ t('commerce.product.clearAllFilters') }}
          </el-button>
        </div>

        <el-alert
          v-if="batchFailureSummary"
          class="product-batch-alert"
          type="warning"
          :title="batchFailureSummary.title"
          show-icon
          closable
          @close="clearBatchFailureSummary"
        >
          <ul class="product-batch-alert__list">
            <li v-for="item in batchFailureSummary.items" :key="item.id">
              {{ item.text }}
            </li>
          </ul>
        </el-alert>

        <el-alert
          v-if="restockUncertain"
          class="product-batch-alert"
          type="warning"
          :title="t('commerce.inventory.importUncertain')"
          :closable="false"
          show-icon
        >
          <el-button link type="primary" @click="resumeRestock">
            {{ t('commerce.inventory.resumeImport') }}
          </el-button>
        </el-alert>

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
                <div
                  class="product-cell-thumb"
                  :class="`product-cell-thumb--${deliveryToneClass(row.delivery_type)}`"
                  aria-hidden="true"
                >
                  <img
                    v-if="resolveSafeCoverUrl(row.cover_url) && !failedCovers.has(row.id)"
                    :src="resolveSafeCoverUrl(row.cover_url)"
                    :alt="row.name"
                    class="product-cell-thumb__img"
                    @error="markCoverFailed(row.id)"
                  />
                  <el-icon v-else :size="18">
                    <Ticket v-if="row.delivery_type === 'CARD'" />
                    <Connection v-else-if="row.delivery_type === 'SERVICE'" />
                    <Document v-else />
                  </el-icon>
                </div>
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
                    <commerce-id-chip :value="row.code" />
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
                  <small v-if="hasValidPriceRange(row as Product)" class="sku-summary-cell__unit">
                    {{ t('commerce.common.pointsUnit') }}
                  </small>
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
              <commerce-status-tag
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
          :selected-ids="selectedIds"
          :loading="loading"
          :busy="busy || batchBusy || Boolean(restockPreparingId)"
          :can-edit="canEdit"
          :can-import="canImport"
          :has-active-filters="hasActiveFilters"
          @toggle-select="handleCardToggleSelect"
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
    <template #footer="{ cancel }">
      <el-button :disabled="batchBusy" @click="cancel">{{ t('common.cancel') }}</el-button>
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

  <product-editor-drawer
    v-model="oneStopVisible"
    :product-id="oneStopProductId"
    :default-category-id="filters.category_id"
    :categories="categories"
    :can-edit="canEdit"
    :can-publish="canPublish"
    :can-delete="canDelete"
    :can-bind="canBind"
    :can-import="canImport"
    :initial-focus="oneStopInitialFocus"
    :initial-action="oneStopInitialAction"
    :focus-sku-id="oneStopFocusSkuId"
    @saved="handleOneStopSaved"
  />

  <app-dialog
    v-model="previewVisible"
    size="sm"
    :title="previewDetail?.product.name || t('commerce.product.buyerPreviewAction')"
    :loading="previewLoading"
    :failed="previewFailed"
    @retry="reloadBuyerPreview"
    @close="resetBuyerPreview"
  >
    <div v-if="previewDetail" class="buyer-preview-dialog">
      <div v-if="previewDetail.skus.length > 1" class="buyer-preview-dialog__sku-bar">
        <span class="buyer-preview-dialog__sku-label">
          {{ t('commerce.product.previewSkuSelectorLabel') }}
        </span>
        <el-select v-model="previewSkuId" size="small" class="buyer-preview-dialog__sku-select">
          <el-option
            v-for="sku in previewDetail.skus"
            :key="sku.id"
            :label="`${sku.name} (${formatPoints(sku.points_price)} ${t(
              'commerce.common.pointsUnit'
            )})`"
            :value="sku.id"
          />
        </el-select>
      </div>
      <product-buyer-preview
        :name="previewDetail.product.name"
        :category-name="
          categoryPaths.get(previewDetail.product.category_id) || previewDetail.product.category_id
        "
        :delivery-type="previewDetail.product.delivery_type"
        :cover-url="previewDetail.product.cover_url || ''"
        :points-price="
          previewActiveSku?.points_price || previewDetail.product.min_points_price || ''
        "
        :description="previewDetail.product.description || ''"
        :highlights="previewDetail.product.highlights || []"
        :usage-guide="previewDetail.product.usage_guide || ''"
        :redeem-url="previewDetail.product.redeem_url || ''"
        :notice-mode="previewDetail.product.notice_mode || 'default'"
        :exchange-notice="previewDetail.product.exchange_notice || ''"
        :default-notice="previewDetail.product.effective_exchange_notice || ''"
        :initial-cards-count="0"
        :existing-stock="previewActiveSku?.available_stock"
        :entitlement-version="previewActiveSku?.entitlement_version"
        :provider-code="previewActiveSku?.provider_code"
        :file-name="previewActiveSku?.product_asset_name"
      />
    </div>
    <template #footer="{ cancel }">
      <el-button @click="cancel">{{ t('common.close') }}</el-button>
    </template>
  </app-dialog>

  <card-import-dialog
    ref="cardImportDialogRef"
    @update:uncertain="val => (restockUncertain = val)"
    @imported="handleCardImported"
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
import { ElMessage, ElMessageBox, type TableInstance, type TagProps } from 'element-plus';
import { Connection, Document, Grid, Menu, Search, Ticket } from '@element-plus/icons-vue';
import { BladeBusinessError } from '@/axios';
import { useUserStore } from '@/store/user';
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
import AppDialog from '@/components/app-dialog/main.vue';
import ListPanel from '@/components/list-panel/main.vue';
import ListPagination from '@/components/list-pagination/main.vue';
import RowActions from '@/components/row-actions/main.vue';
import { usePagedList } from '@/composables/usePagedList';
import { positiveInt64 } from '../adminInput';
import { useCommerceAction, useConfirmedAction, versionConflict } from '../adminSupport';
import type { ProductStatusTabKey } from '../catalogPresentation';
import { buildCategoryTree, toCategorySelectOptions } from '../categoryTree';
import { formatPoints, resolveSafeCoverUrl } from '../selfServicePresentation';
import CardImportDialog from './card-import-dialog.vue';
import CategoryFormDialog from './category-form-dialog.vue';
import CategoryTreePanel from './category-tree-panel.vue';
import CommerceIdChip from './commerce-id-chip.vue';
import CommerceStatusTag from './commerce-status-tag.vue';
import ProductBuyerPreview from './product-buyer-preview.vue';
import ProductCardGrid from './product-card-grid.vue';
import ProductEditorDrawer from './product-editor-drawer.vue';
import ProductHealthCell from './product-health-cell.vue';
import ProductInlinePrice from './product-inline-price.vue';
import ProductSkuExpand from './product-sku-expand.vue';
import ProductStatusTabs from './product-status-tabs.vue';

interface ExpandedProductState {
  loading: boolean;
  failed: boolean;
  detail: { product: Product; skus: Sku[] } | null;
}

interface BatchFailureSummary {
  title: string;
  items: Array<{ id: string; text: string }>;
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
}>();

const { t } = useI18n();
const canView = useCommerceAction('catalog:view');
const canEdit = useCommerceAction('catalog:edit');
const canDelete = useCommerceAction('catalog:delete');
const canPublish = useCommerceAction('catalog:publish');
const canImport = useCommerceAction('inventory:import');
const user = useUserStore();
const canBind = useCommerceAction('catalog:file');
const { busy, run } = useConfirmedAction();

const treeCollapsed = ref(false);
const categories = ref<Category[]>([]);
const categoryTree = computed(() => buildCategoryTree(categories.value));
const categoryPaths = computed(() => categoryTree.value.pathMap);
const categorySelectOptions = computed(() => toCategorySelectOptions(categoryTree.value.roots));
const categoryDialogRef = ref<InstanceType<typeof CategoryFormDialog>>();

const statusTab = ref<ProductStatusTabKey>('all');
const viewMode = ref<'table' | 'grid'>('table');
const tableRef = ref<TableInstance>();
const selectedRows = ref<Product[]>([]);
const selectedIds = computed(() => new Set(selectedRows.value.map(row => row.id)));
const batchBusy = ref(false);
const batchFailureSummary = ref<BatchFailureSummary | null>(null);
const moveCategoryVisible = ref(false);
const moveTargetCategoryId = ref('');

const deliveryFilterOptions = computed<
  Array<{ value: '' | 'CARD' | 'SERVICE' | 'FILE'; label: string }>
>(() => [
  { value: '', label: t('commerce.product.deliveryFilterAll') },
  { value: 'CARD', label: t('commerce.product.deliveryCard') },
  { value: 'SERVICE', label: t('commerce.product.deliveryService') },
  { value: 'FILE', label: t('commerce.product.deliveryFile') },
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
const { data, page, loading, load, search, reset, refresh } = usePagedList<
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
let restockRequestSeq = 0;

const resumeRestock = () => {
  if (!canImport.value || !restockUncertain.value) return;
  cardImportDialogRef.value?.resumePending();
};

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
      ElMessage.warning(t('commerce.inventory.quickRestockNoCardSku'));
      return;
    }
    cardImportDialogRef.value?.openForProduct(
      cached.detail.product || row,
      cached.detail.skus,
      sku?.id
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
      ElMessage.warning(t('commerce.inventory.quickRestockNoCardSku'));
      return;
    }
    cardImportDialogRef.value?.openForProduct(fetched.product || row, fetched.skus, sku?.id);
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

const failedCovers = reactive(new Set<string>());
const markCoverFailed = (id: string) => {
  failedCovers.add(id);
};
const deliveryToneClass = (deliveryType: Product['delivery_type']) => {
  if (deliveryType === 'CARD') return 'card';
  if (deliveryType === 'SERVICE') return 'service';
  return 'file';
};
watch(data, () => {
  failedCovers.clear();
});

const expandedRowKeys = ref<string[]>([]);
const expandedStates = reactive<Record<string, ExpandedProductState>>({});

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
  }
) => {
  if (batchBusy.value || busy.value || selectedRows.value.length === 0) return;
  if (selectedRows.value.length > 50) {
    ElMessage.warning(t('commerce.product.batchLimitWarning'));
    return;
  }
  const generation = getAuthSession()?.generation;
  if (!generation) return;

  try {
    await ElMessageBox.confirm(confirmText, t('commerce.common.confirmAction'), {
      type: 'warning',
    });
  } catch {
    return;
  }
  if (!isSessionCurrent(generation)) return;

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
      batchFailureSummary.value = null;
      clearTableSelection();
      ElMessage.success(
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
    ElMessage.warning(title);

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
    ElMessage.warning(t('commerce.product.batchLimitWarning'));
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
    { removeExpandedOnSuccess: true }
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
    return formatPoints(((minVal ?? maxVal) as bigint).toString());
  }
  const low = minVal <= maxVal ? minVal : maxVal;
  const high = minVal <= maxVal ? maxVal : minVal;
  return t('commerce.product.priceRangeOnly', {
    min: formatPoints(low.toString()),
    max: formatPoints(high.toString()),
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

// 构造合法的 saveSku 写入载荷，严禁透传只读字段，且按交付类型保护 SERVICE 绑定字段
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
  };
  if (product.delivery_type === 'SERVICE') {
    const providerCode = (sku.provider_code ?? '').trim();
    const versionId = (
      sku.entitlement_version?.version_id ??
      sku.entitlement_version_id ??
      ''
    ).trim();
    if (!providerCode || !versionId) {
      ElMessage.warning(t('commerce.product.unboundVersionHint'));
      return { ok: false };
    }
    payload.provider_code = providerCode;
    payload.entitlement_version_id = versionId;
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
      ElMessage.warning(t('commerce.product.reloadSkuWarning'));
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
    ElMessage.success(
      t('commerce.product.inlinePriceSaved', {
        name: row.name,
        price: formatPoints(nextPrice),
      })
    );
    await syncAfterSkuMutation(row.id);
  } catch (error) {
    if (!isSessionCurrent(generation) || scope !== productScopeVersion) return;
    if (!fetchedDetailReady) return;
    if (versionConflict(error)) {
      inlinePriceConflict[key] = true;
      ElMessage.warning(t('commerce.product.inlinePriceConflict'));
    } else {
      ElMessage.error(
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
    ElMessage.success(
      t('commerce.product.inlinePriceSaved', {
        name: sku.name,
        price: formatPoints(nextPrice),
      })
    );
    await syncAfterSkuMutation(product.id);
  } catch (error) {
    if (!isSessionCurrent(generation) || scope !== productScopeVersion) return;
    if (versionConflict(error)) {
      skuPriceConflict[sku.id] = true;
      ElMessage.warning(t('commerce.product.inlinePriceConflict'));
    } else {
      ElMessage.error(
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
    ElMessage.success(
      t(enabled ? 'commerce.product.skuToggleEnabled' : 'commerce.product.skuToggleDisabled', {
        name: sku.name,
      })
    );
    await syncAfterSkuMutation(product.id);
  } catch (error) {
    if (!isSessionCurrent(generation) || scope !== productScopeVersion) return;
    if (versionConflict(error)) {
      ElMessage.warning(t('commerce.product.conflictAlert'));
      await syncAfterSkuMutation(product.id);
    } else {
      ElMessage.error(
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
      ElMessage.warning(t('commerce.product.quickPublishBlockedHint'));
      return;
    }
  } else {
    try {
      await ElMessageBox.confirm(
        t('commerce.product.confirmUnpublish', { name: row.name }),
        t('commerce.common.confirmAction'),
        { type: 'warning' }
      );
    } catch {
      return;
    }
    if (!isSessionCurrent(generation) || scope !== productScopeVersion) return;
  }

  publishingIds[row.id] = true;
  try {
    await setProductStatus(row, nextPublished ? 2 : 3);
    if (!isSessionCurrent(generation) || scope !== productScopeVersion) return;
    ElMessage.success(t('common.operationSuccess'));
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
let previewRequestSeq = 0;

const previewActiveSku = computed(
  () =>
    previewDetail.value?.skus.find(sku => sku.id === previewSkuId.value) ??
    previewDetail.value?.skus[0]
);

const loadBuyerPreviewDetail = async (id: string) => {
  if (!id) return;
  const seq = ++previewRequestSeq;
  const generation = getAuthSession()?.generation;
  const scope = productScopeVersion;
  previewLoading.value = true;
  previewFailed.value = false;
  try {
    const res = await getProduct(id);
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
  previewVisible.value = false;
  previewLoading.value = false;
  previewFailed.value = false;
  previewProductId.value = '';
  previewSkuId.value = '';
  previewDetail.value = null;
};

const oneStopVisible = ref(false);
const oneStopProductId = ref('');
const oneStopInitialFocus = ref<'basic' | 'skus'>('basic');
const oneStopInitialAction = ref<'add-sku' | undefined>(undefined);
const oneStopFocusSkuId = ref('');

const openOneStopCreate = () => {
  if (!canEdit.value || batchBusy.value) return;
  oneStopProductId.value = '';
  oneStopInitialFocus.value = 'basic';
  oneStopInitialAction.value = undefined;
  oneStopFocusSkuId.value = '';
  oneStopVisible.value = true;
};

const openOneStopEdit = (
  id: string,
  focus: 'basic' | 'skus' = 'basic',
  action?: 'add-sku',
  focusSkuId = ''
) => {
  if (!canView.value || batchBusy.value) return;
  oneStopProductId.value = id;
  oneStopInitialFocus.value = focus;
  oneStopInitialAction.value = action;
  oneStopFocusSkuId.value = focusSkuId;
  oneStopVisible.value = true;
};

const handleOneStopSaved = async () => {
  if (oneStopProductId.value) {
    await refreshExpandedIfOpen(oneStopProductId.value);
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
    ElMessage.success(t('commerce.product.duplicateSuccess', { name: row.name }));
    await Promise.all([refresh(), loadCategories()]);
    if (res?.id) {
      openOneStopEdit(res.id);
    }
  } catch (error) {
    ElMessage.error(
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
    failedCovers.clear();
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

.product-filter-bar {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--saber-space-2);
  margin-bottom: var(--saber-space-4);
}

.product-filter-bar__keyword {
  flex: 1 1 220px;
  min-width: 180px;
  max-width: 320px;
}

.product-filter-bar__mobile-category {
  display: none;
  flex: 1 1 100%;
  min-width: 0;
}

.product-delivery-pills {
  display: inline-flex;
  flex-wrap: nowrap;
  align-items: center;
  gap: var(--saber-space-1);
  padding: var(--saber-space-1);
  border: 1px solid var(--saber-border);
  border-radius: var(--saber-radius-control);
  background: var(--saber-surface-muted);
  max-width: 100%;
  overflow-x: auto;
}

.product-delivery-pill {
  border: 0;
  border-radius: var(--saber-radius-xs);
  padding: var(--saber-space-1) var(--saber-space-3);
  background: transparent;
  color: var(--saber-text-secondary);
  font-size: var(--saber-font-size-xs);
  white-space: nowrap;
  cursor: pointer;
  transition: background-color var(--saber-motion-fast) ease, color var(--saber-motion-fast) ease;

  &:hover {
    color: var(--saber-text-primary);
  }

  &:focus-visible {
    outline: none;
    box-shadow: var(--saber-focus-ring);
  }

  &.is-active {
    background: var(--saber-surface);
    color: var(--el-color-primary);
    font-weight: 600;
    box-shadow: var(--saber-shadow);
  }
}

.product-filter-bar__sort {
  width: 190px;
  flex: 0 0 auto;
}

.product-batch-bar {
  position: sticky;
  top: 0;
  z-index: 10;
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: var(--saber-space-2);
  padding: var(--saber-space-2) var(--saber-space-3);
  margin-bottom: var(--saber-space-4);
  border: 1px solid var(--el-color-primary-light-7);
  border-radius: var(--saber-radius-control);
  background: var(--saber-accent-soft);
}

.product-batch-bar__summary,
.product-batch-bar__actions {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--saber-space-2);
}

.product-batch-alert {
  margin-bottom: var(--saber-space-4);
}

.product-batch-alert__list {
  margin: var(--saber-space-1) 0 0;
  padding-left: var(--saber-space-4);
  font-size: var(--saber-font-size-xs);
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

.product-cell-thumb {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: var(--saber-control-height-large);
  height: var(--saber-control-height-large);
  flex-shrink: 0;
  overflow: hidden;
  border: 1px solid var(--saber-border);
  border-radius: var(--saber-radius-surface);
  background: var(--saber-surface-muted);
  color: var(--saber-text-secondary);
}

.product-cell-thumb--card {
  color: var(--el-color-success);
  background: var(--el-color-success-light-9);
  border-color: var(--el-color-success-light-7);
}

.product-cell-thumb--service {
  color: var(--el-color-primary);
  background: var(--el-color-primary-light-9);
  border-color: var(--el-color-primary-light-7);
}

.product-cell-thumb--file {
  color: var(--el-color-info);
  background: var(--el-color-info-light-9);
  border-color: var(--el-color-info-light-7);
}

.product-cell-thumb__img {
  width: 100%;
  height: 100%;
  object-fit: cover;
  display: block;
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
    color: var(--el-color-primary);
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

.sku-summary-cell__unit {
  color: var(--saber-text-secondary);
  font-size: var(--saber-font-size-xs);
  font-weight: 400;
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

.buyer-preview-dialog {
  display: flex;
  flex-direction: column;
  gap: var(--saber-space-3);
}

.buyer-preview-dialog__sku-bar {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--saber-space-2);
}

.buyer-preview-dialog__sku-label {
  color: var(--saber-text-secondary);
  font-size: var(--saber-font-size-xs);
}

.buyer-preview-dialog__sku-select {
  flex: 1 1 200px;
  min-width: 0;
}

@media (max-width: 1023px) {
  .product-filter-bar__mobile-category {
    display: block;
  }
}

@media (max-width: 767px) {
  .product-filter-bar__keyword,
  .product-filter-bar__sort {
    flex: 1 1 100%;
    max-width: 100%;
    width: 100%;
  }
}
</style>
