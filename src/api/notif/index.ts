import request from '@/axios';

export interface QuietHoursConfig {
  quiet_hours_enabled: boolean;
  quiet_start_min: number;
  quiet_end_min: number;
  timezone: string;
}

const base = '/blade-notif/preferences';

export const getQuietHours = async (silentError = false) =>
  (
    await request.get<{ data: QuietHoursConfig }>(`${base}/quiet-hours`, {
      meta: { silentError },
    })
  ).data.data;

export const saveQuietHours = async (data: QuietHoursConfig, silentError = false) =>
  (
    await request.post<{ data: QuietHoursConfig }>(`${base}/quiet-hours`, data, {
      meta: { silentError },
    })
  ).data.data;
