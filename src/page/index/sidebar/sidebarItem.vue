<template>
  <template v-for="(item, index) in visibleMenu" :key="itemKey(item, index)">
    <el-menu-item
      v-if="validateNull(item.children)"
      :index="itemPath(item)"
      @click="open(item)"
    >
      <el-icon v-if="resolveElementMenuIcon(item.source)" class="saber-menu-icon">
        <component :is="resolveElementMenuIcon(item.source)" />
      </el-icon>
      <i v-else class="saber-menu-icon" :class="item.source"></i>
      <template #title>
        <span :alt="itemPath(item)">{{ getTitle(item) }}</span>
      </template>
    </el-menu-item>
    <el-sub-menu v-else :index="itemPath(item)">
      <template #title>
        <el-icon v-if="resolveElementMenuIcon(item.source)" class="saber-menu-icon">
          <component :is="resolveElementMenuIcon(item.source)" />
        </el-icon>
        <i v-else class="saber-menu-icon" :class="item.source"></i>
        <span>{{ getTitle(item) }}</span>
      </template>
      <sidebar-item :menu="item.children" />
    </el-sub-menu>
  </template>
</template>

<script setup lang="ts">
import { computed } from 'vue';
import { useRouter } from 'vue-router';
import { storeToRefs } from 'pinia';
import website from '@/config/website';
import { resolveElementMenuIcon } from '@/router/menuIcons';
import { useCommonStore } from '@/store/common';
import { useUserStore } from '@/store/user';
import type { MenuItem } from '@/types/menu';
import { validateNull } from '@/utils/validate';

defineOptions({
  name: 'sidebarItem',
});

const props = withDefaults(
  defineProps<{
    menu?: MenuItem[];
  }>(),
  {
    menu: () => [],
  }
);

const router = useRouter();
const commonStore = useCommonStore();
const userStore = useUserStore();
const { roles } = storeToRefs(userStore);

const validRoles = (item: MenuItem) => {
  const allowedRoles = item.meta?.roles;
  return Array.isArray(allowedRoles)
    ? allowedRoles.some(role => roles.value.includes(String(role)))
    : true;
};

const visibleMenu = computed(() => props.menu.filter(validRoles));

const itemPath = (item: MenuItem) => item.path || '';
const itemKey = (item: MenuItem, index: number) =>
  String(item.id ?? (item.path || `${item.name ?? 'menu'}-${index}`));
const getTitle = (item: MenuItem) =>
  router.$dynamicRouter?.generateTitle(item, website.menu) || item.name || '';

const open = (item: MenuItem) => {
  if (!item.path) return;
  void router.push({
    path: item.path,
    query: item.query,
  });
  commonStore.closeMobileMenu();
};
</script>
