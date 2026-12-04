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
      <top v-if="isMixed" ref="top" :sidebar-visible="validSidebar" />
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

<script>
import index from '@/mixins/index';
import NoticeRealtime from '@/components/notice-realtime/main.vue';
import { mapActions, mapState } from 'pinia';
import { useCommonStore } from '@/store/common';
import { useTagsStore } from '@/store/tags';
import { useUserStore } from '@/store/user';
import tags from './tags.vue';
import search from './search.vue';
import logo from './logo.vue';
import top from './top/index.vue';
import sidebar from './sidebar/index.vue';
export default {
  mixins: [index],
  components: {
    NoticeRealtime,
    top,
    logo,
    tags,
    search,
    sidebar,
  },
  name: 'index',
  provide() {
    return {
      index: this,
    };
  },
  computed: {
    ...mapState(useCommonStore, [
      'isHorizontal',
      'isMixed',
      'layoutMode',
      'isRefresh',
      'isLock',
      'isCollapse',
      'isMobile',
      'isMobileMenuOpen',
      'isSearch',
      'setting',
    ]),
    ...mapState(useUserStore, ['menu']),
    ...mapState(useTagsStore, {
      tagsKeep: store => store.keepAliveNames,
    }),
    validSidebar() {
      return !(
        (this.$route.meta || {}).menu === false || (this.$route.query || {}).menu === 'false'
      );
    },
  },
  props: [],
  watch: {
    validSidebar(visible) {
      if (!visible) this.closeMobileMenu();
    },
  },
  mounted() {
    this.handleViewportChange();
    window.addEventListener('resize', this.handleViewportChange);
    window.addEventListener('keydown', this.handleGlobalKeydown);
  },
  beforeUnmount() {
    window.removeEventListener('resize', this.handleViewportChange);
    window.removeEventListener('keydown', this.handleGlobalKeydown);
  },
  methods: {
    ...mapActions(useCommonStore, ['closeMobileMenu', 'setViewportWidth', 'setSearch']),
    handleViewportChange() {
      this.setViewportWidth(window.innerWidth);
    },
    handleGlobalKeydown(event) {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'k') {
        event.preventDefault();
        this.setSearch(!this.isSearch);
      } else if (event.key === 'Escape' && this.isSearch) {
        this.setSearch(false);
      }
    },
    //打开菜单
    openMenu(item = {}) {
      let target = item;
      while (target.children && target.children.length) target = target.children[0];
      if (target.path) this.$router.push({ path: target.path, query: target.query });
    },
  },
};
</script>
