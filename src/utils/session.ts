import website from '@/config/website';
import { t } from '@/lang';
import { removeRefreshToken, removeToken, setToken } from '@/utils/auth';
import { removeStore } from '@/utils/store';
import type { TokenResult } from '@/types/auth';
import type { BrowserSessionResult } from '@/api/session';

/** v2 只在当前标签保存短期令牌，长期恢复凭据由服务端 HttpOnly Cookie 保管。 */
export interface AuthSession {
  authMethod?: 'oidc' | 'browser';
  idToken?: string;
  generation: string;
  tenantId: string;
  accessToken: string;
  refreshToken: string;
  expiresAt: number;
  remembered?: boolean;
  absoluteExpiresAt?: number;
  sessionId?: string;
  sessionVersion?: number;
}

const sessionKey = `${website.key}-auth-session-v2`;
const generationKey = `${sessionKey}-generation`;
const logoutKey = `${sessionKey}-logout`;
const methodKey = `${sessionKey}-method`;
type SessionListener = (session: AuthSession | null, external: boolean) => void;
const listeners = new Set<SessionListener>();

export const sessionGeneration = () => localStorage.getItem(generationKey) || '';
export const currentAuthMethod = () => localStorage.getItem(methodKey);
export const beginSessionGeneration = () => {
  const generation = crypto.randomUUID();
  localStorage.setItem(generationKey, generation);
  return generation;
};
export const logoutIntent = () => localStorage.getItem(logoutKey);
export const setLogoutIntent = (state: 'pending' | 'confirmed') =>
  localStorage.setItem(logoutKey, state);
export const clearLogoutIntent = () => localStorage.removeItem(logoutKey);

export const getAuthSession = (): AuthSession | null => {
  const raw = sessionStorage.getItem(sessionKey);
  if (!raw) return null;
  try {
    const session: Partial<AuthSession> = JSON.parse(raw);
    if (
      !session.generation ||
      session.generation !== sessionGeneration() ||
      !session.tenantId ||
      !session.accessToken ||
      session.refreshToken !== '' ||
      !Number.isFinite(session.expiresAt) ||
      (session.authMethod === 'oidc' && !session.idToken)
    )
      return null;
    return session as AuthSession;
  } catch {
    return null;
  }
};

const emitSession = (external = false) =>
  listeners.forEach(listener => listener(getAuthSession(), external));
export const subscribeAuthSession = (listener: SessionListener) => {
  listeners.add(listener);
  return () => listeners.delete(listener);
};
export const saveAuthSession = (session: AuthSession) => {
  if (session.generation !== sessionGeneration()) throw new StaleSessionError();
  sessionStorage.setItem(sessionKey, JSON.stringify({ ...session, refreshToken: '' }));
  localStorage.setItem(methodKey, session.authMethod || 'legacy');
  setToken(session.accessToken);
  emitSession();
};

const clearLocalState = () => {
  sessionStorage.removeItem(sessionKey);
  removeToken();
  removeRefreshToken();
  ['token', 'refreshToken', 'userInfo', 'menu', 'menuAll', 'permission'].forEach(name => {
    removeStore({ name });
    removeStore({ name, type: 'session' });
  });
};

export const clearAuthSession = (broadcast = true) => {
  if (broadcast) beginSessionGeneration();
  clearLocalState();
  emitSession();
};

/** 关闭新功能时兼容普通旧登录，丢弃其刷新凭据，到期完整重登。 */
export const createAuthSession = (
  token: TokenResult,
  tenantId: string,
  generation: string = beginSessionGeneration()
): AuthSession => {
  if (!token.access_token || !(token.expires_in > 0))
    throw new Error(t('errors.auth.authResponseInvalid'));
  return {
    generation,
    tenantId,
    accessToken: token.access_token,
    refreshToken: '',
    expiresAt: Date.now() + token.expires_in * 1000,
  };
};

export const createBrowserSession = (
  result: BrowserSessionResult,
  generation: string
): AuthSession => {
  if (!result.sessionId || !result.tenantId || result.absoluteExpiresAt * 1000 <= Date.now())
    throw new Error(t('errors.auth.browserSessionExpired'));
  return {
    ...createAuthSession(
      { ...result, refresh_token: '', token_type: 'bearer' },
      result.tenantId,
      generation
    ),
    authMethod: 'browser',
    sessionId: result.sessionId,
    remembered: result.remembered,
    absoluteExpiresAt: result.absoluteExpiresAt * 1000,
    sessionVersion: result.sessionVersion,
  };
};

export const isSessionCurrent = (generation: string) => getAuthSession()?.generation === generation;

/** 旧异步响应不得覆盖新账号、租户或退出意图。 */
export class StaleSessionError extends Error {
  constructor() {
    super(t('errors.auth.staleSession'));
    this.name = 'StaleSessionError';
  }
}

const legacyKey = `${website.key}-auth-session-v1`;
if (localStorage.getItem(legacyKey)) {
  localStorage.removeItem(legacyKey);
  clearLocalState();
}
removeRefreshToken();
localStorage.removeItem(`${website.key}-token`);
localStorage.removeItem(`${website.key}-refreshToken`);
window.addEventListener('storage', event => {
  if (
    event.storageArea === localStorage &&
    (event.key === generationKey || event.key === logoutKey || event.key === null)
  ) {
    if (!getAuthSession() || logoutIntent()) clearLocalState();
    emitSession(true);
  }
});
