import type { RouteRecordRaw } from 'vue-router';
// 显式标注为路由记录数组：字面量推断出的联合类型会与 RouteRecordRaw 的重定向分支互斥而无法赋值
const routes: RouteRecordRaw[] = [
  ...['login', 'consent', 'callback', 'logout', 'signed-out'].map(step => ({
    path: `/oidc/${step}`,
    name: `oidc-${step}`,
    component: () => import('@/page/login/oidc-flow.vue'),
    meta: { isAuth: false, isTab: false, keepAlive: false },
  })),
  {
    path: '/login',
    name: 'login',
    component: () => import('@/page/login/index.vue'),
    meta: {
      i18n: 'login',
      keepAlive: true,
      isTab: false,
      isAuth: false,
    },
  },
  {
    path: '/lock',
    name: 'lock',
    component: () => import('@/page/lock/index.vue'),
    meta: {
      i18n: 'lock',
      keepAlive: true,
      isTab: false,
      isAuth: false,
    },
  },
  {
    path: '/404',
    component: () => import(/* webpackChunkName: "page" */ '@/components/error-page/main.vue'),
    props: { code: '404' },
    name: '404',
    meta: {
      keepAlive: true,
      isTab: false,
      isAuth: false,
    },
  },
  {
    path: '/403',
    component: () => import(/* webpackChunkName: "page" */ '@/components/error-page/main.vue'),
    props: { code: '403' },
    name: '403',
    meta: {
      keepAlive: true,
      isTab: false,
      isAuth: false,
    },
  },
  {
    path: '/500',
    component: () => import(/* webpackChunkName: "page" */ '@/components/error-page/main.vue'),
    props: { code: '500' },
    name: '500',
    meta: {
      keepAlive: true,
      isTab: false,
      isAuth: false,
    },
  },
  {
    path: '/',
    name: 'home',
    redirect: '/wel',
  },
];

export default routes;
