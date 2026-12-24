<template>
  <page-container
    layout="content"
    :title="t('commerce.shop.pageTitle')"
    :description="t('commerce.shop.pageDesc')"
    :show-breadcrumb="false"
  >
    <template v-if="canViewBalance" #actions>
      <div class="shop-header-actions">
        <button
          type="button"
          class="shop-balance-chip"
          :title="t('commerce.shop.pointsLedgerLink')"
          :aria-label="`${t('commerce.shop.availablePoints')} - ${t('commerce.shop.pointsLedgerLink')}`"
          @click="goTo('/commerce/my-assets')"
        >
          <el-icon class="shop-balance-chip__icon" aria-hidden="true">
            <Wallet />
          </el-icon>
          <span class="shop-balance-chip__label">{{ t('commerce.shop.availablePoints') }}</span>
          <span
            v-if="balanceLoading && !displayBalance"
            class="shop-balance-chip__skeleton"
            aria-hidden="true"
          />
          <strong
            v-else
            class="shop-balance-chip__value saber-mono"
            :class="{ 'shop-balance-chip__value--refreshing': balanceLoading }"
          >
            {{ formatBalanceMoney(displayBalance?.available) }}
          </strong>
          <el-icon class="shop-balance-chip__arrow" aria-hidden="true">
            <ArrowRight />
          </el-icon>
        </button>

        <div class="balance-pill__actions">
          <el-button
            v-if="canRecharge"
            type="primary"
            class="shop-recharge-btn"
            :icon="Plus"
            :disabled="submitting"
            @click="openRecharge"
          >
            {{ t('commerce.recharge.pay') }}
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
        <template v-if="categoriesLoading && !visibleCategories.length && showInitialSkeleton">
          <el-tab-pane
            v-for="(pillWidth, idx) in TAB_SKELETON_WIDTHS"
            :key="`tab-skeleton-${idx}`"
            :name="`__sk_${idx}`"
            disabled
          >
            <template #label>
              <span
                class="shop-tab-skeleton-pill"
                :style="{ width: pillWidth, '--shop-tab-delay': `${idx * 70}ms` }"
                aria-hidden="true"
              />
            </template>
          </el-tab-pane>
        </template>
        <el-tab-pane
          v-for="category in visibleCategories"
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

    <div class="shop-shell">
      <section class="shop-toolbar" :aria-label="t('commerce.shop.filterBarAria')">
        <div class="shop-toolbar__filters">
          <el-segmented
            :model-value="filters.delivery_type"
            :options="deliveryFilterOptions"
            :aria-label="t('commerce.shop.deliveryFilterAria')"
            class="shop-delivery-segmented"
            @change="handleDeliverySegmentChange"
          />

          <span class="shop-toolbar__divider" aria-hidden="true" />

          <label class="shop-redeemable-switch">
            <el-switch
              v-model="onlyRedeemable"
              size="small"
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
        <el-button link type="primary" size="small" @click="resetFilters">
          {{ t('commerce.shop.clearFilters') }}
        </el-button>
      </div>

      <div v-if="!visible && (redeemError || needsRecovery || directNeedsRecovery)" class="shop-recovery-bar" role="status">
        <span v-if="redeemError" class="redemption-error">{{ redeemError }}</span>
        <span v-else-if="directNeedsRecovery" class="redemption-feedback">
          {{ t('commerce.directPay.checkout.pendingRecoveryPrompt') }}
        </span>
        <span v-else class="redemption-feedback">{{ t('commerce.shop.recoveryPrompt') }}</span>
        <el-button
          v-if="(needsRecovery || directNeedsRecovery) && canRedeem"
          type="primary"
          plain
          size="small"
          :loading="submitting"
          @click="retryPending"
        >
          {{
            directNeedsRecovery
              ? t('commerce.directPay.checkout.resumePayment')
              : t('commerce.shop.confirmPendingResult')
          }}
        </el-button>
      </div>

      <div v-if="loading && !data.length" class="shop-skeleton-stage">
        <shop-product-skeleton
          v-if="showInitialSkeleton"
          :rows="2"
          :aria-label="t('common.loading')"
        />
      </div>

      <div v-else-if="visibleShelfItems.length" class="shop-grid-stage">
        <div v-if="loading" class="shop-refresh-bar" aria-hidden="true" />
        <div class="shop-product-grid" :class="{ 'shop-product-grid--refreshing': loading }">
          <shop-product-card
            v-for="item in visibleShelfItems"
            :key="item.key"
            :mode="item.mode"
            :product="item.product"
            :sku="item.sku"
            :skus="item.skus"
            :cover-url="item.coverUrl"
            :sku-previews="item.skuPreviews"
            :extra-sku-count="item.extraSkuCount"
            :min-price-fen="item.minPriceFen"
            :has-price-range="item.hasPriceRange"
            :display-title="item.displayTitle"
            :category-name="categoryNames.get(item.product.category_id) ?? ''"
            :quote="item.sku ? cardQuotes[item.sku.id] : null"
            :quotes="item.mode === 'grouped' && item.product.delivery_type === 'SERVICE' ? cardQuotesByItemKey[item.key] : undefined"
            :balance="balance"
            :can-redeem="canRedeem"
            :action-disabled="Boolean(pending) || Boolean(directPending) || submitting"
            :direct-pay-enabled="directPayAvailable"
            @open="payload => openFromCard(payload.productId, payload.skuId)"
          />
        </div>
      </div>

      <div v-else-if="!loading && failed && !visibleShelfItems.length" class="shop-error-state">
        <el-result
          status="error"
          :title="t('common.loadFailed')"
          :sub-title="t('common.loadFailedHint')"
        >
          <template #extra>
            <el-button type="primary" @click="reload">
              {{ t('common.reload') }}
            </el-button>
          </template>
        </el-result>
      </div>

      <el-empty
        v-else-if="!loading && !failed && !visibleShelfItems.length"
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
      v-if="redemptionModalMounted"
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
      :redeem-error-code="redeemErrorCode"
      :changed-quote="changedQuote"
      :pending="Boolean(pending) || Boolean(directPending)"
      :needs-recovery="needsRecovery || directNeedsRecovery"
      :submitting="submitting"
      :can-confirm="canConfirm"
      :completed-order="inModalCompletedOrder"
      :direct-pay-options="directPayOptions"
      :balance-pay-enabled="balancePayEnabled"
      :combo-pay-enabled="comboPayEnabled"
      :default-method="defaultPaymentMethod"
      :ordered-methods="orderedPaymentMethods"
      :settlement-choice="settlementChoice"
      :use-balance="useBalance"
      :mixed-breakdown="mixedBreakdown"
      :cash-out-of-range="cashOutOfRange"
      :direct-checkout="directCheckout"
      :direct-has-qr="Boolean(directQrValue)"
      :direct-qr-value="directQrValue"
      :direct-redirect-url="directRedirectUrl"
      :direct-qr-unavailable="directQrUnavailable"
      :direct-is-expired="directIsExpired"
      :direct-poll-failed="directPollFailed"
      :direct-poll-paused="directPollPaused"
      :direct-auto-polling="directAutoPolling"
      :direct-expires-at="directCheckout?.intent.expires_at ?? ''"
      :direct-formatted-countdown="directFormattedCountdown"
      :direct-cancelling="directCancelling"
      :direct-pending-recovery="directNeedsRecovery"
      @update:quantity="val => (quantity = val)"
      @update:settlement-choice="handleSettlementChoiceChange"
      @update:use-balance="handleUseBalanceChange"
      @select-sku="handleModalSelectSku"
      @retry="retryDetail"
      @close="closeQuote"
      @confirm="confirm"
      @retry-pending="retryPending"
      @refresh-balance="readBalance"
      @refresh-vpn="refreshVpnQuote"
      @recharge="openRecharge"
      @view-assets="goTo('/commerce/my-assets')"
      @view-orders="goTo('/commerce/my-orders')"
      @view-subscriptions="goTo('/vpn/my-subscriptions')"
      @open-direct-cashier="openDirectCashier"
      @cancel-direct-purchase="cancelDirectPurchaseIntent"
      @refresh-direct-status="refreshDirectStatus(false)"
      @reset-direct-checkout="resetDirectCheckout"
      @view-direct-records="viewDirectRecords"
    />

    <card-use-dialog
      v-if="cardDialogMounted"
      v-model="cardDialogVisible"
      mode="post-order"
      :order="completedResult"
      :can-deliver="canDeliver"
      @view-orders="goTo('/commerce/my-orders')"
      @view-detail="openCompletedOrderDetail"
    />

    <recharge-dialog
      v-if="canRecharge && rechargeMounted"
      v-model="rechargeOpen"
      :frozen="Boolean(balance?.id && balance.status !== 1)"
      :available-points="balance?.available ?? '0'"
      @credited="handleRechargeCredited"
      @refund-updated="handleRechargeCredited"
    />
  </page-container>
</template>

<script setup lang="ts">
import {
  computed,
  defineAsyncComponent,
  onActivated,
  onDeactivated,
  onMounted,
  onScopeDispose,
  ref,
  watch,
} from 'vue';
import { useI18n } from 'vue-i18n';
import { useRoute, useRouter } from 'vue-router';
import { ArrowRight, Plus, Refresh, Search, Wallet } from '@element-plus/icons-vue';
import { BladeBusinessError } from '@/axios';
import {
  cancelMyDirectPurchase,
  checkoutDirectPurchase,
  getDirectPayOptions,
  getMyDirectPurchase,
  type CheckoutDirectPurchaseInput,
  type CheckoutPaymentMethod,
  type DirectPayOptions,
  type DirectPurchase,
  type DirectPurchaseCheckout,
  type PaymentMethod,
  type RechargeTerminal,
} from '@/api/commerce/payment';
import {
  getBuyerShopPolicy,
  getMyAsset,
  getShopCategories,
  getShopProduct,
  getShopProducts,
  getVpnPurchasePreview,
  redeem,
  type Account,
  type Category,
  type OrderDetail,
  type Product,
  type ProductDetail,
  type Redemption,
  type ShopSortOption,
  type Sku,
  type VpnPurchasePreview,
} from '@/api/commerce/selfService';
import PageContainer from '@/components/page-container/main.vue';
import ListPagination from '@/components/list-pagination/main.vue';
import ShopProductCard from './components/shop-product-card.vue';
import ShopProductSkeleton from './components/shop-product-skeleton.vue';

const CardUseDialog = defineAsyncComponent(() => import('./components/card-use-dialog.vue'));
const RechargeDialog = defineAsyncComponent(() => import('./components/recharge-dialog.vue'));
const ShopRedemptionModal = defineAsyncComponent(
  () => import('./components/shop-redemption-modal.vue')
);
import {
  PAYMENT_FALLBACK_POLL_INTERVAL_MS,
  usePaymentRealtimeSync,
} from './composables/usePaymentRealtimeSync';
import { formatVpnAllowance } from './entitlementPresentation';
import { rechargeRedirect } from './rechargePresentation';
import {
  buildShopActiveFilterChips,
  computeMixedPayBreakdown,
  deliveryTypeMeta,
  formatBalanceMoney,
  formatEpoch,
  isCardSkuInStock,
  normalizeShelfDisplayMode,
  orderFulfillmentMeta,
  parseBigIntSafe,
  purchaseActionText,
  purchaseReasonText,
  remainingPoints,
  resolveCardMaxQuantity,
  resolveCategoryTotalCount,
  resolveCheckoutPaymentPolicy,
  resolveDefaultCheckoutMethod,
  settlementRefundMeta,
  shopSortOptions,
  sortShopShelfItems,
  toShopShelfItems,
  type ShopActiveFilterChip,
  type ShopShelfItem,
} from './selfServicePresentation';
import { usePagedList } from '@/composables/usePagedList';
import { useRemoteDetail } from '@/composables/useRemoteDetail';
import { useMyAssetStore } from '@/store/myAsset';
import { useUserStore } from '@/store/user';
import {
  confirmAction,
  notifyAction,
  showErrorMessage,
  showInfoMessage,
  showSuccessMessage,
  showWarningMessage,
  type NotifyActionButton,
} from '@/utils/feedback';
import { getAuthSession, isSessionCurrent } from '@/utils/session';
import { useCommerceAction } from './adminSupport';
import type { PaginationChange } from '@/types/list';

interface PendingRedemption {
  productId: string;
  unitPrice: string;
  request: Redemption;
}

interface PendingDirectPurchase {
  productId: string;
  request: CheckoutDirectPurchaseInput;
  intentId?: string;
}

const DIRECT_MAX_AUTO_POLLS = 120;
const DIRECT_POLL_FAILURE_THRESHOLD = 3;
const DIRECT_REQUEST_ID_PATTERN = /^[A-Za-z0-9_-]{16,128}$/;
const SKELETON_DELAY_MS = 180;
const TAB_SKELETON_WIDTHS = ['56px', '72px', '62px', '50px'];

const detectTerminal = (): RechargeTerminal =>
  (typeof navigator !== 'undefined' && /Android|iPhone|iPad|Mobile/i.test(navigator.userAgent)) ||
  (typeof window !== 'undefined' &&
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(max-width: 640px)').matches)
    ? 'MOBILE'
    : 'DESKTOP';

const generateDirectRequestId = (): string => {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  const timePart = Date.now().toString(36);
  const randPart = Math.random().toString(36).slice(2, 14);
  const combined = `dp_${timePart}_${randPart}`;
  return combined.length >= 16 ? combined : `${combined}0000000000000000`.slice(0, 16);
};

const { t } = useI18n();
const route = useRoute();
const router = useRouter();
const user = useUserStore();
const myAssetStore = useMyAssetStore();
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
const cachedBalance = ref<Account | null>(null);
watch(
  balance,
  next => {
    if (next) {
      cachedBalance.value = next;
      if (myAssetStore.account !== next) {
        myAssetStore.syncFromAccount(next);
      }
    }
  },
  { flush: 'sync' }
);
watch(
  () => myAssetStore.account,
  next => {
    if (!next || !canViewBalance.value) return;
    cachedBalance.value = next;
    if (balance.value !== next) {
      balance.value = next;
    }
  }
);
const displayBalance = computed(() => balance.value ?? cachedBalance.value);
const readBalance = () => {
  if (canViewBalance.value) return loadBalance(undefined);
  cachedBalance.value = null;
  clearBalance();
};

const { data: shopPolicy, load: loadShopPolicy } = useRemoteDetail(getBuyerShopPolicy);

const storageKey = computed(() =>
  user.tenantId && user.userInfo?.userId
    ? `commerce-pending:${user.tenantId}:${user.userInfo.userId}`
    : ''
);
const directStorageKey = computed(() =>
  user.tenantId && user.userInfo?.userId
    ? `commerce-direct-pending:${user.tenantId}:${user.userInfo.userId}`
    : ''
);
const pending = ref<PendingRedemption | null>(null);
const needsRecovery = ref(false);
const directPending = ref<PendingDirectPurchase | null>(null);
const directNeedsRecovery = ref(false);
const directPayOptions = ref<DirectPayOptions | null>(null);
const directPayOptionsLoading = ref(false);
const checkoutPolicy = computed(() => resolveCheckoutPaymentPolicy(directPayOptions.value));
const balancePayEnabled = computed(() => checkoutPolicy.value.balancePayEnabled);
const comboPayEnabled = computed(() => checkoutPolicy.value.comboPayEnabled);
const defaultPaymentMethod = computed(() => checkoutPolicy.value.defaultMethod);
const orderedPaymentMethods = computed(() => checkoutPolicy.value.orderedMethods);
const availableDirectMethods = computed<PaymentMethod[]>(
  () => checkoutPolicy.value.enabledDirectMethods
);
const directPayAvailable = computed(() => availableDirectMethods.value.length > 0);
const settlementChoice = ref<CheckoutPaymentMethod | ''>('BALANCE');
const userSelectedSettlement = ref(false);
const useBalance = ref(true);
const directCheckout = ref<DirectPurchaseCheckout | null>(null);
const directCancelling = ref(false);
const directPollFailed = ref(false);
const directPollPaused = ref(false);
const directPollFailureCount = ref(0);
const directAutoPollCount = ref(0);
const directDetailLoading = ref(false);
const directExpired = ref(false);
let directExpiryTimer = 0;
let directPollSequence = 0;
let directOptionsSequence = 0;
const redeemError = ref('');
const redeemErrorCode = ref(0);
const submitting = ref(false);
const vpnQuoteExpired = ref(false);
let vpnQuoteExpiryTimer = 0;
const completedResult = ref<OrderDetail | null>(null);
const inModalCompletedOrder = ref<OrderDetail | null>(null);
const cardDialogVisible = ref(false);
const cardDialogMounted = ref(false);
watch(
  cardDialogVisible,
  open => {
    if (open) cardDialogMounted.value = true;
  },
  { immediate: true }
);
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
const redemptionModalMounted = ref(false);
watch(
  visible,
  open => {
    if (open) redemptionModalMounted.value = true;
  },
  { immediate: true }
);
let lastNotifiedOrderNo = '';
watch(
  [completedOrder, visible],
  ([orderNo, isModalOpen]) => {
    if (!orderNo) {
      lastNotifiedOrderNo = '';
      return;
    }
    if (isModalOpen || lastNotifiedOrderNo === orderNo) return;
    lastNotifiedOrderNo = orderNo;
    const actions: NotifyActionButton[] = [];
    if (!completedRefundMeta.value && completedCardOrder.value && canDeliver.value) {
      actions.push({
        label: t('commerce.shop.useCardNow'),
        onClick: () => {
          cardDialogVisible.value = true;
        },
      });
    }
    actions.push({
      label: t('commerce.shop.viewMyOrders'),
      onClick: () => goTo('/commerce/my-orders'),
    });
    if (!completedRefundMeta.value && completedServiceOrder.value && canViewSubscriptions.value) {
      actions.push({
        label: t('commerce.shop.goToVpnSubscriptions'),
        onClick: () => goTo('/vpn/my-subscriptions'),
      });
    }
    notifyAction({
      key: `commerce-shop-completed-${orderNo}`,
      type: completedRefundMeta.value ? 'warning' : 'success',
      duration: 6000,
      title:
        completedRefundMeta.value?.label ??
        (completedRenewalLabel.value ||
          (completedServiceOrder.value
            ? t('commerce.shop.serviceOrderSuccess')
            : t('commerce.shop.redeemSuccess'))),
      message: t('commerce.shop.orderNoLabel', { orderNo }),
      actions,
    });
  }
);
const rechargeOpen = ref(false);
const rechargeMounted = ref(false);
watch(
  rechargeOpen,
  open => {
    if (open) rechargeMounted.value = true;
  },
  { immediate: true }
);
const productId = ref('');

const {
  data: vpnQuote,
  loading: vpnQuoteLoading,
  failed: vpnQuoteFailed,
  load: loadVpnQuote,
  clear: clearVpnQuote,
} = useRemoteDetail(getVpnPurchasePreview);
const isVpnPurchase = computed(() => selected.value?.vpn_purchase_preview === true);
const isZeroPayableUpgrade = computed(
  () =>
    isVpnPurchase.value &&
    vpnQuote.value?.action === 'upgrade' &&
    (vpnQuote.value?.payable_points ?? vpnQuote.value?.upgrade_credit?.payable_points) === '0'
);
const isUpgradeQuoteExpired = computed(() => {
  const expiresAt =
    vpnQuote.value?.quote_expires_at ?? vpnQuote.value?.upgrade_credit?.quote_expires_at ?? 0;
  return Boolean(
    isVpnPurchase.value &&
      vpnQuote.value?.action === 'upgrade' &&
      expiresAt > 0 &&
      (vpnQuoteExpired.value || Date.now() >= expiresAt * 1000)
  );
});
watch(
  () => [
    visible.value,
    vpnQuote.value?.quote_expires_at ?? vpnQuote.value?.upgrade_credit?.quote_expires_at ?? 0,
  ] as const,
  ([openModal, expiresAt]) => {
    if (vpnQuoteExpiryTimer) {
      window.clearTimeout(vpnQuoteExpiryTimer);
      vpnQuoteExpiryTimer = 0;
    }
    if (!openModal || !expiresAt || typeof window === 'undefined') {
      vpnQuoteExpired.value = false;
      return;
    }
    const remainingMs = expiresAt * 1000 - Date.now();
    if (remainingMs <= 0) {
      vpnQuoteExpired.value = true;
      return;
    }
    vpnQuoteExpired.value = false;
    vpnQuoteExpiryTimer = window.setTimeout(() => {
      vpnQuoteExpired.value = true;
      vpnQuoteExpiryTimer = 0;
    }, Math.min(remainingMs + 50, 2_147_483_647));
  },
  { immediate: true }
);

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
const readDirectPending = (key: string) => {
  directPending.value = null;
  directNeedsRecovery.value = false;
  if (!key) return;
  try {
    const stored = sessionStorage.getItem(key);
    if (!stored) return;
    const draft: PendingDirectPurchase = JSON.parse(stored);
    if (
      draft &&
      typeof draft === 'object' &&
      /^[1-9]\d*$/.test(draft.productId) &&
      draft.request &&
      /^[1-9]\d*$/.test(draft.request.sku_id) &&
      /^[1-9]\d*$/.test(draft.request.sale_revision) &&
      DIRECT_REQUEST_ID_PATTERN.test(draft.request.request_id) &&
      (draft.request.method === 'WECHAT' || draft.request.method === 'ALIPAY') &&
      Number.isInteger(draft.request.quantity) &&
      draft.request.quantity >= 1 &&
      draft.request.quantity <= 100
    ) {
      directPending.value = draft;
      directNeedsRecovery.value = true;
    }
  } catch {
    return;
  }
};

const stopDirectTimers = () => {
  if (directExpiryTimer) {
    window.clearTimeout(directExpiryTimer);
    directExpiryTimer = 0;
  }
};

const resetDirectPollingState = () => {
  directPollFailureCount.value = 0;
  directPollFailed.value = false;
  directPollPaused.value = false;
  directAutoPollCount.value = 0;
};

watch(
  storageKey,
  key => {
    readPending(key);
    readDirectPending(directStorageKey.value);
    stopDirectTimers();
    directCheckout.value = null;
    directPayOptions.value = null;
    completedResult.value = null;
    inModalCompletedOrder.value = null;
    redeemError.value = '';
    redeemErrorCode.value = 0;
    selected.value = null;
    clearVpnQuote();
    visible.value = false;
    rechargeOpen.value = false;
    cachedBalance.value = null;
    clearBalance();
  },
  { immediate: true }
);
watch(canViewBalance, allowed => {
  if (!allowed) {
    cachedBalance.value = null;
    clearBalance();
  }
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

const { data, page, loading, failed, search, reset, load, changePage, changeSize } = usePagedList({
  createInitialQuery: initialQuery,
  fetcher: getShopProducts,
  resolveResponse: result => result,
});

const showInitialSkeleton = ref(false);
let skeletonDelayTimer = 0;
const clearSkeletonDelayTimer = () => {
  if (skeletonDelayTimer) {
    window.clearTimeout(skeletonDelayTimer);
    skeletonDelayTimer = 0;
  }
};
watch(
  () => loading.value && data.value.length === 0,
  isInitialLoading => {
    clearSkeletonDelayTimer();
    if (!isInitialLoading) {
      showInitialSkeleton.value = false;
      return;
    }
    if (typeof window === 'undefined') {
      showInitialSkeleton.value = true;
      return;
    }
    skeletonDelayTimer = window.setTimeout(() => {
      skeletonDelayTimer = 0;
      if (loading.value && data.value.length === 0) {
        showInitialSkeleton.value = true;
      }
    }, SKELETON_DELAY_MS);
  },
  { immediate: true }
);

const productSkus = (product: Product): Sku[] =>
  product.skus?.length ? product.skus : product.service_skus ?? [];

const isCardSkuSelectable = (product: Product, sku: Sku): boolean => {
  if (product.delivery_type === 'CARD') return isCardSkuInStock(sku);
  if (product.delivery_type === 'SERVICE') return sku.redeemable !== false;
  return true;
};

const cardQuotes = ref<Record<string, VpnPurchasePreview>>({});
const cardQuotesMemo = new Map<string, { quotes: Record<string, VpnPurchasePreview>; refs: VpnPurchasePreview[] }>();
const cardQuotesByItemKey = computed<Record<string, Record<string, VpnPurchasePreview>>>(() => {
  const result: Record<string, Record<string, VpnPurchasePreview>> = {};
  const allQuotes = cardQuotes.value;
  const activeKeys = new Set<string>();
  for (const item of shelfItems.value) {
    if (item.mode !== 'grouped' || item.product.delivery_type !== 'SERVICE') continue;
    const vpnSkus = item.skus.filter(sku => sku.vpn_purchase_preview);
    if (!vpnSkus.length) continue;
    activeKeys.add(item.key);
    const nextRefs: VpnPurchasePreview[] = [];
    const subset: Record<string, VpnPurchasePreview> = {};
    for (const sku of vpnSkus) {
      const quote = allQuotes[sku.id];
      if (quote) {
        subset[sku.id] = quote;
        nextRefs.push(quote);
      }
    }
    const prev = cardQuotesMemo.get(item.key);
    if (
      prev &&
      prev.refs.length === nextRefs.length &&
      prev.refs.every((itemQuote, idx) => itemQuote === nextRefs[idx])
    ) {
      result[item.key] = prev.quotes;
    } else {
      cardQuotesMemo.set(item.key, { quotes: subset, refs: nextRefs });
      result[item.key] = subset;
    }
  }
  for (const key of cardQuotesMemo.keys()) {
    if (!activeKeys.has(key)) cardQuotesMemo.delete(key);
  }
  return result;
});
const cardPrice = (sku: Sku) => cardQuotes.value[sku.id]?.points_price ?? sku.points_price;

const shelfDisplayMode = computed(() =>
  normalizeShelfDisplayMode(shopPolicy.value?.shelf_display_mode)
);
const shelfItems = computed(() => toShopShelfItems(data.value, shelfDisplayMode.value));

const isItemAvailableOnShelf = (product: Product, sku: Sku): boolean => {
  if (!isCardSkuSelectable(product, sku)) return false;
  if (product.delivery_type === 'SERVICE' && sku.vpn_purchase_preview && cardQuotes.value[sku.id]?.reason) {
    return false;
  }
  return true;
};

const resolveShelfItemSortPrice = (item: ShopShelfItem): string | undefined => {
  if (item.mode === 'grouped' && item.skus.length > 0) {
    let minVal: bigint | null = null;
    for (const sku of item.skus) {
      const parsed = parseBigIntSafe(cardPrice(sku));
      if (parsed === null) continue;
      if (minVal === null || parsed < minVal) minVal = parsed;
    }
    return minVal !== null ? minVal.toString() : item.minPriceFen || undefined;
  }
  return item.sku ? cardPrice(item.sku) : item.minPriceFen || undefined;
};

const isShelfItemAvailable = (item: ShopShelfItem): boolean => {
  if (item.mode === 'grouped' && item.skus.length > 0) {
    return item.skus.some(sku => isItemAvailableOnShelf(item.product, sku));
  }
  return Boolean(item.sku && isItemAvailableOnShelf(item.product, item.sku));
};

const visibleShelfItems = computed(() =>
  sortShopShelfItems(
    shelfItems.value,
    filters.value.sort_by,
    resolveShelfItemSortPrice,
    isShelfItemAvailable
  )
);

const fetchCardSkuPreview = async (
  sku: Sku,
  signal?: AbortSignal
): Promise<{ skuId: string; preview: VpnPurchasePreview } | null> => {
  if (!canRedeem.value || !storageKey.value || !sku.vpn_purchase_preview || !sku.redeemable) {
    return null;
  }
  try {
    const preview = await getVpnPurchasePreview(sku.id, { signal, previewOnly: true });
    return { skuId: sku.id, preview };
  } catch {
    return null;
  }
};

const activeVpnCardSkus = computed(() => {
  const seen = new Set<string>();
  const result: Sku[] = [];
  for (const item of shelfItems.value) {
    const list = item.skus.length ? item.skus : item.sku ? [item.sku] : [];
    for (const sku of list) {
      if (!sku.vpn_purchase_preview || !sku.redeemable || seen.has(sku.id)) continue;
      seen.add(sku.id);
      result.push(sku);
    }
  }
  return result;
});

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
    const settled = await Promise.allSettled(
      missing.slice(index, index + 4).map(sku => fetchCardSkuPreview(sku, controller.signal))
    );
    if (controller.signal.aborted || storageKey.value !== key) return;
    const batchUpdates: Record<string, VpnPurchasePreview> = {};
    let hasUpdates = false;
    for (const outcome of settled) {
      if (outcome.status === 'fulfilled' && outcome.value) {
        batchUpdates[outcome.value.skuId] = outcome.value.preview;
        hasUpdates = true;
      }
    }
    if (hasUpdates) {
      cardQuotes.value = { ...cardQuotes.value, ...batchUpdates };
    }
  }
});

const {
  data: categories,
  loading: categoriesLoading,
  load: loadCategories,
} = useRemoteDetail(getShopCategories);
const cachedCategories = ref<Category[]>([]);
watch(
  () => categories.value?.records,
  records => {
    if (records) cachedCategories.value = records;
  }
);
watch(storageKey, () => {
  cachedCategories.value = [];
});
const visibleCategories = computed(() => categories.value?.records ?? cachedCategories.value);
const categoryNames = computed(
  () => new Map(visibleCategories.value.map(category => [category.id, category.name]))
);
const allCategoryCount = computed(() => resolveCategoryTotalCount(visibleCategories.value));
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
  const raw = String(name);
  if (raw.startsWith('__sk_')) return;
  const next = raw === 'ALL' ? '' : raw;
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
  clearSkeletonDelayTimer();
  if (vpnQuoteExpiryTimer) {
    window.clearTimeout(vpnQuoteExpiryTimer);
    vpnQuoteExpiryTimer = 0;
  }
  stopDirectTimers();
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

const loadDirectPayOptions = async () => {
  const keyAtStart = storageKey.value;
  if (!keyAtStart) {
    directPayOptions.value = null;
    return null;
  }
  const sequence = ++directOptionsSequence;
  directPayOptionsLoading.value = true;
  try {
    const result = await getDirectPayOptions(detectTerminal());
    if (sequence === directOptionsSequence && storageKey.value === keyAtStart) {
      directPayOptions.value = result;
    }
    return result;
  } catch {
    if (sequence === directOptionsSequence && storageKey.value === keyAtStart) {
      directPayOptions.value = null;
    }
    return null;
  } finally {
    if (sequence === directOptionsSequence) {
      directPayOptionsLoading.value = false;
    }
  }
};

const reload = () => {
  cardQuotes.value = {};
  return Promise.all([
    loadCategories(undefined),
    loadShopPolicy(undefined),
    loadDirectPayOptions(),
    load(),
    canViewBalance.value ? readBalance() : Promise.resolve(),
  ]);
};
const paginate = ({ currentPage, pageSize }: PaginationChange) =>
  pageSize === page.value.pageSize ? changePage(currentPage) : changeSize(pageSize);

let detailRequestSeq = 0;
let unavailableDetailSeq = 0;
const isProductUnavailableError = (error: unknown): boolean =>
  error instanceof BladeBusinessError &&
  (error.code === 404 || error.code === 48203 || error.code === 48207);

const {
  data: detail,
  loading: detailLoading,
  failed: detailFailed,
  load: loadDetail,
  clear: clearDetail,
} = useRemoteDetail(async (id: string) => {
  const seq = ++detailRequestSeq;
  try {
    return await getShopProduct(id);
  } catch (error) {
    if (seq === detailRequestSeq && isProductUnavailableError(error)) {
      unavailableDetailSeq = seq;
    }
    throw error;
  }
});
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
    ? (vpnQuote.value?.payable_points ?? vpnQuote.value?.points_price ?? '—')
    : selected.value && Number.isInteger(quantity.value) && quantity.value > 0
      ? (BigInt(selected.value.points_price) * BigInt(quantity.value)).toString()
      : '—'
);
const projectedBalance = computed(() => {
  if (!balance.value || quoteTotal.value === '—') return null;
  return remainingPoints(balance.value.available, quoteTotal.value);
});
const parsedBalance = computed(() => parseBigIntSafe(balance.value?.available));
const balanceKnown = computed(() => parsedBalance.value !== null);
const availableBalanceBigInt = computed(() =>
  parsedBalance.value !== null && parsedBalance.value > 0n ? parsedBalance.value : 0n
);
const totalQuoteBigInt = computed(() => {
  const parsed = parseBigIntSafe(quoteTotal.value);
  return parsed !== null && parsed > 0n ? parsed : 0n;
});
const balanceCoversAll = computed(
  () =>
    isZeroPayableUpgrade.value ||
    (totalQuoteBigInt.value > 0n && availableBalanceBigInt.value >= totalQuoteBigInt.value)
);
const effectiveUseBalance = computed(
  () =>
    comboPayEnabled.value &&
    !balanceCoversAll.value &&
    useBalance.value &&
    availableBalanceBigInt.value > 0n
);
const mixedBreakdown = computed(() =>
  computeMixedPayBreakdown(
    quoteTotal.value === '—' ? '0' : quoteTotal.value,
    balance.value?.available,
    effectiveUseBalance.value
  )
);
const cashOutOfRange = computed(() => {
  if (
    (settlementChoice.value !== 'WECHAT' && settlementChoice.value !== 'ALIPAY') ||
    !directPayOptions.value
  ) {
    return false;
  }
  const cash = parseBigIntSafe(mixedBreakdown.value.cashFen) ?? 0n;
  if (cash <= 0n) return false;
  const minFen = parseBigIntSafe(directPayOptions.value.min_amount_fen) ?? 1n;
  const maxFen = parseBigIntSafe(directPayOptions.value.max_amount_fen) ?? 100000000n;
  return cash < minFen || cash > maxFen;
});
const pointsFeedback = computed(() => {
  if (isZeroPayableUpgrade.value || quoteTotal.value === '0') return '';
  if (!balance.value || quoteTotal.value === '—') return '';
  const shortfall = BigInt(quoteTotal.value) - BigInt(balance.value.available);
  return shortfall > 0n
    ? t('commerce.shop.insufficientPointsFeedback', { shortfall: formatBalanceMoney(shortfall) })
    : '';
});
const isSettlementChoiceSelectable = (choice: CheckoutPaymentMethod | ''): boolean => {
  if (!choice) return false;
  if (isZeroPayableUpgrade.value) {
    return choice === 'BALANCE';
  }
  if (choice === 'BALANCE') {
    return (
      balancePayEnabled.value &&
      orderedPaymentMethods.value.some(item => item.method === 'BALANCE' && item.enabled) &&
      (!balanceKnown.value || balanceCoversAll.value)
    );
  }
  return availableDirectMethods.value.includes(choice);
};
const syncDefaultSettlement = (forceRecommend = false) => {
  if (isZeroPayableUpgrade.value) {
    settlementChoice.value = 'BALANCE';
    userSelectedSettlement.value = false;
    return;
  }
  if (
    !forceRecommend &&
    userSelectedSettlement.value &&
    isSettlementChoiceSelectable(settlementChoice.value)
  ) {
    return;
  }
  settlementChoice.value = resolveDefaultCheckoutMethod(
    checkoutPolicy.value,
    balanceKnown.value
      ? balanceCoversAll.value
      : checkoutPolicy.value.defaultMethod === 'BALANCE'
  );
  if (forceRecommend) {
    userSelectedSettlement.value = false;
  }
};
const handleSettlementChoiceChange = (choice: CheckoutPaymentMethod | '') => {
  userSelectedSettlement.value = true;
  settlementChoice.value = choice;
  redeemError.value = '';
  redeemErrorCode.value = 0;
};
const handleUseBalanceChange = (value: boolean) => {
  useBalance.value = value;
  redeemError.value = '';
  redeemErrorCode.value = 0;
};
watch([balanceKnown, balanceCoversAll, checkoutPolicy, isZeroPayableUpgrade], () => {
  if (directCheckout.value) return;
  syncDefaultSettlement(false);
});
const canConfirm = computed(() => {
  const baseValid =
    canRedeem.value &&
    Boolean(storageKey.value) &&
    Boolean(selected.value) &&
    !pending.value &&
    !directPending.value &&
    !submitting.value &&
    (!canViewBalance.value || !balanceLoading.value) &&
    (!isVpnPurchase.value ||
      (Boolean(vpnQuote.value?.confirmation) &&
        Boolean(vpnQuote.value?.action) &&
        !vpnQuote.value?.reason &&
        redeemErrorCode.value !== 48246 &&
        !isUpgradeQuoteExpired.value)) &&
    Number.isInteger(quantity.value) &&
    quantity.value >= 1 &&
    quantity.value <= maxQuantity.value;
  if (!baseValid) return false;
  if (settlementChoice.value === 'BALANCE') {
    return (balancePayEnabled.value || isZeroPayableUpgrade.value) && !balanceLoading.value && !pointsFeedback.value;
  }
  if (settlementChoice.value !== 'WECHAT' && settlementChoice.value !== 'ALIPAY') {
    return false;
  }
  const cashFen = parseBigIntSafe(mixedBreakdown.value.cashFen) ?? 0n;
  return (
    directPayAvailable.value &&
    availableDirectMethods.value.includes(settlementChoice.value) &&
    cashFen > 0n &&
    !cashOutOfRange.value
  );
});
let suppressQuantityErrorReset = false;
watch(quantity, () => {
  if (suppressQuantityErrorReset) {
    suppressQuantityErrorReset = false;
    return;
  }
  redeemError.value = '';
});

const applyLoadedDetail = (
  loaded: ProductDetail | null,
  preferredSkuId?: string,
  syncUrl = false
) => {
  if (!loaded || !loaded.product?.id) return;
  const candidate =
    (preferredSkuId && loaded.skus.find(sku => sku.id === preferredSkuId)) ||
    loaded.skus.find(sku => isCardSkuSelectable(loaded.product, sku)) ||
    loaded.skus[0];
  if (candidate) {
    void selectSku(candidate.id);
    if (syncUrl && loaded.skus.length > 1) {
      syncProductQuery(loaded.product.id, candidate.id);
    }
  }
  if (directPending.value?.productId === loaded.product.id && directPending.value.intentId) {
    void resumeDirectIntentById(directPending.value.intentId);
  }
};

const open = async (id: string, preferredSkuId?: string, syncUrl = true) => {
  productId.value = id;
  selected.value = null;
  inModalCompletedOrder.value = null;
  userSelectedSettlement.value = false;
  useBalance.value = true;
  clearVpnQuote();
  redeemError.value = '';
  redeemErrorCode.value = 0;
  changedQuote.value = '';
  visible.value = true;
  const optionsPromise = loadDirectPayOptions();
  if (syncUrl) {
    syncProductQuery(id, preferredSkuId);
  }
  const seqAtOpen = detailRequestSeq + 1;
  const [loaded] = await Promise.all([loadDetail(id), optionsPromise]);
  if (productId.value !== id) return loaded;
  if (!loaded || !loaded.product?.id) {
    const confirmedUnavailable =
      (loaded && !loaded.product?.id) || unavailableDetailSeq === seqAtOpen;
    if (syncUrl && confirmedUnavailable) {
      showWarningMessage(t('commerce.shop.sharedProductUnavailable'));
      visible.value = false;
      syncProductQuery();
    }
    return loaded;
  }
  applyLoadedDetail(loaded, preferredSkuId, syncUrl);
  return loaded;
};

const retryDetail = async () => {
  const id = productId.value;
  if (!id) return;
  const rawSku = route?.query?.sku;
  const preferredSkuId = typeof rawSku === 'string' ? rawSku.trim() : undefined;
  const [loaded] = await Promise.all([loadDetail(id), loadDirectPayOptions()]);
  if (productId.value !== id) return;
  applyLoadedDetail(loaded, preferredSkuId, false);
};

const closeQuote = () => {
  stopDirectTimers();
  directPollSequence += 1;
  directCheckout.value = null;
  resetDirectPollingState();
  if (directPending.value) {
    directNeedsRecovery.value = true;
  }
  clearDetail();
  clearVpnQuote();
  selected.value = null;
  inModalCompletedOrder.value = null;
  syncProductQuery();
};
const refreshVpnQuote = () => {
  if (selected.value && isVpnPurchase.value) {
    redeemError.value = '';
    redeemErrorCode.value = 0;
    return loadVpnQuote(selected.value.id);
  }
};
const openRecharge = () => {
  if (canRecharge.value && !submitting.value) rechargeOpen.value = true;
};
const handleRechargeCredited = async () => {
  redeemError.value = '';
  redeemErrorCode.value = 0;
  userSelectedSettlement.value = false;
  await Promise.all([
    canViewBalance.value ? readBalance() : Promise.resolve(),
    loadDirectPayOptions(),
    refreshVpnQuote() ?? Promise.resolve(),
  ]);
  syncDefaultSettlement(true);
};
const selectSku = (id: string) => {
  selected.value = detail.value?.skus.find(sku => sku.id === id) ?? null;
  redeemError.value = '';
  redeemErrorCode.value = 0;
  quantity.value = 1;
  userSelectedSettlement.value = false;
  useBalance.value = true;
  directCheckout.value = null;
  stopDirectTimers();
  resetDirectPollingState();
  clearVpnQuote();
  syncDefaultSettlement(true);
  return Promise.all([readBalance(), refreshVpnQuote()]);
};
const handleModalSelectSku = (id: string) => {
  if (!detail.value || Boolean(pending.value) || Boolean(directPending.value) || Boolean(directCheckout.value) || submitting.value) return;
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
  48246: t('commerce.renewal.accountFrozen'),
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
  redeemErrorCode.value = 0;
  try {
    const result = await redeem(draft.request);
    completeAttempt(key);
    if (storageKey.value !== key) return;
    cardQuotes.value = {};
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
      [
        400,
        48202,
        48203,
        48205,
        48206,
        48207,
        48208,
        48209,
        48210,
        48214,
        48215,
        48218,
        48219,
        48237,
        48238,
        48239,
        48240,
        48241,
        48242,
        48246,
      ].includes(error.code)
    ) {
      completeAttempt(key);
      if (error.code === 48237 || error.code === 48238) {
        await loadDirectPayOptions();
        if (storageKey.value !== key) return;
        if (error.code === 48238) {
          useBalance.value = false;
        }
        userSelectedSettlement.value = false;
        syncDefaultSettlement(true);
        redeemError.value =
          error.code === 48237
            ? directPayAvailable.value
              ? t('commerce.shop.balanceDisabledHint')
              : t('commerce.shop.noPaymentMethodsAvailable')
            : t('commerce.shop.comboDisabledHint');
        showWarningMessage(t('commerce.shop.methodsRefreshedNotice'));
      } else if (error.code === 48239) {
        redeemErrorCode.value = 48239;
        changedQuote.value = t('commerce.renewal.upgradeQuoteExpired');
        showWarningMessage(changedQuote.value);
        await refreshVpnQuote();
      } else if (error.code === 48241 || error.code === 48242) {
        redeemErrorCode.value = error.code;
        redeemError.value =
          error.code === 48241
            ? t('commerce.renewal.pendingRenewalsMustRefund')
            : t('commerce.renewal.downgradePending');
        await refreshVpnQuote();
      } else if (error.code === 48246) {
        redeemErrorCode.value = 48246;
        redeemError.value = t('commerce.renewal.accountFrozen');
        const skuId = selected.value?.id;
        if (skuId) delete cardQuotes.value[skuId];
        await refreshVpnQuote();
        if (storageKey.value === key && !vpnQuote.value?.reason) {
          redeemErrorCode.value = 48246;
          redeemError.value = t('commerce.renewal.accountFrozen');
        }
      } else if (error.code === 48206 || error.code === 48219) {
        const latest = await open(draft.productId, draft.request.sku_id, true);
        if (storageKey.value !== key) return;
        const updated = latest?.skus.find(sku => sku.id === draft.request.sku_id);
        if (updated?.vpn_purchase_preview && updated.redeemable) {
          changedQuote.value = error.code === 48206 ? t('commerce.renewal.quoteChanged') : '';
          if (changedQuote.value) showWarningMessage(changedQuote.value);
          await selectSku(updated.id);
        } else {
          changedQuote.value = updated
            ? t('commerce.shop.quoteChangedWithCurrent', {
                oldPrice: formatBalanceMoney(draft.unitPrice),
                newPrice: formatBalanceMoney(updated.points_price),
              })
            : t('commerce.shop.quoteChangedUnavailable', {
                oldPrice: formatBalanceMoney(draft.unitPrice),
              });
          showWarningMessage(changedQuote.value);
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
const completeDirectAttempt = (key: string) => {
  try {
    sessionStorage.removeItem(key);
  } catch {
    // 忽略浏览器存储移除异常
  }
  if (directStorageKey.value === key) {
    directPending.value = null;
    directNeedsRecovery.value = false;
  }
};

const directInstruction = computed(() => directCheckout.value?.instruction);
const directQrValue = computed(() =>
  directInstruction.value?.kind === 'QR' ? directInstruction.value.value?.trim() ?? '' : ''
);
const directRedirectUrl = computed(() => rechargeRedirect(directCheckout.value));
const directQrUnavailable = computed(
  () => directInstruction.value?.kind === 'QR' && !directQrValue.value
);
const isDirectIntentExpired = (intent?: DirectPurchase | null): boolean => {
  if (!intent || intent.intent_state !== 'UNPAID' || !intent.expires_at) return false;
  if (directExpired.value) return true;
  const expiresMs = Date.parse(intent.expires_at);
  return Number.isFinite(expiresMs) && Date.now() >= expiresMs;
};
const directIsExpired = computed(() => isDirectIntentExpired(directCheckout.value?.intent));
const directFormattedCountdown = computed(() => {
  const intent = directCheckout.value?.intent;
  if (!intent || intent.intent_state !== 'UNPAID' || !intent.expires_at) return '';
  const expiresMs = Date.parse(intent.expires_at);
  if (!Number.isFinite(expiresMs)) return '';
  const total = Math.max(0, Math.floor((expiresMs - Date.now()) / 1000));
  if (total <= 0) return '';
  const hours = Math.floor(total / 3600);
  const minutes = Math.floor((total % 3600) / 60);
  const seconds = total % 60;
  const pad = (val: number) => String(val).padStart(2, '0');
  return hours > 0 ? `${hours}:${pad(minutes)}:${pad(seconds)}` : `${pad(minutes)}:${pad(seconds)}`;
});
const shouldAutoPollDirect = (checkout?: DirectPurchaseCheckout | null): boolean => {
  const intent = checkout?.intent;
  if (!intent || isDirectIntentExpired(intent)) return false;
  return intent.intent_state === 'UNPAID' || intent.intent_state === 'PAID_PENDING_FULFILL';
};
const directAutoPolling = computed(() => shouldAutoPollDirect(directCheckout.value));

const startDirectTimers = () => {
  stopDirectTimers();
  const intent = directCheckout.value?.intent;
  const expiresMs = intent?.expires_at ? Date.parse(intent.expires_at) : 0;
  const remainingMs = Number.isFinite(expiresMs) && expiresMs > 0 ? expiresMs - Date.now() : 0;
  directExpired.value = Boolean(intent?.intent_state === 'UNPAID' && expiresMs > 0 && remainingMs <= 0);
  if (typeof window === 'undefined') return;
  if (intent?.intent_state === 'UNPAID' && remainingMs > 0) {
    directExpiryTimer = window.setTimeout(() => {
      directExpired.value = true;
      directExpiryTimer = 0;
    }, Math.min(remainingMs + 50, 2_147_483_647));
  }
};

const tickDirectPoll = () => {
  const isHidden = typeof document !== 'undefined' && document.hidden;
  if (!visible.value || isHidden || !directCheckout.value) return;
  if (
    directDetailLoading.value ||
    directPollPaused.value ||
    !shouldAutoPollDirect(directCheckout.value)
  ) {
    return;
  }
  if (directAutoPollCount.value >= DIRECT_MAX_AUTO_POLLS) {
    directPollPaused.value = true;
    return;
  }
  directAutoPollCount.value += 1;
  if (directAutoPollCount.value >= DIRECT_MAX_AUTO_POLLS) {
    directPollPaused.value = true;
  }
  void refreshDirectStatus(true);
};

usePaymentRealtimeSync({
  bizType: 'DIRECT_PURCHASE',
  bizId: () => directCheckout.value?.intent.id ?? directPending.value?.intentId ?? '',
  tenantId: () => getAuthSession()?.tenantId ?? '',
  active: () =>
    Boolean(visible.value && (directCheckout.value?.intent.id || directPending.value?.intentId)),
  shouldPoll: () =>
    Boolean(
      directCheckout.value && shouldAutoPollDirect(directCheckout.value) && !directPollPaused.value
    ),
  isLoading: () => directDetailLoading.value,
  onRefresh: () => refreshDirectStatus(true),
  onPoll: tickDirectPoll,
  fallbackIntervalMs: PAYMENT_FALLBACK_POLL_INTERVAL_MS,
});

const applyDirectCheckoutResult = async (result: DirectPurchaseCheckout, key: string) => {
  const state = result.intent.intent_state;
  if (state === 'COMPLETED') {
    stopDirectTimers();
    completeDirectAttempt(key);
    if (directStorageKey.value !== key) return;
    cardQuotes.value = {};
    if (result.order) {
      directCheckout.value = null;
      completedResult.value = result.order;
      if (visible.value) {
        inModalCompletedOrder.value = result.order;
        selected.value = null;
        syncProductQuery();
      } else if (result.order.item.delivery_type === 'CARD' && canDeliver.value) {
        cardDialogVisible.value = true;
      }
    } else {
      directCheckout.value = result;
    }
    await Promise.all([load(), canViewBalance.value ? readBalance() : Promise.resolve()]);
    return;
  }

  if (state === 'FALLBACK_CREDITED' || state === 'CLOSED') {
    stopDirectTimers();
    completeDirectAttempt(key);
    if (directStorageKey.value !== key) return;
    directCheckout.value = result;
    if (state === 'FALLBACK_CREDITED') {
      await Promise.all([load(), canViewBalance.value ? readBalance() : Promise.resolve()]);
    }
    return;
  }

  directNeedsRecovery.value = false;
  directCheckout.value = result;
  startDirectTimers();
};

const refreshDirectStatus = async (background = false) => {
  const id = directCheckout.value?.intent.id ?? directPending.value?.intentId;
  const key = directStorageKey.value;
  if (!id || !key || directDetailLoading.value) return;
  const sequence = ++directPollSequence;
  directDetailLoading.value = true;
  if (!background) {
    resetDirectPollingState();
  }
  try {
    const result = await getMyDirectPurchase(id);
    if (sequence === directPollSequence && directStorageKey.value === key) {
      directPollFailureCount.value = 0;
      directPollFailed.value = false;
      await applyDirectCheckoutResult(result, key);
    }
  } catch {
    if (sequence === directPollSequence && directStorageKey.value === key) {
      if (background) {
        directPollFailureCount.value += 1;
        if (directPollFailureCount.value >= DIRECT_POLL_FAILURE_THRESHOLD) {
          directPollFailed.value = true;
        }
      } else {
        directPollFailed.value = true;
      }
    }
  } finally {
    if (sequence === directPollSequence) {
      directDetailLoading.value = false;
    }
  }
};

const resumeDirectIntentById = async (intentId: string) => {
  const key = directStorageKey.value;
  if (!intentId || !key) return;
  resetDirectPollingState();
  try {
    const result = await getMyDirectPurchase(intentId);
    if (directStorageKey.value !== key) return;
    await applyDirectCheckoutResult(result, key);
  } catch {
    return;
  }
};

const openDirectCashier = () => {
  const url = directRedirectUrl.value;
  if (!url) return;
  const opened = window.open(url, '_blank', 'noopener,noreferrer');
  if (!opened) {
    window.location.assign(url);
  }
};

const cancelDirectPurchaseIntent = async (intent: DirectPurchase) => {
  const key = directStorageKey.value;
  const generation = getAuthSession()?.generation;
  const isContextStale = () =>
    (generation ? !isSessionCurrent(generation) : false) || directStorageKey.value !== key;
  if (!key || directCancelling.value || submitting.value) return;
  const confirmed = await confirmAction({
    title: t('commerce.directPay.checkout.cancelPayment'),
    message: t('commerce.directPay.checkout.confirmCancel'),
    type: 'warning',
    danger: true,
    confirmText: t('commerce.directPay.checkout.cancelPayment'),
    cancelText: t('common.cancel'),
  });
  if (!confirmed || isContextStale()) return;
  directCancelling.value = true;
  try {
    const updated = await cancelMyDirectPurchase(intent.id);
    if (isContextStale()) return;
    if (updated.intent_state === 'CLOSED') {
      stopDirectTimers();
      completeDirectAttempt(key);
      directCheckout.value = { intent: updated };
      showSuccessMessage(t('commerce.directPay.checkout.cancelSuccess'));
      if (canViewBalance.value) void readBalance();
    } else {
      showInfoMessage(t('commerce.directPay.checkout.cancelAlreadyPaid'));
      await refreshDirectStatus(false);
    }
  } catch (error) {
    if ((error instanceof Error && error.name === 'StaleSessionError') || isContextStale()) {
      return;
    }
    if (error instanceof BladeBusinessError && (error.code === 48236 || error.code === 48205)) {
      showInfoMessage(t('commerce.directPay.checkout.cancelAlreadyPaid'));
      await refreshDirectStatus(false);
    } else {
      const message =
        error instanceof BladeBusinessError ? error.message : t('errors.http.requestFailed');
      showErrorMessage(message || t('errors.http.requestFailed'));
    }
  } finally {
    directCancelling.value = false;
  }
};

const resetDirectCheckout = () => {
  stopDirectTimers();
  directPollSequence += 1;
  directCheckout.value = null;
  resetDirectPollingState();
  if (directStorageKey.value) {
    completeDirectAttempt(directStorageKey.value);
  }
  redeemError.value = '';
  redeemErrorCode.value = 0;
  changedQuote.value = '';
  userSelectedSettlement.value = false;
  if (canViewBalance.value) void readBalance();
  void loadDirectPayOptions().then(() => syncDefaultSettlement(true));
};

const viewDirectRecords = (intent?: DirectPurchase) => {
  visible.value = false;
  void router.push({
    path: '/commerce/my-orders',
    query: {
      view: 'direct',
      ...(intent?.id ? { id: intent.id } : {}),
    },
  });
};

const submitDirectCheckout = async (draft: PendingDirectPurchase, key: string) => {
  if (draft.intentId) {
    await resumeDirectIntentById(draft.intentId);
    return;
  }
  submitting.value = true;
  completedResult.value = null;
  redeemError.value = '';
  redeemErrorCode.value = 0;
  changedQuote.value = '';
  resetDirectPollingState();
  try {
    const result = await checkoutDirectPurchase(draft.request);
    if (directStorageKey.value !== key) return;
    const updatedDraft: PendingDirectPurchase = { ...draft, intentId: result.intent.id };
    directPending.value = updatedDraft;
    try {
      sessionStorage.setItem(key, JSON.stringify(updatedDraft));
    } catch {
      // 存储更新失败不影响当前收银台展示
    }
    await applyDirectCheckoutResult(result, key);
  } catch (error) {
    if (directStorageKey.value !== key) return;
    if (
      error instanceof BladeBusinessError &&
      [
        400,
        48202,
        48203,
        48205,
        48206,
        48207,
        48208,
        48209,
        48210,
        48214,
        48215,
        48218,
        48219,
        48233,
        48234,
        48235,
        48236,
        48237,
        48238,
        48239,
        48240,
        48241,
        48242,
        48246,
      ].includes(error.code)
    ) {
      completeDirectAttempt(key);
      if (error.code === 48239) {
        redeemErrorCode.value = 48239;
        changedQuote.value = t('commerce.renewal.upgradeQuoteExpired');
        showWarningMessage(changedQuote.value);
        await refreshVpnQuote();
      } else if (error.code === 48241 || error.code === 48242) {
        redeemErrorCode.value = error.code;
        redeemError.value =
          error.code === 48241
            ? t('commerce.renewal.pendingRenewalsMustRefund')
            : t('commerce.renewal.downgradePending');
        await refreshVpnQuote();
      } else if (error.code === 48246) {
        redeemErrorCode.value = 48246;
        redeemError.value = t('commerce.renewal.accountFrozen');
        const skuId = selected.value?.id;
        if (skuId) delete cardQuotes.value[skuId];
        await refreshVpnQuote();
        if (directStorageKey.value === key && !vpnQuote.value?.reason) {
          redeemErrorCode.value = 48246;
          redeemError.value = t('commerce.renewal.accountFrozen');
        }
      } else if (error.code === 48234) {
        await Promise.all([
          readBalance(),
          loadDirectPayOptions(),
          refreshVpnQuote() ?? Promise.resolve(),
        ]);
        if (directStorageKey.value !== key) return;
        userSelectedSettlement.value = false;
        if (balancePayEnabled.value === true || isZeroPayableUpgrade.value) {
          settlementChoice.value = 'BALANCE';
          changedQuote.value = t('commerce.directPay.checkout.balanceSufficientRedirect');
          showWarningMessage(changedQuote.value);
        } else {
          syncDefaultSettlement(true);
          redeemError.value = directPayAvailable.value
            ? t('commerce.shop.balanceDisabledHint')
            : t('commerce.shop.noPaymentMethodsAvailable');
          showWarningMessage(t('commerce.shop.methodsRefreshedNotice'));
        }
      } else if (error.code === 48237 || error.code === 48238) {
        await loadDirectPayOptions();
        if (directStorageKey.value !== key) return;
        if (error.code === 48238) {
          useBalance.value = false;
        }
        userSelectedSettlement.value = false;
        syncDefaultSettlement(error.code === 48237);
        redeemError.value =
          error.code === 48237
            ? directPayAvailable.value
              ? t('commerce.shop.balanceDisabledHint')
              : t('commerce.shop.noPaymentMethodsAvailable')
            : t('commerce.shop.comboDisabledHint');
        showWarningMessage(t('commerce.shop.methodsRefreshedNotice'));
      } else if (error.code === 48206 || error.code === 48219) {
        const [latest] = await Promise.all([
          open(draft.productId, draft.request.sku_id, true),
          canViewBalance.value ? readBalance() : Promise.resolve(),
        ]);
        if (directStorageKey.value !== key) return;
        const updated = latest?.skus.find(sku => sku.id === draft.request.sku_id);
        if (updated) {
          selected.value = updated;
        }
        changedQuote.value = t('commerce.directPay.checkout.balanceOrPriceChanged');
        showWarningMessage(changedQuote.value);
      } else if (error.code === 48233) {
        await loadDirectPayOptions();
        if (directStorageKey.value !== key) return;
        userSelectedSettlement.value = false;
        syncDefaultSettlement(true);
        redeemError.value = error.message || t('commerce.directPay.checkout.directPayUnavailable');
      } else {
        redeemError.value = redemptionMessages.value[error.code] ?? error.message;
        if (error.code === 48208 && canViewBalance.value) {
          void readBalance();
        } else if (error.code === 48210) {
          await refreshAfterInsufficientStock(
            {
              productId: draft.productId,
              unitPrice: selected.value?.points_price ?? '0',
              request: {
                sku_id: draft.request.sku_id,
                quantity: draft.request.quantity,
                sale_revision: draft.request.sale_revision,
                settlement_method: 'POINTS',
                request_id: draft.request.request_id,
              },
            },
            storageKey.value
          );
        }
      }
    } else {
      directNeedsRecovery.value = true;
    }
  } finally {
    submitting.value = false;
  }
};

const confirmDirectPay = () => {
  const key = directStorageKey.value;
  const sku = selected.value;
  if (
    !key ||
    !sku ||
    !canConfirm.value ||
    (settlementChoice.value !== 'WECHAT' && settlementChoice.value !== 'ALIPAY')
  ) {
    return;
  }
  const preview = isVpnPurchase.value ? vpnQuote.value : null;
  const draft: PendingDirectPurchase = {
    productId: productId.value,
    request: {
      sku_id: sku.id,
      quantity: quantity.value,
      sale_revision: preview?.sale_revision ?? sku.sale_revision,
      use_balance: effectiveUseBalance.value,
      expected_balance_points: mixedBreakdown.value.balancePoints,
      expected_cash_amount_fen: mixedBreakdown.value.cashFen,
      method: settlementChoice.value,
      terminal: detectTerminal(),
      request_id: generateDirectRequestId(),
      ...(preview?.confirmation ? { confirmation: preview.confirmation } : {}),
    },
  };
  try {
    sessionStorage.setItem(key, JSON.stringify(draft));
  } catch {
    redeemError.value = t('commerce.shop.sessionStorageError');
    return;
  }
  directPending.value = draft;
  return submitDirectCheckout(draft, key);
};

const confirm = () => {
  if (
    !isZeroPayableUpgrade.value &&
    (settlementChoice.value === 'WECHAT' || settlementChoice.value === 'ALIPAY')
  ) {
    return confirmDirectPay();
  }
  if (
    settlementChoice.value !== 'BALANCE' ||
    (!balancePayEnabled.value && !isZeroPayableUpgrade.value)
  ) {
    return;
  }
  const key = storageKey.value;
  const sku = selected.value;
  if (!sku || !canConfirm.value) return;
  const preview = isVpnPurchase.value ? vpnQuote.value : null;
  const draft: PendingRedemption = {
    productId: productId.value,
    unitPrice: preview?.payable_points ?? preview?.points_price ?? sku.points_price,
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
    directNeedsRecovery.value &&
    directPending.value &&
    directStorageKey.value &&
    !submitting.value
  ) {
    if (
      directPending.value.intentId &&
      (!visible.value || productId.value !== directPending.value.productId)
    ) {
      return open(directPending.value.productId, directPending.value.request.sku_id, true);
    }
    return submitDirectCheckout(directPending.value, directStorageKey.value);
  }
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

let shopDeactivated = false;

onDeactivated(() => {
  shopDeactivated = true;
  stopDirectTimers();
});

onActivated(() => {
  if (shopDeactivated) {
    shopDeactivated = false;
    if (canViewBalance.value) {
      if (myAssetStore.account) {
        cachedBalance.value = myAssetStore.account;
        if (balance.value !== myAssetStore.account) {
          balance.value = myAssetStore.account;
        }
      }
      void myAssetStore.ensureLoaded();
    }
  }
  if (visible.value && directCheckout.value && shouldAutoPollDirect(directCheckout.value)) {
    startDirectTimers();
  }
});

onMounted(async () => {
  await reload();
  await openProductFromRoute();
});
</script>

<style scoped>
.shop-shell {
  display: grid;
  gap: var(--saber-space-5);
}

.shop-header-actions {
  display: inline-flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--saber-space-2);
}

.shop-balance-chip {
  box-sizing: border-box;
  display: inline-flex;
  align-items: center;
  gap: var(--saber-space-2);
  height: var(--saber-control-height);
  padding: 0 var(--saber-space-3);
  border: 1px solid var(--saber-border);
  border-radius: var(--saber-radius-control);
  background: var(--saber-surface);
  box-shadow: var(--saber-shadow);
  color: var(--saber-text-primary);
  cursor: pointer;
  transition:
    border-color var(--saber-motion-fast) ease,
    background-color var(--saber-motion-fast) ease;

  &:hover {
    border-color: var(--saber-border-strong);
    background: var(--saber-surface-muted);
  }

  &:focus-visible {
    outline: none;
    box-shadow: var(--saber-focus-ring);
  }
}

.shop-balance-chip__icon {
  color: var(--saber-text-tertiary);
  font-size: var(--saber-font-size-base);
}

.shop-balance-chip__label {
  color: var(--saber-text-secondary);
  font-size: var(--saber-font-size-xs);
  white-space: nowrap;
}

.shop-balance-chip__value {
  color: var(--saber-text-primary);
  font-size: var(--saber-font-size-base);
  font-weight: 600;
  line-height: 1;
  transition: opacity var(--saber-motion-fast) ease;
}

.shop-balance-chip__value--refreshing {
  opacity: 0.56;
}

.shop-balance-chip__skeleton {
  position: relative;
  display: inline-block;
  width: 56px;
  height: 14px;
  overflow: hidden;
  border-radius: var(--saber-radius-xs);
  background-color: color-mix(in srgb, var(--saber-text-primary) 8%, var(--saber-surface));

  &::after {
    content: '';
    position: absolute;
    inset: 0;
    background: linear-gradient(
      108deg,
      transparent 22%,
      color-mix(in srgb, var(--saber-surface) 78%, transparent) 50%,
      transparent 78%
    );
    transform: translateX(-120%);
    animation: shop-shimmer-sweep 1.6s var(--saber-nav-ease) infinite;
  }
}

.shop-balance-chip__arrow {
  color: var(--saber-text-tertiary);
  font-size: var(--saber-font-size-xs);
  transition:
    transform var(--saber-motion-fast) ease,
    color var(--saber-motion-fast) ease;
}

.shop-balance-chip:hover .shop-balance-chip__arrow {
  color: var(--saber-text-secondary);
  transform: translateX(2px);
}

.balance-pill__actions {
  display: inline-flex;
  align-items: center;
}

.shop-recharge-btn {
  height: var(--saber-control-height);
}

.shop-tab-label {
  display: inline-flex;
  align-items: center;
  gap: var(--saber-space-2);
}

.shop-tab-skeleton-pill {
  position: relative;
  display: inline-block;
  height: 14px;
  overflow: hidden;
  border-radius: var(--saber-radius-round);
  background-color: color-mix(in srgb, var(--saber-text-primary) 8%, var(--saber-surface));

  &::after {
    content: '';
    position: absolute;
    inset: 0;
    background: linear-gradient(
      108deg,
      transparent 22%,
      color-mix(in srgb, var(--saber-surface) 78%, transparent) 50%,
      transparent 78%
    );
    transform: translateX(-120%);
    animation: shop-shimmer-sweep 1.6s var(--saber-nav-ease) infinite;
    animation-delay: var(--shop-tab-delay, 0ms);
  }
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

.shop-skeleton-stage {
  min-height: 240px;
}

.shop-grid-stage {
  position: relative;
}

.shop-refresh-bar {
  position: absolute;
  top: 0;
  left: 0;
  right: 0;
  z-index: 2;
  height: 2px;
  overflow: hidden;
  border-radius: var(--saber-radius-round);
  background: color-mix(in srgb, var(--el-color-primary) 16%, transparent);

  &::after {
    content: '';
    position: absolute;
    inset: 0;
    width: 36%;
    background: linear-gradient(90deg, transparent, var(--el-color-primary), transparent);
    animation: shop-refresh-glide 1.05s var(--saber-nav-ease) infinite;
  }
}

.shop-product-grid {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: var(--saber-space-4);
  animation: shop-grid-enter var(--saber-motion-fast) var(--saber-nav-ease) both;
  transition: opacity var(--saber-motion-fast) ease;
}

.shop-product-grid--refreshing {
  opacity: 0.56;
  pointer-events: none;
}

.shop-error-state {
  padding: var(--saber-space-6) var(--saber-space-4);
  border: 1px solid var(--saber-border);
  border-radius: var(--saber-radius-surface);
  background: var(--saber-surface);
}

:global(html.dark) .shop-balance-chip__skeleton::after,
:global(html.dark) .shop-tab-skeleton-pill::after {
  background: linear-gradient(
    108deg,
    transparent 22%,
    color-mix(in srgb, var(--saber-text-primary) 9%, transparent) 50%,
    transparent 78%
  );
}

@keyframes shop-shimmer-sweep {
  0% {
    transform: translateX(-120%);
  }

  100% {
    transform: translateX(120%);
  }
}

@keyframes shop-refresh-glide {
  0% {
    transform: translateX(-100%);
  }

  100% {
    transform: translateX(280%);
  }
}

@keyframes shop-grid-enter {
  from {
    opacity: 0;
    transform: translateY(4px);
  }

  to {
    opacity: 1;
    transform: translateY(0);
  }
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
  color: var(--saber-status-danger-text);
}

@media (max-width: 1200px) {
  .shop-product-grid {
    grid-template-columns: repeat(3, minmax(0, 1fr));
  }
}

@media (max-width: 860px) {
  .shop-product-grid {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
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

@media (max-width: 560px) {
  .shop-product-grid {
    grid-template-columns: minmax(0, 1fr);
  }
}

@media (prefers-reduced-motion: reduce) {
  .shop-balance-chip__skeleton::after,
  .shop-tab-skeleton-pill::after,
  .shop-refresh-bar::after,
  .shop-product-grid {
    animation: none;
  }

  .shop-balance-chip,
  .shop-balance-chip__arrow,
  .shop-balance-chip__value,
  .shop-product-grid {
    transition: none;
  }
}
</style>
