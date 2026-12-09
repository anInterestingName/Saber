import type { RouteLocationNormalized, RouteRecordRaw, Router } from 'vue-router';
import type { MenuItem, MenuMeta } from '@/types/menu';
import { pinia } from '@/store';
import { useSiteConfigStore } from '@/store/siteConfig';
import type { TagItem, useTagsStore } from '@/store/tags';
import { viewModules, resolveMenuComponent } from './viewRegistry';

interface InstallOptions {
  router: Router;
  tagsStore: ReturnType<typeof useTagsStore>;
  i18n: { global: { t: (key: string) => string; te: (key: string) => boolean } };
  keepAlive?: boolean;
  getSiteName?: () => string;
}

export interface DynamicRouterManager {
  setTitle: (title?: string) => void;
  refreshTitle: () => void;
  closeTag: (value?: string | TagItem) => void;
  generateTitle: (
    item: MenuItem | RouteLocationNormalized,
    props?: { query?: string; label?: string; meta?: string }
  ) => string;
  formatRoutes: (menu?: MenuItem[], first?: boolean) => RouteRecordRaw[] | void;
  clearRoutes: () => void;
  isMenuInstalled: (menu: MenuItem[]) => boolean;
}

let clearInstalledRoutes = () => {};

/** 会话清理时移除所有动态路由；不依赖 Router 单例或 Pinia 初始化顺序。 */
export const clearDynamicRoutes = () => clearInstalledRoutes();

export const installDynamicRouter = (options: InstallOptions) => {
  const { router, tagsStore, i18n, keepAlive } = options;
  clearDynamicRoutes();
  const staticPaths = new Set(router.getRoutes().map(route => route.path));
  let removers: Array<() => void> = [];
  let installedMenu: MenuItem[] | null = null;
  const clearRoutes = () => {
    removers.forEach(remove => remove());
    removers = [];
    installedMenu = null;
  };
  clearInstalledRoutes = clearRoutes;

  let lastTitle: string | undefined;

  const resolveDefaultTitle = () => {
    const configured = options.getSiteName
      ? options.getSiteName()
      : useSiteConfigStore(pinia).siteName;
    return configured?.trim() || i18n.global.t('title');
  };

  const setTitle = (title?: string) => {
    lastTitle = title;
    const defaultTitle = resolveDefaultTitle();
    document.title = title ? `${title} | ${defaultTitle}` : defaultTitle;
  };

  const refreshTitle = () => {
    setTitle(lastTitle);
  };

  const closeTag = (value?: string | TagItem) => {
    const tag =
      typeof value === 'string'
        ? tagsStore.tagList.find(item => item.fullPath === value)
        : value || tagsStore.currentTag;
    if (tag) tagsStore.deleteTag(tag);
  };

  const generateTitle = (
    item: MenuItem | RouteLocationNormalized,
    props: { query?: string; label?: string; meta?: string } = {}
  ) => {
    const query = Reflect.get(item, props.query || 'query') as MenuItem['query'];
    const label = Reflect.get(item, props.label || 'name');
    const meta = Reflect.get(item, props.meta || 'meta') as MenuMeta;
    const title = query?.name || String(label ?? '');
    if (meta?.i18n && i18n.global.te(`route.${meta.i18n}`)) {
      return i18n.global.t(`route.${meta.i18n}`);
    }
    return title.split(',')[0];
  };

  const firstLeaf = (route: RouteRecordRaw): RouteRecordRaw =>
    route.children?.length ? firstLeaf(route.children[0]) : route;

  const buildRoutes = (
    menu: MenuItem[],
    root: boolean,
    seen: Set<string>,
    queries: Map<string, MenuItem['query']>
  ): RouteRecordRaw[] => {
    const routes: RouteRecordRaw[] = [];
    menu.forEach(item => {
      const path = item.path ?? '';
      const component = resolveMenuComponent(item.component ?? '');
      if (!path.startsWith('/') || !component || seen.has(path)) return;
      // 不允许动态配置覆盖登录、错误页、个人中心等固定入口。
      if (staticPaths.has(path)) return;
      seen.add(path);
      queries.set(path, item.query);
      const children = item.children ?? [];
      const meta: MenuMeta = { ...item.meta };
      if (!root && !meta.i18n) meta.i18n = '';
      if (keepAlive) meta.keepAlive = true;
      const loader =
        component === 'Layout'
          ? viewModules['../page/index/layout.vue']
          : viewModules[`../${component}.vue`];
      if (!loader) return;
      const name = `${item.name ?? ''},${item.id ?? path}`;
      if (root) {
        const childRoutes: RouteRecordRaw[] = children.length
          ? buildRoutes(children, false, seen, queries)
          : [{ path: '', name, component: loader, meta }];
        if (!childRoutes.length) return;
        const leaf = firstLeaf(childRoutes[0]);
        const record: RouteRecordRaw = {
          path,
          name: `menu-shell:${item.id ?? path}`,
          component: viewModules['../page/index/index.vue'],
          meta,
          children: childRoutes,
        };
        if (children.length) record.redirect = { path: leaf.path, query: queries.get(leaf.path) };
        routes.push(record);
      } else if (children.length) {
        const nested = buildRoutes(children, false, seen, queries);
        if (!nested.length) return;
        const leaf = firstLeaf(nested[0]);
        routes.push({
          path,
          name,
          component: loader,
          meta,
          children: nested,
          redirect: { path: leaf.path, query: queries.get(leaf.path) },
        });
      } else {
        routes.push({ path, name, component: loader, meta });
      }
    });
    return routes;
  };

  const formatRoutes = (menu: MenuItem[] = [], first?: boolean): RouteRecordRaw[] | void => {
    if (!first) return buildRoutes(menu, false, new Set(), new Map());
    clearRoutes();
    const routes = buildRoutes(menu, true, new Set(), new Map());
    routes.forEach(route => removers.push(router.addRoute(route)));
    installedMenu = menu;
  };

  router.$dynamicRouter = {
    setTitle,
    refreshTitle,
    closeTag,
    generateTitle,
    formatRoutes,
    clearRoutes,
    isMenuInstalled: menu => installedMenu === menu,
  };
};
