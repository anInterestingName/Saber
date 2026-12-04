import request from '@/axios';
import { runtimeSettingsAPI } from '@/api/runtimeSettings';

export const vpnSettings = runtimeSettingsAPI('/blade-vpn/settings');
import type { BladeResponse } from '@/types/option';

export type VpnSettingReadMode = 'cached' | 'authoritative';
export type VpnSettingSource = 'default' | 'tenant';

export interface VpnOperatorGrantSetting {
  key: string;
  enabled: boolean;
  source: VpnSettingSource;
  version: number;
  updatedAt?: string;
  updatedBy?: string;
  cacheMaxAgeSeconds: number;
}

export interface VpnOperatorGrantSettingUpdate {
  enabled: boolean;
  expectedVersion: number;
}

const base = '/blade-vpn/settings/operator-grant';

export const getVpnOperatorGrantSetting = (
  mode: VpnSettingReadMode = 'cached',
  signal?: AbortSignal
) =>
  request<BladeResponse<VpnOperatorGrantSetting>>({
    url: base,
    params: { mode },
    signal,
    meta: { silentError: true },
  });

export const updateVpnOperatorGrantSetting = (
  data: VpnOperatorGrantSettingUpdate,
  signal?: AbortSignal
) =>
  request<BladeResponse<VpnOperatorGrantSetting>>({
    url: base,
    method: 'post',
    data,
    signal,
    meta: { silentError: true },
  });
