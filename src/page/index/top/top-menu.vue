<template>
  <div ref="pillHost" class="saber-top-menu-track has-hover-pill">
    <span
      class="saber-nav-pill is-horizontal"
      :class="pillClasses"
      :style="pillStyle"
      aria-hidden="true"
    />
    <el-menu class="top-menu" mode="horizontal" :default-active="activeIndex">
      <template v-if="hasGroups">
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
            <el-icon v-if="isElementMenuIcon(iconFor(group.source))" class="saber-menu-icon">
              <component :is="iconFor(group.source)" />
            </el-icon>
            <i v-else class="saber-menu-icon" :class="iconFor(group.source)"></i>
            <span>{{ group.name }}</span>
          </template>
        </el-menu-item>
      </template>
      <template v-else>
        <el-menu-item
          v-for="(item, index) in menu"
          :key="item.id || item.path || index"
          :index="String(item.id || item.path || index)"
          @click="openMenu(item)"
        >
          <template #title>
            <el-icon v-if="isElementMenuIcon(iconFor(item.source))" class="saber-menu-icon">
              <component :is="iconFor(item.source)" />
            </el-icon>
            <i v-else class="saber-menu-icon" :class="iconFor(item.source)"></i>
            <span>{{ router.$dynamicRouter?.generateTitle(item) || item.name }}</span>
          </template>
        </el-menu-item>
      </template>
    </el-menu>
  </div>
</template>

<script setup lang="ts">
import { computed, inject, onMounted, ref } from 'vue';
import { useI18n } from 'vue-i18n';
import { storeToRefs } from 'pinia';
import { useRoute, useRouter } from 'vue-router';
import { Menu } from '@element-plus/icons-vue';
import { ElMessage } from 'element-plus';
import type { TopMenuGroupItem } from '@/api/system/menu';
import type { MenuItem } from '@/types/menu';
import { useNavHoverPill } from '@/composables/useNavHoverPill';
import { isElementMenuIcon, resolveMenuIcon } from '@/router/menu';
import { useUserStore } from '@/store/user';
import website from '@/config/website';

interface ShellContext {
  openMenu: (item: MenuItem) => void;
}

const { t } = useI18n();
const shell = inject<ShellContext | null>('index', null);
const router = useRouter();
const route = useRoute();
const userStore = useUserStore();
const { menu, topMenuGroups, activeTopMenuId } = storeToRefs(userStore);
const switching = ref(false);
const pillHost = ref<HTMLElement | null>(null);
const { pillClasses, pillStyle, hidePill } = useNavHoverPill({
  hostRef: pillHost,
  itemSelector: '.el-menu-item',
});

const iconFor = (source?: string) => resolveMenuIcon(source, 'Menu');

const menuContainsPath = (item: MenuItem, targetPath: string): boolean => {
  if (item.path === targetPath) return true;
  return item.children?.some(child => menuContainsPath(child, targetPath)) ?? false;
};

const hasGroups = computed(() => topMenuGroups.value.length > 0);
const activeIndex = computed(() => {
  if (hasGroups.value) {
    return activeTopMenuId.value || 'all';
  }
  const matched = menu.value.find(item => menuContainsPath(item, route.path));
  return matched ? String(matched.id || matched.path || '') : '';
});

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

const openMenu = (item: MenuItem) => {
  shell?.openMenu(item);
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

onMounted(() => {
  void userStore.GetTopMenu();
});
</script>
