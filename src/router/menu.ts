import website from '@/config/website';
import { t } from '@/lang';
import type { BackendMenuNode, MenuItem } from '@/types/menu';
import { resolveMenuComponent } from './viewRegistry';

const legacyIconAliases: Record<string, string> = {
  's-custom': 'Avatar',
  'notebook-2': 'Notebook',
  's-home': 'HomeFilled',
  's-tools': 'Tools',
  's-platform': 'Platform',
  's-data': 'DataAnalysis',
  's-order': 'List',
  's-shop': 'Shop',
  's-grid': 'Grid',
  's-operation': 'Operation',
  's-management': 'Management',
  's-marketing': 'Histogram',
  's-finance': 'Wallet',
  's-goods': 'Goods',
  's-flag': 'Flag',
  's-promotion': 'Promotion',
  's-ticket': 'Ticket',
  's-check': 'Checked',
  's-opportunity': 'Opportunity',
  's-claim': 'Checked',
  's-help': 'HelpFilled',
  's-comment': 'Comment',
  date: 'Calendar',
  time: 'Clock',
  news: 'Notification',
  'message-solid': 'BellFilled',
  'warning-outline': 'Warning',
  'document-copy': 'CopyDocument',
  'document-checked': 'DocumentChecked',
  'folder-opened': 'FolderOpened',
  'pie-chart': 'PieChart',
  'data-line': 'DataLine',
  'data-board': 'DataBoard',
  'bank-card': 'CreditCard',
};

const canonicalElementIcons = [
  'Monitor',
  'Setting',
  'User',
  'UserFilled',
  'OfficeBuilding',
  'Avatar',
  'Menu',
  'Notebook',
  'Document',
  'DocumentChecked',
  'CopyDocument',
  'Tickets',
  'Ticket',
  'Goods',
  'ShoppingBag',
  'ShoppingCart',
  'Shop',
  'Coin',
  'Wallet',
  'CreditCard',
  'Connection',
  'Bell',
  'BellFilled',
  'Briefcase',
  'Location',
  'Warning',
  'PriceTag',
  'Collection',
  'CollectionTag',
  'Grid',
  'House',
  'HomeFilled',
  'Folder',
  'FolderOpened',
  'Files',
  'Lock',
  'Key',
  'List',
  'DataAnalysis',
  'DataBoard',
  'DataLine',
  'PieChart',
  'Histogram',
  'Tools',
  'Platform',
  'Operation',
  'Management',
  'Flag',
  'Promotion',
  'Checked',
  'Opportunity',
  'HelpFilled',
  'Comment',
  'Calendar',
  'Clock',
  'Notification',
  'Link',
  'Cpu',
  'Odometer',
  'Compass',
  'Guide',
  'Message',
  'ChatDotRound',
  'Edit',
  'Search',
  'Upload',
  'Download',
  'Cloudy',
  'Memo',
  'Postcard',
  'TrendCharts',
  'SetUp',
  'Switch',
  'Discount',
  'Box',
  'Present',
  'Brush',
  'Open',
  'SwitchButton',
  'TurnOff',
  'MagicStick',
  'EditPen',
  'Finished',
] as const;

const menuTitles: Record<string, string> = {
  '/commerce': 'commerce',
  '/commerce-ops': 'commerceOps',
  '/commerce/shop': 'commerceShop',
  '/commerce/my-assets': 'commerceMyAssets',
  '/commerce/my-orders': 'commerceMyOrders',
  '/commerce/payment-settings': 'commercePaymentSettings',
  '/commerce/settings': 'commerceSettings',
  '/commerce/catalog': 'commerceCatalog',
  '/commerce/inventory': 'commerceInventory',
  '/commerce/points': 'commercePoints',
  '/commerce/orders': 'commerceOrders',
  '/commerce/reconciliation': 'commerceReconciliation',
  '/commerce/promo-codes': 'promoCodes',
  '/resource': 'resource',
  '/resource/oss': 'oss',
  '/resource/attach': 'attach',
  '/vpn/panel': 'vpnPanel',
};

const elementIcons = new Set<string>(canonicalElementIcons);
const elementIconLookup = new Map<string, string>(
  canonicalElementIcons.map(name => [name.toLowerCase(), name])
);

/** 规范化菜单图标：忽略 el-icon-* 大小写差异，保留 iconfont 类名并兜底默认图标。 */
export const resolveMenuIcon = (icon?: string, fallback = website.menu.iconDefault): string => {
  const raw = icon?.trim() ?? '';
  if (!raw) return fallback;

  if (/^el-icon-/i.test(raw)) {
    const body = raw.slice('el-icon-'.length).trim();
    const lowerBody = body.toLowerCase();
    return (
      legacyIconAliases[lowerBody] ?? elementIconLookup.get(lowerBody.replace(/-/g, '')) ?? fallback
    );
  }

  const normalizedElement = elementIconLookup.get(raw.toLowerCase().replace(/-/g, ''));
  if (normalizedElement) return normalizedElement;

  if (raw.startsWith('icon-') || raw.startsWith('iconfont ')) return raw;
  return fallback;
};

const SETTINGS_DEFAULT_ICONS: Record<string, string> = {
  '/settings': 'Setting',
  '/settings/general': 'Brush',
  '/settings/security': 'Lock',
  '/settings/legal': 'DocumentChecked',
  '/settings/features': 'Open',
  '/system/mail': 'Message',
  '/resource/oss': 'Cloudy',
  '/system/param': 'Operation',
};

const SETTINGS_UPGRADEABLE_ICONS: Record<string, readonly string[]> = {
  '/settings/features': ['SwitchButton'],
  '/resource/oss': ['Setting'],
  '/system/param': ['Setting'],
};

/** 规范化系统设置内置菜单图标：补齐历史未收录图标与重复齿轮图标，同时保留管理员显式自定义图标。 */
export const resolveNormalizedMenuIcon = (path?: string, rawIcon?: string): string => {
  const resolved = resolveMenuIcon(rawIcon);
  const preferred = SETTINGS_DEFAULT_ICONS[path?.trim() ?? ''];
  if (!preferred) return resolved;

  if (!rawIcon?.trim() || resolved === website.menu.iconDefault) {
    return preferred;
  }

  const upgradeable = SETTINGS_UPGRADEABLE_ICONS[path?.trim() ?? ''] ?? [];
  if (upgradeable.includes(resolved)) {
    return preferred;
  }

  return resolved;
};

export const isElementMenuIcon = (icon?: string) => elementIcons.has(icon ?? '');

export const isExternalMenu = (path?: string) => /^https?:\/\//i.test(path ?? '');

const safeExternalUrl = (path: string) => {
  // 新契约不通过 URL 传递访问令牌，也不执行后端给出的脚本协议。
  if (path.includes('${token}')) return undefined;
  try {
    const url = new URL(path);
    return ['https:', 'http:'].includes(url.protocol) && !url.username && !url.password
      ? url.href
      : undefined;
  } catch {
    return undefined;
  }
};

/** 保留后端 component，仅补齐导航展示和安全外链模型。 */
export const formatMenuPaths = (menuItem: MenuItem, _first?: boolean) => {
  menuItem.source = resolveNormalizedMenuIcon(menuItem.path, menuItem.source);
  menuItem.meta ||= {};
  menuItem.children?.forEach(child => formatMenuPaths(child));
};

/** 把平铺节点转成树；损坏、循环、重复节点不进入可操作导航。 */
export const normalizeBackendRoutes = (rows: BackendMenuNode[] = []): MenuItem[] => {
  const source = new Map<string, BackendMenuNode>();
  rows.forEach(row => {
    if (row.category !== 1) return;
    if (typeof row.id !== 'string' || !/^\d+$/.test(row.id) || row.id === '0') {
      throw new Error(t('errors.menu.invalidId'));
    }
    if (typeof row.parent_id !== 'string' || !/^\d+$/.test(row.parent_id)) {
      throw new Error(t('errors.menu.invalidParentId'));
    }
    if (source.has(row.id)) throw new Error(t('errors.menu.duplicateId'));
    source.set(row.id, row);
  });

  const children = new Map<string, BackendMenuNode[]>();
  source.forEach(row => {
    const parent = String(row.parent_id ?? '0');
    const siblings = children.get(parent) ?? [];
    siblings.push(row);
    children.set(parent, siblings);
  });
  // 即使循环没有连接到根，也要明确失败，避免把损坏授权伪装成空菜单。
  source.forEach(row => {
    const visited = new Set<string>();
    let current: BackendMenuNode | undefined = row;
    while (current) {
      if (visited.has(current.id)) throw new Error(t('errors.menu.cycleDetected'));
      visited.add(current.id);
      current = source.get(String(current.parent_id));
    }
  });

  const build = (parent: string): MenuItem[] =>
    (children.get(parent) ?? [])
      .slice()
      .sort((a, b) => a.sort - b.sort || a.id.localeCompare(b.id))
      .flatMap(row => {
        const nested = build(row.id);
        const external = isExternalMenu(row.path);
        const commerceRoot =
          parent === '0' &&
          ((row.path === '/commerce' && row.code === 'commerce') ||
            (row.path === '/commerce-ops' && row.code === 'commerceOps'));
        const component = external
          ? 'components/iframe/main'
          : resolveMenuComponent(commerceRoot && !row.component ? 'Layout' : row.component);
        if (!component || (component === 'Layout' && nested.length === 0)) return [];
        if (
          !external &&
          (!row.path.startsWith('/') || row.path.includes('?') || row.path.includes('#'))
        ) {
          return [];
        }
        const url = external ? safeExternalUrl(row.path) : undefined;
        if (external && !url) return [];
        const i18nKey = menuTitles[row.path] || row.code?.trim() || '';
        const node: MenuItem = {
          id: row.id,
          parentId: String(row.parent_id ?? '0'),
          name: row.name,
          code: row.code,
          path: external ? `/external-menu/${row.id}` : row.path,
          component,
          source: resolveNormalizedMenuIcon(row.path, row.icon),
          sort: row.sort,
          meta: i18nKey ? { i18n: i18nKey } : {},
          children: nested,
        };
        if (url) node.query = { url };
        return [node];
      });

  // 孤儿节点不提升到根，避免授权层级不完整时意外扩大入口。
  const result = build('0');
  result.forEach(menu => formatMenuPaths(menu));
  return result;
};
