<template>
  <el-dropdown class="language-switch" trigger="click" @command="handleSetLanguage">
    <button
      class="language-switch__trigger"
      type="button"
      :aria-label="t('navbar.language')"
    >
      <i class="icon-zhongyingwen" aria-hidden="true"></i>
      <template v-if="showLabel">
        <span>{{ languageLabel }}</span>
        <el-icon><ArrowDown /></el-icon>
      </template>
    </button>
    <template #dropdown>
      <el-dropdown-menu>
        <el-dropdown-item :disabled="language === 'zh-cn'" command="zh-cn">
          {{ t('layout.langZh') }}
        </el-dropdown-item>
        <el-dropdown-item :disabled="language === 'en'" command="en">
          {{ t('layout.langEn') }}
        </el-dropdown-item>
      </el-dropdown-menu>
    </template>
  </el-dropdown>
</template>

<script setup lang="ts">
import { computed, nextTick } from 'vue';
import { useI18n } from 'vue-i18n';
import { useRoute, useRouter } from 'vue-router';
import { storeToRefs } from 'pinia';
import { ArrowDown } from '@element-plus/icons-vue';
import { useCommonStore, type AppLanguage } from '@/store/common';

defineOptions({
  name: 'top-lang',
});

withDefaults(
  defineProps<{
    showLabel?: boolean;
  }>(),
  {
    showLabel: false,
  }
);

const { locale, t } = useI18n();
const route = useRoute();
const router = useRouter();
const commonStore = useCommonStore();
const { language } = storeToRefs(commonStore);

const languageLabel = computed(() =>
  language.value === 'en' ? t('layout.langEnLabel') : t('layout.langZhLabel')
);

const handleSetLanguage = (lang: AppLanguage) => {
  locale.value = lang;
  commonStore.setLanguage(lang);
  void nextTick(() => {
    const title = router.$dynamicRouter?.generateTitle(route, { label: 'name' });
    router.$dynamicRouter?.setTitle(title);
  });
};
</script>

<style lang="scss" scoped>
.language-switch__trigger {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: var(--saber-space-2);
  padding: 0;
  border: 0;
  color: inherit;
  font: inherit;
  background: transparent;
  cursor: pointer;

  .el-icon {
    font-size: 12px;
  }
}
</style>
