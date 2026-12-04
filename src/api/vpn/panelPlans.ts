import request from '@/axios';
import type { VpnPlan } from '@/api/vpn/plans';
import type { PageResult } from '@/types/list';
import type { BladeResponse } from '@/types/option';

interface PanelTenant {
  panelId: string;
  tenantId: string;
}

interface BindingChange extends PanelTenant {
  planId: string;
  enabled: boolean;
  defaultForNew?: boolean;
}

export interface PanelPlanBinding extends BindingChange {
  planCode: string;
  planName: string;
  planState: VpnPlan['state'];
}

const base = '/blade-vpn/panel';

export const listPanelPlanBindings = (
  current: number,
  size: number,
  params: PanelTenant,
  signal: AbortSignal
) =>
  request<BladeResponse<PageResult<PanelPlanBinding>>>({
    url: `${base}/plan-bindings`,
    params: { current, size, panelId: params.panelId, tenantId: params.tenantId },
    signal,
    meta: { silentError: true },
  });

export const listPanelBindablePlans = (
  current: number,
  size: number,
  params: PanelTenant,
  signal: AbortSignal
) =>
  request<BladeResponse<PageResult<VpnPlan>>>({
    url: `${base}/plan-options`,
    params: { current, size, panelId: params.panelId, tenantId: params.tenantId },
    signal,
    meta: { silentError: true },
  });

export const updatePanelPlanBinding = (data: BindingChange, signal: AbortSignal) =>
  request<BladeResponse<PanelPlanBinding>>({
    url: `${base}/plan-binding`,
    method: 'post',
    data,
    signal,
    meta: { silentError: true },
  });
