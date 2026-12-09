<template>
  <div class="saber-logo" :class="{ 'saber-logo--compact': isCompact }">
    <button
      type="button"
      class="saber-logo_brand"
      :aria-label="logoAriaLabel"
      :title="logoAriaLabel"
      @click="goHome"
    >
      <img
        v-if="customLogoUrl && !logoLoadFailed"
        :src="customLogoUrl"
        :alt="displaySiteName"
        class="saber-logo_mark saber-logo_image"
        @error="logoLoadFailed = true"
      />
      <brand-mark v-else class="saber-logo_mark" />
      <span class="saber-logo_title">{{ displaySiteName }}</span>
    </button>
  </div>
</template>

<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import { useI18n } from 'vue-i18n';
import { useRouter } from 'vue-router';
import { storeToRefs } from 'pinia';
import BrandMark from '@/components/brand-mark/main.vue';
import { useCommonStore } from '@/store/common';
import { useSiteConfigStore } from '@/store/siteConfig';
import { useUserStore } from '@/store/user';
import {
  WORKSPACE_HOME_PATH,
  isAdminWorkspace,
  resolveWorkspaceHomeTitle,
} from '@/utils/workspaceView';

const { t } = useI18n();
const router = useRouter();
const commonStore = useCommonStore();
const siteConfigStore = useSiteConfigStore();
const userStore = useUserStore();

const props = withDefaults(
  defineProps<{
    forceExpanded?: boolean;
  }>(),
  {
    forceExpanded: false,
  }
);

const { isCollapse, isHorizontal, isMobile } = storeToRefs(commonStore);
const logoLoadFailed = ref(false);
const customLogoUrl = computed(() => siteConfigStore.config.logoUrl);
const displaySiteName = computed(() => siteConfigStore.siteName || t('brandTitle'));

watch(customLogoUrl, () => {
  logoLoadFailed.value = false;
});

const isCompact = computed(() => {
  return !props.forceExpanded && !isHorizontal.value && !isMobile.value && isCollapse.value;
});
const isAdminView = computed(() =>
  isAdminWorkspace({ isAdmin: userStore.isAdmin, permission: userStore.permission })
);
const logoAriaLabel = computed(() =>
  t('layout.backToHomeAria', { title: resolveWorkspaceHomeTitle(t, isAdminView.value) })
);

const goHome = () => {
  void router.push(WORKSPACE_HOME_PATH);
  commonStore.closeMobileMenu();
};
</script>

<style scoped lang="scss">
.saber-logo_image {
  object-fit: contain;
  border-radius: var(--saber-radius-xs);
}
</style>
