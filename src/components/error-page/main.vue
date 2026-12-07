<template>
  <div class="error-page">
    <img class="error-page__img" :src="current.img" :alt="resolvedCode" />
    <div class="error-page__content">
      <h1 class="error-page__code">{{ resolvedCode }}</h1>
      <p class="error-page__desc">{{ t(current.descKey) }}</p>
      <div class="error-page__actions">
        <router-link :to="{ path: '/' }">
          <el-button type="primary">{{ t('common.errorPage.backHome') }}</el-button>
        </router-link>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed } from 'vue';
import { useI18n } from 'vue-i18n';
import { useRoute } from 'vue-router';

type ErrorCode = '403' | '404' | '500';

defineOptions({
  name: 'ErrorPage',
});

const props = defineProps<{
  code?: ErrorCode;
}>();

const route = useRoute();
const { t } = useI18n();

const ERROR_META: Record<ErrorCode, { img: string; descKey: string }> = {
  '403': {
    img: '/img/403.svg',
    descKey: 'common.errorPage.forbiddenDesc',
  },
  '404': {
    img: '/img/404.svg',
    descKey: 'common.errorPage.notFoundDesc',
  },
  '500': {
    img: '/img/500.svg',
    descKey: 'common.errorPage.serverErrorDesc',
  },
};

const resolvedCode = computed<ErrorCode>(() => {
  const candidate = props.code || (typeof route.name === 'string' ? route.name : '');
  if (candidate === '403' || candidate === '404' || candidate === '500') {
    return candidate;
  }
  return '404';
});

const current = computed(() => ERROR_META[resolvedCode.value]);
</script>

<style lang="scss" scoped>
.error-page {
  display: flex;
  align-items: center;
  justify-content: center;
  flex-wrap: wrap;
  gap: var(--saber-space-8);
  width: 100%;
  min-height: 100%;
  padding: var(--saber-space-8) var(--saber-space-6);
  background: var(--saber-canvas);
  box-sizing: border-box;
}

.error-page__img {
  display: block;
  width: 100%;
  max-width: 420px;
  max-height: 340px;
  height: auto;
  object-fit: contain;
}

:global(html.dark) .error-page__img {
  filter: brightness(0.88) contrast(1.04);
}

.error-page__content {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: var(--saber-space-4);
  max-width: 420px;
}

.error-page__code {
  margin: 0;
  color: var(--saber-text-primary);
  font-size: clamp(48px, 8vw, 72px);
  font-weight: 700;
  line-height: 1.05;
  letter-spacing: var(--saber-tracking-tight);
}

.error-page__desc {
  margin: 0;
  color: var(--saber-text-tertiary);
  font-size: var(--saber-font-size-lg);
  line-height: var(--saber-line-height-normal);
}

@media (max-width: 767px) {
  .error-page {
    flex-direction: column;
    text-align: center;
    padding: var(--saber-space-6) var(--saber-space-4);
    gap: var(--saber-space-5);
  }

  .error-page__content {
    align-items: center;
  }
}
</style>
