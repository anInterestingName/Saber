import { t } from '@/lang';

/** OIDC 按部署配置显式开启；public SPA 始终不配置客户端密钥。 */
export const oidcEnabled = import.meta.env.VITE_OIDC_ENABLED === 'true';

export const getOidcConfig = () => {
  if (!oidcEnabled) throw new Error(t('errors.auth.oidcDisabled'));
  const issuer = String(import.meta.env.VITE_OIDC_ISSUER || '');
  const clientId = String(import.meta.env.VITE_OIDC_CLIENT_ID || '');
  const audience = String(import.meta.env.VITE_OIDC_AUDIENCE || '');
  const publicUrl = (value: string) => {
    const url = new URL(value);
    if (
      url.username ||
      url.password ||
      url.hash ||
      (url.protocol !== 'https:' &&
        !(url.protocol === 'http:' && ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname)))
    )
      throw new Error(t('errors.auth.oidcHttpsRequired'));
    return url;
  };
  const issuerUrl = publicUrl(issuer);
  if (issuerUrl.search || !clientId || !audience || audience === clientId)
    throw new Error(t('errors.auth.oidcConfigRequired'));
  const appBase = new URL(import.meta.env.VITE_APP_BASE || '/', window.location.origin);
  const callback = publicUrl(
    import.meta.env.VITE_OIDC_REDIRECT_URI || new URL('oidc/callback', appBase).href
  );
  const logout = publicUrl(
    import.meta.env.VITE_OIDC_POST_LOGOUT_REDIRECT_URI || new URL('oidc/signed-out', appBase).href
  );
  if (
    callback.origin !== window.location.origin ||
    logout.origin !== window.location.origin ||
    callback.search ||
    logout.search
  )
    throw new Error(t('errors.auth.oidcSameOriginRequired'));
  return {
    issuer,
    clientId,
    audience,
    redirectUri: callback.href,
    postLogoutRedirectUri: logout.href,
  };
};
