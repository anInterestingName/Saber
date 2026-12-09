<template>
  <el-config-provider :locale="elLocale" :message="messageConfig">
    <router-view />
  </el-config-provider>
</template>

<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, watch } from 'vue';
import { useRouter } from 'vue-router';
import type { MessageConfigContext } from 'element-plus';
import { elementLocales } from '@/lang';
import { useCommonStore } from '@/store/common';
import { useSiteConfigStore } from '@/store/siteConfig';
import { subscribeAuthSession } from '@/utils/session';
import { applyTheme } from '@/utils/theme';

const router = useRouter();
const commonStore = useCommonStore();
const siteConfigStore = useSiteConfigStore();
const elLocale = computed(() => elementLocales[commonStore.language]);
const messageConfig: MessageConfigContext = {
  grouping: true,
  max: 3,
};

let unsubscribeSession: (() => void) | undefined;

watch(
  () => siteConfigStore.appearance,
  next => {
    commonStore.applyTenantDefaultAppearance(next);
    applyTheme(commonStore.setting);
  },
  { deep: true }
);

watch(
  () => [siteConfigStore.siteName, commonStore.language],
  () => {
    router.$dynamicRouter?.refreshTitle?.();
  }
);

onMounted(() => {
  void siteConfigStore.loadPublicSiteConfig();
  unsubscribeSession = subscribeAuthSession(session => {
    void siteConfigStore.loadPublicSiteConfig(session?.tenantId);
  });
});

onBeforeUnmount(() => {
  unsubscribeSession?.();
  unsubscribeSession = undefined;
});
</script>

<style>
html,
body,
#app {
  width: 100%;
  height: 100%;
}
</style>
