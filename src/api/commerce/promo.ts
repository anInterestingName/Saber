import type { AxiosResponse } from 'axios';
import request from '@/axios';
import { runtimeSettingsAPI } from '@/api/runtimeSettings';
import type { PaymentMethod, PaymentPricingMode } from './payment';

export const PROMO_RECHARGE_ENABLED_KEY = 'commerce.promo.recharge_enabled';
export const promoSettings = runtimeSettingsAPI('/blade-commerce/promo/settings');

export const PROMO_PERMISSIONS = {
  view: 'commerce:promo:view',
  edit: 'commerce:promo:edit',
  codeGenerate: 'commerce:promo:code:generate',
  codeExport: 'commerce:promo:code:export',
} as const;

export type PromoScene = 'RECHARGE';
export type PromoBenefitType =
  | 'CASH_OFF'
  | 'CASH_DISCOUNT'
  | 'BONUS_POINTS_FIXED'
  | 'BONUS_POINTS_PCT';
export type PromoPricingModeScope = 'ALL' | 'PACKAGE' | 'CUSTOM';
export type PromoCampaignState = 'DRAFT' | 'ACTIVE' | 'PAUSED' | 'ENDED';
export type PromoCampaignTargetState = 'ACTIVE' | 'PAUSED' | 'ENDED';
export type PromoBatchCreateMode = 'CUSTOM' | 'GENERATED';
export type PromoBatchState = 'ACTIVE' | 'REVOKED';
export type PromoCodeState = 'ACTIVE' | 'REVOKED';
export type PromoUsageState = 'RESERVED' | 'COMMITTED' | 'RELEASED' | 'LATE_COMMITTED';
export type PromoBizRefType = 'RECHARGE_ORDER';

export interface PromoPage<T> {
  records: T[];
  total: string;
  current: number;
  size: number;
}

export interface PromoRequestOptions {
  silentError?: boolean;
  signal?: AbortSignal;
}

export interface PromoCampaign {
  id: string;
  scene: PromoScene;
  name: string;
  benefit_type: PromoBenefitType;
  apply_pricing_mode: PromoPricingModeScope;
  discount_fen: string;
  discount_bps: number;
  max_discount_fen: string;
  bonus_points: string;
  bonus_bps: number;
  max_bonus_points: string;
  min_order_amount_fen: string;
  min_payable_fen: string;
  allow_stack_tier_bonus: boolean;
  allow_epay: boolean;
  total_quota: number;
  reserved_count: number;
  used_count: number;
  late_committed_count: number;
  per_user_limit: number;
  valid_from: string;
  valid_to: string;
  campaign_state: PromoCampaignState;
  lock_version: string;
  has_codes: boolean;
  created_at: string;
  updated_at: string;
}

export interface PromoCampaignQuery {
  keyword?: string;
  campaign_state?: PromoCampaignState | '';
  benefit_type?: PromoBenefitType | '';
}

export interface SavePromoCampaignInput {
  id?: string;
  name: string;
  benefit_type: PromoBenefitType;
  apply_pricing_mode: PromoPricingModeScope;
  discount_fen?: string;
  discount_bps?: number;
  max_discount_fen?: string;
  bonus_points?: string;
  bonus_bps?: number;
  max_bonus_points?: string;
  min_order_amount_fen?: string;
  min_payable_fen: string;
  allow_stack_tier_bonus: boolean;
  allow_epay: boolean;
  total_quota?: number;
  per_user_limit?: number;
  valid_from: string;
  valid_to: string;
  lock_version?: string;
}

export interface SetPromoCampaignStateInput {
  id: string;
  target_state: PromoCampaignTargetState;
  lock_version: string;
}

export interface CreatePromoCodesInput {
  campaign_id: string;
  source_name: string;
  create_mode: PromoBatchCreateMode;
  custom_code?: string;
  code_prefix?: string;
  code_count?: number;
  max_uses: number;
  per_user_limit?: number;
  expires_at?: string;
  request_id: string;
}

export interface PromoBatch {
  id: string;
  campaign_id: string;
  source_name: string;
  create_mode: PromoBatchCreateMode;
  code_prefix: string;
  code_count: number;
  request_id: string;
  batch_state: PromoBatchState;
  active_code_count: number;
  revoked_code_count: number;
  created_at: string;
  updated_at: string;
}

export interface PromoBatchQuery {
  campaign_id: string;
  batch_state?: PromoBatchState | '';
}

export interface RevokePromoBatchResult {
  batch: PromoBatch;
  revoked_codes: number;
}

export interface PromoCode {
  id: string;
  campaign_id: string;
  batch_id: string;
  source_name: string;
  display_code: string;
  normalized_code: string;
  max_uses: number;
  per_user_limit?: number;
  effective_per_user_limit: number;
  reserved_count: number;
  used_count: number;
  late_committed_count: number;
  expires_at: string;
  effective_expires_at: string;
  code_state: PromoCodeState;
  created_at: string;
  updated_at: string;
}

export interface PromoCodeQuery {
  campaign_id: string;
  batch_id?: string;
  keyword?: string;
  code_state?: PromoCodeState | '';
}

export interface PromoUsage {
  id: string;
  scene: PromoScene;
  campaign_id: string;
  batch_id: string;
  code_id: string;
  display_code: string;
  user_id: string;
  biz_ref_type: PromoBizRefType;
  biz_ref_id: string;
  state: PromoUsageState;
  original_amount_fen: string;
  discount_amount_fen: string;
  payable_amount_fen: string;
  promo_bonus_points: string;
  benefit_snapshot_json: string;
  release_reason: string;
  reserved_at: string;
  committed_at: string;
  released_at: string;
}

export interface PromoUsageQuery {
  campaign_id: string;
  code_id?: string;
  user_id?: string;
  state?: PromoUsageState | '';
}

export interface PreviewRechargePromoInput {
  pricing_mode: PaymentPricingMode;
  package_id?: string;
  amount_fen?: string;
  promo_code: string;
  method?: PaymentMethod;
}

export interface RechargePromoPreview {
  display_code: string;
  campaign_name: string;
  benefit_type: PromoBenefitType;
  original_amount_fen: string;
  discount_amount_fen: string;
  payable_amount_fen: string;
  min_payable_fen: string;
  capped_by_min_payable: boolean;
  base_points: string;
  tier_bonus_points: string;
  promo_bonus_points: string;
  final_points: string;
  tier_bonus_stacked: boolean;
  allow_epay: boolean;
}

const base = '/blade-commerce/promo';

const buildRequestConfig = (options?: PromoRequestOptions) => ({
  signal: options?.signal,
  ...(options?.silentError ? { meta: { silentError: true } } : {}),
});

export const listPromoCampaigns = async (
  current: number,
  size: number,
  query: PromoCampaignQuery = {},
  options?: PromoRequestOptions
) =>
  (
    await request.get<{ data: PromoPage<PromoCampaign> }>(`${base}/campaign/list`, {
      ...buildRequestConfig(options),
      params: {
        current,
        size,
        ...(query.keyword?.trim() ? { keyword: query.keyword.trim() } : {}),
        ...(query.campaign_state ? { campaign_state: query.campaign_state } : {}),
        ...(query.benefit_type ? { benefit_type: query.benefit_type } : {}),
      },
    })
  ).data.data;

export const getPromoCampaign = async (id: string, options?: PromoRequestOptions) =>
  (
    await request.get<{ data: PromoCampaign }>(`${base}/campaign/detail`, {
      ...buildRequestConfig(options),
      params: { id },
    })
  ).data.data;

export const savePromoCampaign = async (
  data: SavePromoCampaignInput,
  options?: PromoRequestOptions
) =>
  (
    await request.post<{ data: PromoCampaign }>(
      `${base}/campaign/submit`,
      data,
      buildRequestConfig(options)
    )
  ).data.data;

export const setPromoCampaignState = async (
  data: SetPromoCampaignStateInput,
  options?: PromoRequestOptions
) =>
  (
    await request.post<{ data: PromoCampaign }>(
      `${base}/campaign/state`,
      data,
      buildRequestConfig(options)
    )
  ).data.data;

export const createPromoCodes = async (
  data: CreatePromoCodesInput,
  options?: PromoRequestOptions
) =>
  (
    await request.post<{ data: PromoBatch }>(
      `${base}/code/create`,
      data,
      buildRequestConfig(options)
    )
  ).data.data;

export const listPromoBatches = async (
  current: number,
  size: number,
  query: PromoBatchQuery,
  options?: PromoRequestOptions
) =>
  (
    await request.get<{ data: PromoPage<PromoBatch> }>(`${base}/batch/list`, {
      ...buildRequestConfig(options),
      params: {
        current,
        size,
        campaign_id: query.campaign_id,
        ...(query.batch_state ? { batch_state: query.batch_state } : {}),
      },
    })
  ).data.data;

export const revokePromoBatch = async (batchId: string, options?: PromoRequestOptions) =>
  (
    await request.post<{ data: RevokePromoBatchResult }>(
      `${base}/batch/revoke`,
      { batch_id: batchId },
      buildRequestConfig(options)
    )
  ).data.data;

/**
 * 导出批次优惠码 CSV（通过标准 Axios 鉴权头获取 Blob，不向 URL 拼接访问令牌）。
 */
export const exportPromoBatchCodes = (
  batchId: string,
  options?: PromoRequestOptions
): Promise<AxiosResponse<Blob>> =>
  request.get<Blob>(`${base}/batch/export`, {
    ...buildRequestConfig(options),
    params: { batch_id: batchId },
    responseType: 'blob',
  });

export const listPromoCodes = async (
  current: number,
  size: number,
  query: PromoCodeQuery,
  options?: PromoRequestOptions
) =>
  (
    await request.get<{ data: PromoPage<PromoCode> }>(`${base}/code/list`, {
      ...buildRequestConfig(options),
      params: {
        current,
        size,
        campaign_id: query.campaign_id,
        ...(query.batch_id?.trim() ? { batch_id: query.batch_id.trim() } : {}),
        ...(query.keyword?.trim() ? { keyword: query.keyword.trim() } : {}),
        ...(query.code_state ? { code_state: query.code_state } : {}),
      },
    })
  ).data.data;

export const revokePromoCode = async (codeId: string, options?: PromoRequestOptions) =>
  (
    await request.post<{ data: PromoCode }>(
      `${base}/code/revoke`,
      { code_id: codeId },
      buildRequestConfig(options)
    )
  ).data.data;

export const listPromoUsages = async (
  current: number,
  size: number,
  query: PromoUsageQuery,
  options?: PromoRequestOptions
) =>
  (
    await request.get<{ data: PromoPage<PromoUsage> }>(`${base}/usage/list`, {
      ...buildRequestConfig(options),
      params: {
        current,
        size,
        campaign_id: query.campaign_id,
        ...(query.code_id?.trim() ? { code_id: query.code_id.trim() } : {}),
        ...(query.user_id?.trim() ? { user_id: query.user_id.trim() } : {}),
        ...(query.state ? { state: query.state } : {}),
      },
    })
  ).data.data;

export const previewRechargePromo = async (data: PreviewRechargePromoInput, signal?: AbortSignal) =>
  (
    await request.post<{ data: RechargePromoPreview }>(
      `${base}/preview`,
      {
        pricing_mode: data.pricing_mode,
        ...(data.pricing_mode === 'PACKAGE' && data.package_id
          ? { package_id: data.package_id }
          : {}),
        ...(data.pricing_mode === 'CUSTOM' && data.amount_fen
          ? { amount_fen: data.amount_fen }
          : {}),
        promo_code: data.promo_code,
        ...(data.method ? { method: data.method } : {}),
      },
      {
        signal,
        meta: { silentError: true },
      }
    )
  ).data.data;
