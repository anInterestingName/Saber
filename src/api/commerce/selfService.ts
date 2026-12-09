import request from '@/axios';
import type { PageResult } from '@/types/list';
import type { TranslationItem, Translations } from '@/utils/displayLabels';
import type { EntitlementVersion, FulfillmentStatus } from './fulfillment';
import type { PaymentMethod } from './payment';

interface Result<T> {
  data: T;
}

export type ShopSortOption = 'default' | 'price_asc' | 'price_desc';

export interface Category {
  id: string;
  name: string;
  product_count?: number;
}

export type NoticeMode = 'default' | 'prepend' | 'override';

export type CardFormatMode = 'plain' | 'structured';

export type UsageGuideMode = 'inherit' | 'custom';

export type SkuNoticeMode = 'inherit' | 'prepend' | 'override';

export type SkuCardFormatMode = 'inherit' | 'custom';

export interface CardFormatField {
  label: string;
  required: boolean;
  sensitive: boolean;
}

export interface CardFormat {
  mode: CardFormatMode;
  delimiter?: string;
  fields?: CardFormatField[];
}

export type StockDisplayMode = 'exact' | 'level';

export type ShelfDisplayMode = 'flat' | 'grouped';

export type StockStatus = 'SUFFICIENT' | 'LOW' | 'OUT_OF_STOCK';

export interface ShopPolicy {
  default_exchange_notice: string;
  lock_version: string;
  effective_exchange_notice?: string;
  stock_display_mode?: StockDisplayMode;
  low_stock_threshold?: number;
  shelf_display_mode?: ShelfDisplayMode;
}

export interface Product {
  id: string;
  name: string;
  category_id: string;
  description: string;
  delivery_type: string;
  cover_attach_id?: string;
  cover_url?: string;
  highlights?: string[];
  notice_mode?: NoticeMode;
  exchange_notice?: string;
  effective_exchange_notice?: string;
  usage_button_text?: string;
  redeem_url?: string;
  usage_guide?: string;
  service_skus?: Sku[];
  skus?: Sku[];
  sku_count?: number;
  min_points_price?: string;
  max_points_price?: string;
  refundable?: boolean;
  card_format?: CardFormat;
}

export interface Sku {
  id: string;
  code: string;
  name: string;
  points_price: string;
  sale_revision: string;
  available_stock?: string;
  stock_status?: StockStatus;
  stock_display_mode?: StockDisplayMode;
  provider_code?: string;
  vpn_purchase_preview?: boolean;
  entitlement_version?: EntitlementVersion;
  redeemable?: boolean;
  usage_button_text?: string;
  redeem_url?: string;
  usage_guide_mode?: UsageGuideMode;
  usage_guide?: string;
  notice_mode?: SkuNoticeMode;
  exchange_notice?: string;
  card_format_mode?: SkuCardFormatMode;
  card_format?: CardFormat;
  effective_usage_button_text?: string;
  effective_redeem_url?: string;
  effective_usage_guide?: string;
  effective_exchange_notice?: string;
  effective_card_format?: CardFormat;
  cover_attach_id?: string;
  cover_url?: string;
  effective_cover_url?: string;
}

export interface ProductDetail {
  product: Product;
  skus: Sku[];
}

export interface Account {
  id: string;
  available: string;
  status: number;
}

export interface Entry {
  id: string;
  delta: string;
  before_value: string;
  after_value: string;
  source_type: string;
  source_id: string;
  reason: string;
  create_time: string;
  order_id?: string;
}

export type EntryDirection = '' | 'INCOME' | 'EXPENSE';

export interface EntryListQuery {
  source_type?: string;
  direction?: EntryDirection;
  include_direct_pass_through?: boolean;
}

export interface Reservation {
  starts_at: number;
  expires_at: number;
}

export interface UpgradeCreditBreakdown {
  source_order_id?: string;
  source_subscription_id?: string;
  source_paid_points?: string;
  source_starts_at?: number;
  source_expires_at?: number;
  remaining_seconds?: number;
  total_seconds?: number;
  source_quota_bytes?: string;
  source_used_bytes?: string;
  remaining_bytes?: string;
  time_ratio_bps?: number;
  traffic_ratio_bps?: number;
  limiting_factor?: string;
  raw_credit_points?: string;
  credit_points?: string;
  original_points?: string;
  payable_points?: string;
  quoted_at?: number;
  quote_expires_at?: number;
}

export interface VpnPurchasePreview {
  points_price: string;
  sale_revision: string;
  version_id?: string;
  version_title?: string;
  action?: 'activate' | 'renew' | 'upgrade' | 'downgrade';
  reason?: string;
  starts_at?: number;
  expires_at?: number;
  previous_expires_at?: number;
  renewed_expires_at?: number;
  committed_until?: number;
  duration_days?: number;
  quota_bytes?: string;
  confirmation?: string;
  upgrade_credit?: UpgradeCreditBreakdown;
  current_tier?: number;
  target_tier?: number;
  current_plan_name?: string;
  downgrade_effective_at?: number;
  pending_renewal_order_ids?: string[];
  pending_downgrade_order_id?: string;
  pending_downgrade_starts_at?: number;
  payable_points?: string;
  quote_expires_at?: number;
}

export type ShopPurchasePreview = VpnPurchasePreview;

export type SettlementMethod = 'POINTS' | 'BALANCE' | 'DIRECT_PAY' | 'MIXED';

export interface Order {
  id: string;
  order_no: string;
  buyer_id: string;
  translations?: Translations;
  total_points: string;
  settlement_method?: SettlementMethod | string;
  unit?: string;
  balance_points?: string;
  cash_points?: string;
  cash_amount_fen?: string;
  cash_method?: PaymentMethod | '';
  direct_purchase_id?: string;
  recharge_id?: string;
  completed_time: string;
  settlement_status?: 'SETTLED' | 'REFUND_PENDING' | 'REFUNDED';
  fulfillment_status?: FulfillmentStatus;
  renewal_status?: 'PENDING_CONFIRMATION' | 'PENDING_VERIFICATION' | 'RESERVED' | 'RENEWED';
  reservation?: Reservation;
  renewed_expires_at?: number;
  product_id?: string;
  sku_id?: string;
  product_name?: string;
  sku_name?: string;
  quantity?: number;
  delivery_type?: string;
  buyer_account?: string;
  buyer_name?: string;
  failure_code?: string;
  card_used_count?: number;
  refundable?: boolean;
  cover_url?: string;
  original_points?: string;
  credit_points?: string;
  credit_source_order_id?: string;
  vpn_change_action?: string;
  upgrade_credit_locked?: boolean;
  cancelable?: boolean;
  cancel_action?: string;
  cancel_blocked_reason?: string;
  upgrade_credit?: UpgradeCreditBreakdown;
}

export interface CancelMyVPNOrderInput {
  order_id: string;
  request_id?: string;
}

export interface CancelMyVPNOrderResult {
  order_id: string;
  cancel_status: string;
  settlement_status: string;
  refund_points: string;
  failure_code?: string;
}

export type OrderRecord = Order;

export interface OrderItem {
  id?: string;
  product_name: string;
  sku_name: string;
  sku_code?: string;
  quantity: number;
  points_price: string;
  delivery_type: string;
  cover_url?: string;
  asset_display_name?: string;
  usage_button_text?: string;
  redeem_url?: string;
  usage_guide?: string;
  exchange_notice?: string;
  refundable?: boolean;
  card_format?: CardFormat;
}

export interface OrderDetail {
  order: Order;
  item: OrderItem;
  settlement_id: string;
  asset_entry_id: string;
  fulfillment?: {
    id: string;
    status: FulfillmentStatus;
    entitlement_version: EntitlementVersion;
    failure_code?: string;
  };
  account_id?: string;
  first_viewed_at?: string;
  first_downloaded_at?: string;
  download_count?: number;
}

export interface OrderStatusCounts {
  all: number;
  delivered: number;
  processing: number;
  dispatch_pending: number;
  uncertain: number;
  not_delivered: number;
}

export interface OrderPageResult extends PageResult<Order> {
  status_counts?: OrderStatusCounts;
}

export type OrderFulfillmentFilter = FulfillmentStatus | 'IN_PROGRESS';

export interface OrderListQuery {
  order_no: string;
  from_time: string;
  to_time: string;
  fulfillment_status?: OrderFulfillmentFilter | '' | string;
  buyer_id?: string;
  buyer_keyword?: string;
  settlement_method?: SettlementMethod | '';
}

export interface DeliveryUnit {
  unit_no: number;
  delivery_type: string;
  card_content: string;
  entitlement_id: string;
  buyer_used_time?: string;
  first_viewed_at?: string;
}

export interface DeliveryUsageResult {
  order_id: string;
  unit_no: number;
  buyer_used_time?: string;
  card_used_count: number;
}

export interface Redemption {
  sku_id: string;
  quantity: number;
  sale_revision: string;
  settlement_method: 'POINTS';
  request_id: string;
  confirmation?: string;
}

const read = async <T>(path: string, params?: object, silentError = false, signal?: AbortSignal) => {
  const response = await request.get<Result<T>>(`/blade-commerce${path}`, {
    params,
    signal,
    meta: { silentError },
  });
  return response.data.data;
};

export const getShopCategories = () => read<{ records: Category[] }>('/shop/categories');

export const getShopProducts = (
  current: number,
  size: number,
  query: {
    keyword: string;
    category_id: string;
    delivery_type?: string;
    sort_by?: ShopSortOption;
    only_redeemable?: boolean;
  }
) =>
  read<PageResult<Product>>('/shop/products', {
    current,
    size,
    keyword: query.keyword,
    category_id: query.category_id,
    ...(query.delivery_type ? { delivery_type: query.delivery_type } : {}),
    ...(query.sort_by ? { sort_by: query.sort_by } : {}),
    ...(query.only_redeemable ? { only_redeemable: true } : {}),
  });

export const getShopProduct = (id: string) => read<ProductDetail>('/shop/product', { id }, true);

export const getBuyerShopPolicy = () => read<ShopPolicy>('/shop/policy', undefined, true);

export interface VpnPurchasePreviewOptions {
  signal?: AbortSignal;
  previewOnly?: boolean;
}

export const getVpnPurchasePreview = async (
  sku_id: string,
  options?: AbortSignal | VpnPurchasePreviewOptions
) => {
  const resolved =
    options && typeof AbortSignal !== 'undefined' && options instanceof AbortSignal
      ? { signal: options }
      : (options as VpnPurchasePreviewOptions | undefined);
  const response = await request.get<Result<VpnPurchasePreview>>('/blade-commerce/shop/preview', {
    params: {
      sku_id,
      ...(resolved?.previewOnly ? { preview_only: true } : {}),
    },
    signal: resolved?.signal,
    meta: { silentError: true },
  });
  return response.data.data;
};

export const getMyAsset = (silentError = false, signal?: AbortSignal) =>
  read<Account>('/me/assets', undefined, silentError, signal);

export const getMyEntries = (current: number, size: number, query?: EntryListQuery) =>
  read<PageResult<Entry>>('/me/entries', {
    current,
    size,
    ...(query?.source_type ? { source_type: query.source_type } : {}),
    ...(query?.direction ? { direction: query.direction } : {}),
    ...(query?.include_direct_pass_through ? { include_direct_pass_through: true } : {}),
  });

export const getOrders = (
  personal: boolean,
  current: number,
  size: number,
  query: OrderListQuery,
  signal?: AbortSignal
) => {
  const { buyer_id, buyer_keyword, fulfillment_status, settlement_method, ...sharedQuery } = query;
  return read<OrderPageResult>(
    personal ? '/me/orders' : '/order/list',
    {
      current,
      size,
      ...sharedQuery,
      ...(fulfillment_status ? { fulfillment_status } : {}),
      ...(settlement_method ? { settlement_method } : {}),
      ...(personal
        ? {}
        : {
            ...(buyer_id ? { buyer_id } : {}),
            ...(buyer_keyword ? { buyer_keyword } : {}),
          }),
    },
    false,
    signal
  );
};

export const getOrder = (personal: boolean, id: string) =>
  read<OrderDetail>(personal ? '/me/order' : '/order/detail', { id });

export const getOrderBuyerOptions = async (keyword: string) => {
  const result = await read<{ records: TranslationItem[] }>('/order/buyer-options', { keyword }, true);
  return result.records;
};

export const getMyDelivery = (id: string) =>
  read<{ records: DeliveryUnit[] }>('/me/deliveries', { id });

export const markMyDeliveryUsed = async (order_id: string, unit_no: number, used: boolean) => {
  const response = await request.post<Result<DeliveryUsageResult>>(
    '/blade-commerce/me/deliveries/usage',
    { order_id, unit_no, used }
  );
  return response.data.data;
};

export const getMyDownload = async (id: string) => {
  const response = await request.post<Result<{ url: string }>>('/blade-commerce/me/downloads', {
    id,
  });
  return response.data.data;
};

export const redeem = async (payload: Redemption) => {
  const response = await request.post<Result<OrderDetail>>('/blade-commerce/shop/redeem', payload, {
    meta: { silentError: true },
  });
  return response.data.data;
};

export const cancelMyVpnOrder = async (data: CancelMyVPNOrderInput, signal?: AbortSignal) => {
  const response = await request.post<Result<CancelMyVPNOrderResult>>(
    '/blade-commerce/me/orders/cancel-vpn',
    data,
    {
      signal,
      meta: { silentError: true },
      ...(data.request_id ? { headers: { 'Idempotency-Key': data.request_id } } : {}),
    }
  );
  return response.data.data;
};
