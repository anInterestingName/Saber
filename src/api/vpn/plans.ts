import request from '@/axios';
import type { PageResult } from '@/types/list';
import type { BladeResponse } from '@/types/option';

export interface PlanTerms {
  name: string;
  durationDays: number;
  quotaBytes: string;
}

export interface PlanVersion extends PlanTerms {
  id: string;
  number: number;
  publishedAt?: string;
  poolKey?: '' | 'hk';
}

export interface VpnPlan {
  id: string;
  code: string;
  state: 'draft' | 'published' | 'retired';
  revision: string;
  published?: PlanVersion;
  draft?: PlanVersion;
}

type PlanRevision = Pick<VpnPlan, 'id' | 'revision'>;
const base = '/blade-vpn/plans';

export const listPlans = (current: number, size: number, signal: AbortSignal) =>
  request<BladeResponse<PageResult<VpnPlan>>>({
    url: `${base}/list`,
    params: { current, size },
    signal,
    meta: { silentError: true },
  });

export const getPlan = (id: string, { silentError = false } = {}) =>
  request<BladeResponse<VpnPlan>>({ url: `${base}/detail`, params: { id }, meta: { silentError } });

export const listPlanVersions = (id: string, current: number, size: number, signal: AbortSignal) =>
  request<BladeResponse<PageResult<PlanVersion>>>({
    url: `${base}/versions`,
    params: { id, current, size },
    signal,
    meta: { silentError: true },
  });

export const createPlan = (data: PlanTerms & { code: string }, signal: AbortSignal) =>
  request<BladeResponse<VpnPlan>>({
    url: `${base}/create`,
    method: 'post',
    data,
    signal,
    meta: { silentError: true },
  });

export const savePlanDraft = (data: PlanTerms & PlanRevision, signal: AbortSignal) =>
  request<BladeResponse<VpnPlan>>({
    url: `${base}/draft`,
    method: 'post',
    data,
    signal,
    meta: { silentError: true },
  });

export const publishPlan = (data: PlanRevision, signal: AbortSignal) =>
  request<BladeResponse<VpnPlan>>({
    url: `${base}/publish`,
    method: 'post',
    data,
    signal,
    meta: { silentError: true },
  });

export const retirePlan = (data: PlanRevision, signal: AbortSignal) =>
  request<BladeResponse<VpnPlan>>({
    url: `${base}/retire`,
    method: 'post',
    data,
    signal,
    meta: { silentError: true },
  });
