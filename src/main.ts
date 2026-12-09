import { createApp } from 'vue';
import { ElLoading } from 'element-plus';
import 'element-plus/dist/index.css';
import 'element-plus/theme-chalk/dark/css-vars.css';
import '@/styles/fonts.scss';
import dayjs from 'dayjs';
import website from './config/website';
import { createAppI18n } from './lang/';
import { createAppRouter } from './router/';
import { pinia } from './store';
import { applyDocumentLanguage, useCommonStore } from './store/common';
import { useSiteConfigStore } from './store/siteConfig';
import { useUserStore } from './store/user';
import { setUnauthorizedHandler } from './axios';
import { setupPermissionGuards } from './permission';
import { createErrorPlugin } from './error';
import { getScreen } from './utils/util';
import { applyTheme, watchSystemTheme } from './utils/theme';
import pageContainer from 'components/page-container/main.vue';
import App from './App.vue';
import 'styles/common.scss';

const bootstrap = async () => {
  const commonStore = useCommonStore(pinia);
  const siteConfigStore = useSiteConfigStore(pinia);
  const i18n = await createAppI18n(commonStore.language);
  const router = createAppRouter(pinia, i18n);
  const userStore = useUserStore(pinia);

  commonStore.applyTenantDefaultAppearance(siteConfigStore.appearance);

  setUnauthorizedHandler(async () => {
    await userStore.FedLogOut();
    if (router.currentRoute.value.path !== '/login') {
      await router.replace('/login');
    }
  });
  setupPermissionGuards(router, pinia);
  applyDocumentLanguage(commonStore.language);
  applyTheme(commonStore.setting);
  watchSystemTheme(() => {
    if (commonStore.setting.theme === 'system') applyTheme(commonStore.setting);
  });
  void siteConfigStore.loadPublicSiteConfig();

  const app = createApp(App);
  app.component('pageContainer', pageContainer);
  app.config.globalProperties.$dayjs = dayjs;
  app.config.globalProperties.website = website;
  app.config.globalProperties.getScreen = getScreen;
  app.use(pinia);
  app.use(createErrorPlugin(pinia));
  app.use(i18n);
  app.use(router);
  app.use(ElLoading);
  app.mount('#app');
};

void bootstrap();
