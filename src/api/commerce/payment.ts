import request from '@/axios';
import type { OrderDetail } from './selfService';

export type PaymentMethod = 'ALIPAY' | 'WECHAT';
export type CheckoutPaymentMethod = 'BALANCE' | PaymentMethod;
export type DefaultCheckoutMethod = 'AUTO' | CheckoutPaymentMethod;
export type PaymentChannel = PaymentMethod | 'ALLINPAY' | 'EPAY' | 'EPAY_V2';
export type PaymentPricingMode = 'PACKAGE' | 'CUSTOM' | 'DIRECT';
export type OrderScene = 'RECHARGE' | 'DIRECT_PURCHASE';
export type PaymentSettingsScope = 'RECHARGE' | 'DIRECT_PAY' | 'ADDRESSES' | 'PLATFORM_POLICY';
export type DirectPurchaseState =
  | 'UNPAID'
  | 'CLOSED'
  | 'PAID_PENDING_FULFILL'
  | 'COMPLETED'
  | 'FALLBACK_CREDITED';
export type DiagnosticCheckCode = 'CREDENTIAL' | 'GATEWAY' | 'WEBHOOK' | 'PROTOCOL';

export interface DiagnosticCheck {
  code: DiagnosticCheckCode;
  ok: boolean;
  detail: string;
}

export interface PaymentMerchantDiagnostic {
  merchant_id: string;
  channel: PaymentChannel;
  healthy: boolean;
  latency_ms: number;
  checks: DiagnosticCheck[];
}

export interface CustomRechargePolicy {
  enabled: boolean;
  points_per_yuan: string;
  min_amount_fen: string;
  max_amount_fen: string;
  integer_yuan_only: boolean;
  apply_tier_bonus: boolean;
  quick_amounts_fen: string[];
  revision: string;
}

export type SaveCustomRechargePolicyInput = CustomRechargePolicy;

export interface PaymentMerchant {
  id: string;
  channel: PaymentChannel;
  merchant_ref: string;
  app_ref: string;
  name: string;
  enabled: boolean;
  revision: string;
  credential_configured: boolean;
  gateway_url: string;
  credential_version: string;
  wap_enabled: boolean;
  identity_locked: boolean;
  notify_url: string;
  allow_refund: boolean;
  allow_user_refund: boolean;
}

export interface PaymentBinding {
  method: PaymentMethod;
  merchant_id: string;
  enabled: boolean;
  revision: string;
  sort: number;
}

export interface SavePaymentBindingInput {
  method: PaymentMethod;
  merchant_id: string;
  enabled: boolean;
  revision: string;
  sort?: number;
}

export interface RechargePackage {
  id: string;
  name: string;
  amount_fen: string;
  points: string;
  sort: number;
  enabled: boolean;
  revision: string;
  badge: string;
}

export interface PaymentAddresses {
  notify_origin: string;
  return_url: string;
  revision: string;
}

export interface PaymentPlatformPolicy {
  balance_pay_enabled: boolean;
  balance_pay_sort: number;
  combo_pay_enabled: boolean;
  default_method: DefaultCheckoutMethod;
  revision: string;
}

export interface CheckoutMethodOption {
  method: CheckoutPaymentMethod;
  sort: number;
  enabled: boolean;
}

export interface PaymentMethodOrderItem {
  method: CheckoutPaymentMethod;
  sort: number;
  revision: string;
}

export interface ReorderPaymentMethodsPayload {
  items: PaymentMethodOrderItem[];
}

export interface ReorderPaymentMethodsReply {
  platform_policy?: PaymentPlatformPolicy;
  bindings: PaymentBinding[];
}

export interface PaymentSettings {
  enabled: boolean;
  revision: string;
  merchants: PaymentMerchant[];
  bindings: PaymentBinding[];
  packages: RechargePackage[];
  addresses: PaymentAddresses;
  encryption_ready: boolean;
  readiness_issues: string[];
  custom_policy: CustomRechargePolicy;
  direct_pay_enabled: boolean;
  direct_pay_revision: string;
  direct_pay_readiness_issues: string[];
  platform_policy?: PaymentPlatformPolicy;
}

export interface SavePaymentSettingsInput {
  enabled?: boolean;
  revision?: string;
  addresses?: PaymentAddresses;
  scope?: PaymentSettingsScope;
  direct_pay_enabled?: boolean;
  direct_pay_revision?: string;
  platform_policy?: PaymentPlatformPolicy;
}

export type SavePaymentSettingsPayload = SavePaymentSettingsInput;

export type RechargeTerminal = 'DESKTOP' | 'MOBILE';
export type PaymentTerminal = RechargeTerminal;
export type RechargePaymentState = 'CREATED' | 'UNKNOWN' | 'PENDING' | 'PAID' | 'CLOSED';
export type RechargeCreditState = 'UNPAID' | 'PENDING' | 'CREDITED' | 'REFUND_HELD' | 'CANCELLED';
export type RechargeRefundState =
  | 'PENDING_REVIEW'
  | 'REJECTED'
  | 'CANCELLED'
  | 'NEEDS_REVIEW'
  | 'PENDING'
  | 'UNKNOWN'
  | 'MANUAL_CONFIRM'
  | 'SUCCEEDED'
  | 'RESTORE_PENDING'
  | 'FAILED';
export type RefundState = RechargeRefundState;
export type RefundInitiatorType = 'ADMIN' | 'USER';
export type RefundHoldMode = 'NONE' | 'POINTS' | 'CREDIT_PAUSE';

export interface RechargeOptions {
  enabled: boolean;
  packages: RechargePackage[];
  methods: PaymentMethod[];
  custom_policy: CustomRechargePolicy;
  promo_enabled: boolean;
}

export interface CheckoutRechargeInput {
  pricing_mode?: PaymentPricingMode;
  package_id?: string;
  package_revision?: string;
  amount_fen?: string;
  policy_revision?: string;
  expected_points?: string;
  promo_code?: string;
  expected_amount_fen?: string;
  method: PaymentMethod;
  terminal: RechargeTerminal;
  request_id: string;
}

export interface UserRefundTicket {
  id: string;
  state: RechargeRefundState;
  reason: string;
  review_note?: string;
  revision: string;
  created_at: string;
  reviewed_at?: string;
  refunded_at?: string;
  cancelled_at?: string;
}

export interface RechargeOrder {
  id: string;
  package_name: string;
  amount_fen: string;
  currency: 'CNY';
  points: string;
  method: PaymentMethod;
  payment_state: RechargePaymentState;
  credit_state: RechargeCreditState;
  refund_state?: RechargeRefundState;
  credit_entry_id?: string;
  created_at: string;
  expires_at: string;
  paid_at?: string;
  pricing_mode: PaymentPricingMode;
  bonus_points: string;
  original_amount_fen: string;
  discount_amount_fen: string;
  promo_bonus_points: string;
  promo_code: string;
  user_refundable: boolean;
  user_refund_disabled_reason?: string;
  user_refund_ticket?: UserRefundTicket;
  order_scene?: OrderScene;
  direct_order_id?: string;
  direct_purchase_id?: string;
}

export interface DirectPayOptions {
  enabled: boolean;
  methods: PaymentMethod[];
  min_amount_fen: string;
  max_amount_fen: string;
  points_per_yuan: string;
  balance_pay_enabled?: boolean;
  combo_pay_enabled?: boolean;
  default_method?: DefaultCheckoutMethod;
  ordered_methods?: CheckoutMethodOption[];
}

export interface CheckoutDirectPurchaseInput {
  sku_id: string;
  quantity: number;
  sale_revision: string;
  use_balance: boolean;
  expected_balance_points: string;
  expected_cash_amount_fen: string;
  method: PaymentMethod;
  terminal: RechargeTerminal;
  request_id: string;
  confirmation?: string;
}

export interface DirectPurchase {
  id: string;
  recharge_id: string;
  product_id: string;
  sku_id: string;
  product_name: string;
  sku_name: string;
  delivery_type: string;
  quantity: number;
  total_points: string;
  use_balance: boolean;
  expected_balance_points: string;
  cash_points: string;
  cash_amount_fen: string;
  cash_method: PaymentMethod;
  intent_state: DirectPurchaseState;
  order_id?: string;
  fallback_reason?: string;
  user_refundable: boolean;
  user_refund_disabled_reason?: string;
  refund_ticket?: UserRefundTicket;
  expires_at: string;
  created_at: string;
  updated_at: string;
  original_points?: string;
  credit_points?: string;
  vpn_change_action?: string;
  quote_expires_at?: string;
}

export interface DirectPurchaseCheckout {
  intent: DirectPurchase;
  instruction?: { kind: 'QR' | 'REDIRECT'; value: string };
  order?: OrderDetail;
}

export interface DirectPurchaseListQuery {
  intent_state?: DirectPurchaseState | '';
}

export interface RechargeCheckout {
  order: RechargeOrder;
  instruction?: { kind: 'QR' | 'REDIRECT'; value: string };
}

export interface RechargeRefund {
  id: string;
  recharge_id: string;
  state: RechargeRefundState;
  amount_fen: string;
  held_points: string;
  hold_entry_id?: string;
  release_entry_id?: string;
  merchant_refund_no: string;
  channel_refund_no?: string;
  failure_code?: string;
  refunded_at?: string;
  request_id?: string;
  reason?: string;
  initiator_type: RefundInitiatorType;
  hold_mode: RefundHoldMode;
  revision: string;
  reviewed_by?: string;
  reviewed_at?: string;
  review_note?: string;
  cancelled_at?: string;
  created_at: string;
  manual_resolved_by?: string;
  manual_resolved_at?: string;
  manual_resolution_note?: string;
}

export interface AdminRechargeOrder {
  order: RechargeOrder;
  buyer_id: string;
  buyer_name?: string;
  buyer_account?: string;
  merchant_id: string;
  channel: PaymentChannel;
  merchant_order_no: string;
  channel_trade_no?: string;
  credit_failure_code?: string;
  refunds: RechargeRefund[];
  merchant_allow_refund: boolean;
  merchant_allow_user_refund: boolean;
  refund_block_reason?: string;
}

export interface AdminRechargeQuery {
  buyer_id: string;
  buyer_keyword?: string;
  payment_state: RechargePaymentState | '';
  merchant_order_no: string;
  order_scene?: OrderScene | '';
  direct_purchase_state?: DirectPurchaseState | '';
}

export type AdminRechargeListQuery = AdminRechargeQuery;

export interface RefundRechargeInput {
  recharge_id: string;
  request_id: string;
  reason: string;
}

export interface ApplyMyRefundInput {
  recharge_id: string;
  request_id: string;
  reason: string;
}

export interface CancelMyRefundInput {
  id: string;
  revision: string;
}

export interface RefundReviewQuery {
  state?: RechargeRefundState | '';
  initiator_type?: RefundInitiatorType | '';
  buyer_id?: string;
  merchant_order_no?: string;
}

export interface RefundReviewRecord {
  refund: RechargeRefund;
  recharge: AdminRechargeOrder;
}

export interface RefundReviewPage extends RechargePage<RefundReviewRecord> {
  pending_count: string | number;
  manual_confirm_count: string | number;
}
export type RefundReviewList = RefundReviewPage;

export interface RefundReviewAccountSnapshot {
  account_status: number;
  available_points: string;
  required_points: string;
  held_points: string;
  shortfall_points: string;
}

export interface RefundReviewPostPaidOrder {
  order_id: string;
  order_no: string;
  product_name: string;
  sku_name: string;
  delivery_type: string;
  quantity: number;
  total_points: string;
  completed_time: string;
  settlement_status: string;
  fulfillment_status: string;
  refundable: boolean;
  first_viewed_at?: string;
  viewed_card_count: number;
  first_downloaded_at?: string;
  download_count: number;
  entitlement_status: number;
}

export interface RefundReviewContext {
  refund: RechargeRefund;
  recharge: AdminRechargeOrder;
  account: RefundReviewAccountSnapshot;
  post_paid_orders: RefundReviewPostPaidOrder[];
}

export interface ApproveRefundReviewInput {
  id: string;
  revision: string;
  note?: string;
}

export interface RejectRefundReviewInput {
  id: string;
  revision: string;
  reason: string;
}

export type ManualRefundResolutionOutcome = 'CONFIRMED_SUCCEEDED' | 'CONFIRMED_FAILED';

export interface ResolveManualRefundInput {
  id: string;
  revision: string;
  outcome: ManualRefundResolutionOutcome;
  note: string;
  channel_refund_no?: string;
}

export type PaymentDiscrepancyState = 'OPEN' | 'RESOLVED';

export interface PaymentDiscrepancy {
  id: string;
  merchant_id: string;
  recharge_id?: string;
  kind: string;
  reference: string;
  state: PaymentDiscrepancyState;
  resolution?: string;
  updated_at: string;
}

export interface PaymentDiscrepancyQuery {
  merchant_id: string;
  state: PaymentDiscrepancyState | '';
}

export interface RechargePage<T> {
  records: T[];
  total: string;
  current: number;
  size: number;
}

export type SaveMerchantInput = Omit<
  PaymentMerchant,
  | 'id'
  | 'credential_configured'
  | 'credential_version'
  | 'wap_enabled'
  | 'identity_locked'
  | 'allow_refund'
  | 'allow_user_refund'
> & {
  id?: string;
  allow_refund?: boolean;
  allow_user_refund?: boolean;
  credential_fields?: PaymentCredentialFields;
};
export interface DeleteMerchantInput {
  id: string;
  revision: string;
}
export type SaveRechargePackageInput = Omit<RechargePackage, 'id' | 'badge'> & {
  id?: string;
  badge?: string;
};
export type PaymentCredentialField =
  | 'private_key'
  | 'public_key'
  | 'merchant_serial'
  | 'platform_serial'
  | 'api_v3_key'
  | 'merchant_key'
  | 'org_id'
  | 'wap_enabled';
export type PaymentCredentialFields = Partial<Record<PaymentCredentialField, string>>;

const base = '/blade-commerce/payment';
const buyer = '/blade-commerce/me/recharge';
const shopDirectPay = '/blade-commerce/shop/direct-pay';
const myDirectPurchases = '/blade-commerce/me/direct-purchases';
const quiet = { meta: { silentError: true } };

export const getPaymentSettings = async () =>
  (await request.get<{ data: PaymentSettings }>(`${base}/settings`, quiet)).data.data;

export const savePaymentSettings = async (data: SavePaymentSettingsInput) =>
  (await request.post<{ data: PaymentSettings }>(`${base}/settings`, data, quiet)).data.data;

export const savePaymentAddresses = async (addresses: PaymentAddresses) =>
  (await request.post<{ data: PaymentSettings }>(`${base}/settings`, { addresses }, quiet)).data
    .data;

export const savePaymentMerchant = async (data: SaveMerchantInput) =>
  (await request.post<{ data: PaymentMerchant }>(`${base}/merchant/submit`, data, quiet)).data.data;

export const deletePaymentMerchant = async (data: DeleteMerchantInput) =>
  (await request.post<{ data: { id: string } }>(`${base}/merchant/remove`, data, quiet)).data.data;

export const testPaymentMerchant = async (id: string) =>
  (
    await request.post<{ data: PaymentMerchantDiagnostic }>(
      `${base}/merchant/test`,
      { id },
      quiet
    )
  ).data.data;

export const savePaymentBinding = async (data: SavePaymentBindingInput) =>
  (await request.post<{ data: PaymentBinding }>(`${base}/binding/submit`, data, quiet)).data.data;

export const reorderPaymentMethods = async (data: ReorderPaymentMethodsPayload) =>
  (
    await request.post<{ data: ReorderPaymentMethodsReply }>(
      `${base}/methods/order`,
      data,
      quiet
    )
  ).data.data;

export const saveRechargePackage = async (data: SaveRechargePackageInput) =>
  (await request.post<{ data: RechargePackage }>(`${base}/package/submit`, data, quiet)).data.data;

export const saveCustomRechargePolicy = async (data: SaveCustomRechargePolicyInput) =>
  (
    await request.post<{ data: CustomRechargePolicy }>(
      `${base}/custom-policy/submit`,
      data,
      quiet
    )
  ).data.data;

export const getRechargeOptions = async (terminal: RechargeTerminal) =>
  (
    await request.get<{ data: RechargeOptions }>(`${buyer}/options`, {
      ...quiet,
      params: { terminal },
    })
  ).data.data;

export const checkoutRecharge = async (data: CheckoutRechargeInput) =>
  (await request.post<{ data: RechargeCheckout }>(`${buyer}/checkout`, data, quiet)).data.data;

export const getMyRecharge = async (id: string) =>
  (
    await request.get<{ data: RechargeCheckout }>(`${buyer}/detail`, {
      ...quiet,
      params: { id },
    })
  ).data.data;

export const getMyRecharges = async (current: number, size: number) =>
  (
    await request.get<{ data: RechargePage<RechargeOrder> }>(`${buyer}/list`, {
      ...quiet,
      params: { current, size },
    })
  ).data.data;

export const cancelMyRecharge = async (rechargeId: string) =>
  (
    await request.post<{ data: RechargeOrder }>(
      `${buyer}/cancel`,
      { recharge_id: rechargeId },
      quiet
    )
  ).data.data;

export const getAdminRecharges = async (current: number, size: number, query: AdminRechargeQuery) =>
  (
    await request.get<{ data: RechargePage<AdminRechargeOrder> }>(`${base}/recharge/list`, {
      params: { current, size, ...query },
    })
  ).data.data;

export const getAdminRecharge = async (id: string) =>
  (
    await request.get<{ data: AdminRechargeOrder }>(`${base}/recharge/detail`, {
      params: { id },
    })
  ).data.data;

export const refundRecharge = async (data: RefundRechargeInput) =>
  (await request.post<{ data: RechargeRefund }>(`${base}/recharge/refund`, data, quiet)).data.data;

export const applyMyRefund = async (data: ApplyMyRefundInput) =>
  (
    await request.post<{ data: UserRefundTicket }>(`${buyer}/refund`, data, {
      ...quiet,
      headers: data.request_id ? { 'Idempotency-Key': data.request_id } : undefined,
    })
  ).data.data;

export const cancelMyRefund = async (data: CancelMyRefundInput) =>
  (await request.post<{ data: UserRefundTicket }>(`${buyer}/refund/cancel`, data, quiet)).data.data;

export const listRefundReviews = async (
  current: number,
  size: number,
  query: RefundReviewQuery = {},
  silentError = false,
  signal?: AbortSignal
) =>
  (
    await request.get<{ data: RefundReviewPage }>(`${base}/refund/review/list`, {
      params: { current, size, ...query },
      signal,
      ...(silentError ? quiet : {}),
    })
  ).data.data;

export const getRefundReviewContext = async (id: string) =>
  (
    await request.get<{ data: RefundReviewContext }>(`${base}/refund/review/detail`, {
      params: { id },
    })
  ).data.data;

export const approveRefundReview = async (data: ApproveRefundReviewInput) =>
  (await request.post<{ data: RechargeRefund }>(`${base}/refund/review/approve`, data, quiet)).data
    .data;

export const rejectRefundReview = async (data: RejectRefundReviewInput) =>
  (await request.post<{ data: RechargeRefund }>(`${base}/refund/review/reject`, data, quiet)).data
    .data;

export const resolveManualRefund = async (data: ResolveManualRefundInput) =>
  (await request.post<{ data: RechargeRefund }>(`${base}/refund/manual-resolve`, data, quiet)).data
    .data;

export const getPaymentDiscrepancies = async (
  current: number,
  size: number,
  query: PaymentDiscrepancyQuery,
  silentError = false,
  signal?: AbortSignal
) =>
  (
    await request.get<{ data: RechargePage<PaymentDiscrepancy> }>(`${base}/reconciliation/list`, {
      params: { current, size, ...query },
      signal,
      ...(silentError ? quiet : {}),
    })
  ).data.data;

export const resolvePaymentDiscrepancy = async (data: { id: string; resolution: string }) =>
  (await request.post<{ data: PaymentDiscrepancy }>(`${base}/reconciliation/resolve`, data)).data
    .data;

export const getDirectPayOptions = async (terminal: RechargeTerminal = 'DESKTOP') =>
  (
    await request.get<{ data: DirectPayOptions }>(`${shopDirectPay}/options`, {
      ...quiet,
      params: { terminal },
    })
  ).data.data;

export const checkoutDirectPurchase = async (data: CheckoutDirectPurchaseInput) =>
  (await request.post<{ data: DirectPurchaseCheckout }>(`${shopDirectPay}/checkout`, data, quiet))
    .data.data;

export const listMyDirectPurchases = async (
  current: number,
  size: number,
  query: DirectPurchaseListQuery = {}
) =>
  (
    await request.get<{ data: RechargePage<DirectPurchase> }>(myDirectPurchases, {
      ...quiet,
      params: {
        current,
        size,
        ...(query.intent_state ? { intent_state: query.intent_state } : {}),
      },
    })
  ).data.data;

export const getMyDirectPurchase = async (id: string) =>
  (
    await request.get<{ data: DirectPurchaseCheckout }>(`${myDirectPurchases}/detail`, {
      ...quiet,
      params: { id },
    })
  ).data.data;

export const cancelMyDirectPurchase = async (id: string) =>
  (await request.post<{ data: DirectPurchase }>(`${myDirectPurchases}/cancel`, { id }, quiet)).data
    .data;
