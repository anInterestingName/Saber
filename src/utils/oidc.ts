import type { JSONWebKeySet } from 'jose';
import { getOidcConfig } from '@/config/oidc';
import { oidcProtocolRequest } from '@/api/oidc';
import { t } from '@/lang';
import { getAuthSession } from '@/utils/session';
import { OIDC_LOGOUT_KEY, OIDC_TRANSACTION_KEY, clearOidcLogin } from '@/utils/oidcStorage';
import type { TokenResult } from '@/types/auth';

interface Discovery {
  issuer: string;
  authorization_endpoint: string;
  token_endpoint: string;
  jwks_uri: string;
  end_session_endpoint: string;
  revocation_endpoint: string;
  code_challenge_methods_supported: string[];
}
interface Transaction {
  state: string;
  nonce: string;
  verifier: string;
  tenantId: string;
  createdAt: number;
  generation: string;
}
interface TokenResponse {
  access_token: string;
  id_token: string;
  token_type: string;
  expires_in: number;
}
const transactionKey = OIDC_TRANSACTION_KEY;
const logoutKey = OIDC_LOGOUT_KEY;

export { clearOidcLogin };

/** 登录/授权交互沿用发起事务选择的租户，过期或身份变更后不再展示凭据表单。 */
export const getOidcLoginTenant = () => {
  try {
    const transaction: Transaction = JSON.parse(sessionStorage.getItem(transactionKey) || 'null');
    if (
      !transaction ||
      !Number.isFinite(transaction.createdAt) ||
      transaction.createdAt > Date.now() ||
      Date.now() - transaction.createdAt > 600000 ||
      transaction.generation !== (getAuthSession()?.generation || '')
    )
      return '';
    return transaction.tenantId;
  } catch {
    return '';
  }
};
const base64url = (bytes: Uint8Array) =>
  btoa(String.fromCharCode(...bytes))
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/, '');
const random = () => base64url(crypto.getRandomValues(new Uint8Array(32)));
const hash = async (value: string) =>
  new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(value)));

const discovery = async () => {
  const config = getOidcConfig();
  const data = await oidcProtocolRequest<Discovery>(
    `${config.issuer.replace(/\/$/, '')}/.well-known/openid-configuration`
  );
  if (data.issuer !== config.issuer || !data.code_challenge_methods_supported?.includes('S256'))
    throw new Error(t('errors.auth.oidcIssuerMismatch'));
  for (const endpoint of [
    data.authorization_endpoint,
    data.token_endpoint,
    data.jwks_uri,
    data.end_session_endpoint,
    data.revocation_endpoint,
  ]) {
    const url = new URL(endpoint);
    if (
      url.origin !== new URL(config.issuer).origin ||
      url.protocol !== new URL(config.issuer).protocol ||
      url.username ||
      url.password ||
      url.hash
    )
      throw new Error(t('errors.auth.oidcUnsafeEndpoint'));
  }
  return data;
};

export const beginOidcLogin = async (tenantId: string) => {
  if (!tenantId.trim()) throw new Error(t('errors.auth.tenantRequired'));
  const config = getOidcConfig();
  const metadata = await discovery();
  const transaction: Transaction = {
    state: random(),
    nonce: random(),
    verifier: random(),
    tenantId: tenantId.trim(),
    createdAt: Date.now(),
    generation: getAuthSession()?.generation || '',
  };
  const url = new URL(metadata.authorization_endpoint);
  url.search = new URLSearchParams({
    client_id: config.clientId,
    redirect_uri: config.redirectUri,
    response_type: 'code',
    scope: 'openid profile',
    audience: config.audience,
    state: transaction.state,
    nonce: transaction.nonce,
    code_challenge: base64url(await hash(transaction.verifier)),
    code_challenge_method: 'S256',
    // 每次明确认证租户，避免跨租户沿用 Hydra 已记住的登录身份。
    prompt: 'login',
  }).toString();
  sessionStorage.setItem(transactionKey, JSON.stringify(transaction));
  window.location.assign(url.href);
};

export const finishOidcLogin = async (callbackUrl: string) => {
  const config = getOidcConfig();
  const url = new URL(callbackUrl);
  if (`${url.origin}${url.pathname}` !== config.redirectUri || url.hash)
    throw new Error(t('errors.auth.oidcCallbackMismatch'));
  const raw = sessionStorage.getItem(transactionKey);
  sessionStorage.removeItem(transactionKey); // 无论成功失败均单次消费，刷新不能重放。
  window.history.replaceState(null, '', url.pathname);
  if (!raw) throw new Error(t('errors.auth.oidcRequestMissing'));
  const transaction: Transaction = JSON.parse(raw);
  const states = url.searchParams.getAll('state');
  if (
    states.length !== 1 ||
    states[0] !== transaction.state ||
    !transaction.nonce ||
    !transaction.verifier ||
    !transaction.tenantId ||
    !Number.isFinite(transaction.createdAt) ||
    Date.now() - transaction.createdAt > 600000 ||
    transaction.createdAt > Date.now() ||
    transaction.generation !== (getAuthSession()?.generation || '')
  )
    throw new Error(t('errors.auth.oidcStateMismatch'));
  if (url.searchParams.has('error')) throw new Error(t('errors.auth.oidcDenied'));
  const codes = url.searchParams.getAll('code');
  if (codes.length !== 1 || !codes[0]) throw new Error(t('errors.auth.oidcMissingCode'));
  if (url.searchParams.has('iss') && url.searchParams.get('iss') !== config.issuer)
    throw new Error(t('errors.auth.oidcCallbackIssuerMismatch'));
  const metadata = await discovery();
  const token = await oidcProtocolRequest<TokenResponse>(
    metadata.token_endpoint,
    new URLSearchParams({
      grant_type: 'authorization_code',
      client_id: config.clientId,
      code: codes[0],
      redirect_uri: config.redirectUri,
      code_verifier: transaction.verifier,
    })
  );
  if (
    !token.access_token ||
    !token.id_token ||
    token.token_type?.toLowerCase() !== 'bearer' ||
    !(token.expires_in > 0)
  )
    throw new Error(t('errors.auth.oidcTokenInvalid'));
  const { createLocalJWKSet, jwtVerify } = await import('jose');
  const keys = createLocalJWKSet(await oidcProtocolRequest<JSONWebKeySet>(metadata.jwks_uri));
  const { payload: identity } = await jwtVerify(token.id_token, keys, {
    issuer: config.issuer,
    audience: config.clientId,
    algorithms: ['RS256'],
    requiredClaims: ['exp', 'iat', 'sub', 'nonce'],
    clockTolerance: 30,
  });
  const { payload: access } = await jwtVerify(token.access_token, keys, {
    issuer: config.issuer,
    audience: config.audience,
    algorithms: ['RS256'],
    requiredClaims: ['exp', 'sub'],
  });
  const ext = access.ext as { tenant_id?: string; user_id?: string; category?: string } | undefined;
  if (
    identity.nonce !== transaction.nonce ||
    identity.tenant_id !== transaction.tenantId ||
    typeof identity.user_id !== 'string' ||
    identity.sub !== `${transaction.tenantId}:${identity.user_id}` ||
    identity.iat > Date.now() / 1000 + 30 ||
    (identity.azp != null && identity.azp !== config.clientId) ||
    (Array.isArray(identity.aud) && identity.aud.length > 1 && identity.azp !== config.clientId) ||
    access.sub !== identity.sub ||
    ext?.tenant_id !== transaction.tenantId ||
    ext?.user_id !== identity.user_id ||
    ext?.category !== 'access_token'
  )
    throw new Error(t('errors.auth.oidcClaimsMismatch'));
  if (
    identity.at_hash &&
    identity.at_hash !== base64url((await hash(token.access_token)).slice(0, 16))
  )
    throw new Error(t('errors.auth.oidcAtHashMismatch'));
  if (transaction.generation !== (getAuthSession()?.generation || ''))
    throw new Error(t('errors.auth.oidcIdentityChanged'));
  const result: TokenResult = {
    access_token: token.access_token,
    refresh_token: '',
    token_type: 'Bearer',
    expires_in: Math.min(token.expires_in, access.exp - Date.now() / 1000),
  };
  return { token: result, tenantId: transaction.tenantId, idToken: token.id_token };
};

/** Challenge 重定向只能回到已配置的 Hydra Public 源，禁止前端开放重定向。 */
export const followOidcRedirect = (redirect: string) => {
  const url = new URL(redirect);
  if (
    url.origin !== new URL(getOidcConfig().issuer).origin ||
    url.protocol !== new URL(getOidcConfig().issuer).protocol ||
    url.username ||
    url.password ||
    url.hash
  )
    throw new Error(t('errors.auth.oidcUnsafeRedirect'));
  window.location.assign(url.href);
};

export const prepareOidcLogout = async (accessToken: string, idToken: string) => {
  const config = getOidcConfig();
  const metadata = await discovery();
  await oidcProtocolRequest(
    metadata.revocation_endpoint,
    new URLSearchParams({
      token: accessToken,
      token_type_hint: 'access_token',
      client_id: config.clientId,
    })
  );
  const state = random();
  sessionStorage.setItem(logoutKey, JSON.stringify({ state, createdAt: Date.now() }));
  const url = new URL(metadata.end_session_endpoint);
  url.search = new URLSearchParams({
    id_token_hint: idToken,
    post_logout_redirect_uri: config.postLogoutRedirectUri,
    state,
  }).toString();
  return url.href;
};

export const finishOidcLogout = () => {
  const raw = sessionStorage.getItem(logoutKey);
  sessionStorage.removeItem(logoutKey);
  const params = new URL(window.location.href).searchParams;
  window.history.replaceState(null, '', window.location.pathname);
  if (!raw) throw new Error(t('errors.auth.oidcLogoutMissing'));
  const pending: { state: string; createdAt: number } = JSON.parse(raw);
  if (
    getAuthSession() ||
    !Number.isFinite(pending.createdAt) ||
    params.getAll('state').length !== 1 ||
    params.get('state') !== pending.state ||
    Date.now() - pending.createdAt > 600000 ||
    pending.createdAt > Date.now()
  )
    throw new Error(t('errors.auth.oidcLogoutStateMismatch'));
};
