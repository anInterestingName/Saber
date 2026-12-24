import { messages, t, workspaceHomeKeywords } from '@/lang';
import type { PermissionMap } from '@/store/user';
import type { MenuItem } from '@/types/menu';

export const WORKSPACE_HOME_PATH = '/wel/index';

export interface WorkspaceHomeMeta {
  path: string;
  i18nKey: 'route.workspace' | 'route.dashboard';
  routeI18n: 'workspace' | 'dashboard';
  icon: 'DataBoard' | 'House';
  searchKeywords: string;
}

const ADMIN_EXACT_PERMISSIONS = new Set<string>([
  '*',
  '*:*',
  '*:*:*',
  'notice:add',
  'notice:delete',
  'vpn:subscription:grant',
]);

const ADMIN_PERMISSION_PREFIXES = [
  'system:',
  'user:',
  'dept:',
  'role:',
  'menu:',
  'dict:',
  'param:',
  'post:',
  'tenant:',
  'region:',
  'topmenu:',
  'log:',
  'attach:',
  'oss:',
  'client:',
  'report:',
  'ai:',
  'commerce:catalog:',
  'commerce:inventory:',
  'commerce:asset:',
  'commerce:order:',
  'commerce:reconcile:',
  'commerce:settings:',
  'commerce:payment:',
  'commerce:promo:',
  'vpn:panel:',
  'vpn:account:',
  'vpn:plan:',
  'vpn:settings:',
] as const;

const HOME_SEARCH_KEYWORDS = [
  'home',
  'dashboard',
  'workspace',
  ...(workspaceHomeKeywords ?? [
    messages?.['zh-cn']?.route?.dashboard,
    messages?.['zh-cn']?.route?.workspace,
  ]),
]
  .filter(Boolean)
  .join(' ');

/** 判断路径是否属于首页/工作台路径（忽略 query/hash 与末尾斜杠）。 */
export const isWorkspaceHomePath = (path?: string | null): boolean => {
  if (!path) return false;
  const pathname = path.split(/[?#]/, 1)[0].trim();
  if (!pathname) return false;
  const normalized = pathname.replace(/\/+$/, '') || '/';
  return normalized === '/' || normalized === '/wel' || normalized === WORKSPACE_HOME_PATH;
};

/** 递归收集菜单树中所有未配置外链 target 的非空路由路径。 */
export const collectAuthorizedRoutePaths = (menus: MenuItem[] = []): Set<string> => {
  const paths = new Set<string>();
  const walk = (nodes: MenuItem[]) => {
    for (const node of nodes) {
      const path = node.path?.trim();
      if (path && !node.meta?.target) {
        paths.add(path);
      }
      if (node.children?.length) {
        walk(node.children);
      }
    }
  };
  walk(menus);
  return paths;
};

/** 严格精确判定权限码是否显式授予（不做 isAdmin 或通配符穿透）。 */
export const hasExactPermission = (
  permission: PermissionMap | null | undefined,
  code: string
): boolean => Boolean(code && permission?.[code] === true);

/** 判定是否同时拥有目标菜单路径与至少一项精确权限码。 */
export const hasAuthorizedRoute = (
  permission: PermissionMap | null | undefined,
  authorizedPaths: ReadonlySet<string>,
  codes: string | string[],
  routePath: string
): boolean => {
  if (!routePath || !authorizedPaths.has(routePath)) return false;
  const list = Array.isArray(codes) ? codes : [codes];
  return list.some(code => hasExactPermission(permission, code));
};

/** 判定当前登录用户是否满足导航栏余额入口的双重精确门控（不限普通/管理员视角，零通配符穿透）。 */
export const shouldShowNavBalance = (input: {
  permission?: PermissionMap | null;
  authorizedPaths: ReadonlySet<string>;
}): boolean =>
  hasAuthorizedRoute(
    input.permission,
    input.authorizedPaths,
    'commerce:me:assets',
    '/commerce/my-assets'
  );

/** 基于管理员标记与稳定能力前缀判定当前是否处于管理端工作台视角。 */
export const isAdminWorkspace = (input: {
  isAdmin?: boolean;
  permission?: PermissionMap | null;
}): boolean => {
  if (input.isAdmin === true) return true;
  const permission = input.permission;
  if (!permission) return false;
  for (const [code, granted] of Object.entries(permission)) {
    if (granted !== true) continue;
    if (
      ADMIN_EXACT_PERMISSIONS.has(code) ||
      ADMIN_PERMISSION_PREFIXES.some(prefix => code.startsWith(prefix))
    ) {
      return true;
    }
  }
  return false;
};

/** 解析首页/工作台的路由元信息、图标与搜索关键词。 */
export const resolveWorkspaceHomeMeta = (isAdminView: boolean): WorkspaceHomeMeta =>
  isAdminView
    ? {
        path: WORKSPACE_HOME_PATH,
        i18nKey: 'route.workspace',
        routeI18n: 'workspace',
        icon: 'DataBoard',
        searchKeywords: HOME_SEARCH_KEYWORDS,
      }
    : {
        path: WORKSPACE_HOME_PATH,
        i18nKey: 'route.dashboard',
        routeI18n: 'dashboard',
        icon: 'House',
        searchKeywords: HOME_SEARCH_KEYWORDS,
      };

/** 根据当前视角解析首页/工作台展示标题。 */
export const resolveWorkspaceHomeTitle = (
  translate: (key: string) => string,
  isAdminView: boolean
): string => translate(resolveWorkspaceHomeMeta(isAdminView).i18nKey);

/** 生成固定置于导航首位的首页/工作台菜单项。 */
export const createFixedHomeMenuItem = (
  isAdminView: boolean,
  translate: (key: string) => string = t
): MenuItem => {
  const meta = resolveWorkspaceHomeMeta(isAdminView);
  return {
    id: '__workspace_home__',
    path: WORKSPACE_HOME_PATH,
    name: translate(meta.i18nKey),
    source: meta.icon,
    meta: { i18n: meta.routeI18n },
  };
};

/** 在顶层菜单首位插入固定首页/工作台项并过滤顶层重复首页路径。 */
export const prependFixedHomeMenu = (
  menus: MenuItem[] = [],
  isAdminView: boolean,
  translate: (key: string) => string = t
): MenuItem[] => [
  createFixedHomeMenuItem(isAdminView, translate),
  ...menus.filter(item => !isWorkspaceHomePath(item.path)),
];
