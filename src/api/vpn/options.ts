import request from '@/axios';
import type { BladeResponse, TenantOption } from '@/types/option';

const paths = {
  'bind-tenants': '/blade-vpn/accounts/bind/tenants',
  'bind-users': '/blade-vpn/accounts/bind/users',
  'create-users': '/blade-vpn/accounts/manage/create/users',
  'grant-users': '/blade-vpn/subscriptions/grant/users',
  'panel-tenants': '/blade-vpn/panel/tenant-options',
};

export type VpnOptionSource = keyof typeof paths | 'panel-accounts';

interface OptionPage {
  options: { value: string; name: string; identifier?: string }[];
  nextOffset?: number;
}

interface OptionQuery {
  tenantId?: string;
  panelId?: string;
  keyword: string;
  offset?: number;
}

interface UserOption {
  id: string;
  account: string;
  name: string;
}

export const searchVpnOptions = async (
  source: VpnOptionSource,
  query: OptionQuery,
  signal: AbortSignal
): Promise<OptionPage> => {
  const keyword = query.keyword || undefined;
  if (source === 'panel-accounts') {
    const { data } = await request<BladeResponse<{ usernames: string[]; nextOffset?: number }>>({
      url: '/blade-vpn/accounts/bind/panel-users',
      params: { keyword, panelId: query.panelId, offset: query.offset },
      signal,
      timeout: 22000,
      meta: { silentError: true },
    });
    return {
      options: data.data.usernames.map(username => ({ value: username, name: username })),
      nextOffset: data.data.nextOffset,
    };
  }
  const response = await request<BladeResponse<(UserOption | TenantOption)[]>>({
    url: paths[source],
    params: {
      tenantId: source === 'bind-users' ? query.tenantId : undefined,
      keyword,
    },
    signal,
    meta: { silentError: true },
  });
  return {
    options: response.data.data.map(row =>
      'id' in row
        ? {
            value: row.id,
            name: row.name || row.account,
            identifier: row.name && row.name !== row.account ? row.account : undefined,
          }
        : { value: row.tenantId, name: row.tenantName || row.tenantId, identifier: row.tenantId }
    ),
  };
};
