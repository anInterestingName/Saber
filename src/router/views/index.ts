import Layout from '@/page/index/index.vue';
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
      {
        path: 'more',
        name: 'more',
        meta: {
          i18n: 'more',
          menu: false,
        },
        component: () => import(/* webpackChunkName: "views" */ '@/views/wel/dashboard.vue'),
      },
    ],
  },
  {
    path: '/iframe',
    component: Layout,
    redirect: '/iframe',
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
  {
    path: '/commerce/payment-settings',
    name: 'commerce-payment-settings-legacy-redirect',
    meta: {
      menu: false,
      isTab: false,
    },
    redirect: to => ({
      path: '/commerce/settings',
      query: {
        ...to.query,
        section: 'payment-providers',
      },
    }),
  },
];

export default routes;
