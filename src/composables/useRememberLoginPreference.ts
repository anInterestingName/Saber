import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue';
import {
  linkRememberLoginAccount,
  readRememberLoginPreference,
  writeRememberLoginPreference,
} from '@/utils/rememberLogin';

export const useRememberLoginPreference = (
  tenantId: () => string,
  account: () => string,
  enabled: () => boolean
) => {
  const stored = ref(false);
  const pending = ref(false);
  const restore = () => {
    if (!enabled()) return;
    const username = account();
    stored.value = readRememberLoginPreference(tenantId(), username);
    if (!username.trim()) pending.value = stored.value;
  };
  const rememberLogin = computed({
    get: () => enabled() && (pending.value || stored.value),
    set: (checked: boolean) => {
      if (!enabled()) return;
      const tenant = tenantId();
      const username = account().trim();
      if (username && pending.value) writeRememberLoginPreference(tenant, '', false);
      pending.value = checked && !username;
      stored.value = checked;
      writeRememberLoginPreference(tenant, username, checked);
    },
  });

  watch(
    [enabled, tenantId, () => account().trim().toLowerCase()],
    ([active, tenant, username], [, previousTenant, previousAccount]) => {
      if (!active || previousTenant !== tenant || (previousAccount && !username))
        pending.value = false;
      restore();
    },
    { immediate: true, flush: 'sync' }
  );
  onMounted(() => window.addEventListener('storage', restore));
  onBeforeUnmount(() => window.removeEventListener('storage', restore));

  // 未填写账号时保存为租户内草稿，编辑完成后再归入当前账号。
  const bindAccountChoice = () => {
    if (pending.value && account().trim()) rememberLogin.value = true;
  };
  const linkAccount = (owner?: string) => {
    if (rememberLogin.value && owner) linkRememberLoginAccount(tenantId(), account(), owner);
  };
  return { rememberLogin, bindAccountChoice, linkAccount };
};
