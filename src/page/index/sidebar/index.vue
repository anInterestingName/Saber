<template>
  <div class="saber-menu-shell">
    <!-- 顶部模式：菜单限定在固定区域内；区域装不下时用区域外的左右箭头移动 -->
    <button
      v-if="hasOverflow"
      type="button"
      class="saber-menu-arrow saber-menu-arrow--prev"
      :class="{ 'is-hidden': !canScrollPrev }"
      :aria-label="t('layout.scrollMenuLeft')"
      @click="scrollMenu(-1)"
    >
      <el-icon><ArrowLeft /></el-icon>
    </button>

    <el-scrollbar ref="menuScrollbar" class="saber-menu">
      <div v-if="displayMenu.length === 0 && !isHorizontal" class="saber-sidebar--tip">
        {{ t('menuTip') }}
      </div>
      <div ref="pillHost" class="saber-menu-track has-hover-pill">
        <span
          class="saber-nav-pill"
          :class="[pillClasses, { 'is-horizontal': effectiveMenuMode === 'horizontal' }]"
          :style="pillStyle"
          aria-hidden="true"
        />
        <!-- key 跟随菜单形态：切换导航模式或移动端抽屉态时重建实例，清掉 EP 内部残留的已展开子菜单状态 -->
        <el-menu
          :key="effectiveMenuMode"
          unique-opened
          :default-active="activeMenu"
          :mode="effectiveMenuMode"
          :ellipsis="false"
          menu-trigger="hover"
          popper-class="saber-menu-popper"
          :popper-offset="effectiveMenuMode === 'horizontal' ? 10 : 6"
          :show-timeout="100"
          :hide-timeout="250"
          :collapse="!isMobile && isCollapse"
          @open="hidePill"
          @close="hidePill"
        >
          <sidebar-item :menu="displayMenu" />
        </el-menu>
      </div>
    </el-scrollbar>

    <button
      v-if="hasOverflow"
      type="button"
      class="saber-menu-arrow saber-menu-arrow--next"
      :class="{ 'is-hidden': !canScrollNext }"
      :aria-label="t('layout.scrollMenuRight')"
      @click="scrollMenu(1)"
    >
      <el-icon><ArrowRight /></el-icon>
    </button>
  </div>
  <user-actions v-if="layoutMode === 'side'" placement="sidebar" />
  <sidebar-toggle v-if="setting.collapse && !isHorizontal && !isMobile" variant="edge" />
</template>

<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue';
import { useI18n } from 'vue-i18n';
import { useRoute } from 'vue-router';
import { storeToRefs } from 'pinia';
import { ArrowLeft, ArrowRight } from '@element-plus/icons-vue';
import type { ScrollbarInstance } from 'element-plus';
import sidebarItem from './sidebarItem.vue';
import sidebarToggle from './toggle.vue';
import userActions from '../user-actions.vue';
import { useNavHoverPill } from '@/composables/useNavHoverPill';
import { useCommonStore } from '@/store/common';
import { useUserStore } from '@/store/user';
import { isAdminWorkspace, prependFixedHomeMenu } from '@/utils/workspaceView';

defineOptions({
  name: 'sidebar',
});

const { t } = useI18n();
const route = useRoute();
const commonStore = useCommonStore();
const userStore = useUserStore();

const { isHorizontal, layoutMode, setting, sidebarMode, isCollapse, isMobile } =
  storeToRefs(commonStore);
const { menu } = storeToRefs(userStore);

const menuScrollbar = ref<ScrollbarInstance>();
const pillHost = ref<HTMLElement | null>(null);
const hasOverflow = ref(false);
const canScrollPrev = ref(false);
const canScrollNext = ref(false);
let menuObserver: ResizeObserver | null = null;

const { pillClasses, pillStyle, hidePill, bindScrollHide } = useNavHoverPill({
  hostRef: pillHost,
});

const effectiveMenuMode = computed<'horizontal' | 'vertical'>(() =>
  isMobile.value ? 'vertical' : sidebarMode.value
);
const showMenuArrows = computed(() => isHorizontal.value && !isMobile.value);
const isAdminView = computed(() =>
  isAdminWorkspace({ isAdmin: userStore.isAdmin, permission: userStore.permission })
);
const displayMenu = computed(() => prependFixedHomeMenu(menu.value, isAdminView.value));
const activeMenu = computed(() => {
  if (typeof route.meta?.activeMenu === 'string' && route.meta.activeMenu) {
    return route.meta.activeMenu;
  }
  return route.path;
});

const menuWrap = () => menuScrollbar.value?.wrapRef;

const refreshMenuScroll = () => {
  const wrap = menuWrap();
  if (!wrap || !showMenuArrows.value) {
    hasOverflow.value = false;
    canScrollPrev.value = false;
    canScrollNext.value = false;
    return;
  }
  const max = wrap.scrollWidth - wrap.clientWidth;
  // 无溢出（含亚像素误差）时不占用箭头位置
  hasOverflow.value = max > 2;
  if (!hasOverflow.value) {
    canScrollPrev.value = false;
    canScrollNext.value = false;
    return;
  }
  canScrollPrev.value = wrap.scrollLeft > 1;
  canScrollNext.value = wrap.scrollLeft < max - 1;
};

const unbindMenuScroll = () => {
  const wrap = menuWrap();
  if (wrap) wrap.removeEventListener('scroll', refreshMenuScroll);
  bindScrollHide(null);
  if (menuObserver) {
    menuObserver.disconnect();
    menuObserver = null;
  }
};

const bindMenuScroll = () => {
  unbindMenuScroll();
  const wrap = menuWrap();
  if (!wrap) return;
  wrap.addEventListener('scroll', refreshMenuScroll, { passive: true });
  bindScrollHide(wrap);
  // 菜单数据与字体布局完成后宽度会再次变化，用 ResizeObserver 兜住首次测量误判
  if (typeof ResizeObserver !== 'undefined') {
    menuObserver = new ResizeObserver(refreshMenuScroll);
    menuObserver.observe(wrap);
    const menuEl = wrap.querySelector('.el-menu');
    if (menuEl) menuObserver.observe(menuEl);
  }
  refreshMenuScroll();
};

const scrollMenu = (direction: -1 | 1) => {
  const wrap = menuWrap();
  if (!wrap) return;
  hidePill();
  const step = Math.max(180, Math.round(wrap.clientWidth * 0.7));
  const max = Math.max(wrap.scrollWidth - wrap.clientWidth, 0);
  const left = Math.min(Math.max(wrap.scrollLeft + direction * step, 0), max);
  wrap.scrollTo({ left, behavior: 'smooth' });
};

watch(displayMenu, () => {
  hidePill();
  void nextTick(refreshMenuScroll);
});

watch(effectiveMenuMode, () => {
  hidePill();
  void nextTick(bindMenuScroll);
});

watch(isCollapse, () => {
  hidePill();
});

onMounted(() => {
  void nextTick(bindMenuScroll);
  window.addEventListener('resize', refreshMenuScroll);
});

onBeforeUnmount(() => {
  unbindMenuScroll();
  window.removeEventListener('resize', refreshMenuScroll);
});
</script>
<style lang="scss" scoped></style>
