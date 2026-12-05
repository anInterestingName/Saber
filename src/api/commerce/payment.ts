import request from '@/axios';

export type PaymentMethod = 'ALIPAY' | 'WECHAT';
export type PaymentChannel = PaymentMethod | 'ALLINPAY' | 'EPAY';
export type PaymentPricingMode = 'PACKAGE' | 'CUSTOM';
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
}

export type RechargeTerminal = 'DESKTOP' | 'MOBILE';
export type PaymentTerminal = RechargeTerminal;
export type RechargePaymentState = 'CREATED' | 'UNKNOWN' | 'PENDING' | 'PAID' | 'CLOSED';
export type RechargeCreditState = 'UNPAID' | 'PENDING' | 'CREDITED' | 'REFUND_HELD' | 'CANCELLED';
export type RechargeRefundState =
  | 'NEEDS_REVIEW'
  | 'PENDING'
  | 'UNKNOWN'
  | 'SUCCEEDED'
  | 'RESTORE_PENDING'
  | 'FAILED';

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
}

export interface AdminRechargeOrder {
  order: RechargeOrder;
  buyer_id: string;
  merchant_id: string;
  channel: PaymentChannel;
  merchant_order_no: string;
  channel_trade_no?: string;
  credit_failure_code?: string;
  refunds: RechargeRefund[];
}

export interface AdminRechargeQuery {
  buyer_id: string;
  payment_state: RechargePaymentState | '';
  merchant_order_no: string;
}

export interface RefundRechargeInput {
  recharge_id: string;
  request_id: string;
  reason: string;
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
  'id' | 'credential_configured' | 'credential_version' | 'wap_enabled' | 'identity_locked'
> & {
  id?: string;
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
const quiet = { meta: { silentError: true } };

export const getPaymentSettings = async () =>
  (await request.get<{ data: PaymentSettings }>(`${base}/settings`, quiet)).data.data;

export const savePaymentSettings = async (data: Pick<PaymentSettings, 'enabled' | 'revision'>) =>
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

export const getPaymentDiscrepancies = async (
  current: number,
  size: number,
  query: PaymentDiscrepancyQuery
) =>
  (
    await request.get<{ data: RechargePage<PaymentDiscrepancy> }>(`${base}/reconciliation/list`, {
      params: { current, size, ...query },
    })
  ).data.data;

export const resolvePaymentDiscrepancy = async (data: { id: string; resolution: string }) =>
  (await request.post<{ data: PaymentDiscrepancy }>(`${base}/reconciliation/resolve`, data)).data
    .data;
