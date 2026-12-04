import type { RouteMeta } from 'vue-router';

/** Gateway 下发的菜单节点，雪花 ID 始终按字符串处理。 */
export interface BackendMenuNode {
  id: string;
  parent_id: string;
  code: string;
  name: string;
  path: string;
  component: string;
  icon: string;
  sort: number;
  category: number;
  action?: string;
}

export interface BackendMenuRoutes {
  routes: BackendMenuNode[];
  buttons: string[];
}

/** 导航展示模型；component 由后端契约解析，不根据 URL 猜测。 */
export interface MenuItem {
  id?: string | number;
  parentId?: string;
  name?: string;
  path?: string;
  source?: string;
  code?: string;
  component?: string;
  sort?: number;
  query?: Record<string, string>;
  meta?: MenuMeta;
  children?: MenuItem[];
}

export interface MenuMeta extends RouteMeta {
  keepAlive?: boolean;
  isTab?: boolean;
  isAuth?: boolean;
  /** 有值表示外链菜单，点击开新窗口而非站内导航 */
  target?: string;
  i18n?: string;
  menu?: boolean;
}
