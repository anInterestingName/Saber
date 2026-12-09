<template>
  <div v-if="hasGroups" class="saber-top-menu-shell">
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

    <el-scrollbar ref="menuScrollbar" class="saber-top-menu-scroll">
      <div ref="pillHost" class="saber-top-menu-track has-hover-pill">
        <span
          class="saber-nav-pill is-horizontal"
          :class="pillClasses"
          :style="pillStyle"
          aria-hidden="true"
        />
        <el-menu
          class="top-menu"
          mode="horizontal"
          :ellipsis="false"
          :default-active="activeIndex"
        >
          <el-menu-item index="all" :disabled="switching" @click="selectAllMenus">
            <template #title>
              <el-icon class="saber-menu-icon"><Menu /></el-icon>
              <span>{{ t('layout.topMenuDefault') }}</span>
            </template>
          </el-menu-item>
          <el-menu-item
            v-for="group in topMenuGroups"
            :key="group.id"
            :index="String(group.id)"
            :disabled="switching"
            @click="selectGroup(group)"
          >
            <template #title>
              <el-icon v-if="elementIconFor(group.source)" class="saber-menu-icon">
                <component :is="elementIconFor(group.source)" />
              </el-icon>
              <i v-else class="saber-menu-icon" :class="iconFor(group.source)"></i>
              <span>{{ groupTitle(group) }}</span>
            </template>
          </el-menu-item>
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
</template>

<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue';
import { useI18n } from 'vue-i18n';
import { storeToRefs } from 'pinia';
import { useRoute, useRouter } from 'vue-router';
import { ArrowLeft, ArrowRight, Menu } from '@element-plus/icons-vue';
import { ElMessage, type ScrollbarInstance } from 'element-plus';
import type { TopMenuGroupItem } from '@/api/system/menu';
import type { MenuItem } from '@/types/menu';
import { useNavHoverPill } from '@/composables/useNavHoverPill';
import { resolveMenuIcon } from '@/router/menu';
import { resolveElementMenuIcon } from '@/router/menuIcons';
import { useUserStore } from '@/store/user';
import website from '@/config/website';

const { t, te } = useI18n();
const router = useRouter();
const route = useRoute();
const userStore = useUserStore();
const { topMenuGroups, activeTopMenuId } = storeToRefs(userStore);
const switching = ref(false);
const menuScrollbar = ref<ScrollbarInstance>();
const pillHost = ref<HTMLElement | null>(null);
const hasOverflow = ref(false);
const canScrollPrev = ref(false);
const canScrollNext = ref(false);
let menuObserver: ResizeObserver | null = null;

const { pillClasses, pillStyle, hidePill, bindScrollHide } = useNavHoverPill({
  hostRef: pillHost,
  itemSelector: '.el-menu-item',
});

const iconFor = (source?: string) => resolveMenuIcon(source, 'Menu');
const elementIconFor = (source?: string) => resolveElementMenuIcon(iconFor(source));

const groupTitle = (group: TopMenuGroupItem) => {
  const code = group.code?.trim();
  if (code && te(`route.${code}`)) return t(`route.${code}`);
  return group.name;
};

const hasGroups = computed(() => topMenuGroups.value.length > 0);
const activeIndex = computed(() => activeTopMenuId.value || 'all');

const menuWrap = () => menuScrollbar.value?.wrapRef;

const refreshMenuScroll = () => {
  const wrap = menuWrap();
  if (!wrap) {
    hasOverflow.value = false;
    canScrollPrev.value = false;
    canScrollNext.value = false;
    return;
  }
  const max = wrap.scrollWidth - wrap.clientWidth;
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

const collectPaths = (items: MenuItem[], out = new Set<string>()) => {
  items.forEach(item => {
    if (item.path) out.add(item.path);
    if (item.children?.length) collectPaths(item.children, out);
  });
  return out;
};

const firstNavigableLeaf = (items: MenuItem[]): MenuItem | undefined => {
  for (const item of items) {
    if (item.children?.length) {
      const leaf = firstNavigableLeaf(item.children);
      if (leaf) return leaf;
    } else if (item.path) {
      return item;
    }
  }
  return undefined;
};

const applyMenuRoutes = async (targetGroupId: string, preferredPath?: string) => {
  if (switching.value) return;
  switching.value = true;
  try {
    const nextMenus = await userStore.GetMenu(targetGroupId);
    router.$dynamicRouter?.formatRoutes(nextMenus, true);
    const validPaths = collectPaths(nextMenus);
    const staticSafePaths = new Set(['/', '/wel/index', '/info/index', website.firstPage.path]);
    if (preferredPath && validPaths.has(preferredPath)) {
      await router.push(preferredPath);
      return;
    }
    if (!staticSafePaths.has(route.path) && !validPaths.has(route.path)) {
      const leaf = firstNavigableLeaf(nextMenus);
      if (leaf?.path) {
        await router.push({ path: leaf.path, query: leaf.query });
      } else {
        await router.push(website.firstPage.path || '/wel/index');
      }
    }
  } catch {
    ElMessage.error(t('layout.topMenuSwitchFailed'));
  } finally {
    switching.value = false;
  }
};

const selectAllMenus = () => {
  hidePill();
  void applyMenuRoutes('');
};

const selectGroup = (group: TopMenuGroupItem) => {
  hidePill();
  void applyMenuRoutes(group.id, group.path?.trim() || undefined);
};

watch(hasGroups, visible => {
  hidePill();
  if (visible) {
    void nextTick(bindMenuScroll);
  } else {
    unbindMenuScroll();
    hasOverflow.value = false;
    canScrollPrev.value = false;
    canScrollNext.value = false;
  }
});

watch(topMenuGroups, () => {
  if (!hasGroups.value) return;
  hidePill();
  void nextTick(refreshMenuScroll);
});

onMounted(() => {
  if (hasGroups.value) void nextTick(bindMenuScroll);
  window.addEventListener('resize', refreshMenuScroll);
  void userStore.GetTopMenu();
});

onBeforeUnmount(() => {
  unbindMenuScroll();
  window.removeEventListener('resize', refreshMenuScroll);
});
</script>
