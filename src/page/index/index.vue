<template>
  <notice-realtime />
  <div
    class="saber-shell"
    :class="{
      'saber-shell--collapsed': isCollapse && !isMobile && !isHorizontal,
      'saber-shell--mobile-open': isMobile && isMobileMenuOpen && validSidebar,
    }"
  >
    <div
      class="saber-layout"
      :class="{
        'saber-layout--horizontal': isHorizontal,
        'saber-layout--side': layoutMode === 'side',
        'saber-layout--mix': layoutMode === 'mix',
        'saber-layout--sidebar-hidden': !validSidebar,
      }"
    >
      <top v-if="isMixed" :sidebar-visible="validSidebar" />
      <div class="saber-sidebar" v-show="validSidebar">
        <!-- 左侧导航栏 -->
        <logo v-if="!isMixed" />
        <sidebar />
        <!-- 顶部导航模式（桌面）：搜索与账户工具与 Logo、菜单同处一行 -->
        <top v-if="isHorizontal && !isMobile" :sidebar-visible="validSidebar" />
      </div>
      <div
        v-if="isMobile && isMobileMenuOpen && validSidebar"
        class="saber-mobile-backdrop"
        aria-hidden="true"
        @click="closeMobileMenu"
      />
      <div class="saber-main">
        <!-- 顶部导航栏：移动端，以及侧边模式的移动端 -->
        <top v-if="isMobile && !isMixed" :sidebar-visible="validSidebar" />
        <!-- 顶部标签卡 -->
        <tags />
        <!-- 主体视图层 -->
        <div id="saber-view" v-if="isRefresh">
          <div class="saber-view__content" :class="`saber-view__content--${setting.contentWidth}`">
            <router-view #="{ Component }">
              <transition name="saber-page-fade" mode="out-in">
                <keep-alive :include="tagsKeep">
                  <component :is="Component" />
                </keep-alive>
              </transition>
            </router-view>
          </div>
        </div>
      </div>
    </div>
    <search />
  </div>
</template>

<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, onUnmounted, provide, watch } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { storeToRefs } from 'pinia';
import NoticeRealtime from '@/components/notice-realtime/main.vue';
import { useCommonStore } from '@/store/common';
import { useTagsStore } from '@/store/tags';
import { useUserStore } from '@/store/user';
import type { MenuItem } from '@/types/menu';
import tags from './tags.vue';
import search from './search.vue';
import logo from './logo.vue';
import top from './top/index.vue';
import sidebar from './sidebar/index.vue';

defineOptions({
  name: 'index',
});

const route = useRoute();
const router = useRouter();
const commonStore = useCommonStore();
const tagsStore = useTagsStore();
const userStore = useUserStore();

const {
  isHorizontal,
  isMixed,
  layoutMode,
  isRefresh,
  isCollapse,
  isMobile,
  isMobileMenuOpen,
  isSearch,
  setting,
} = storeToRefs(commonStore);
const { keepAliveNames: tagsKeep } = storeToRefs(tagsStore);

const validSidebar = computed(
  () => !(route.meta?.menu === false || route.query?.menu === 'false')
);

const closeMobileMenu = () => {
  commonStore.closeMobileMenu();
};

const openMenu = (item: MenuItem = {}) => {
  let target: MenuItem = item;
  while (target.children && target.children.length) target = target.children[0];
  if (target.path) void router.push({ path: target.path, query: target.query });
};

provide('index', { openMenu });

watch(validSidebar, visible => {
  if (!visible) closeMobileMenu();
});

const handleViewportChange = () => {
  commonStore.setViewportWidth(window.innerWidth);
};

const hasBlockingOverlay = () =>
  Boolean(
    document.querySelector('.el-overlay:not([style*="display: none"]), .el-message-box__wrapper')
  );

const handleGlobalKeydown = (event: KeyboardEvent) => {
  if (event.isComposing || event.keyCode === 229) return;
  if (
    (event.metaKey || event.ctrlKey) &&
    !event.altKey &&
    !event.shiftKey &&
    event.key.toLowerCase() === 'k'
  ) {
    if (!isSearch.value && hasBlockingOverlay()) return;
    event.preventDefault();
    commonStore.setSearch(!isSearch.value);
    return;
  }
  if (event.key === 'Escape' && isSearch.value) {
    event.preventDefault();
    commonStore.setSearch(false);
  }
};

userStore.StartSessionMaintenance();

onMounted(() => {
  handleViewportChange();
  window.addEventListener('resize', handleViewportChange);
  window.addEventListener('keydown', handleGlobalKeydown);
});

onBeforeUnmount(() => {
  window.removeEventListener('resize', handleViewportChange);
  window.removeEventListener('keydown', handleGlobalKeydown);
});

onUnmounted(() => {
  userStore.StopSessionMaintenance();
});
</script>
