import request from '@/axios';
import type { BladeResponse } from '@/types/option';

export type SettingReadMode = 'cached' | 'authoritative';

export interface RuntimeSetting {
  key: string;
  displayName: string;
  description: string;
  enabled: boolean;
  source: 'default' | 'tenant';
  version: number;
  updatedAt: string;
  updatedBy: string;
  cacheMaxAgeSeconds: number;
}

export interface RuntimeSettingUpdate {
  key: string;
  enabled: boolean;
  expectedVersion: number;
}

export const runtimeSettingsAPI = (base: string) => ({
  list: (mode: SettingReadMode, signal: AbortSignal) =>
    request<BladeResponse<RuntimeSetting[]>>({
      url: base + '/list',
      params: { mode },
      signal,
      meta: { silentError: true },
    }),
  update: (data: RuntimeSettingUpdate, signal: AbortSignal) =>
    request<BladeResponse<RuntimeSetting>>({
      url: base + '/item',
      method: 'post',
      data,
      signal,
      meta: { silentError: true },
    }),
});

export type RuntimeSettingsAPI = ReturnType<typeof runtimeSettingsAPI>;
