import { reactive } from 'vue';
import { checkRegistration, type RegistrationField } from '@/api/user';

type CheckStatus = 'idle' | 'checking' | 'available' | 'occupied' | 'failed';
interface FieldCheck {
  status: CheckStatus;
  key: string;
}

/** 注册字段查重：合并同值请求，编辑立即使旧结果失效，网络失败保持未知。 */
export const useRegistrationAvailability = () => {
  const fields = reactive<{ account: FieldCheck; email: FieldCheck }>({
    account: { status: 'idle', key: '' },
    email: { status: 'idle', key: '' },
  });
  const versions = { account: 0, email: 0 };
  const pending = new Map<string, Promise<boolean>>();
  const invalidate = (field: RegistrationField) => {
    ++versions[field];
    fields[field].key = '';
    fields[field].status = 'idle';
  };
  const check = async (tenantId: string, field: RegistrationField, raw: string) => {
    const value = raw.trim().toLowerCase();
    const key = JSON.stringify([tenantId, field, value]);
    const state = fields[field];
    if (state.key === key && ['available', 'occupied'].includes(state.status))
      return state.status === 'available';
    if (state.key === key && state.status === 'checking' && pending.has(key))
      return pending.get(key);
    const version = ++versions[field];
    state.key = key;
    state.status = 'checking';
    const request = (async () => {
      try {
        const response = await checkRegistration(tenantId, field, value);
        if (version !== versions[field]) return false;
        const result = response.data.data?.available;
        if (typeof result !== 'boolean') throw new Error('Invalid availability response');
        state.status = result ? 'available' : 'occupied';
        return result;
      } catch {
        if (version === versions[field]) state.status = 'failed';
        return false;
      }
    })();
    pending.set(key, request);
    void request.finally(() => {
      if (pending.get(key) === request) pending.delete(key);
    });
    return request;
  };
  return { fields, check, invalidate };
};
