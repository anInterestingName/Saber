const Layout = () => import('@/page/index/index.vue');
import type { RouteRecordRaw } from 'vue-router';
// 显式标注为路由记录数组：字面量推断出的联合类型会与 RouteRecordRaw 的重定向分支互斥而无法赋值
const routes: RouteRecordRaw[] = [
  {
    path: '/wel',
    component: Layout,
    redirect: '/wel/index',
    children: [
      {
        path: 'index',
        name: 'dashboard',
        meta: {
          i18n: 'dashboard',
        },
        component: () => import(/* webpackChunkName: "views" */ '@/views/wel/index.vue'),
      },
    ],
  },
  {
    path: '/iframe',
    component: Layout,
    children: [
      {
        path: '',
        name: '',
        component: () => import(/* webpackChunkName: "views" */ '@/components/iframe/main.vue'),
      },
    ],
  },
  {
    path: '/info',
    component: Layout,
    redirect: '/info/index',
    children: [
      {
        path: 'index',
        name: 'info',
        meta: {
          i18n: 'info',
        },
        component: () => import(/* webpackChunkName: "views" */ '@/views/user/info.vue'),
      },
    ],
  },
  // 兼容已下线的 /vpn/settings 菜单路径，旧书签统一跳转至全站功能开关页
  {
    path: '/vpn/settings',
    redirect: '/settings/features',
    meta: {
      isTab: false,
    },
  },
];

export default routes;
