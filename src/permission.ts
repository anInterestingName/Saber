import type { Pinia } from 'pinia';
import type { Router } from 'vue-router';
import NProgress from 'nprogress';
import 'nprogress/nprogress.css';
import { useCommonStore } from '@/store/common';
import { useTagsStore } from '@/store/tags';
import { useUserStore } from '@/store/user';
import type { MenuMeta } from '@/types/menu';
import { getToken } from '@/utils/auth';
import { clearDynamicRoutes } from '@/router/dynamic-router';
import { t } from '@/lang';
import {
  isAdminWorkspace,
  isWorkspaceHomePath,
  resolveWorkspaceHomeTitle,
} from '@/utils/workspaceView';
import { isLegacyPaymentSection, paymentSectionToTab } from '@/views/commerce/settingsNavigation';

NProgress.configure({ showSpinner: false });
const lockPage = '/lock';

export const setupPermissionGuards = (router: Router, pinia: Pinia) => {
  const commonStore = useCommonStore(pinia);
  const tagsStore = useTagsStore(pinia);
  const userStore = useUserStore(pinia);

  router.beforeEach(async to => {
    NProgress.start();
    const meta = to.meta || {};
    const isMenu = meta.menu === undefined ? to.query.menu : meta.menu;
    commonStore.setMenuVisible(isMenu === undefined);

    if (
      !to.path.startsWith('/oidc/') &&
      to.path !== '/500' &&
      !(to.path === '/login' && userStore.sessionNotice === 'unavailable')
    ) {
      try {
        await userStore.EnsureSession();
      } catch {
        return to.path === '/login' ? true : { path: '/login', replace: true };
      }
    }

    if (!getToken()) {
      clearDynamicRoutes();
      return meta.isAuth === false ? true : { path: '/login', replace: true };
    }
    // 错误页与锁屏不依赖权限服务；服务暂不可用时仍能进入可重试的错误入口。
    if (meta.isAuth === false && to.path !== '/login') return true;

    try {
      const pendingTasks: Array<Promise<unknown>> = [];
      if (!userStore.hasUserInfo) pendingTasks.push(userStore.GetUserInfo());
      if (!userStore.menusLoaded) pendingTasks.push(userStore.GetMenu());
      if (pendingTasks.length > 0) {
        if (commonStore.isMixed && !userStore.topMenuLoaded && !userStore.topMenuGroups?.length) {
          void userStore.GetTopMenu?.()?.catch(() => undefined);
        }
        await Promise.all(pendingTasks);
      }
      if (!router.$dynamicRouter.isMenuInstalled(userStore.menuAll)) {
        router.$dynamicRouter.formatRoutes(userStore.menuAll, true);
        if (to.path !== '/login') {
          return { path: to.path, query: to.query, hash: to.hash, replace: true };
        }
      }
    } catch {
      clearDynamicRoutes();
      if (typeof userStore.resetAuthBootstrapState === 'function') {
        userStore.resetAuthBootstrapState();
      } else {
        userStore.userInfo = null;
        userStore.menu = [];
        userStore.menuAll = [];
        userStore.menusLoaded = false;
        userStore.topMenuLoaded = false;
        userStore.permission = {};
        userStore.roles = [];
      }
      // 401 会话清理由统一HTTP层执行；网络/服务故障保留令牌以便恢复后重试。
      return { path: getToken() ? '/500' : '/login', replace: true };
    }

    if (commonStore.isLock && to.path !== lockPage) return { path: lockPage, replace: true };
    if (to.path === '/login') return { path: '/', replace: true };
    if (to.path === '/commerce/settings') {
      const rawSection = Array.isArray(to.query.section) ? to.query.section[0] : to.query.section;
      if (
        isLegacyPaymentSection(rawSection) &&
        userStore.permission['commerce:payment:settings:view'] === true
      ) {
        return {
          path: '/commerce/payment-settings',
          query: { tab: paymentSectionToTab(rawSection) },
          replace: true,
        };
      }
    }
    if (!to.matched.length) return { path: '/404', replace: true };
    if (meta.target) {
      const url = String(to.query.url ?? '');
      if (/^https?:\/\//i.test(url) && !url.includes('${token}')) {
        window.open(url, '_blank', 'noopener,noreferrer');
      }
      NProgress.done();
      return false;
    }
    return true;
  });

  router.afterEach((to, _from, failure) => {
    NProgress.done();
    if (failure) return;
    if (to.meta.isTab !== false && getToken() && to.matched.length) {
      const name = to.query.name ?? to.name;
      const matched = to.matched[to.matched.length - 1];
      const matchedComp = matched?.components?.default as
        | { name?: string; __name?: string }
        | undefined;
      const componentName = matchedComp?.name || matchedComp?.__name;
      tagsStore.addTag(
        {
          name: Array.isArray(name) ? name.join(',') : name == null ? undefined : String(name),
          componentName:
            componentName && !componentName.includes('/') && !componentName.includes('?')
              ? componentName
              : undefined,
          path: to.path,
          fullPath: to.fullPath,
          params: to.params,
          query: to.query,
          meta: to.meta as MenuMeta,
        },
        { persist: commonStore.setting?.tag }
      );
    }
    const isAdminView = isAdminWorkspace({
      isAdmin: userStore.isAdmin,
      permission: userStore.permission,
    });
    const pageTitle = isWorkspaceHomePath(to.path)
      ? resolveWorkspaceHomeTitle(t, isAdminView)
      : router.$dynamicRouter.generateTitle(to, { label: 'name' });
    router.$dynamicRouter.setTitle(pageTitle);
    commonStore.setSearch(false);
  });
  router.onError(() => NProgress.done());
};
