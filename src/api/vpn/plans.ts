import request from '@/axios';
import type { PageResult } from '@/types/list';
import type { BladeResponse } from '@/types/option';

export interface PlanTerms {
  name: string;
  durationDays: number;
  quotaBytes: string;
  tier?: number;
}

export interface PlanInboundSelection {
  panelId: string;
  inboundIds: string[];
}

export interface PlanInboundScope {
  panelId: string;
  protocol: string;
  nodes: Array<{ id: string; tag: string }>;
}

export interface PlanInboundPanel {
  name: string;
  synced: boolean;
  scope: PlanInboundScope;
}

export interface PlanVersion extends PlanTerms {
  inboundScope?: PlanInboundScope;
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
  tier?: number;
  published?: PlanVersion;
  draft?: PlanVersion;
}

export interface PlanStatusCounts {
  all: number;
  published: number;
  hasDraft: number;
  retired: number;
}

export interface PlanPageResult extends PageResult<VpnPlan> {
  statusCounts?: PlanStatusCounts;
}

export interface PlanListQuery {
  keyword?: string;
  status?: string;
}

type PlanRevision = Pick<VpnPlan, 'id' | 'revision'>;
const base = '/blade-vpn/plans';

export const listPlans = (
  current: number,
  size: number,
  signal: AbortSignal,
  query?: PlanListQuery
) =>
  request<BladeResponse<PlanPageResult>>({
    url: `${base}/list`,
    params: {
      current,
      size,
      ...(query?.keyword?.trim() ? { keyword: query.keyword.trim() } : {}),
      ...(query?.status && query.status !== 'all' ? { status: query.status } : {}),
    },
    signal,
    meta: { silentError: true },
  });

export const getPlan = (
  id: string,
  { silentError = false, signal }: { silentError?: boolean; signal?: AbortSignal } = {}
) =>
  request<BladeResponse<VpnPlan>>({
    url: `${base}/detail`,
    params: { id },
    signal,
    meta: { silentError },
  });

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

export const savePlanDraft = (
  data: PlanTerms & PlanRevision & { inboundSelection?: PlanInboundSelection },
  signal: AbortSignal
) =>
  request<BladeResponse<VpnPlan>>({
    url: `${base}/draft`,
    method: 'post',
    data,
    signal,
    meta: { silentError: true },
  });

export const listPlanInboundOptions = (id: string, signal: AbortSignal) =>
  request<BladeResponse<{ panels: PlanInboundPanel[] }>>({
    url: `${base}/inbound-options`,
    params: { id },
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
