<template>
  <page-container
    layout="content"
    :title="t('commerce.shop.pageTitle')"
    :description="t('commerce.shop.pageDesc')"
    :show-breadcrumb="false"
  >
    <template v-if="canViewBalance" #actions>
      <div class="balance-pill">
        <span class="balance-pill__label">{{ t('commerce.shop.availablePoints') }}</span>
        <strong class="balance-pill__value saber-mono">
          {{ balanceLoading ? '…' : formatPoints(balance?.available) }}
        </strong>
        <span class="balance-pill__divider" aria-hidden="true" />
        <div class="balance-pill__actions">
          <el-button
            link
            :icon="Refresh"
            :loading="balanceLoading"
            :disabled="submitting"
            :aria-label="t('commerce.shop.refreshBalanceAria')"
            :title="t('commerce.shop.refreshBalanceAria')"
            @click="readBalance"
          />
          <el-button
            v-if="canRecharge"
            link
            type="primary"
            :disabled="submitting"
            @click="openRecharge"
          >
            {{ t('commerce.recharge.rechargeNow') }}
          </el-button>
          <el-button link type="primary" @click="goTo('/commerce/my-assets')">
            {{ t('commerce.shop.pointsLedgerLink') }}
          </el-button>
        </div>
      </div>
    </template>
    <template #tabs>
      <el-tabs
        :model-value="activeCategoryTab"
        class="shop-category-tabs"
        :aria-label="t('commerce.shop.categoriesAria')"
        @tab-change="handleCategoryTabChange"
      >
        <el-tab-pane name="ALL">
          <template #label>
            <span class="shop-tab-label">
              <span>{{ t('commerce.common.all') }}</span>
              <el-tag
                v-if="allCategoryCount !== undefined"
                size="small"
                round
                :type="activeCategoryTab === 'ALL' ? 'primary' : 'info'"
                effect="light"
                class="saber-mono"
              >
                {{ allCategoryCount }}
              </el-tag>
            </span>
          </template>
        </el-tab-pane>
        <el-tab-pane
          v-for="category in categories?.records ?? []"
          :key="category.id"
          :name="category.id"
        >
          <template #label>
            <span class="shop-tab-label">
              <span>{{ category.name }}</span>
              <el-tag
                v-if="hasCategoryCount(category)"
                size="small"
                round
                :type="activeCategoryTab === category.id ? 'primary' : 'info'"
                effect="light"
                class="saber-mono"
              >
                {{ category.product_count }}
              </el-tag>
            </span>
          </template>
        </el-tab-pane>
      </el-tabs>
    </template>
    <el-alert
      v-if="completedOrder && !visible"
      :type="completedRefundMeta ? 'warning' : 'success'"
      show-icon
      class="shop-alert"
      :title="
        completedRefundMeta?.label ??
        (completedRenewalLabel ||
          (completedServiceOrder ? t('commerce.shop.serviceOrderSuccess') : t('commerce.shop.redeemSuccess')))
      "
    >
      <template #default>
        <div class="shop-alert__body">
          <span>{{ t('commerce.shop.orderNoLabel', { orderNo: completedOrder }) }}</span>
          <div class="shop-alert__actions">
            <el-button
              v-if="!completedRefundMeta && completedCardOrder && canDeliver"
              link
              type="primary"
              @click="cardDialogVisible = true"
            >
              {{ t('commerce.shop.useCardNow') }}
            </el-button>
            <el-button link type="primary" @click="goTo('/commerce/my-orders')">
              {{ t('commerce.shop.viewMyOrders') }}
            </el-button>
            <el-button
              v-if="!completedRefundMeta && completedServiceOrder && canViewSubscriptions"
              link
              type="primary"
              @click="goTo('/vpn/my-subscriptions')"
            >
              {{ t('commerce.shop.goToVpnSubscriptions') }}
            </el-button>
          </div>
        </div>
      </template>
    </el-alert>

    <div class="shop-shell">
      <section class="shop-toolbar" :aria-label="t('commerce.shop.filterBarAria')">
        <div class="shop-toolbar__filters">
          <el-segmented
            :model-value="filters.delivery_type"
            :options="deliveryFilterOptions"
            :disabled="loading"
            :aria-label="t('commerce.shop.deliveryFilterAria')"
            class="shop-delivery-segmented"
            @change="handleDeliverySegmentChange"
          />

          <span class="shop-toolbar__divider" aria-hidden="true" />

          <label class="shop-redeemable-switch">
            <el-switch
              v-model="onlyRedeemable"
              size="small"
              :disabled="loading"
              @change="handleOnlyRedeemableChange"
            />
            <span>{{ t('commerce.shop.onlyRedeemable') }}</span>
          </label>
        </div>

        <div class="shop-toolbar__controls">
          <el-input
            v-model.trim="filters.keyword"
            :prefix-icon="Search"
            :placeholder="t('commerce.shop.searchPlaceholder')"
            clearable
            class="shop-search-input"
            @keyup.enter="triggerImmediateSearch"
            @clear="triggerImmediateSearch"
          />
          <span v-if="shelfSummaryText" class="shop-result-count saber-mono">
            {{ shelfSummaryText }}
          </span>
          <el-select
            :model-value="filters.sort_by"
            :disabled="loading"
            :aria-label="t('commerce.shop.sortAria')"
            class="shop-sort-select"
            @change="handleSortChange"
          >
            <el-option
              v-for="option in sortOptions"
              :key="option.value"
              :label="option.label"
              :value="option.value"
            />
          </el-select>
          <el-tooltip :content="t('common.refresh')" placement="top">
            <el-button
              circle
              :icon="Refresh"
              :loading="loading"
              :aria-label="t('common.refresh')"
              @click="reload"
            />
          </el-tooltip>
        </div>
      </section>

      <div
        v-if="activeFilterChips.length"
        class="shop-active-filters"
        role="region"
        :aria-label="t('commerce.shop.activeFiltersLabel')"
      >
        <span class="shop-active-filters__label">{{ t('commerce.shop.activeFiltersLabel') }}</span>
        <el-tag
          v-for="chip in activeFilterChips"
          :key="chip.key"
          closable
          effect="plain"
          round
          type="info"
          :aria-label="t('commerce.shop.removeFilterAria', { label: chip.label })"
          @close="removeActiveFilter(chip.key)"
        >
          {{ chip.label }}
        </el-tag>
        <el-button link type="primary" size="small" :disabled="loading" @click="resetFilters">
          {{ t('commerce.shop.clearFilters') }}
        </el-button>
      </div>

      <div v-if="!visible && (redeemError || needsRecovery)" class="shop-recovery-bar" role="status">
        <span v-if="redeemError" class="redemption-error">{{ redeemError }}</span>
        <span v-else class="redemption-feedback">{{ t('commerce.shop.recoveryPrompt') }}</span>
        <el-button
          v-if="needsRecovery && canRedeem"
          type="primary"
          plain
          size="small"
          :loading="submitting"
          @click="retryPending"
        >
          {{ t('commerce.shop.confirmPendingResult') }}
        </el-button>
      </div>

      <div v-if="loading && !data.length" class="shop-skeleton-grid">
        <div v-for="idx in 3" :key="idx" class="shop-skeleton-card">
          <el-skeleton :rows="4" animated />
        </div>
      </div>

      <div v-if="visibleShelfItems.length" v-loading="loading" class="shop-product-grid">
        <shop-product-card
          v-for="item in visibleShelfItems"
          :key="item.key"
          :product="item.product"
          :sku="item.sku"
          :display-title="item.displayTitle"
          :category-name="categoryNames.get(item.product.category_id) ?? ''"
          :quote="item.sku ? cardQuotes[item.sku.id] : null"
          :balance="balance"
          :can-redeem="canRedeem"
          :action-disabled="Boolean(pending) || submitting"
          @open="payload => openFromCard(payload.productId, payload.skuId)"
        />
      </div>

      <el-empty
        v-if="!loading && !visibleShelfItems.length"
        :description="
          onlyRedeemable
            ? t('commerce.shop.emptyOnlyRedeemable')
            : hasActiveFilters
              ? t('commerce.shop.emptyFiltered')
              : t('commerce.shop.emptyAll')
        "
      >
        <el-button v-if="hasActiveFilters" @click="resetFilters">
          {{ t('commerce.shop.clearFilters') }}
        </el-button>
      </el-empty>

      <div v-if="page.total > page.pageSize || page.currentPage > 1" class="shop-pagination">
        <list-pagination
          :current-page="page.currentPage"
          :page-size="page.pageSize"
          :total="page.total"
          @change="paginate"
        />
      </div>
    </div>

    <shop-redemption-modal
      v-model="visible"
      :detail="detail"
      :detail-loading="detailLoading"
      :detail-failed="detailFailed"
      :selected="selected"
      :category-name="detail ? categoryNames.get(detail.product.category_id) ?? '' : ''"
      :default-notice="shopPolicy?.effective_exchange_notice || shopPolicy?.default_exchange_notice || ''"
      :quantity="quantity"
      :max-quantity="maxQuantity"
      :active-unit-price="activeUnitPrice"
      :quote-total="quoteTotal"
      :projected-balance="projectedBalance"
      :balance="balance"
      :balance-loading="balanceLoading"
      :can-view-balance="canViewBalance"
      :can-recharge="canRecharge"
      :can-redeem="canRedeem"
      :can-deliver="canDeliver"
      :can-view-subscriptions="canViewSubscriptions"
      :is-vpn-purchase="isVpnPurchase"
      :vpn-quote="vpnQuote"
      :vpn-quote-loading="vpnQuoteLoading"
      :vpn-quote-failed="vpnQuoteFailed"
      :points-feedback="pointsFeedback"
      :redeem-error="redeemError"
      :changed-quote="changedQuote"
      :pending="Boolean(pending)"
      :needs-recovery="needsRecovery"
      :submitting="submitting"
      :can-confirm="canConfirm"
      :completed-order="inModalCompletedOrder"
      @update:quantity="val => (quantity = val)"
      @select-sku="handleModalSelectSku"
      @retry="loadDetail(productId)"
      @close="closeQuote"
      @confirm="confirm"
      @retry-pending="retryPending"
      @refresh-balance="readBalance"
      @refresh-vpn="refreshVpnQuote"
      @recharge="openRecharge"
      @view-assets="goTo('/commerce/my-assets')"
      @view-orders="goTo('/commerce/my-orders')"
      @view-subscriptions="goTo('/vpn/my-subscriptions')"
    />

    <card-use-dialog
      v-model="cardDialogVisible"
      mode="post-order"
      :order="completedResult"
      :can-deliver="canDeliver"
      @view-orders="goTo('/commerce/my-orders')"
      @view-detail="openCompletedOrderDetail"
    />

    <recharge-dialog
      v-if="canRecharge"
      v-model="rechargeOpen"
      :frozen="Boolean(balance?.id && balance.status !== 1)"
      :available-points="balance?.available ?? '0'"
      @credited="handleRechargeCredited"
    />
  </page-container>
</template>

<script setup lang="ts">
import { computed, onMounted, onScopeDispose, ref, watch } from 'vue';
import { useI18n } from 'vue-i18n';
import { useRoute, useRouter } from 'vue-router';
import { ElMessage } from 'element-plus';
import { Refresh, Search } from '@element-plus/icons-vue';
import { BladeBusinessError } from '@/axios';
import {
  getBuyerShopPolicy,
  getMyAsset,
  getShopCategories,
  getShopProduct,
  getShopProducts,
  getVpnPurchasePreview,
  redeem,
  type Category,
  type OrderDetail,
  type Product,
  type Redemption,
  type ShopSortOption,
  type Sku,
  type VpnPurchasePreview,
} from '@/api/commerce/selfService';
import PageContainer from '@/components/page-container/main.vue';
import ListPagination from '@/components/list-pagination/main.vue';
import CardUseDialog from './components/card-use-dialog.vue';
import RechargeDialog from './components/recharge-dialog.vue';
import ShopProductCard from './components/shop-product-card.vue';
import ShopRedemptionModal from './components/shop-redemption-modal.vue';
import { formatVpnAllowance } from './entitlementPresentation';
import {
  buildShopActiveFilterChips,
  deliveryTypeMeta,
  flattenShopShelfItems,
  formatEpoch,
  formatPoints,
  isCardSkuInStock,
  orderFulfillmentMeta,
  pointsShortfall,
  purchaseActionText,
  purchaseReasonText,
  remainingPoints,
  resolveCardMaxQuantity,
  resolveCategoryTotalCount,
  settlementRefundMeta,
  shopSortOptions,
  sortShopShelfItems,
  type ShopActiveFilterChip,
} from './selfServicePresentation';
import { usePagedList } from '@/composables/usePagedList';
import { useRemoteDetail } from '@/composables/useRemoteDetail';
import { useUserStore } from '@/store/user';
import { useCommerceAction } from './adminSupport';
import type { PaginationChange } from '@/types/list';

interface PendingRedemption {
  productId: string;
  unitPrice: string;
  request: Redemption;
}

const { t } = useI18n();
const route = useRoute();
const router = useRouter();
const user = useUserStore();
const canRedeem = useCommerceAction('shop:redeem');
const canViewBalance = useCommerceAction('me:assets');
const canDeliver = useCommerceAction('me:delivery');
const canRecharge = computed(() => user.permission?.['commerce:me:recharge'] === true);
const canViewSubscriptions = computed(() => user.permission?.['vpn:subscription:self'] === true);
const goTo = (path: string) => void router.push(path);
const openCompletedOrderDetail = (id: string) =>
  void router.push({ path: '/commerce/my-orders', query: { orderId: id } });

const {
  data: balance,
  loading: balanceLoading,
  load: loadBalance,
  clear: clearBalance,
} = useRemoteDetail(() => getMyAsset(true));
const readBalance = () => (canViewBalance.value ? loadBalance(undefined) : clearBalance());

const { data: shopPolicy, load: loadShopPolicy } = useRemoteDetail(getBuyerShopPolicy);

const storageKey = computed(() =>
  user.tenantId && user.userInfo?.userId
    ? `commerce-pending:${user.tenantId}:${user.userInfo.userId}`
    : ''
);
const pending = ref<PendingRedemption | null>(null);
const needsRecovery = ref(false);
const redeemError = ref('');
const submitting = ref(false);
const completedResult = ref<OrderDetail | null>(null);
const inModalCompletedOrder = ref<OrderDetail | null>(null);
const cardDialogVisible = ref(false);
const completedOrder = computed(() => completedResult.value?.order.order_no);
const completedServiceOrder = computed(() => completedResult.value?.item.delivery_type === 'SERVICE');
const completedCardOrder = computed(() => completedResult.value?.item.delivery_type === 'CARD');
const completedRefundMeta = computed(() =>
  settlementRefundMeta(completedResult.value?.order.settlement_status)
);
const completedRenewalLabel = computed(() => {
  const order = completedResult.value?.order;
  return order?.renewal_status || order?.reservation ? orderFulfillmentMeta(order).label : '';
});
const changedQuote = ref('');
const selected = ref<Sku | null>(null);
const quantity = ref(1);
const visible = ref(false);
const rechargeOpen = ref(false);
const productId = ref('');

const {
  data: vpnQuote,
  loading: vpnQuoteLoading,
  failed: vpnQuoteFailed,
  load: loadVpnQuote,
  clear: clearVpnQuote,
} = useRemoteDetail(getVpnPurchasePreview);
const isVpnPurchase = computed(() => selected.value?.vpn_purchase_preview === true);

const readPending = (key: string) => {
  pending.value = null;
  needsRecovery.value = false;
  if (!key) return;
  try {
    const stored = sessionStorage.getItem(key);
    if (!stored) return;
    const draft: PendingRedemption = JSON.parse(stored);
    if (
      /^[1-9]\d*$/.test(draft.productId) &&
      /^\d+$/.test(draft.unitPrice) &&
      /^[1-9]\d*$/.test(draft.request.sku_id) &&
      /^[1-9]\d*$/.test(draft.request.sale_revision) &&
      /^[\w-]{16,64}$/.test(draft.request.request_id) &&
      draft.request.settlement_method === 'POINTS' &&
      Number.isInteger(draft.request.quantity) &&
      draft.request.quantity >= 1 &&
      draft.request.quantity <= 100
    ) {
      pending.value = draft;
      needsRecovery.value = true;
    }
  } catch {
    return;
  }
};
watch(
  storageKey,
  key => {
    readPending(key);
    completedResult.value = null;
    inModalCompletedOrder.value = null;
    redeemError.value = '';
    selected.value = null;
    clearVpnQuote();
    visible.value = false;
    rechargeOpen.value = false;
    clearBalance();
  },
  { immediate: true }
);
watch(canViewBalance, allowed => {
  if (!allowed) clearBalance();
});

const initialQuery = (): {
  keyword: string;
  category_id: string;
  delivery_type: string;
  sort_by: ShopSortOption;
  only_redeemable: boolean;
} => ({ keyword: '', category_id: '', delivery_type: '', sort_by: 'default', only_redeemable: false });
const filters = ref(initialQuery());
const onlyRedeemable = computed({
  get: () => filters.value.only_redeemable,
  set: value => {
    filters.value.only_redeemable = value;
  },
});
const hasActiveFilters = computed(
  () =>
    filters.value.keyword !== '' ||
    filters.value.category_id !== '' ||
    filters.value.delivery_type !== '' ||
    filters.value.only_redeemable
);
const deliveryFilterOptions = computed(() => [
  { value: '', label: t('commerce.shop.allDeliveryTypes') },
  { value: 'SERVICE', label: deliveryTypeMeta('SERVICE').label },
  { value: 'CARD', label: deliveryTypeMeta('CARD').label },
  { value: 'FILE', label: deliveryTypeMeta('FILE').label },
]);
const sortOptions = computed(() => shopSortOptions());

const { data, page, loading, search, reset, load, changePage, changeSize } = usePagedList({
  createInitialQuery: initialQuery,
  fetcher: getShopProducts,
  resolveResponse: result => result,
});

const productSkus = (product: Product): Sku[] =>
  product.skus?.length ? product.skus : product.service_skus ?? [];

const isCardSkuSelectable = (product: Product, sku: Sku): boolean => {
  if (product.delivery_type === 'CARD') return isCardSkuInStock(sku);
  if (product.delivery_type === 'SERVICE') return sku.redeemable !== false;
  return true;
};

const cardQuotes = ref<Record<string, VpnPurchasePreview>>({});
const cardPrice = (sku: Sku) => cardQuotes.value[sku.id]?.points_price ?? sku.points_price;

const shelfItems = computed(() => flattenShopShelfItems(data.value));

const isItemAvailableOnShelf = (product: Product, sku: Sku): boolean => {
  if (!isCardSkuSelectable(product, sku)) return false;
  if (product.delivery_type === 'SERVICE' && sku.vpn_purchase_preview && cardQuotes.value[sku.id]?.reason) {
    return false;
  }
  return true;
};

const visibleShelfItems = computed(() =>
  sortShopShelfItems(
    shelfItems.value,
    filters.value.sort_by,
    item => (item.sku ? cardPrice(item.sku) : undefined),
    item => Boolean(item.sku && isItemAvailableOnShelf(item.product, item.sku))
  )
);

const fetchCardSkuPreview = async (sku: Sku, signal?: AbortSignal) => {
  if (!canRedeem.value || !storageKey.value || !sku.vpn_purchase_preview || !sku.redeemable) {
    return;
  }
  const keyAtStart = storageKey.value;
  try {
    const preview = await getVpnPurchasePreview(sku.id, signal);
    if (!signal?.aborted && storageKey.value === keyAtStart) {
      cardQuotes.value = { ...cardQuotes.value, [sku.id]: preview };
    }
  } catch {
    return;
  }
};

const activeVpnCardSkus = computed(() =>
  shelfItems.value
    .map(item => item.sku)
    .filter((sku): sku is Sku => Boolean(sku && sku.vpn_purchase_preview && sku.redeemable))
);

watch([activeVpnCardSkus, canRedeem, storageKey], async ([candidates, allowed, key], _, onCleanup) => {
  if (!allowed || !key) {
    cardQuotes.value = {};
    return;
  }
  const missing = candidates.filter(sku => !cardQuotes.value[sku.id]);
  if (!missing.length) return;
  const controller = new AbortController();
  onCleanup(() => controller.abort());
  for (let index = 0; index < missing.length && !controller.signal.aborted; index += 4) {
    await Promise.allSettled(
      missing.slice(index, index + 4).map(sku => fetchCardSkuPreview(sku, controller.signal))
    );
  }
});

const { data: categories, load: loadCategories } = useRemoteDetail(getShopCategories);
const categoryNames = computed(
  () => new Map(categories.value?.records.map(category => [category.id, category.name]))
);
const allCategoryCount = computed(() => resolveCategoryTotalCount(categories.value?.records));
const hasCategoryCount = (category: Category): boolean =>
  typeof category.product_count === 'number' &&
  Number.isInteger(category.product_count) &&
  category.product_count >= 0;
const activeCategoryTab = computed(() => filters.value.category_id || 'ALL');
const activeFilterChips = computed(() =>
  buildShopActiveFilterChips({
    categoryId: filters.value.category_id,
    categoryName: categoryNames.value.get(filters.value.category_id) ?? '',
    deliveryType: filters.value.delivery_type,
    onlyRedeemable: onlyRedeemable.value,
    keyword: filters.value.keyword,
  })
);
const shelfSummaryText = computed(() => {
  if (hasActiveFilters.value && allCategoryCount.value !== undefined) {
    return t('commerce.shop.shelfFilteredSummary', {
      visible: page.value.total,
      total: allCategoryCount.value,
    });
  }
  if (loading.value && page.value.total === 0) return '';
  return t('commerce.shop.shelfCountSummary', { total: page.value.total });
});

let keywordTimer = 0;
let suppressKeywordWatch = false;
const selectCategory = (categoryId: string) => {
  window.clearTimeout(keywordTimer);
  filters.value.category_id = categoryId;
  return search(filters.value);
};
const handleCategoryTabChange = (name: string | number) => {
  const next = name === 'ALL' ? '' : String(name);
  if (next !== filters.value.category_id) {
    void selectCategory(next);
  }
};
const selectDeliveryType = (deliveryType: string) => {
  window.clearTimeout(keywordTimer);
  filters.value.delivery_type = deliveryType;
  return search(filters.value);
};
const handleDeliverySegmentChange = (value: string | number) => {
  const next = String(value);
  if (next !== filters.value.delivery_type) {
    void selectDeliveryType(next);
  }
};
const selectSort = (sortBy: ShopSortOption) => {
  window.clearTimeout(keywordTimer);
  filters.value.sort_by = sortBy;
  return search(filters.value);
};
const handleSortChange = (value: ShopSortOption) => {
  if (value !== filters.value.sort_by) {
    void selectSort(value);
  }
};
const handleOnlyRedeemableChange = (value: boolean | string | number) => {
  window.clearTimeout(keywordTimer);
  filters.value.only_redeemable = Boolean(value);
  return search(filters.value);
};
const triggerImmediateSearch = () => {
  window.clearTimeout(keywordTimer);
  return search(filters.value);
};
const removeActiveFilter = (key: ShopActiveFilterChip['key']) => {
  if (key === 'category') return selectCategory('');
  if (key === 'delivery') return selectDeliveryType('');
  if (key === 'redeemable') return handleOnlyRedeemableChange(false);
  if (key === 'keyword') {
    window.clearTimeout(keywordTimer);
    suppressKeywordWatch = true;
    filters.value.keyword = '';
    return search(filters.value);
  }
};
watch(
  () => filters.value.keyword,
  (next, prev) => {
    if (suppressKeywordWatch) {
      suppressKeywordWatch = false;
      return;
    }
    if (next === prev) return;
    window.clearTimeout(keywordTimer);
    keywordTimer = window.setTimeout(() => {
      void search(filters.value);
    }, 300);
  }
);
onScopeDispose(() => {
  window.clearTimeout(keywordTimer);
});
const resetFilters = () => {
  window.clearTimeout(keywordTimer);
  suppressKeywordWatch = filters.value.keyword !== '';
  filters.value = initialQuery();
  return reset();
};

const syncProductQuery = (nextProductId?: string, nextSkuId?: string) => {
  if (typeof router.replace !== 'function') return;
  const currentQuery = { ...(route?.query ?? {}) };
  if (nextProductId) {
    currentQuery.product = nextProductId;
    if (nextSkuId) currentQuery.sku = nextSkuId;
    else delete currentQuery.sku;
  } else {
    delete currentQuery.product;
    delete currentQuery.sku;
  }
  void router.replace({ query: currentQuery });
};

const reload = () => {
  cardQuotes.value = {};
  return Promise.all([
    loadCategories(undefined),
    loadShopPolicy(undefined),
    load(),
    canViewBalance.value ? readBalance() : Promise.resolve(),
  ]);
};
const paginate = ({ currentPage, pageSize }: PaginationChange) =>
  pageSize === page.value.pageSize ? changePage(currentPage) : changeSize(pageSize);

const {
  data: detail,
  loading: detailLoading,
  failed: detailFailed,
  load: loadDetail,
  clear: clearDetail,
} = useRemoteDetail(getShopProduct);
const isCard = computed(() => detail.value?.product.delivery_type === 'CARD');
const isService = computed(() => detail.value?.product.delivery_type === 'SERVICE');

const maxQuantity = computed(() => {
  if (isVpnPurchase.value) return 1;
  if (isCard.value) return resolveCardMaxQuantity(selected.value);
  if (isService.value) {
    return selected.value?.redeemable ? selected.value.entitlement_version?.max_quantity ?? 0 : 0;
  }
  return 1;
});
const activeUnitPrice = computed(() => {
  if (!selected.value) return '';
  return isVpnPurchase.value
    ? vpnQuote.value?.points_price ?? selected.value.points_price
    : selected.value.points_price;
});
const quoteTotal = computed(() =>
  isVpnPurchase.value
    ? vpnQuote.value?.points_price ?? '—'
    : selected.value && Number.isInteger(quantity.value) && quantity.value > 0
      ? (BigInt(selected.value.points_price) * BigInt(quantity.value)).toString()
      : '—'
);
const projectedBalance = computed(() => {
  if (!balance.value || quoteTotal.value === '—') return null;
  return remainingPoints(balance.value.available, quoteTotal.value);
});
const pointsFeedback = computed(() => {
  if (!balance.value || quoteTotal.value === '—') return '';
  const shortfall = BigInt(quoteTotal.value) - BigInt(balance.value.available);
  return shortfall > 0n
    ? t('commerce.shop.insufficientPointsFeedback', { shortfall: shortfall.toString() })
    : '';
});
const canConfirm = computed(
  () =>
    canRedeem.value &&
    Boolean(storageKey.value) &&
    Boolean(selected.value) &&
    !pending.value &&
    !submitting.value &&
    !balanceLoading.value &&
    !pointsFeedback.value &&
    (!isVpnPurchase.value ||
      (Boolean(vpnQuote.value?.confirmation) &&
        Boolean(vpnQuote.value?.action) &&
        !vpnQuote.value?.reason)) &&
    Number.isInteger(quantity.value) &&
    quantity.value >= 1 &&
    quantity.value <= maxQuantity.value
);
let suppressQuantityErrorReset = false;
watch(quantity, () => {
  if (suppressQuantityErrorReset) {
    suppressQuantityErrorReset = false;
    return;
  }
  redeemError.value = '';
});

const open = async (id: string, preferredSkuId?: string, syncUrl = true) => {
  productId.value = id;
  selected.value = null;
  inModalCompletedOrder.value = null;
  clearVpnQuote();
  redeemError.value = '';
  changedQuote.value = '';
  visible.value = true;
  if (syncUrl) {
    syncProductQuery(id, preferredSkuId);
  }
  const loaded = await loadDetail(id);
  if (productId.value !== id) return loaded;
  if (!loaded || !loaded.product?.id) {
    if (syncUrl) {
      ElMessage.warning(t('commerce.shop.sharedProductUnavailable'));
      visible.value = false;
      syncProductQuery();
    }
    return loaded;
  }
  const candidate =
    (preferredSkuId && loaded.skus.find(sku => sku.id === preferredSkuId)) ||
    loaded.skus.find(sku => isCardSkuSelectable(loaded.product, sku)) ||
    loaded.skus[0];
  if (candidate) {
    void selectSku(candidate.id);
    if (syncUrl && loaded.skus.length > 1) {
      syncProductQuery(id, candidate.id);
    }
  }
  return loaded;
};

const closeQuote = () => {
  clearDetail();
  clearVpnQuote();
  selected.value = null;
  inModalCompletedOrder.value = null;
  syncProductQuery();
};
const refreshVpnQuote = () => {
  if (selected.value && isVpnPurchase.value) {
    redeemError.value = '';
    return loadVpnQuote(selected.value.id);
  }
};
const openRecharge = () => {
  if (canRecharge.value && !submitting.value) rechargeOpen.value = true;
};
const handleRechargeCredited = async () => {
  redeemError.value = '';
  await Promise.all([
    canViewBalance.value ? readBalance() : Promise.resolve(),
    refreshVpnQuote() ?? Promise.resolve(),
  ]);
};
const selectSku = (id: string) => {
  selected.value = detail.value?.skus.find(sku => sku.id === id) ?? null;
  redeemError.value = '';
  quantity.value = 1;
  clearVpnQuote();
  return Promise.all([readBalance(), refreshVpnQuote()]);
};
const handleModalSelectSku = (id: string) => {
  if (!detail.value || Boolean(pending.value) || submitting.value) return;
  void selectSku(id);
  if ((detail.value.skus?.length ?? 0) > 1) {
    syncProductQuery(detail.value.product.id, id);
  }
};
const openFromCard = (id: string, skuId?: string) => open(id, skuId, true);
const openCheckout = async (product: string, skuId: string) => {
  const loaded = await open(product, skuId, true);
  if (
    productId.value === product &&
    loaded?.skus.some(sku => sku.id === skuId && sku.redeemable !== false)
  ) {
    return selectSku(skuId);
  }
  return loaded;
};
const openServiceQuote = openCheckout;

const completeAttempt = (key: string) => {
  sessionStorage.removeItem(key);
  if (storageKey.value === key) {
    pending.value = null;
    needsRecovery.value = false;
  }
};
const redemptionMessages = computed<Partial<Record<number, string>>>(() => ({
  48208: t('commerce.shop.errInsufficientPoints'),
  48209: t('commerce.shop.errAccountFrozen'),
  48210: t('commerce.shop.errInsufficientStock'),
}));
const refreshAfterInsufficientStock = async (draft: PendingRedemption, key: string) => {
  const shouldRefreshDetail = visible.value && productId.value === draft.productId;
  const [latest] = await Promise.all([
    shouldRefreshDetail ? loadDetail(draft.productId) : Promise.resolve(null),
    load(),
  ]);
  if (
    !shouldRefreshDetail ||
    storageKey.value !== key ||
    !visible.value ||
    productId.value !== draft.productId
  ) {
    return;
  }
  if (latest) {
    const updated =
      latest.skus.find(sku => sku.id === draft.request.sku_id) ??
      latest.skus.find(sku => isCardSkuSelectable(latest.product, sku)) ??
      latest.skus[0] ??
      null;
    selected.value = updated;
    if (latest.product.delivery_type === 'CARD' && updated) {
      const nextMax = resolveCardMaxQuantity(updated);
      if (nextMax >= 1 && quantity.value > nextMax) {
        suppressQuantityErrorReset = true;
        quantity.value = nextMax;
      }
    }
  }
};
const submit = async (draft: PendingRedemption, key: string) => {
  submitting.value = true;
  completedResult.value = null;
  redeemError.value = '';
  try {
    const result = await redeem(draft.request);
    completeAttempt(key);
    if (storageKey.value !== key) return;
    completedResult.value = result;
    if (visible.value) {
      inModalCompletedOrder.value = result;
      selected.value = null;
      syncProductQuery();
    } else if (result.item.delivery_type === 'CARD' && canDeliver.value) {
      cardDialogVisible.value = true;
    }
    await Promise.all([load(), canViewBalance.value ? readBalance() : Promise.resolve()]);
  } catch (error) {
    if (storageKey.value !== key) return;
    if (
      error instanceof BladeBusinessError &&
      [400, 48202, 48203, 48205, 48206, 48207, 48208, 48209, 48210, 48214, 48215, 48218, 48219].includes(
        error.code
      )
    ) {
      completeAttempt(key);
      if (error.code === 48206 || error.code === 48219) {
        const latest = await open(draft.productId, draft.request.sku_id, true);
        if (storageKey.value !== key) return;
        const updated = latest?.skus.find(sku => sku.id === draft.request.sku_id);
        if (updated?.vpn_purchase_preview && updated.redeemable) {
          changedQuote.value = error.code === 48206 ? t('commerce.renewal.quoteChanged') : '';
          await selectSku(updated.id);
        } else {
          changedQuote.value = updated
            ? t('commerce.shop.quoteChangedWithCurrent', {
                oldPrice: draft.unitPrice,
                newPrice: updated.points_price,
              })
            : t('commerce.shop.quoteChangedUnavailable', { oldPrice: draft.unitPrice });
        }
      } else {
        redeemError.value = redemptionMessages.value[error.code] ?? error.message;
        if (error.code === 48208 && selected.value) {
          void readBalance();
        } else if (error.code === 48210) {
          await refreshAfterInsufficientStock(draft, key);
        }
      }
    } else {
      needsRecovery.value = true;
    }
  } finally {
    submitting.value = false;
  }
};
const confirm = () => {
  const key = storageKey.value;
  const sku = selected.value;
  if (!sku || !canConfirm.value) return;
  const preview = isVpnPurchase.value ? vpnQuote.value : null;
  const draft: PendingRedemption = {
    productId: productId.value,
    unitPrice: preview?.points_price ?? sku.points_price,
    request: {
      sku_id: sku.id,
      quantity: quantity.value,
      sale_revision: preview?.sale_revision ?? sku.sale_revision,
      settlement_method: 'POINTS',
      request_id: crypto.randomUUID(),
      ...(preview?.confirmation ? { confirmation: preview.confirmation } : {}),
    },
  };
  try {
    sessionStorage.setItem(key, JSON.stringify(draft));
  } catch {
    redeemError.value = t('commerce.shop.sessionStorageError');
    return;
  }
  pending.value = draft;
  return submit(draft, key);
};
const retryPending = () => {
  if (
    canRedeem.value &&
    needsRecovery.value &&
    pending.value &&
    storageKey.value &&
    !submitting.value
  ) {
    return submit(pending.value, storageKey.value);
  }
};

const openProductFromRoute = async () => {
  const rawProduct = route?.query?.product;
  const targetId = typeof rawProduct === 'string' ? rawProduct.trim() : '';
  if (!targetId) return;
  const rawSku = route?.query?.sku;
  const targetSku = typeof rawSku === 'string' ? rawSku.trim() : '';
  if (visible.value && productId.value === targetId) return;
  await open(targetId, targetSku || undefined, true);
};

watch(
  () => [route?.query?.product, route?.query?.sku] as const,
  ([nextProduct]) => {
    if (typeof nextProduct === 'string' && nextProduct.trim()) {
      void openProductFromRoute();
    }
  }
);

onMounted(async () => {
  await reload();
  await openProductFromRoute();
});
</script>

<style scoped>
.shop-alert {
  margin-bottom: var(--saber-space-4);
}

.shop-alert__body {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--saber-space-3);
}

.shop-alert__actions {
  display: flex;
  flex-wrap: wrap;
  gap: var(--saber-space-3);
}

.shop-shell {
  display: grid;
  gap: var(--saber-space-5);
}

.balance-pill {
  display: inline-flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--saber-space-3);
  padding: var(--saber-space-2) var(--saber-space-4);
  border: 1px solid var(--saber-border);
  border-radius: var(--saber-radius-surface);
  background: var(--saber-surface-muted);
}

.balance-pill__label {
  color: var(--saber-text-secondary);
  font-size: var(--saber-font-size-sm);
}

.balance-pill__value {
  color: var(--saber-text-primary);
  font-size: var(--saber-font-size-xl);
  font-weight: 600;
  line-height: var(--saber-line-height-tight);
}

.balance-pill__divider {
  width: 1px;
  height: 14px;
  background: var(--saber-border);
}

.balance-pill__actions {
  display: inline-flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--saber-space-2);
}

.balance-pill__actions .el-button + .el-button {
  margin-left: 0;
}

.shop-tab-label {
  display: inline-flex;
  align-items: center;
  gap: var(--saber-space-2);
}

.shop-toolbar {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: var(--saber-space-3);
}

.shop-toolbar__filters {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--saber-space-2);
  min-width: 0;
  max-width: 100%;
}

.shop-delivery-segmented {
  max-width: 100%;
}

.shop-toolbar__divider {
  width: 1px;
  height: 14px;
  background: var(--saber-border);
  flex-shrink: 0;
}

.shop-redeemable-switch {
  display: inline-flex;
  align-items: center;
  gap: var(--saber-space-2);
  color: var(--saber-text-secondary);
  font-size: var(--saber-font-size-xs);
  cursor: pointer;
  user-select: none;
  white-space: nowrap;
}

.shop-toolbar__controls {
  display: flex;
  flex: 0 1 auto;
  flex-wrap: wrap;
  align-items: center;
  justify-content: flex-end;
  gap: var(--saber-space-2);
  margin-left: auto;
  min-width: 0;
}

.shop-toolbar__controls .el-button {
  flex-shrink: 0;
}

.shop-toolbar__controls .el-button + .el-button {
  margin-left: 0;
}

.shop-search-input {
  flex: 0 1 200px;
  width: 200px;
  min-width: 160px;
}

.shop-result-count {
  color: var(--saber-text-secondary);
  font-size: var(--saber-font-size-xs);
  white-space: nowrap;
}

.shop-sort-select {
  flex: 0 0 156px;
  width: 156px;
}

.shop-active-filters {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--saber-space-2);
}

.shop-active-filters__label {
  color: var(--saber-text-tertiary);
  font-size: var(--saber-font-size-xs);
}

.shop-recovery-bar {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: var(--saber-space-3);
  padding: var(--saber-space-3) var(--saber-space-4);
  border: 1px solid var(--saber-border);
  border-radius: var(--saber-radius-control);
  background: var(--saber-surface-subtle);
}

.shop-product-grid,
.shop-skeleton-grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(min(100%, 300px), 1fr));
  gap: var(--saber-space-4);
}

.shop-skeleton-card {
  padding: var(--saber-space-4);
  border: 1px solid var(--saber-border);
  border-radius: var(--saber-radius-surface);
  background: var(--saber-surface);
}

.shop-pagination {
  padding-top: var(--saber-space-2);
}

.redemption-feedback {
  margin: 0;
  color: var(--saber-text-secondary);
  font-size: var(--saber-font-size-xs);
}

.redemption-error {
  color: var(--el-color-danger);
}

@media (max-width: 767px) {
  .shop-toolbar__divider {
    display: none;
  }

  .shop-delivery-segmented {
    overflow-x: auto;
  }

  .shop-toolbar__controls {
    width: 100%;
    margin-left: 0;
    justify-content: flex-start;
  }

  .shop-search-input {
    flex: 1 1 100%;
    width: 100%;
  }

  .shop-sort-select {
    flex: 1 1 160px;
    width: auto;
  }
}

@media (max-width: 640px) {
  .shop-product-grid,
  .shop-skeleton-grid {
    grid-template-columns: 1fr;
  }
}
</style>
