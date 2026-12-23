import dayjs from 'dayjs';
import type { TagProps } from 'element-plus';
import type { StatusTabItem, StatusTone } from '@/types/primitives';
import type { EntrySource } from '@/api/commerce/asset';
import type { FulfillmentStatus } from '@/api/commerce/fulfillment';
import type {
  CheckoutMethodOption,
  CheckoutPaymentMethod,
  DefaultCheckoutMethod,
  DirectPayOptions,
  DirectPurchase,
  DirectPurchaseState,
  PaymentMethod,
} from '@/api/commerce/payment';
import type {
  Category,
  Order,
  OrderDetail,
  OrderStatusCounts,
  Product,
  SettlementMethod,
  ShelfDisplayMode,
  ShopSortOption,
  Sku,
  StockDisplayMode,
  StockStatus,
  VpnPurchasePreview,
} from '@/api/commerce/selfService';
import { t } from '@/lang';
import {
  fenToYuanInput,
  formatBalanceMoney,
  formatSignedBalanceMoney,
  nonNegativeYuanTextToFen,
  parseBigIntSafe,
  yuanTextToFen,
} from './money';

export {
  fenToYuanInput,
  formatBalanceMoney,
  formatSignedBalanceMoney,
  nonNegativeYuanTextToFen,
  parseBigIntSafe,
  yuanTextToFen,
};

export const DEFAULT_SHELF_DISPLAY_MODE: ShelfDisplayMode = 'flat';
export const MAX_GROUPED_SKU_PREVIEWS = 4;

export interface ShopShelfSkuPreview {
  sku: Sku;
  coverUrl: string;
  priceFen: string;
  hasOwnCover: boolean;
}

export interface ShopShelfItem {
  key: string;
  mode: ShelfDisplayMode;
  product: Product;
  sku: Sku | null;
  defaultSku: Sku | null;
  skus: Sku[];
  displayTitle: string;
  isMultiSkuFlattened: boolean;
  coverUrl: string;
  minPriceFen: string;
  maxPriceFen: string;
  hasPriceRange: boolean;
  skuPreviews: ShopShelfSkuPreview[];
  extraSkuCount: number;
}

export interface ShopActiveFilterChip {
  key: 'category' | 'delivery' | 'redeemable' | 'keyword';
  label: string;
}

export interface ShopSortOptionMeta {
  value: ShopSortOption;
  label: string;
}

export const shopSortOptions = (): ShopSortOptionMeta[] => [
  { value: 'default', label: t('commerce.shop.sortDefault') },
  { value: 'price_asc', label: t('commerce.shop.sortPriceAsc') },
  { value: 'price_desc', label: t('commerce.shop.sortPriceDesc') },
];

/**
 * 汇总买家分类可售商品总数；仅当所有类目均具备有效非负整数计数时返回总和，否则优雅降级返回 undefined。
 */
export const resolveCategoryTotalCount = (records?: Category[] | null): number | undefined => {
  if (!records || !records.length) return undefined;
  let total = 0;
  for (const item of records) {
    if (
      typeof item.product_count !== 'number' ||
      !Number.isInteger(item.product_count) ||
      item.product_count < 0
    ) {
      return undefined;
    }
    total += item.product_count;
  }
  return total;
};

/**
 * 按固定顺序构建货架当前已激活的筛选条件标签。
 */
export const buildShopActiveFilterChips = (params: {
  categoryId: string;
  categoryName: string;
  deliveryType: string;
  onlyRedeemable: boolean;
  keyword: string;
}): ShopActiveFilterChip[] => {
  const chips: ShopActiveFilterChip[] = [];
  if (params.categoryId) {
    chips.push({
      key: 'category',
      label: t('commerce.shop.activeFilterCategory', {
        name: params.categoryName || params.categoryId,
      }),
    });
  }
  if (params.deliveryType) {
    chips.push({
      key: 'delivery',
      label: t('commerce.shop.activeFilterDelivery', {
        label: deliveryTypeMeta(params.deliveryType).label,
      }),
    });
  }
  if (params.onlyRedeemable) {
    chips.push({
      key: 'redeemable',
      label: t('commerce.shop.onlyRedeemable'),
    });
  }
  const trimmedKeyword = params.keyword.trim();
  if (trimmedKeyword) {
    chips.push({
      key: 'keyword',
      label: t('commerce.shop.activeFilterKeyword', { keyword: trimmedKeyword }),
    });
  }
  return chips;
};

/**
 * 在当前页内对平铺货架项执行纯 BigInt 稳定次序衔接：
 * - default：可用/可兑项优先，售罄或不可兑项沉底，同组维持原顺序；
 * - price_asc / price_desc：按 BigInt 整数分单价升降序，异常或空价排后，同价维持原顺序。
 */
export const sortShopShelfItems = (
  items: ShopShelfItem[],
  sortBy: ShopSortOption,
  resolvePrice: (item: ShopShelfItem) => string | undefined,
  isAvailable: (item: ShopShelfItem) => boolean
): ShopShelfItem[] => {
  if (items.length <= 1) return items.slice();
  return items
    .map((item, index) => ({
      item,
      index,
      available: isAvailable(item),
      price: parseBigIntSafe(resolvePrice(item)),
    }))
    .sort((a, b) => {
      if (sortBy === 'price_asc' || sortBy === 'price_desc') {
        if (a.price === null && b.price === null) return a.index - b.index;
        if (a.price === null) return 1;
        if (b.price === null) return -1;
        if (a.price !== b.price) {
          const cmp = a.price < b.price ? -1 : 1;
          return sortBy === 'price_asc' ? cmp : -cmp;
        }
        return a.index - b.index;
      }
      const rankA = a.available ? 0 : 1;
      const rankB = b.available ? 0 : 1;
      if (rankA !== rankB) return rankA - rankB;
      return a.index - b.index;
    })
    .map(entry => entry.item);
};

/**
 * 归一化买家端货架展示模式：仅 'grouped' 生效，其余值（含空值与未配置租户）统一回退 'flat' 兼容老习惯。
 */
export const normalizeShelfDisplayMode = (mode?: string | null): ShelfDisplayMode =>
  mode === 'grouped' ? 'grouped' : DEFAULT_SHELF_DISPLAY_MODE;

const resolveProductSkus = (product: Product): Sku[] =>
  product.skus?.length ? product.skus : product.service_skus ?? [];

const isShelfSkuSelectable = (product: Product, sku: Sku): boolean => {
  if (product.delivery_type === 'CARD') return isCardSkuInStock(sku);
  if (product.delivery_type === 'SERVICE') return sku.redeemable !== false;
  return true;
};

/**
 * 解析规格最终生效封面地址：SKU 生效地址 -> SKU 专属地址 -> 商品主图，并经安全 URL 校验过滤非法协议。
 */
export const resolveEffectiveSkuCover = (
  sku?: Pick<Sku, 'effective_cover_url' | 'cover_url'> | null,
  product?: Pick<Product, 'cover_url'> | null
): string => {
  const candidates = [sku?.effective_cover_url, sku?.cover_url, product?.cover_url];
  for (const candidate of candidates) {
    const safe = resolveSafeCoverUrl(candidate);
    if (safe) return safe;
  }
  return '';
};

const resolvePriceBoundsFen = (
  skus: Sku[],
  product: Product
): { minPriceFen: string; maxPriceFen: string; hasPriceRange: boolean } => {
  let minVal: bigint | null = null;
  let maxVal: bigint | null = null;
  for (const sku of skus) {
    const price = parseBigIntSafe(sku.points_price);
    if (price === null) continue;
    if (minVal === null || price < minVal) minVal = price;
    if (maxVal === null || price > maxVal) maxVal = price;
  }
  if (minVal !== null && maxVal !== null) {
    return {
      minPriceFen: minVal.toString(),
      maxPriceFen: maxVal.toString(),
      hasPriceRange: minVal !== maxVal,
    };
  }
  const fallbackMin = parseBigIntSafe(product.min_points_price);
  const fallbackMax = parseBigIntSafe(product.max_points_price) ?? fallbackMin;
  if (fallbackMin !== null && fallbackMax !== null) {
    return {
      minPriceFen: fallbackMin.toString(),
      maxPriceFen: fallbackMax.toString(),
      hasPriceRange: fallbackMin !== fallbackMax,
    };
  }
  return { minPriceFen: '', maxPriceFen: '', hasPriceRange: false };
};

/**
 * 将商品列表平铺为按规格展示的货架条目（flat 默认模式）：
 * - 单 SKU 或无 SKU 商品直接渲染 1 张卡片；
 * - 多 SKU 商品按规格展开为独立 4:3 卡片并各自使用规格生效封面。
 */
export const flattenShopShelfItems = (products: Product[]): ShopShelfItem[] => {
  const items: ShopShelfItem[] = [];
  for (const product of products) {
    const skus = resolveProductSkus(product);
    if (skus.length <= 1) {
      const sku = skus[0] ?? null;
      const priceFen = sku?.points_price ?? product.min_points_price ?? '';
      items.push({
        key: sku ? `${product.id}:${sku.id}` : product.id,
        mode: 'flat',
        product,
        sku,
        defaultSku: sku,
        skus: sku ? [sku] : [],
        displayTitle: product.name,
        isMultiSkuFlattened: false,
        coverUrl: resolveEffectiveSkuCover(sku, product),
        minPriceFen: priceFen,
        maxPriceFen: priceFen,
        hasPriceRange: false,
        skuPreviews: [],
        extraSkuCount: 0,
      });
      continue;
    }
    for (const sku of skus) {
      const priceFen = sku.points_price ?? '';
      items.push({
        key: `${product.id}:${sku.id}`,
        mode: 'flat',
        product,
        sku,
        defaultSku: sku,
        skus: [sku],
        displayTitle: sku.name ? `${product.name} · ${sku.name}` : product.name,
        isMultiSkuFlattened: true,
        coverUrl: resolveEffectiveSkuCover(sku, product),
        minPriceFen: priceFen,
        maxPriceFen: priceFen,
        hasPriceRange: false,
        skuPreviews: [],
        extraSkuCount: 0,
      });
    }
  }
  return items;
};

/**
 * 将商品列表聚合为按商品展示的货架条目（grouped 模式）：
 * - 每个商品渲染为 1 张 4:3 卡片，展示最低起价与价格区间标记；
 * - 底部提供最多 4 个规格的 4:3 微缩图预览项及超出计数 extraSkuCount。
 */
export const groupShopShelfItems = (products: Product[]): ShopShelfItem[] => {
  const items: ShopShelfItem[] = [];
  for (const product of products) {
    const skus = resolveProductSkus(product);
    const defaultSku = skus.find(sku => isShelfSkuSelectable(product, sku)) ?? skus[0] ?? null;
    const { minPriceFen, maxPriceFen, hasPriceRange } = resolvePriceBoundsFen(skus, product);
    const skuPreviews: ShopShelfSkuPreview[] = skus
      .slice(0, MAX_GROUPED_SKU_PREVIEWS)
      .map(sku => ({
        sku,
        coverUrl: resolveEffectiveSkuCover(sku, product),
        priceFen: sku.points_price ?? '',
        hasOwnCover: Boolean(resolveSafeCoverUrl(sku.cover_url)),
      }));
    const extraSkuCount = Math.max(0, skus.length - MAX_GROUPED_SKU_PREVIEWS);
    const coverUrl =
      skus.length === 1
        ? resolveEffectiveSkuCover(skus[0], product)
        : resolveSafeCoverUrl(product.cover_url) ||
          resolveEffectiveSkuCover(defaultSku, product) ||
          skuPreviews.find(preview => Boolean(preview.coverUrl))?.coverUrl ||
          '';

    items.push({
      key: product.id,
      mode: 'grouped',
      product,
      sku: defaultSku,
      defaultSku,
      skus,
      displayTitle: product.name,
      isMultiSkuFlattened: false,
      coverUrl,
      minPriceFen,
      maxPriceFen,
      hasPriceRange,
      skuPreviews,
      extraSkuCount,
    });
  }
  return items;
};

/**
 * 按租户货架展示模式统一转换买家货架条目（缺省与非法值回退 'flat'）。
 */
export const toShopShelfItems = (
  products: Product[],
  mode?: ShelfDisplayMode | string | null
): ShopShelfItem[] =>
  normalizeShelfDisplayMode(mode) === 'grouped'
    ? groupShopShelfItems(products)
    : flattenShopShelfItems(products);

/**
 * 校验并返回安全的商品封面访问地址，拒绝非 http/https 与非本站相对路径。
 */
export const resolveSafeCoverUrl = (raw?: string | null): string => {
  const trimmed = (raw ?? '').trim();
  if (!trimmed) return '';
  if (trimmed.startsWith('/blade-commerce/') || trimmed.startsWith('/blade-resource/')) {
    return trimmed;
  }
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:' ? parsed.href : '';
  } catch {
    return '';
  }
};

export interface StatusBadgeMeta {
  label: string;
  tagType: TagProps['type'];
  hint?: string;
}

export const ENTRY_SOURCE_META: Record<EntrySource | 'DIRECT_PAY', StatusBadgeMeta> = {
  RECHARGE: {
    get label() {
      return t('commerce.entrySource.recharge');
    },
    tagType: 'info',
  },
  DIRECT_PAY: {
    get label() {
      return t('commerce.entrySource.directPay');
    },
    tagType: 'info',
  },
  REFUND_HOLD: {
    get label() {
      return t('commerce.entrySource.refundHold');
    },
    tagType: 'warning',
  },
  REFUND_RELEASE: {
    get label() {
      return t('commerce.entrySource.refundRelease');
    },
    tagType: 'info',
  },
  REDEMPTION: {
    get label() {
      return t('commerce.entrySource.redemption');
    },
    tagType: 'info',
  },
  MANUAL: {
    get label() {
      return t('commerce.entrySource.manual');
    },
    tagType: 'info',
  },
  REVERSAL: {
    get label() {
      return t('commerce.entrySource.reversal');
    },
    tagType: 'info',
  },
};

export const entrySourceMeta = (source?: string): StatusBadgeMeta => {
  const entry = source ? ENTRY_SOURCE_META[source as EntrySource | 'DIRECT_PAY'] : undefined;
  return entry
    ? { label: entry.label, tagType: entry.tagType }
    : { label: source || '—', tagType: 'info' };
};

export const FULFILLMENT_STATUS_META: Record<
  FulfillmentStatus,
  StatusBadgeMeta & { adminHint: string }
> = {
  DISPATCH_PENDING: {
    get label() {
      return t('commerce.fulfillmentStatus.dispatchPending');
    },
    tagType: 'info',
    get hint() {
      return t('commerce.fulfillmentStatus.dispatchPendingHint');
    },
    get adminHint() {
      return t('commerce.fulfillmentStatus.adminDispatchPendingHint');
    },
  },
  PROCESSING: {
    get label() {
      return t('commerce.fulfillmentStatus.processing');
    },
    tagType: 'primary',
    get hint() {
      return t('commerce.fulfillmentStatus.processingHint');
    },
    get adminHint() {
      return t('commerce.fulfillmentStatus.adminProcessingHint');
    },
  },
  UNCERTAIN: {
    get label() {
      return t('commerce.fulfillmentStatus.uncertain');
    },
    tagType: 'warning',
    get hint() {
      return t('commerce.fulfillmentStatus.uncertainHint');
    },
    get adminHint() {
      return t('commerce.fulfillmentStatus.adminUncertainHint');
    },
  },
  DELIVERED: {
    get label() {
      return t('commerce.fulfillmentStatus.delivered');
    },
    tagType: 'success',
    get hint() {
      return t('commerce.fulfillmentStatus.deliveredHint');
    },
    get adminHint() {
      return t('commerce.fulfillmentStatus.adminDeliveredHint');
    },
  },
  NOT_DELIVERED: {
    get label() {
      return t('commerce.fulfillmentStatus.notDelivered');
    },
    tagType: 'danger',
    get hint() {
      return t('commerce.fulfillmentStatus.notDeliveredHint');
    },
    get adminHint() {
      return t('commerce.fulfillmentStatus.adminNotDeliveredHint');
    },
  },
};

export const fulfillmentStatusMeta = (status?: string, personal = true): StatusBadgeMeta => {
  const key = status ?? 'DELIVERED';
  if (!Object.prototype.hasOwnProperty.call(FULFILLMENT_STATUS_META, key)) {
    return {
      label: t('commerce.fulfillmentStatus.unknown'),
      tagType: 'info',
      hint: t('commerce.fulfillmentStatus.unknownHint'),
    };
  }
  const entry = FULFILLMENT_STATUS_META[key as FulfillmentStatus];
  return {
    label: entry.label,
    tagType: entry.tagType,
    hint: personal ? entry.hint : entry.adminHint,
  };
};

export const orderFulfillmentMeta = (
  order?: Pick<Order, 'fulfillment_status' | 'renewal_status' | 'reservation'>,
  personal = true
): StatusBadgeMeta => {
  if (order?.fulfillment_status === 'DELIVERED' && order.renewal_status === 'RENEWED') {
    return { label: t('commerce.renewal.renewed'), tagType: 'success' };
  }
  if (
    order?.fulfillment_status === 'UNCERTAIN' &&
    order.renewal_status === 'PENDING_VERIFICATION'
  ) {
    return {
      ...fulfillmentStatusMeta(order.fulfillment_status, personal),
      label: t('commerce.renewal.pendingVerification'),
    };
  }
  if (order?.fulfillment_status === 'DELIVERED' && order.reservation) {
    return { label: t('commerce.renewal.delivered'), tagType: 'success' };
  }
  if (
    order?.fulfillment_status === 'PROCESSING' &&
    order.renewal_status === 'RESERVED' &&
    order.reservation
  ) {
    return {
      label: t('commerce.renewal.reserved'),
      tagType: 'primary',
      hint: t('commerce.renewal.reservedHint'),
    };
  }
  if (
    order?.renewal_status === 'PENDING_CONFIRMATION' &&
    (order.fulfillment_status === 'DISPATCH_PENDING' || order.fulfillment_status === 'PROCESSING')
  ) {
    return {
      label: t('commerce.renewal.pending'),
      tagType: 'info',
      hint: t('commerce.renewal.pendingHint'),
    };
  }
  return fulfillmentStatusMeta(order?.fulfillment_status, personal);
};

export const formatEpoch = (value?: number) =>
  value && Number.isSafeInteger(value) && dayjs.unix(value).isValid()
    ? dayjs.unix(value).format('YYYY-MM-DD HH:mm:ss')
    : '—';

export const purchaseActionText = (preview?: VpnPurchasePreview | null) => {
  switch (preview?.action) {
    case 'activate':
      return t('commerce.renewal.activate');
    case 'renew':
      return t('commerce.renewal.renew');
    case 'upgrade':
      return t('commerce.renewal.upgrade');
    case 'downgrade':
      return t('commerce.renewal.downgrade');
    default:
      return t('commerce.renewal.viewPlan');
  }
};

export const purchaseReasonText = (preview?: VpnPurchasePreview | null) => {
  switch (preview?.reason) {
    case 'plan_conflict':
      return t('commerce.renewal.planConflict');
    case 'plan_change_scheduled':
      return t('commerce.renewal.planChangeScheduled');
    case 'product_conflict':
      return t('commerce.renewal.productConflict');
    case 'product_unknown':
      return t('commerce.renewal.productUnknown');
    case 'reservation_pending':
      return t('commerce.renewal.reservationPending');
    case 'schedule_limit':
      return t('commerce.renewal.scheduleLimit');
    case 'pending_renewals_must_refund':
      return t('commerce.renewal.pendingRenewalsMustRefund');
    case 'downgrade_pending':
      return t('commerce.renewal.downgradePending');
    case 'account_frozen':
      return t('commerce.renewal.accountFrozen');
    case 'inbound_unavailable':
      return t('commerce.renewal.nodesUnavailable');
    case 'inbound_check_unavailable':
      return t('commerce.renewal.nodeCheckUnavailable');
    case 'subscription_pending':
    case 'account_pending':
      return t('commerce.renewal.purchasePending');
    default:
      return preview?.reason ? t('commerce.renewal.purchaseUnavailable') : '';
  }
};

export const formatBpsPercent = (bps?: number | null): string => {
  if (bps === null || bps === undefined || !Number.isFinite(bps)) return '—';
  const clamped = Math.max(0, Math.min(10000, bps));
  return `${(clamped / 100).toFixed(2)}%`;
};

export const upgradeLimitingFactorText = (factor?: string | null): string => {
  switch ((factor ?? '').trim().toUpperCase()) {
    case 'TIME':
      return t('commerce.renewal.limitingFactor.TIME');
    case 'TRAFFIC':
      return t('commerce.renewal.limitingFactor.TRAFFIC');
    case 'FREE_GRANT':
      return t('commerce.renewal.limitingFactor.FREE_GRANT');
    case 'EXHAUSTED':
      return t('commerce.renewal.limitingFactor.EXHAUSTED');
    default:
      return factor || '—';
  }
};

export const formatQuoteCountdown = (
  expiresAtUnix?: number | null,
  nowMs = Date.now()
): { expired: boolean; remainingSeconds: number; formatted: string } => {
  if (!expiresAtUnix || !Number.isFinite(expiresAtUnix) || expiresAtUnix <= 0) {
    return { expired: false, remainingSeconds: 0, formatted: '' };
  }
  const diff = Math.max(0, Math.floor((expiresAtUnix * 1000 - nowMs) / 1000));
  const minutes = Math.floor(diff / 60);
  const seconds = diff % 60;
  const pad = (n: number) => String(n).padStart(2, '0');
  return {
    expired: diff <= 0,
    remainingSeconds: diff,
    formatted: `${pad(minutes)}:${pad(seconds)}`,
  };
};

export const vpnChangeActionLabel = (action?: string | null): string => {
  switch ((action ?? '').trim().toLowerCase()) {
    case 'activate':
      return t('commerce.renewal.activate');
    case 'renew':
      return t('commerce.renewal.renew');
    case 'upgrade':
      return t('commerce.renewal.upgrade');
    case 'downgrade':
      return t('commerce.renewal.downgrade');
    default:
      return '';
  }
};

export const normalizeVpnCancelAction = (
  action?: string | null
): 'CANCEL_RENEWAL' | 'CANCEL_DOWNGRADE' | '' => {
  const normalized = (action ?? '').trim().toUpperCase();
  if (normalized === 'CANCEL_RENEWAL') return 'CANCEL_RENEWAL';
  if (normalized === 'CANCEL_DOWNGRADE') return 'CANCEL_DOWNGRADE';
  return '';
};

export const vpnCancelBlockedReasonText = (reason?: string | null): string => {
  switch ((reason ?? '').trim().toUpperCase()) {
    case 'MUST_CANCEL_LATEST_FIRST':
    case 'MUST_CANCEL_LATEST_RENEWAL_FIRST':
      return t('commerce.orders.cancelBlocked.mustCancelLatestFirst');
    case 'CANCEL_DOWNGRADE_FIRST':
      return t('commerce.orders.cancelBlocked.cancelDowngradeFirst');
    case 'UPGRADE_CREDIT_LOCKED':
      return t('commerce.orders.cancelBlocked.upgradeCreditLocked');
    case 'CANCEL_TOO_LATE':
      return t('commerce.orders.cancelBlocked.cancelTooLate');
    case 'CANCELLING':
      return t('commerce.orders.cancelBlocked.cancelling');
    case 'ALREADY_CANCELLED':
      return t('commerce.orders.cancelBlocked.alreadyCancelled');
    case 'ACCOUNT_DELETED':
    case 'ADMIN_ACCOUNT_DELETED':
      return t('errors.48247');
    default:
      return reason ? t('commerce.orders.cancelBlocked.generic') : '';
  }
};

export const settlementRefundMeta = (status?: OrderDetail['order']['settlement_status']) => {
  if (status === 'REFUNDED') {
    return {
      label: t('commerce.orders.pointsRefunded'),
      hint: t('commerce.orders.pointsRefundedHint'),
      tagType: 'success' as const,
    };
  }
  if (status === 'REFUND_PENDING') {
    return {
      label: t('commerce.orders.pointsRefundPending'),
      hint: t('commerce.orders.pointsRefundPendingHint'),
      tagType: 'warning' as const,
    };
  }
};

export const formatTroubleshootSummary = (detail: OrderDetail, statusLabel: string): string => {
  const displayName =
    detail.order.buyer_name || detail.order.translations?.buyer_id?.items?.[0]?.label;
  const buyerParts = [displayName, detail.order.buyer_account].filter(Boolean).join(' ');
  const buyerValue = buyerParts
    ? `${buyerParts} (${detail.order.buyer_id})`
    : detail.order.buyer_id;
  const lines = [
    t('commerce.orders.troubleshootOrderNo', { value: detail.order.order_no }),
    t('commerce.orders.troubleshootStatus', {
      label: statusLabel,
      code: detail.order.fulfillment_status ?? 'DELIVERED',
    }),
    t('commerce.orders.troubleshootItem', {
      product: detail.item.product_name,
      sku: detail.item.sku_name,
      qty: detail.item.quantity,
    }),
    t('commerce.orders.troubleshootBuyer', { value: buyerValue }),
  ];
  if (detail.fulfillment?.id) {
    lines.push(t('commerce.orders.troubleshootFulfillmentId', { value: detail.fulfillment.id }));
  }
  if (detail.fulfillment?.failure_code) {
    lines.push(
      t('commerce.orders.troubleshootFailureCode', { value: detail.fulfillment.failure_code })
    );
  }
  if (detail.settlement_id) {
    lines.push(t('commerce.orders.troubleshootSettlementId', { value: detail.settlement_id }));
  }
  if (detail.asset_entry_id) {
    lines.push(t('commerce.orders.troubleshootEntryId', { value: detail.asset_entry_id }));
  }
  return lines.join('\n');
};

export interface OrderStatusTabItem {
  name: string;
  label: string;
  count: number | undefined;
  tone: StatusTone;
  badgeType: TagProps['type'];
  dotClass: string;
  highlight?: boolean;
}

export const buildOrderStatusTabs = (counts?: OrderStatusCounts): OrderStatusTabItem[] => [
  {
    name: 'ALL',
    label: t('commerce.orders.allStatuses'),
    count: counts?.all,
    tone: 'neutral',
    badgeType: 'info',
    dotClass: '',
  },
  {
    name: 'DELIVERED',
    label: fulfillmentStatusMeta('DELIVERED').label,
    count: counts?.delivered,
    tone: 'success',
    badgeType: 'info',
    dotClass: 'order-tab-dot--success',
  },
  {
    name: 'PROCESSING',
    label: fulfillmentStatusMeta('PROCESSING').label,
    count: counts?.processing,
    tone: 'primary',
    badgeType: 'info',
    dotClass: 'order-tab-dot--primary',
  },
  {
    name: 'DISPATCH_PENDING',
    label: fulfillmentStatusMeta('DISPATCH_PENDING').label,
    count: counts?.dispatch_pending,
    tone: 'neutral',
    badgeType: 'info',
    dotClass: 'order-tab-dot--neutral',
  },
  {
    name: 'UNCERTAIN',
    label: fulfillmentStatusMeta('UNCERTAIN').label,
    count: counts?.uncertain,
    tone: 'warning',
    badgeType: (counts?.uncertain ?? 0) > 0 ? 'warning' : 'info',
    dotClass: 'order-tab-dot--warning',
    highlight: (counts?.uncertain ?? 0) > 0,
  },
  {
    name: 'NOT_DELIVERED',
    label: fulfillmentStatusMeta('NOT_DELIVERED').label,
    count: counts?.not_delivered,
    tone: 'danger',
    badgeType: (counts?.not_delivered ?? 0) > 0 ? 'danger' : 'info',
    dotClass: 'order-tab-dot--danger',
    highlight: (counts?.not_delivered ?? 0) > 0,
  },
];

export const toOrderStatusTabs = (counts?: OrderStatusCounts): StatusTabItem[] =>
  buildOrderStatusTabs(counts).map(tab => ({
    name: tab.name,
    label: tab.label,
    count: tab.count,
    tone: tab.tone,
    dot: Boolean(tab.dotClass),
    ...(tab.highlight !== undefined ? { highlight: tab.highlight } : {}),
  }));

export interface BuyerOrderStatusTabsOptions {
  counts?: OrderStatusCounts;
  unpaidDirectCount?: number;
  canDirectPayView?: boolean;
}

/**
 * 构建买家「我的订单」精简 5-Tab 视图（全部 / 待付款 / 处理中 / 已完成 / 未成功或异常）。
 */
export const toBuyerOrderStatusTabs = ({
  counts,
  unpaidDirectCount,
  canDirectPayView = true,
}: BuyerOrderStatusTabsOptions = {}): StatusTabItem[] => {
  const inProgressCount = counts
    ? (counts.dispatch_pending ?? 0) + (counts.processing ?? 0) + (counts.uncertain ?? 0)
    : undefined;
  const hasUnpaid = (unpaidDirectCount ?? 0) > 0;
  const tabs: StatusTabItem[] = [
    {
      name: 'ALL',
      label: t('commerce.orders.tabAll'),
      count: counts?.all,
      tone: 'neutral',
      dot: false,
    },
  ];

  if (canDirectPayView) {
    tabs.push({
      name: 'DIRECT',
      label: t('commerce.orders.tabUnpaid'),
      count: unpaidDirectCount,
      tone: hasUnpaid ? 'warning' : 'neutral',
      dot: hasUnpaid,
      highlight: hasUnpaid,
    });
  }

  tabs.push(
    {
      name: 'IN_PROGRESS',
      label: t('commerce.orders.tabInProgress'),
      count: inProgressCount,
      tone: 'primary',
      dot: (inProgressCount ?? 0) > 0,
    },
    {
      name: 'DELIVERED',
      label: t('commerce.orders.tabCompleted'),
      count: counts?.delivered,
      tone: 'success',
      dot: true,
    },
    {
      name: 'NOT_DELIVERED',
      label: t('commerce.orders.tabAbnormal'),
      count: counts?.not_delivered,
      tone: 'danger',
      dot: true,
      highlight: (counts?.not_delivered ?? 0) > 0,
    }
  );

  return tabs;
};

export const DELIVERY_TYPE_META: Record<string, StatusBadgeMeta> = {
  SERVICE: {
    get label() {
      return t('commerce.deliveryType.service');
    },
    tagType: 'primary',
  },
  CARD: {
    get label() {
      return t('commerce.deliveryType.card');
    },
    tagType: 'success',
  },
  FILE: {
    get label() {
      return t('commerce.deliveryType.file');
    },
    tagType: 'info',
  },
};

export const deliveryTypeMeta = (type?: string): StatusBadgeMeta => {
  const entry = type ? DELIVERY_TYPE_META[type] : undefined;
  return entry
    ? { label: entry.label, tagType: entry.tagType }
    : { label: type || '—', tagType: 'info' };
};

export type MixedPayMode = 'BALANCE' | 'DIRECT_PAY' | 'MIXED';

export interface MixedPayBreakdown {
  balancePoints: string;
  cashFen: string;
  mode: MixedPayMode;
}

export interface ResolvedCheckoutPolicy {
  balancePayEnabled: boolean;
  comboPayEnabled: boolean;
  defaultMethod: DefaultCheckoutMethod;
  orderedMethods: CheckoutMethodOption[];
  enabledDirectMethods: PaymentMethod[];
}

const isDefaultCheckoutMethod = (value?: string | null): value is DefaultCheckoutMethod =>
  value === 'AUTO' || value === 'BALANCE' || value === 'WECHAT' || value === 'ALIPAY';

const isCheckoutPaymentMethod = (value?: string | null): value is CheckoutPaymentMethod =>
  value === 'BALANCE' || value === 'WECHAT' || value === 'ALIPAY';

const isDirectPaymentMethod = (value?: string | null): value is PaymentMethod =>
  value === 'WECHAT' || value === 'ALIPAY';

/**
 * 归一化统一支付平台下发的购买策略与启用方式列表，并向后兼容缺省字段。
 */
export const resolveCheckoutPaymentPolicy = (
  options?: DirectPayOptions | null
): ResolvedCheckoutPolicy => {
  const rawOrdered = Array.isArray(options?.ordered_methods) ? options.ordered_methods : [];
  const balanceOption = rawOrdered.find(item => item.method === 'BALANCE');
  const balancePayEnabled =
    typeof options?.balance_pay_enabled === 'boolean'
      ? options.balance_pay_enabled
      : balanceOption
        ? Boolean(balanceOption.enabled)
        : true;
  const comboPayEnabled =
    typeof options?.combo_pay_enabled === 'boolean' ? options.combo_pay_enabled : true;
  const defaultMethod: DefaultCheckoutMethod = isDefaultCheckoutMethod(options?.default_method)
    ? options.default_method
    : 'AUTO';

  const orderedMethods: CheckoutMethodOption[] = [];
  const seen = new Set<CheckoutPaymentMethod>();

  if (rawOrdered.length > 0) {
    const sorted = rawOrdered
      .map((item, index) => ({ item, index }))
      .sort((left, right) => (left.item.sort ?? 0) - (right.item.sort ?? 0) || left.index - right.index);
    for (const { item } of sorted) {
      if (!isCheckoutPaymentMethod(item.method) || seen.has(item.method) || !item.enabled) continue;
      if (item.method === 'BALANCE' && !balancePayEnabled) continue;
      if (isDirectPaymentMethod(item.method) && options?.enabled === false) continue;
      seen.add(item.method);
      orderedMethods.push({
        method: item.method,
        sort: item.sort ?? orderedMethods.length,
        enabled: true,
      });
    }
  } else {
    if (balancePayEnabled) {
      seen.add('BALANCE');
      orderedMethods.push({ method: 'BALANCE', sort: 0, enabled: true });
    }
    if (options?.enabled && Array.isArray(options.methods)) {
      for (const method of options.methods) {
        if (!isDirectPaymentMethod(method) || seen.has(method)) continue;
        seen.add(method);
        orderedMethods.push({ method, sort: orderedMethods.length, enabled: true });
      }
    }
  }

  const enabledDirectMethods = orderedMethods
    .filter((item): item is CheckoutMethodOption & { method: PaymentMethod } =>
      isDirectPaymentMethod(item.method)
    )
    .map(item => item.method);

  return {
    balancePayEnabled,
    comboPayEnabled,
    defaultMethod,
    orderedMethods,
    enabledDirectMethods,
  };
};

/**
 * 依据统一支付平台默认推荐策略与买家当前余额是否足额，解析弹窗默认选中的支付方式。
 */
export const resolveDefaultCheckoutMethod = (
  policy: ResolvedCheckoutPolicy,
  balanceCoversAll: boolean
): CheckoutPaymentMethod | '' => {
  const isSelectable = (method: CheckoutPaymentMethod): boolean => {
    if (!policy.orderedMethods.some(item => item.method === method && item.enabled)) {
      return false;
    }
    if (method === 'BALANCE') {
      return policy.balancePayEnabled && balanceCoversAll;
    }
    return true;
  };

  if (policy.defaultMethod !== 'AUTO' && isSelectable(policy.defaultMethod)) {
    return policy.defaultMethod;
  }

  if (isSelectable('BALANCE')) {
    return 'BALANCE';
  }

  const firstSelectable = policy.orderedMethods.find(item => isSelectable(item.method));
  if (firstSelectable) {
    return firstSelectable.method;
  }

  // 无可用在线方式时保留 BALANCE 选中以便展示余额不足提示与充值入口
  if (policy.balancePayEnabled && policy.orderedMethods.some(item => item.method === 'BALANCE')) {
    return 'BALANCE';
  }

  return '';
};

/**
 * 计算余额、纯直付与「余额优先抵扣 + 现金补差」纯整数拆分结果。
 */
export const computeMixedPayBreakdown = (
  totalPoints: string | number | bigint | null | undefined,
  availablePoints: string | number | bigint | null | undefined,
  useBalance = true
): MixedPayBreakdown => {
  const total = parseBigIntSafe(totalPoints);
  if (total === null || total <= 0n) {
    return { balancePoints: '0', cashFen: '0', mode: 'BALANCE' };
  }
  if (!useBalance) {
    return { balancePoints: '0', cashFen: total.toString(), mode: 'DIRECT_PAY' };
  }
  const availableRaw = parseBigIntSafe(availablePoints);
  const available = availableRaw !== null && availableRaw > 0n ? availableRaw : 0n;
  if (available >= total) {
    return { balancePoints: total.toString(), cashFen: '0', mode: 'BALANCE' };
  }
  if (available > 0n) {
    return {
      balancePoints: available.toString(),
      cashFen: (total - available).toString(),
      mode: 'MIXED',
    };
  }
  return { balancePoints: '0', cashFen: total.toString(), mode: 'DIRECT_PAY' };
};

export type NormalizedSettlementMethod = 'BALANCE' | 'DIRECT_PAY' | 'MIXED';

export interface OrderPaymentMethodMeta extends StatusBadgeMeta {
  method: NormalizedSettlementMethod;
  cashMethod: PaymentMethod | '';
  cashMethodLabel: string;
  balanceFen: string;
  cashFen: string;
  breakdownText: string;
}

const normalizeSettlementMethod = (
  method?: SettlementMethod | string | null
): NormalizedSettlementMethod => {
  if (method === 'DIRECT_PAY') return 'DIRECT_PAY';
  if (method === 'MIXED') return 'MIXED';
  return 'BALANCE';
};

/**
 * 解析商品订单真实付款方式标签与金额构成，向后兼容历史 POINTS 订单。
 */
export const orderPaymentMethodMeta = (
  order?: Pick<
    Order,
    | 'settlement_method'
    | 'total_points'
    | 'balance_points'
    | 'cash_points'
    | 'cash_amount_fen'
    | 'cash_method'
  > | null
): OrderPaymentMethodMeta => {
  const method = normalizeSettlementMethod(order?.settlement_method);
  const cashMethod: PaymentMethod | '' =
    order?.cash_method === 'WECHAT' || order?.cash_method === 'ALIPAY' ? order.cash_method : '';
  const cashMethodLabel = cashMethod ? t(`commerce.payment.channelName.${cashMethod}`) : '';
  const totalVal = parseBigIntSafe(order?.total_points) ?? 0n;
  const rawBalanceVal = parseBigIntSafe(order?.balance_points);
  const rawCashVal = parseBigIntSafe(order?.cash_amount_fen) ?? parseBigIntSafe(order?.cash_points);

  if (method === 'DIRECT_PAY') {
    const cashVal = rawCashVal ?? totalVal;
    const cashFen = (cashVal > 0n ? cashVal : 0n).toString();
    const label =
      cashMethod === 'WECHAT'
        ? t('commerce.orders.paymentMethod.directWechat')
        : cashMethod === 'ALIPAY'
        ? t('commerce.orders.paymentMethod.directAlipay')
        : t('commerce.orders.paymentMethod.directPay');
    return {
      method,
      label,
      tagType: 'success',
      cashMethod,
      cashMethodLabel,
      balanceFen: '0',
      cashFen,
      breakdownText: t('commerce.orders.breakdown.directOnly', {
        method: cashMethodLabel || t('commerce.orders.paymentMethod.directPay'),
        cash: formatBalanceMoney(cashFen),
      }),
    };
  }

  if (method === 'MIXED') {
    const balanceVal =
      rawBalanceVal ?? (rawCashVal !== null && totalVal > rawCashVal ? totalVal - rawCashVal : 0n);
    const cashVal =
      rawCashVal ?? (totalVal > balanceVal ? totalVal - balanceVal : 0n);
    const balanceFen = (balanceVal > 0n ? balanceVal : 0n).toString();
    const cashFen = (cashVal > 0n ? cashVal : 0n).toString();
    const label =
      cashMethod === 'WECHAT'
        ? t('commerce.orders.paymentMethod.mixedWechat')
        : cashMethod === 'ALIPAY'
        ? t('commerce.orders.paymentMethod.mixedAlipay')
        : t('commerce.orders.paymentMethod.mixed');
    return {
      method,
      label,
      tagType: 'primary',
      cashMethod,
      cashMethodLabel,
      balanceFen,
      cashFen,
      breakdownText: t('commerce.orders.breakdown.mixed', {
        balance: formatBalanceMoney(balanceFen),
        method: cashMethodLabel || t('commerce.orders.paymentMethod.directPay'),
        cash: formatBalanceMoney(cashFen),
      }),
    };
  }

  const balanceVal = rawBalanceVal ?? totalVal;
  const balanceFen = (balanceVal > 0n ? balanceVal : 0n).toString();
  return {
    method: 'BALANCE',
    label: t('commerce.orders.paymentMethod.balance'),
    tagType: 'info',
    cashMethod: '',
    cashMethodLabel: '',
    balanceFen,
    cashFen: '0',
    breakdownText: t('commerce.orders.breakdown.balanceOnly', {
      balance: formatBalanceMoney(balanceFen),
    }),
  };
};

export interface DirectPurchaseStateMeta extends StatusBadgeMeta {
  tone: StatusTone;
}

const DIRECT_PURCHASE_STATE_CONFIG: Record<
  DirectPurchaseState,
  { labelKey: string; tagType: TagProps['type']; tone: StatusTone }
> = {
  UNPAID: {
    labelKey: 'commerce.directPay.state.UNPAID',
    tagType: 'warning',
    tone: 'warning',
  },
  CLOSED: {
    labelKey: 'commerce.directPay.state.CLOSED',
    tagType: 'info',
    tone: 'info',
  },
  PAID_PENDING_FULFILL: {
    labelKey: 'commerce.directPay.state.PAID_PENDING_FULFILL',
    tagType: 'primary',
    tone: 'primary',
  },
  COMPLETED: {
    labelKey: 'commerce.directPay.state.COMPLETED',
    tagType: 'success',
    tone: 'success',
  },
  FALLBACK_CREDITED: {
    labelKey: 'commerce.directPay.state.FALLBACK_CREDITED',
    tagType: 'warning',
    tone: 'warning',
  },
};

export const directPurchaseStateMeta = (
  state?: DirectPurchaseState | string | null
): DirectPurchaseStateMeta => {
  if (state && Object.prototype.hasOwnProperty.call(DIRECT_PURCHASE_STATE_CONFIG, state)) {
    const cfg = DIRECT_PURCHASE_STATE_CONFIG[state as DirectPurchaseState];
    return {
      label: t(cfg.labelKey),
      tagType: cfg.tagType,
      tone: cfg.tone,
    };
  }
  return {
    label: state || '—',
    tagType: 'info',
    tone: 'info',
  };
};

const KNOWN_FALLBACK_REASONS = new Set([
  'OUT_OF_STOCK',
  'SALE_CHANGED',
  'NOT_SALEABLE',
  'INSUFFICIENT_BALANCE',
  'VPN_CONFLICT',
  'FILE_UNAVAILABLE',
  'ACCOUNT_FROZEN',
  'QUOTE_EXPIRED',
]);

export const directPurchaseFallbackReasonText = (reason?: string | null): string => {
  const code = (reason ?? '').trim();
  if (!code) return '';
  if (KNOWN_FALLBACK_REASONS.has(code)) {
    return t(`commerce.directPay.fallbackReason.${code}`);
  }
  return t('commerce.directPay.fallbackReason.UNKNOWN');
};

export const canCancelDirectPurchase = (
  intent?: Pick<DirectPurchase, 'intent_state'> | null
): boolean => intent?.intent_state === 'UNPAID';

export const canRequestDirectPurchaseRefund = (
  intent?: Pick<DirectPurchase, 'intent_state' | 'user_refundable'> | null
): boolean => Boolean(intent && intent.intent_state === 'FALLBACK_CREDITED' && intent.user_refundable);

export const pointsSign = (raw?: string | number | null): -1 | 0 | 1 => {
  const val = parseBigIntSafe(raw);
  if (val === null || val === 0n) return 0;
  return val > 0n ? 1 : -1;
};

export const formatSignedPoints = (raw?: string | number | null): string => {
  const val = parseBigIntSafe(raw);
  if (val === null) return raw ? String(raw) : '—';
  if (val > 0n) return `+${val.toString()}`;
  return val.toString();
};

const groupBigIntDigits = (val: bigint): string => {
  const negative = val < 0n;
  const digits = (negative ? -val : val).toString();
  const grouped = digits.replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  return negative ? `-${grouped}` : grouped;
};

export const formatPoints = (raw?: string | number | null): string => {
  const val = parseBigIntSafe(raw);
  if (val === null) return raw !== undefined && raw !== null && raw !== '' ? String(raw) : '—';
  return groupBigIntDigits(val);
};

export const formatSignedPointsGrouped = (raw?: string | number | null): string => {
  const val = parseBigIntSafe(raw);
  if (val === null) return raw !== undefined && raw !== null && raw !== '' ? String(raw) : '—';
  const grouped = groupBigIntDigits(val);
  return val > 0n ? `+${grouped}` : grouped;
};

export const shortenSnowflakeId = (raw?: string | null): string => {
  const value = raw?.trim();
  if (!value) return '—';
  if (value.length <= 12) return value;
  return `${value.slice(0, 6)}…${value.slice(-4)}`;
};

export const pointsShortfall = (price?: string | null, available?: string | null): string => {
  const p = parseBigIntSafe(price);
  const a = parseBigIntSafe(available);
  if (p === null || a === null || p <= a) return '';
  return (p - a).toString();
};

export const remainingPoints = (available?: string | null, cost?: string | null): string | null => {
  const a = parseBigIntSafe(available);
  const c = parseBigIntSafe(cost);
  if (a === null || c === null) return null;
  return (a - c).toString();
};

export const formatDateTime = (value?: string | null): string => {
  if (!value) return '—';
  const parsed = dayjs(value);
  return parsed.isValid() ? parsed.format('YYYY-MM-DD HH:mm:ss') : value;
};

export const DEFAULT_STOCK_DISPLAY_MODE: StockDisplayMode = 'exact';
export const DEFAULT_LOW_STOCK_THRESHOLD = 5;
export const MIN_LOW_STOCK_THRESHOLD = 1;
export const MAX_LOW_STOCK_THRESHOLD = 999999;
export const MAX_CARD_REDEMPTION_QUANTITY = 100;

export interface CardStockTagMeta {
  label: string;
  type: 'success' | 'warning' | 'danger';
}

const isStockStatus = (value?: string | null): value is StockStatus =>
  value === 'SUFFICIENT' || value === 'LOW' || value === 'OUT_OF_STOCK';

const normalizeNonNegativeStockBigInt = (stock: number | bigint): bigint => {
  if (typeof stock === 'bigint') {
    return stock > 0n ? stock : 0n;
  }
  if (!Number.isFinite(stock) || stock <= 0) {
    return 0n;
  }
  return BigInt(Math.trunc(stock));
};

/**
 * 归一化买家端库存展示模式：仅 'level' 生效，其余值统一回退 'exact'。
 */
export const normalizeStockDisplayMode = (mode?: string | null): StockDisplayMode =>
  mode === 'level' ? 'level' : DEFAULT_STOCK_DISPLAY_MODE;

/**
 * 归一化低库存阈值：仅闭区间 [1, 999999] 整数生效，其余回退默认值 5。
 */
export const normalizeLowStockThreshold = (threshold?: number | null): number =>
  typeof threshold === 'number' &&
  Number.isInteger(threshold) &&
  threshold >= MIN_LOW_STOCK_THRESHOLD &&
  threshold <= MAX_LOW_STOCK_THRESHOLD
    ? threshold
    : DEFAULT_LOW_STOCK_THRESHOLD;

/**
 * 解析卡密 SKU 三档库存状态：优先信任服务端下发的 stock_status，缺省时按 available_stock 与阈值兜底计算。
 */
export const resolveCardStockStatus = (
  sku?: Pick<Sku, 'available_stock' | 'stock_status'> | null,
  fallbackThreshold = DEFAULT_LOW_STOCK_THRESHOLD
): StockStatus => {
  if (isStockStatus(sku?.stock_status)) {
    return sku.stock_status;
  }
  const stock = parseBigIntSafe(sku?.available_stock);
  if (stock === null || stock <= 0n) {
    return 'OUT_OF_STOCK';
  }
  const threshold = BigInt(normalizeLowStockThreshold(fallbackThreshold));
  return stock <= threshold ? 'LOW' : 'SUFFICIENT';
};

/**
 * 判断卡密 SKU 当前是否有可售库存（兼容 level 模式下 available_stock 为空的场景）。
 */
export const isCardSkuInStock = (
  sku?: Pick<Sku, 'available_stock' | 'stock_status'> | null
): boolean => resolveCardStockStatus(sku) !== 'OUT_OF_STOCK';

/**
 * 计算卡密 SKU 单笔兑换数量上限：
 * - 售罄返回 0；
 * - level 模式下有货恒返回 100（消除步进器与限购侧信道，超库由服务端 48210 兜底）；
 * - exact 模式下取实际可用库存与 100 的较小值。
 */
export const resolveCardMaxQuantity = (
  sku?: Pick<Sku, 'available_stock' | 'stock_status' | 'stock_display_mode'> | null
): number => {
  if (!isCardSkuInStock(sku)) {
    return 0;
  }
  if (normalizeStockDisplayMode(sku?.stock_display_mode) === 'level') {
    return MAX_CARD_REDEMPTION_QUANTITY;
  }
  const stock = parseBigIntSafe(sku?.available_stock);
  if (stock === null || stock <= 0n) {
    return 0;
  }
  return stock >= BigInt(MAX_CARD_REDEMPTION_QUANTITY)
    ? MAX_CARD_REDEMPTION_QUANTITY
    : Number(stock);
};

/**
 * 依据买家接口返回的 SKU 字段格式化卡密库存标签文案与语义色。
 */
export const formatCardStockTag = (
  sku?: Pick<Sku, 'available_stock' | 'stock_status' | 'stock_display_mode'> | null,
  fallbackThreshold = DEFAULT_LOW_STOCK_THRESHOLD
): CardStockTagMeta => {
  const status = resolveCardStockStatus(sku, fallbackThreshold);
  if (status === 'OUT_OF_STOCK') {
    return { label: t('commerce.shop.stockZero'), type: 'danger' };
  }
  const mode = normalizeStockDisplayMode(sku?.stock_display_mode);
  if (mode === 'level') {
    return status === 'LOW'
      ? { label: t('commerce.shop.stockLevelLow'), type: 'warning' }
      : { label: t('commerce.shop.stockLevelSufficient'), type: 'success' };
  }
  const stock = parseBigIntSafe(sku?.available_stock);
  if (stock === null || stock <= 0n) {
    return status === 'LOW'
      ? { label: t('commerce.shop.stockLevelLow'), type: 'warning' }
      : { label: t('commerce.shop.stockLevelSufficient'), type: 'success' };
  }
  const count = groupBigIntDigits(stock);
  return status === 'LOW'
    ? { label: t('commerce.shop.stockLow', { count }), type: 'warning' }
    : { label: t('commerce.shop.stockRemaining', { count }), type: 'success' };
};

/**
 * 依据指定库存数量与策略参数格式化卡密库存标签（供设置实时预览与管理端买家预览复用）。
 */
export const formatCardStockTagByPolicy = (
  stock: number | bigint,
  mode?: StockDisplayMode | string | null,
  threshold = DEFAULT_LOW_STOCK_THRESHOLD
): CardStockTagMeta => {
  const normalizedStock = normalizeNonNegativeStockBigInt(stock);
  if (normalizedStock <= 0n) {
    return { label: t('commerce.shop.stockZero'), type: 'danger' };
  }
  const safeThreshold = normalizeLowStockThreshold(threshold);
  const safeMode = normalizeStockDisplayMode(mode);
  const status: StockStatus = normalizedStock <= BigInt(safeThreshold) ? 'LOW' : 'SUFFICIENT';
  if (safeMode === 'level') {
    return status === 'LOW'
      ? { label: t('commerce.shop.stockLevelLow'), type: 'warning' }
      : { label: t('commerce.shop.stockLevelSufficient'), type: 'success' };
  }
  const count = groupBigIntDigits(normalizedStock);
  return status === 'LOW'
    ? { label: t('commerce.shop.stockLow', { count }), type: 'warning' }
    : { label: t('commerce.shop.stockRemaining', { count }), type: 'success' };
};
