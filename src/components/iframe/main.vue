<template>
  <div class="saber-iframe-container">
    <div class="saber-iframe-card">
      <iframe :src="src" class="saber-iframe" @load="handleLoad" />
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, watch } from 'vue';
import { useRoute } from 'vue-router';
import NProgress from 'nprogress';
import 'nprogress/nprogress.css';

defineOptions({
  name: 'SaberIframe',
});

const route = useRoute();
NProgress.configure({ showSpinner: false });

let loadingTimer: ReturnType<typeof setTimeout> | null = null;

const clearLoadingTimer = () => {
  if (loadingTimer !== null) {
    clearTimeout(loadingTimer);
    loadingTimer = null;
  }
};

const hide = () => {
  clearLoadingTimer();
  NProgress.done();
};

const load = () => {
  clearLoadingTimer();
  NProgress.start();
  // 超时 3s 自动收起进度条，避免外链阻塞加载态
  loadingTimer = setTimeout(() => {
    hide();
  }, 3000);
};

const handleLoad = () => {
  hide();
};

const src = computed(() => {
  const value = route.query.url;
  if (typeof value !== 'string' || value.includes('${token}')) return 'about:blank';
  try {
    const url = new URL(value);
    return ['http:', 'https:'].includes(url.protocol) && !url.username && !url.password
      ? url.href
      : 'about:blank';
  } catch {
    return 'about:blank';
  }
});

watch(
  () => route.fullPath,
  () => {
    load();
  }
);

onMounted(() => {
  load();
});

onBeforeUnmount(() => {
  hide();
});
</script>

<style lang="scss" scoped>
.saber-iframe-container {
  height: 100%;
  padding: var(--saber-space-4);
  box-sizing: border-box;
}

.saber-iframe-card {
  width: 100%;
  height: 100%;
  min-height: calc(100vh - 150px);
  overflow: hidden;
  border: 1px solid var(--saber-border);
  border-radius: var(--saber-radius-surface);
  background: var(--saber-surface);
  box-sizing: border-box;
}

.saber-iframe {
  display: block;
  width: 100%;
  height: 100%;
  min-height: calc(100vh - 150px);
  border: 0;
}
</style>
