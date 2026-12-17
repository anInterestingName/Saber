import { defineStore } from 'pinia';
import { getUserInfo, loginByUsername, logout } from '@/api/user';
import {
  clearBrowserSessionConfigCache,
  getBrowserSessionConfig,
  loginBrowserSession,
  refreshBrowserSession,
  logoutBrowserSession,
  type BrowserSessionResult,
} from '@/api/session';
import { finishPendingLogout, withBrowserSessionLock } from '@/utils/browserSession';
import { verifyEmailCode } from '@/api/email';
import { getRoutes, getTopMenu, type TopMenuGroupItem } from '@/api/system/menu';
import { resourceKey, resolveResourceLink } from '@/api/resource/file';
import { normalizeBackendRoutes } from '@/router/menu';
import { clearDynamicRoutes } from '@/router/dynamic-router';
import type { MenuItem } from '@/types/menu';
import type { TokenResult } from '@/types/auth';
import website from '@/config/website';
import { removeStore, setStore } from '@/utils/store';
import {
  clearAuthSession,
  createAuthSession,
  createBrowserSession,
  beginSessionGeneration,
  sessionGeneration,
  currentAuthMethod,
  logoutIntent,
  setLogoutIntent,
  clearLogoutIntent,
  getAuthSession,
  isSessionCurrent,
  saveAuthSession,
  StaleSessionError,
  subscribeAuthSession,
  type AuthSession,
} from '@/utils/session';
import {
  BladeBusinessError,
  isSessionAuthRejection,
  notifySessionExpired,
  setSessionRefreshHandler,
} from '@/axios';
import { t } from '@/lang';
import { clearOidcLogin } from '@/utils/oidcStorage';
import { useCommonStore } from './common';
import { useTagsStore } from './tags';

export interface UserInfo {
  userId?: string;
  userName?: string;
  tenantId?: string;
  account?: string;
  avatar?: string;
  authority?: string;
  oauthId?: string | number;
  realName?: string;
  email?: string;
  phone?: string;
  deptId?: string;
  postId?: string;
  roleId?: string;
}

export interface PermissionMap {
  [code: string]: boolean | undefined;
}

export interface LoginPayload {
  rememberLogin?: boolean;
  tenantId?: string;
  username?: string;
  password?: string;
  type?: string;
  key?: string;
  code?: string;
  source?: string;
  state?: string;
  phone?: string;
}

let refreshTask: Promise<AuthSession> | null = null;
let refreshGeneration = '';
let menuTask: Promise<MenuItem[]> | null = null;
let menuTaskGroupId = '';
let menuRequestSeq = 0;
let topMenuTask: Promise<TopMenuGroupItem[]> | null = null;
let topMenuTaskGeneration = '';
let topMenuRequestSeq = 0;
let userInfoRequestSeq = 0;
let userInfoAvatarSeq = 0;

const isPrivateResource = (link: string): boolean => {
  try {
    return Boolean(resourceKey?.(link));
  } catch {
    return false;
  }
};
let permissionsFromUserInfo = false;
let refreshTimer: ReturnType<typeof setTimeout> | undefined;
let sessionSubscribed = false;
let loginAttempt = 0;
let startupTask: Promise<void> | null = null;
let startupComplete = false;
let transientRefreshRetries = 0;

const TRANSIENT_REFRESH_DELAYS = [5000, 15000, 30000];
const isPageVisible = () => typeof document === 'undefined' || document.visibilityState !== 'hidden';
const isBrowserOnline = () => typeof navigator === 'undefined' || navigator.onLine !== false;

const permissionMap = (actions: string[] = []) => {
  const result: PermissionMap = {};
  actions.forEach(action => {
    if (typeof action === 'string' && action) result[action] = true;
  });
  return result;
};

export const useUserStore = defineStore('user', {
  state: () => {
    const session = getAuthSession();
    return {
      userInfo: null as UserInfo | null,
      rawAvatar: '',
      permission: {} as PermissionMap,
      roles: [] as string[],
      menu: [] as MenuItem[],
      menuAll: [] as MenuItem[],
      topMenuGroups: [] as TopMenuGroupItem[],
      activeTopMenuId: '',
      topMenuLoaded: false,
      menusLoaded: false,
      token: session?.accessToken || '',
      refreshToken: session?.refreshToken || '',
      tenantId: session?.tenantId || '',
      expiresAt: session?.expiresAt || 0,
      sessionGeneration: session?.generation || '',
      sessionNotice: '' as '' | 'expired' | 'unavailable',
    };
  },
  getters: {
    hasUserInfo: state => state.userInfo !== null,
    isAdmin: state =>
      state.roles.some(role => ['admin', 'administrator'].includes(role.toLowerCase())),
  },
  actions: {
    async EnsureSession() {
      this.ensureSessionHooks();
      if (startupComplete || currentAuthMethod() === 'oidc') return;
      if (startupTask) return startupTask;
      const task = (async () => {
        if (!navigator.locks) {
          startupComplete = true;
          return;
        }
        await withBrowserSessionLock(async () => {
          if (logoutIntent()) {
            await finishPendingLogout();
            startupComplete = true;
            return;
          }
          const existing = getAuthSession();
          if (
            existing &&
            existing.authMethod === 'browser' &&
            existing.expiresAt > Date.now() + 30000 &&
            (!existing.absoluteExpiresAt || existing.absoluteExpiresAt > Date.now())
          ) {
            startupComplete = true;
            return;
          }
          const config = await getBrowserSessionConfig();
          if (!config.data.data.enabled) {
            startupComplete = true;
            return;
          }
          const generation = sessionGeneration() || beginSessionGeneration();
          try {
            const response = await refreshBrowserSession();
            if (generation !== sessionGeneration() || logoutIntent()) throw new StaleSessionError();
            saveAuthSession(createBrowserSession(response.data.data, generation));
          } catch (error) {
            if (error instanceof StaleSessionError) return;
            if (isSessionAuthRejection(error)) {
              this.sessionNotice =
                error instanceof BladeBusinessError && error.code === 40001 ? 'expired' : '';
              this.clearSession(false);
              startupComplete = true;
              return;
            }
            // 瞬态网络或服务异常保留长期会话凭据，待网络恢复或刷新后可继续尝试恢复。
            this.sessionNotice = 'unavailable';
            throw new Error(t('errors.auth.sessionUnavailable'));
          }
          startupComplete = true;
        });
      })();
      startupTask = task;
      try {
        await task;
      } catch (error) {
        if (error instanceof StaleSessionError) return;
        this.sessionNotice = 'unavailable';
        throw error;
      } finally {
        if (startupTask === task) startupTask = null;
      }
    },
    ensureSessionHooks() {
      setSessionRefreshHandler(async () => {
        await this.RefreshToken();
      });
      if (sessionSubscribed) return;
      sessionSubscribed = true;
      subscribeAuthSession((session, external) => {
        const changed = this.sessionGeneration !== (session?.generation || '');
        if (external && changed) ++loginAttempt;
        this.applySession(session);
        // 另一标签页更换身份时重建整个页面，清除仍驻留组件的数据和请求。
        if (external) window.location.reload();
      });
      if (typeof document !== 'undefined' && typeof document.addEventListener === 'function') {
        document.addEventListener('visibilitychange', () => {
          if (!isPageVisible()) {
            this.StopSessionMaintenance();
            return;
          }
          transientRefreshRetries = 0;
          if (isBrowserOnline() && getAuthSession()) this.scheduleRefresh();
        });
      }
      if (typeof window !== 'undefined' && typeof window.addEventListener === 'function') {
        window.addEventListener('online', () => {
          transientRefreshRetries = 0;
          if (isPageVisible() && getAuthSession()) this.scheduleRefresh();
        });
      }
      this.applySession(getAuthSession());
    },
    resetAuthBootstrapState() {
      this.userInfo = null;
      this.rawAvatar = '';
      this.permission = {};
      this.roles = [];
      this.menu = [];
      this.menuAll = [];
      this.menusLoaded = false;
      this.topMenuLoaded = false;
      permissionsFromUserInfo = false;
      menuTask = null;
      menuTaskGroupId = '';
      topMenuTask = null;
      topMenuTaskGeneration = '';
      ++menuRequestSeq;
      ++topMenuRequestSeq;
      ++userInfoRequestSeq;
      ++userInfoAvatarSeq;
      ['userInfo', 'permission', 'menu', 'menuAll'].forEach(name => {
        removeStore({ name });
        removeStore({ name, type: 'session' });
      });
    },
    clearViewState() {
      this.resetAuthBootstrapState();
      this.topMenuGroups = [];
      this.activeTopMenuId = '';
      this.topMenuLoaded = false;
      clearDynamicRoutes();
      useTagsStore().resetTags();
      useCommonStore().clearLock();
    },
    applySession(session: AuthSession | null) {
      if (this.sessionGeneration !== (session?.generation || '')) this.clearViewState();
      this.token = session?.accessToken || '';
      this.refreshToken = session?.refreshToken || '';
      this.tenantId = session?.tenantId || '';
      this.expiresAt = session?.expiresAt || 0;
      this.sessionGeneration = session?.generation || '';
      this.scheduleRefresh();
    },
    scheduleRefresh() {
      if (refreshTimer) clearTimeout(refreshTimer);
      refreshTimer = undefined;
      const session = getAuthSession();
      if (!session || !isPageVisible() || !isBrowserOnline()) return;
      // 不支持Web Locks时保留尚未过期的访问能力，到期重登而不冒险重放Refresh Token。
      const advance =
        session.authMethod === 'browser' &&
        typeof navigator !== 'undefined' &&
        navigator.locks &&
        (session.absoluteExpiresAt || 0) - Date.now() > 30000
          ? 30000
          : 0;
      const delay = Math.max(0, session.expiresAt - Date.now() - advance);
      const runRefresh = () => {
        if (!isSessionCurrent(session.generation)) return;
        if (!isPageVisible() || !isBrowserOnline()) return;
        void this.RefreshToken().catch(error => {
          if (error instanceof StaleSessionError) return;
          if (isSessionAuthRejection(error) || !getAuthSession()) {
            transientRefreshRetries = 0;
            void notifySessionExpired();
            return;
          }
          if (isPageVisible() && isBrowserOnline() && transientRefreshRetries < 3) {
            const retryDelay = TRANSIENT_REFRESH_DELAYS[transientRefreshRetries++];
            if (refreshTimer) clearTimeout(refreshTimer);
            refreshTimer = setTimeout(runRefresh, retryDelay);
          }
        });
      };
      refreshTimer = setTimeout(runRefresh, Math.min(delay, 2147483647));
    },
    StartSessionMaintenance() {
      this.ensureSessionHooks();
      this.scheduleRefresh();
    },
    StopSessionMaintenance() {
      if (refreshTimer) clearTimeout(refreshTimer);
      refreshTimer = undefined;
    },
    setUserInfo(user: UserInfo | null) {
      this.userInfo = user;
      if (user) setStore({ name: 'userInfo', content: user, type: 'session' });
      else {
        this.rawAvatar = '';
        removeStore({ name: 'userInfo', type: 'session' });
      }
    },
    setRoles(roles: string[]) {
      this.roles = Array.isArray(roles) ? roles : [];
    },
    setMenu(menu: MenuItem[]) {
      this.menu = menu;
      this.menuAll = menu;
      setStore({ name: 'menu', content: menu, type: 'session' });
      setStore({ name: 'menuAll', content: menu, type: 'session' });
    },
    mergeMenuAll(menu: MenuItem[]) {
      // 新后端一次下发完整授权菜单，不跨身份合并历史节点。
      this.setMenu(menu);
    },
    setPermission(permission: PermissionMap) {
      this.permission = permission;
      setStore({ name: 'permission', content: permission, type: 'session' });
    },
    async completeLogin(token: TokenResult, tenantId: string, generation = sessionGeneration()) {
      this.sessionNotice = '';
      transientRefreshRetries = 0;
      const session = createAuthSession(token, tenantId, generation);
      clearLogoutIntent();
      saveAuthSession(session);
      startupComplete = true;
      await this.GetUserInfo();
    },
    async completeBrowserLogin(result: BrowserSessionResult, generation: string) {
      this.sessionNotice = '';
      transientRefreshRetries = 0;
      if (generation !== sessionGeneration()) throw new StaleSessionError();
      clearLogoutIntent();
      saveAuthSession(createBrowserSession(result, generation));
      startupComplete = true;
      await this.GetUserInfo();
    },
    async CompleteOidcLogin(token: TokenResult, tenantId: string, idToken: string) {
      this.ensureSessionHooks();
      this.clearSession();
      transientRefreshRetries = 0;
      if (!token.access_token || !idToken || !(token.expires_in > 0))
        throw new Error(t('errors.auth.oidcResponseInvalid'));
      const session: AuthSession = {
        generation: beginSessionGeneration(),
        tenantId,
        accessToken: token.access_token,
        refreshToken: '',
        expiresAt: Date.now() + token.expires_in * 1000,
        authMethod: 'oidc',
        idToken,
      };
      clearLogoutIntent();
      saveAuthSession(session);
      try {
        await this.GetUserInfo();
      } catch (error) {
        if (isSessionCurrent(session.generation)) this.clearSession();
        throw error;
      }
    },
    async LoginByUsername(payload: LoginPayload = {}) {
      this.ensureSessionHooks();
      this.clearSession();
      const attempt = ++loginAttempt;
      const generation = sessionGeneration();
      const tenantId = payload.tenantId?.trim();
      if (!tenantId) throw new Error(t('errors.auth.tenantRequired'));
      try {
        await withBrowserSessionLock(async () => {
          await finishPendingLogout();
          const config = await getBrowserSessionConfig();
          if (attempt !== loginAttempt || generation !== sessionGeneration())
            throw new StaleSessionError();
          if (config.data.data.enabled) {
            const response = await loginBrowserSession({
              tenantId,
              account: payload.username?.trim() || '',
              password: payload.password || '',
              captchaKey: payload.key,
              captchaCode: payload.code,
              rememberLogin: Boolean(payload.rememberLogin && navigator.locks),
            });
            if (attempt !== loginAttempt || generation !== sessionGeneration()) {
              await logoutBrowserSession();
              throw new StaleSessionError();
            }
            await this.completeBrowserLogin(response.data.data, generation);
          } else {
            const response = await loginByUsername(
              tenantId,
              payload.username?.trim() || '',
              payload.password || '',
              payload.type,
              payload.key,
              payload.code
            );
            if (attempt !== loginAttempt || generation !== sessionGeneration())
              throw new StaleSessionError();
            await this.completeLogin(response.data.data, tenantId, generation);
          }
        }, true);
      } catch (error) {
        if (attempt === loginAttempt && !(error instanceof StaleSessionError)) this.clearSession();
        throw error;
      }
    },
    async LoginByEmail(
      payload: {
        tenantId: string;
        email: string;
        code: string;
        account?: string;
        password?: string;
        transaction?: string;
        rememberLogin?: boolean;
      },
      isContextCurrent: () => boolean = () => true
    ) {
      this.ensureSessionHooks();
      this.clearSession();
      const attempt = ++loginAttempt;
      const generation = sessionGeneration();
      try {
        await withBrowserSessionLock(async () => {
          await finishPendingLogout();
          const config = await getBrowserSessionConfig();
          if (attempt !== loginAttempt || generation !== sessionGeneration() || !isContextCurrent())
            throw new StaleSessionError();
          if (config.data.data.enabled && payload.password && payload.transaction) {
            const response = await loginBrowserSession({
              tenantId: payload.tenantId,
              account: payload.account || '',
              password: payload.password,
              transaction: payload.transaction,
              emailCode: payload.code,
              rememberLogin: Boolean(payload.rememberLogin && navigator.locks),
            });
            if (
              attempt !== loginAttempt ||
              generation !== sessionGeneration() ||
              !isContextCurrent()
            ) {
              await logoutBrowserSession();
              throw new StaleSessionError();
            }
            await this.completeBrowserLogin(response.data.data, generation);
          } else {
            const response = await verifyEmailCode(
              'login',
              payload.tenantId,
              payload.email,
              payload.code,
              {
                account: payload.account,
                password: payload.password,
                transaction: payload.transaction,
              }
            );
            if (
              attempt !== loginAttempt ||
              generation !== sessionGeneration() ||
              !isContextCurrent()
            )
              throw new StaleSessionError();
            if (!response.data.data.token) throw new Error(t('errors.auth.emailResponseInvalid'));
            await this.completeLogin(response.data.data.token, payload.tenantId, generation);
          }
        }, true);
      } catch (error) {
        if (attempt === loginAttempt && !(error instanceof StaleSessionError)) this.clearSession();
        throw error;
      }
    },
    async LoginBySocial(_payload: LoginPayload) {
      throw new Error(t('errors.auth.socialLoginDisabled'));
    },
    async LoginByPhone(_payload: LoginPayload) {
      throw new Error(t('errors.auth.phoneLoginDisabled'));
    },
    async GetUserInfo() {
      this.ensureSessionHooks();
      const session = getAuthSession();
      if (!session) throw new StaleSessionError();
      const requestSeq = ++userInfoRequestSeq;
      const avatarSeq = ++userInfoAvatarSeq;
      const response = await getUserInfo();
      if (requestSeq !== userInfoRequestSeq || !isSessionCurrent(session.generation)) {
        throw new StaleSessionError();
      }
      const { user, roles, permissions } = response.data.data;
      if (!user || user.tenant_id !== session.tenantId || user.status !== 1) {
        throw new Error(t('errors.auth.userOrTenantInvalid'));
      }
      const rawAvatar = user.avatar || '';
      const isPrivateAvatar = Boolean(rawAvatar && isPrivateResource(rawAvatar));
      const generation = session.generation;
      this.rawAvatar = rawAvatar;
      this.setRoles(roles || []);
      this.setUserInfo({
        userId: user.id,
        userName: user.name,
        tenantId: user.tenant_id,
        account: user.account,
        avatar: isPrivateAvatar ? '' : rawAvatar,
        realName: user.real_name,
        email: user.email,
        phone: user.phone,
        deptId: user.dept_id,
        postId: user.post_id,
        roleId: user.role_id,
        authority: this.roles.join(','),
      });
      this.setPermission(permissionMap(permissions));
      permissionsFromUserInfo = true;
      if (isPrivateAvatar) {
        void resolveResourceLink(rawAvatar, { silentError: true })
          .then(resolved => {
            if (
              !resolved ||
              resolved === rawAvatar ||
              requestSeq !== userInfoRequestSeq ||
              avatarSeq !== userInfoAvatarSeq ||
              !isSessionCurrent(generation) ||
              this.sessionGeneration !== generation ||
              !this.userInfo ||
              this.userInfo.userId !== user.id
            ) {
              return;
            }
            this.setUserInfo({
              ...this.userInfo,
              avatar: resolved,
            });
          })
          .catch(() => {
            // 头像预签名解析失败静默降级，保留空字符串以展示占位图标，不阻断登录流程。
          });
      }
      return response.data.data;
    },
    /** 对站内逻辑头像引用按当前会话与请求序号安全重签一次预签名直链，供头像过期恢复使用。 */
    async refreshAvatarLink(): Promise<string> {
      const session = getAuthSession();
      const rawAvatar = this.rawAvatar;
      const userId = this.userInfo?.userId;
      if (!session || !userId || !rawAvatar || !isPrivateResource(rawAvatar)) {
        return '';
      }
      const generation = session.generation;
      if (this.sessionGeneration !== generation || !isSessionCurrent(generation)) {
        return '';
      }
      const requestSeq = userInfoRequestSeq;
      const avatarSeq = ++userInfoAvatarSeq;
      try {
        const resolved = await resolveResourceLink(rawAvatar, { silentError: true });
        if (
          !resolved ||
          resolved === rawAvatar ||
          requestSeq !== userInfoRequestSeq ||
          avatarSeq !== userInfoAvatarSeq ||
          !isSessionCurrent(generation) ||
          this.sessionGeneration !== generation ||
          !this.userInfo ||
          this.userInfo.userId !== userId ||
          this.rawAvatar !== rawAvatar
        ) {
          return '';
        }
        this.setUserInfo({
          ...this.userInfo,
          avatar: resolved,
        });
        return resolved;
      } catch {
        return '';
      }
    },
    async RefreshToken(): Promise<AuthSession> {
      this.ensureSessionHooks();
      const initial = getAuthSession();
      if (!initial) throw new StaleSessionError();
      if (initial.authMethod !== 'browser') {
        this.clearSession();
        throw new BladeBusinessError(40001, t('errors.auth.sessionExpiredRelogin'));
      }
      if (refreshTask && refreshGeneration === initial.generation) return refreshTask;
      const task = withBrowserSessionLock(async () => {
        if (!isSessionCurrent(initial.generation) || logoutIntent()) throw new StaleSessionError();
        const latest = getAuthSession();
        if (
          latest &&
          latest.generation === initial.generation &&
          latest.authMethod === 'browser' &&
          latest.expiresAt > Date.now() + 30000 &&
          (latest.sessionVersion ?? 0) > (initial.sessionVersion ?? 0)
        ) {
          return latest;
        }
        const response = await refreshBrowserSession();
        if (!isSessionCurrent(initial.generation) || logoutIntent()) throw new StaleSessionError();
        const updated = createBrowserSession(response.data.data, initial.generation);
        if (updated.sessionId !== initial.sessionId || updated.tenantId !== initial.tenantId)
          throw new StaleSessionError();
        saveAuthSession(updated);
        return updated;
      });
      refreshTask = task;
      refreshGeneration = initial.generation;
      try {
        const result = await task;
        transientRefreshRetries = 0;
        return result;
      } catch (error) {
        if (error instanceof StaleSessionError) throw error;
        if (isSessionAuthRejection(error)) {
          if (isSessionCurrent(initial.generation)) {
            this.sessionNotice =
              error instanceof BladeBusinessError && error.code === 40001 ? 'expired' : '';
            this.clearSession();
          }
          throw error;
        }
        // 瞬态错误保留当前会话与跨标签状态，交由调用方或退避调度处理。
        throw error;
      } finally {
        if (refreshTask === task) {
          refreshTask = null;
          refreshGeneration = '';
        }
      }
    },
    clearSession(broadcast = true) {
      clearOidcLogin();
      ++loginAttempt;
      transientRefreshRetries = 0;
      refreshTask = null;
      refreshGeneration = '';
      this.StopSessionMaintenance();
      this.clearViewState();
      this.token = '';
      this.refreshToken = '';
      this.tenantId = '';
      this.expiresAt = 0;
      this.sessionGeneration = '';
      clearAuthSession(broadcast);
    },
    async LogOut() {
      clearBrowserSessionConfigCache?.();
      const initial = getAuthSession();
      if (!initial) {
        setLogoutIntent('pending');
        this.clearSession();
        await withBrowserSessionLock(finishPendingLogout, true);
        return;
      }
      this.StopSessionMaintenance();
      if (initial.authMethod === 'oidc') {
        try {
          const response = await logout(initial.accessToken, '');
          if (!response.data.data?.revoked) throw new Error(t('errors.auth.tokenRevokeUnconfirmed'));
          const { prepareOidcLogout } = await import('@/utils/oidc');
          const redirect = await prepareOidcLogout(initial.accessToken, initial.idToken || '');
          if (!isSessionCurrent(initial.generation)) throw new StaleSessionError();
          setLogoutIntent('confirmed');
          this.clearSession();
          window.location.assign(redirect);
        } finally {
          if (isSessionCurrent(initial.generation)) this.clearSession();
        }
        return;
      }
      setLogoutIntent('pending');
      this.clearSession();
      await withBrowserSessionLock(async () => {
        if (initial.authMethod === 'browser') {
          const response = await logoutBrowserSession(initial.accessToken);
          if (!response.data.data.revoked)
            throw new Error(t('errors.auth.sessionRevokeUnconfirmed'));
        } else {
          const response = await logout(initial.accessToken, '');
          if (!response.data.data?.revoked) throw new Error(t('errors.auth.tokenRevokeUnconfirmed'));
        }
        setLogoutIntent('confirmed');
      }, true);
    },
    async FedLogOut() {
      this.clearSession();
    },
    async GetTopMenu(options?: { force?: boolean }) {
      this.ensureSessionHooks();
      const session = getAuthSession();
      if (!session) throw new StaleSessionError();
      if (!options?.force && this.topMenuLoaded) return this.topMenuGroups;
      if (!options?.force && topMenuTask && topMenuTaskGeneration === session.generation) {
        return topMenuTask;
      }
      const seq = ++topMenuRequestSeq;
      const task = (async () => {
        try {
          const response = await getTopMenu();
          if (seq !== topMenuRequestSeq || !isSessionCurrent(session.generation)) {
            throw new StaleSessionError();
          }
          this.topMenuGroups = Array.isArray(response.data.data) ? response.data.data : [];
          this.topMenuLoaded = true;
        } catch (error) {
          if (error instanceof StaleSessionError) throw error;
          if (seq !== topMenuRequestSeq || !isSessionCurrent(session.generation)) {
            throw new StaleSessionError();
          }
          this.topMenuGroups = [];
          this.topMenuLoaded = false;
        }
        if (
          this.activeTopMenuId &&
          !this.topMenuGroups.some(group => group.id === this.activeTopMenuId)
        ) {
          this.activeTopMenuId = '';
        }
        return this.topMenuGroups;
      })();
      topMenuTask = task;
      topMenuTaskGeneration = session.generation;
      try {
        return await task;
      } finally {
        if (topMenuTask === task) {
          topMenuTask = null;
          topMenuTaskGeneration = '';
        }
      }
    },
    async GetMenu(topMenuId?: string | number, options?: { force?: boolean }) {
      this.ensureSessionHooks();
      const targetGroupId =
        topMenuId != null && String(topMenuId).trim() && String(topMenuId).trim() !== '0'
          ? String(topMenuId).trim()
          : '';
      if (!options?.force && this.menusLoaded && targetGroupId === this.activeTopMenuId) {
        return this.menu;
      }
      if (!options?.force && menuTask && menuTaskGroupId === targetGroupId) return menuTask;
      const session = getAuthSession();
      if (!session) throw new StaleSessionError();
      const seq = ++menuRequestSeq;
      const task = (async () => {
        const response = await getRoutes(targetGroupId || undefined);
        if (!isSessionCurrent(session.generation)) throw new StaleSessionError();
        const data = response.data.data;
        const menu = normalizeBackendRoutes(data.routes || []);
        if (seq === menuRequestSeq && isSessionCurrent(session.generation)) {
          this.activeTopMenuId = targetGroupId;
          this.setMenu(menu);
          // GetUserInfo 与 GetMenu 并行拉取时，避免后者以旧/空按钮列表覆写权威权限映射。
          if (Array.isArray(data.buttons) && (!permissionsFromUserInfo || options?.force)) {
            this.setPermission(permissionMap(data.buttons));
          }
          this.menusLoaded = true;
        }
        return this.menu;
      })();
      menuTask = task;
      menuTaskGroupId = targetGroupId;
      try {
        return await task;
      } finally {
        if (menuTask === task) {
          menuTask = null;
          menuTaskGroupId = '';
        }
      }
    },
    async GetButtons() {
      if (!this.menusLoaded) await this.GetMenu();
      return this.permission;
    },
  },
});
