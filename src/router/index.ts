import type { Pinia } from 'pinia';
import { createRouter, createWebHistory } from 'vue-router';
import type { AppI18n } from '@/lang';
import { useTagsStore } from '@/store/tags';
import { installDynamicRouter } from './dynamic-router';
import PageRouter from './page/';
import ViewsRouter from './views/';

export const createAppRouter = (pinia: Pinia, i18n: AppI18n) => {
  const router = createRouter({
    history: createWebHistory(import.meta.env.VITE_APP_BASE),
    routes: [...PageRouter, ...ViewsRouter],
  });
  installDynamicRouter({
    router,
    tagsStore: useTagsStore(pinia),
    i18n,
  });
  // 持久化菜单不作为授权事实，守卫在当前身份与菜单回读成功后再注册路由。
  return router;
};
