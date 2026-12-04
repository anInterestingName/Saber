import { defineStore } from 'pinia';
import dayjs from 'dayjs';
import { sendLogs } from '@/api/user';
import { t } from '@/lang';
import { getStore, setStore } from '@/utils/store';

export interface LogItem {
  type?: string;
  message?: string;
  stack?: string;
  info: string;
  url: string;
  time: string;
}

export interface LogPayload {
  type?: string;
  message?: string;
  stack?: string;
  info?: object | string | number | boolean | null;
}

const MAX_LOCAL_LOGS = 50;
const MAX_REPORT_BATCH = 50;

const sanitizeText = (raw: string, maxLen: number) => {
  if (!raw) return '';
  return raw
    .replace(/\bbearer\s+[A-Za-z0-9\-._~+/]+=*/gi, 'Bearer ******')
    .replace(/\beyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\b/g, '******')
    .replace(
      /([?&](?:access_token|refresh_token|token|password|secret|signature)=)[^&#\s]*/gi,
      '$1******'
    )
    .replace(
      /([?&](?:code|state|nonce|id_token|id_token_hint|client_secret|code_verifier|code_challenge|login_challenge|consent_challenge|logout_challenge)=)[^&#\s]*/gi,
      '$1******'
    )
    .replace(
      /\b(password|old_password|new_password|confirm_password|access_token|refresh_token|blade-auth|authorization|secret)\s*([:=])\s*([^\s,;]+)/gi,
      '$1$2******'
    )
    .slice(0, maxLen);
};

const getStoredLogs = () => {
  const value = getStore({ name: 'logsList' });
  return Array.isArray(value) ? (value as LogItem[]) : [];
};

export const useLogsStore = defineStore('logs', {
  state: () => ({
    logsList: getStoredLogs(),
    sending: false,
    lastSendError: '',
  }),
  getters: {
    logCount: state => state.logsList.length,
    isEmpty(): boolean {
      return this.logCount === 0;
    },
  },
  actions: {
    addLog(payload: LogPayload) {
      // 上报自身期间发生的异常不再递归追加，防止上报风暴
      if (this.sending) return;
      const item: LogItem = {
        type: sanitizeText(String(payload.type || 'error'), 32),
        message: sanitizeText(String(payload.message || ''), 500),
        stack: sanitizeText(String(payload.stack || ''), 2000),
        info: sanitizeText(
          typeof payload.info === 'object' && payload.info !== null
            ? JSON.stringify(payload.info)
            : String(payload.info ?? ''),
          500
        ),
        url: sanitizeText(typeof window !== 'undefined' ? window.location.href : '', 500),
        time: dayjs().format('YYYY-MM-DD HH:mm:ss'),
      };
      this.logsList.push(item);
      if (this.logsList.length > MAX_LOCAL_LOGS) {
        this.logsList.splice(0, this.logsList.length - MAX_LOCAL_LOGS);
      }
      setStore({ name: 'logsList', content: this.logsList });
    },
    clearLogs() {
      this.logsList = [];
      this.lastSendError = '';
      setStore({ name: 'logsList', content: this.logsList });
    },
    async SendLogs() {
      if (this.sending || this.logsList.length === 0) return;
      this.sending = true;
      this.lastSendError = '';
      try {
        const batch = this.logsList.slice(0, MAX_REPORT_BATCH).map(item => ({
          type: sanitizeText(String(item.type || 'info'), 32),
          message: sanitizeText(String(item.message || ''), 500),
          stack: sanitizeText(String(item.stack || ''), 2000),
          info: sanitizeText(String(item.info || ''), 500),
          url: sanitizeText(String(item.url || ''), 500),
          time: sanitizeText(String(item.time || ''), 64),
        }));
        await sendLogs(batch);
        this.clearLogs();
      } catch (error) {
        this.lastSendError = error instanceof Error ? error.message : t('errors.auth.logSendFailed');
        throw error;
      } finally {
        this.sending = false;
      }
    },
  },
});
