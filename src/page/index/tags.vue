<template>
  <div v-if="setting.tag" ref="rootRef" class="saber-tags">
    <div
      v-if="contextmenuFlag"
      ref="contextMenuRef"
      class="saber-tags__contentmenu"
      role="menu"
      :style="{ left: `${contentmenuX}px`, top: `${contentmenuY}px` }"
    >
      <button type="button" class="item" role="menuitem" @click="refreshTargetTag">
        {{ t('tagsView.refresh') }}
      </button>
      <button
        type="button"
        class="item"
        role="menuitem"
        :disabled="!canCloseTarget"
        @click="closeContextTarget"
      >
        {{ t('tagsView.closeCurrent') }}
      </button>
      <button
        type="button"
        class="item"
        role="menuitem"
        :disabled="!canCloseLeft(contextTargetTag)"
        @click="closeLeftFor(contextTargetTag)"
      >
        {{ t('tagsView.closeLeft') }}
      </button>
      <button
        type="button"
        class="item"
        role="menuitem"
        :disabled="!canCloseRight(contextTargetTag)"
        @click="closeRightFor(contextTargetTag)"
      >
        {{ t('tagsView.closeRight') }}
      </button>
      <button
        type="button"
        class="item"
        role="menuitem"
        :disabled="!canCloseOthers(contextTargetTag)"
        @click="closeOthersFor(contextTargetTag)"
      >
        {{ t('tagsView.closeOthers') }}
      </button>
      <button type="button" class="item" role="menuitem" @click="closeAllTags">
        {{ t('tagsView.closeAll') }}
      </button>
    </div>

    <div
      class="saber-tags__box"
      @contextmenu="handleContextmenu"
      @mousedown.middle="handleTabMouseDown"
      @auxclick="handleTabAuxClick"
    >
      <el-tabs
        v-model="active"
        type="card"
        :closable="tagLen !== 1"
        @tab-click="openTag"
        @edit="menuTag"
      >
        <el-tab-pane
          v-for="item in tagList"
          :key="item.fullPath"
          :label="generateTitle(item)"
          :name="item.fullPath"
        >
          <template #label>
            <span class="saber-tags__label">
              <span>{{ generateTitle(item) }}</span>
              <button
                v-if="active === item.fullPath"
                type="button"
                class="saber-tags__refresh"
                :class="{ 'is-refreshing': refresh }"
                :aria-label="t('layout.refreshTabAria')"
                @click.stop="handleRefresh"
              >
                <el-icon><Refresh /></el-icon>
              </button>
            </span>
          </template>
        </el-tab-pane>
      </el-tabs>

      <el-dropdown class="saber-tags__menu" trigger="click" @command="handleDropdownCommand">
        <el-button
          class="saber-tags__menu-btn"
          text
          circle
          :icon="MoreFilled"
          :aria-label="t('layout.tagMenuAria')"
        />
        <template #dropdown>
          <el-dropdown-menu>
            <el-dropdown-item command="refresh">{{ t('tagsView.refresh') }}</el-dropdown-item>
            <el-dropdown-item v-if="setting.search" command="search">
              {{ t('tagsView.search') }}
            </el-dropdown-item>
            <el-dropdown-item divided command="closeLeft" :disabled="!canCloseLeft(currentTag)">
              {{ t('tagsView.closeLeft') }}
            </el-dropdown-item>
            <el-dropdown-item command="closeRight" :disabled="!canCloseRight(currentTag)">
              {{ t('tagsView.closeRight') }}
            </el-dropdown-item>
            <el-dropdown-item command="closeOthers" :disabled="!canCloseOthers(currentTag)">
              {{ t('tagsView.closeOthers') }}
            </el-dropdown-item>
            <el-dropdown-item command="closeAll">{{ t('tagsView.closeAll') }}</el-dropdown-item>
          </el-dropdown-menu>
        </template>
      </el-dropdown>
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, ref, watch } from 'vue';
import { useI18n } from 'vue-i18n';
import { useRouter } from 'vue-router';
import { storeToRefs } from 'pinia';
import { MoreFilled, Refresh } from '@element-plus/icons-vue';
import type { TabPaneName, TabsPaneContext } from 'element-plus';
import { useCommonStore } from '@/store/common';
import { useTagsStore, type TagItem } from '@/store/tags';
import { useUserStore } from '@/store/user';
import type { MenuItem } from '@/types/menu';
import {
  isAdminWorkspace,
  isWorkspaceHomePath,
  resolveWorkspaceHomeTitle,
} from '@/utils/workspaceView';

defineOptions({
  name: 'tags',
});

const MENU_FALLBACK_WIDTH = 152;
const MENU_FALLBACK_HEIGHT = 224;
const VIEWPORT_PADDING = 8;

const { t } = useI18n();
const router = useRouter();
const commonStore = useCommonStore();
const tagsStore = useTagsStore();
const userStore = useUserStore();
const { setting } = storeToRefs(commonStore);
const { homeTag: tagWel, currentTag, tagList } = storeToRefs(tagsStore);
const { isAdmin, permission } = storeToRefs(userStore);
const isAdminView = computed(() =>
  isAdminWorkspace({ isAdmin: isAdmin.value, permission: permission.value })
);

const rootRef = ref<HTMLElement>();
const contextMenuRef = ref<HTMLElement>();
const refresh = ref(false);
const active = ref('');
const contentmenuX = ref(0);
const contentmenuY = ref(0);
const contextmenuFlag = ref(false);
const contextTargetPath = ref('');
let refreshRevealTimer: ReturnType<typeof setTimeout> | undefined;
let refreshSpinTimer: ReturnType<typeof setTimeout> | undefined;

const tagLen = computed(() => tagList.value.length);

const findTag = (fullPath?: string | null) => {
  if (!fullPath) return { tag: undefined, key: -1 };
  const key = tagList.value.findIndex(item => item.fullPath === fullPath);
  return { tag: key >= 0 ? tagList.value[key] : undefined, key };
};

const contextTargetTag = computed(() => findTag(contextTargetPath.value).tag ?? currentTag.value ?? undefined);

const isClosableTag = (target?: TagItem | null) =>
  Boolean(target && tagLen.value > 1 && target.fullPath !== tagWel.value.path);

const canCloseTarget = computed(() => isClosableTag(contextTargetTag.value));

const canCloseLeft = (target?: TagItem | null) => {
  if (!target) return false;
  const idx = findTag(target.fullPath).key;
  if (idx <= 0) return false;
  return tagList.value
    .slice(0, idx)
    .some(item => item.fullPath !== tagWel.value.path);
};

const canCloseRight = (target?: TagItem | null) => {
  if (!target) return false;
  const idx = findTag(target.fullPath).key;
  if (idx === -1 || idx >= tagList.value.length - 1) return false;
  return tagList.value
    .slice(idx + 1)
    .some(item => item.fullPath !== tagWel.value.path);
};

const canCloseOthers = (target?: TagItem | null) => {
  if (!target) return false;
  return tagList.value.some(
    item => item.fullPath !== target.fullPath && item.fullPath !== tagWel.value.path
  );
};

watch(
  currentTag,
  val => {
    active.value = val?.fullPath || '';
  },
  { immediate: true }
);

const closeContextmenu = () => {
  contextmenuFlag.value = false;
};

const handleOutsideMousedown = (event: MouseEvent) => {
  if (contextMenuRef.value?.contains(event.target as Node)) return;
  closeContextmenu();
};

const handleContextKeydown = (event: KeyboardEvent) => {
  if (event.key === 'Escape') {
    event.stopPropagation();
    closeContextmenu();
  }
};

watch(contextmenuFlag, open => {
  window.removeEventListener('mousedown', handleOutsideMousedown);
  window.removeEventListener('keydown', handleContextKeydown);
  if (open) {
    window.addEventListener('mousedown', handleOutsideMousedown);
    window.addEventListener('keydown', handleContextKeydown);
  }
});

const generateTitle = (item: TagItem) => {
  if (isWorkspaceHomePath(item.path)) {
    return resolveWorkspaceHomeTitle(t, isAdminView.value);
  }
  const queryName = Array.isArray(item.query?.name) ? item.query.name[0] : item.query?.name;
  const menuItem: MenuItem = {
    name: item.name,
    path: item.path,
    meta: item.meta,
    query: typeof queryName === 'string' ? { name: queryName } : undefined,
  };
  return router.$dynamicRouter?.generateTitle(menuItem) || item.name || item.path;
};

const openSearch = () => {
  commonStore.setSearch(true);
};

const clearRefreshTimers = () => {
  if (refreshRevealTimer) {
    clearTimeout(refreshRevealTimer);
    refreshRevealTimer = undefined;
  }
  if (refreshSpinTimer) {
    clearTimeout(refreshSpinTimer);
    refreshSpinTimer = undefined;
  }
};

const handleRefresh = () => {
  clearRefreshTimers();
  refresh.value = true;
  commonStore.setRefresh(false);
  refreshRevealTimer = setTimeout(() => {
    commonStore.setRefresh(true);
  }, 100);
  refreshSpinTimer = setTimeout(() => {
    refresh.value = false;
  }, 500);
};

const refreshTargetTag = async () => {
  const target = contextTargetTag.value;
  closeContextmenu();
  if (target && target.fullPath !== active.value) {
    await router.push({ path: target.path, query: target.query });
  }
  handleRefresh();
};

const resolveTabFullPathFromElement = (tabEl: HTMLElement | null): string => {
  if (!tabEl) return '';
  const id = tabEl.getAttribute('id') || '';
  if (id.startsWith('tab-')) return id.slice(4);
  const ariaControls = tabEl.getAttribute('aria-controls') || '';
  if (ariaControls.startsWith('pane-')) return ariaControls.slice(5);
  return '';
};

const clampMenuPosition = (x: number, y: number, width: number, height: number) => ({
  x: Math.max(VIEWPORT_PADDING, Math.min(x, window.innerWidth - width - VIEWPORT_PADDING)),
  y: Math.max(VIEWPORT_PADDING, Math.min(y, window.innerHeight - height - VIEWPORT_PADDING)),
});

const handleContextmenu = (event: MouseEvent) => {
  const tabEl = (event.target as HTMLElement | null)?.closest<HTMLElement>('.el-tabs__item');
  if (!tabEl) return;
  const fullPath = resolveTabFullPathFromElement(tabEl);
  if (!fullPath || !findTag(fullPath).tag) return;

  event.preventDefault();
  event.stopPropagation();
  contextTargetPath.value = fullPath;

  const initial = clampMenuPosition(
    event.clientX,
    event.clientY,
    MENU_FALLBACK_WIDTH,
    MENU_FALLBACK_HEIGHT
  );
  contentmenuX.value = initial.x;
  contentmenuY.value = initial.y;
  contextmenuFlag.value = true;

  void nextTick(() => {
    const rect = contextMenuRef.value?.getBoundingClientRect();
    if (!rect) return;
    const clamped = clampMenuPosition(event.clientX, event.clientY, rect.width, rect.height);
    contentmenuX.value = clamped.x;
    contentmenuY.value = clamped.y;
  });
};

const closeTagByPath = (fullPath: string) => {
  const { tag, key } = findTag(fullPath);
  if (!tag || !isClosableTag(tag)) return;
  tagsStore.deleteTag(tag);
  if (tag.fullPath === currentTag.value?.fullPath) {
    const fallback = tagList.value[key - 1] || tagList.value[0] || tagWel.value;
    void router.push({ path: fallback.path, query: fallback.query });
  }
};

const closeContextTarget = () => {
  const target = contextTargetTag.value;
  closeContextmenu();
  if (target) closeTagByPath(target.fullPath);
};

const ensureActiveTagSurvives = (fallback?: TagItem | null) => {
  const current = currentTag.value;
  if (current && findTag(current.fullPath).tag) return;
  const target = fallback || tagList.value[0] || tagWel.value;
  if (target) {
    void router.push({ path: target.path, query: target.query });
  }
};

const closeLeftFor = (target?: TagItem | null) => {
  closeContextmenu();
  if (!target || !canCloseLeft(target)) return;
  tagsStore.deleteLeftTags(target.fullPath);
  ensureActiveTagSurvives(target);
};

const closeRightFor = (target?: TagItem | null) => {
  closeContextmenu();
  if (!target || !canCloseRight(target)) return;
  tagsStore.deleteRightTags(target.fullPath);
  ensureActiveTagSurvives(target);
};

const closeOthersFor = (target?: TagItem | null) => {
  closeContextmenu();
  if (!target || !canCloseOthers(target)) return;
  tagsStore.deleteOtherTags(target.fullPath);
  ensureActiveTagSurvives(target);
};

const closeAllTags = () => {
  closeContextmenu();
  tagsStore.clearTags();
  void router.push({ path: tagWel.value.path, query: tagWel.value.query });
};

const menuTag = (value: TabPaneName | undefined, action: 'remove' | 'add') => {
  if (action === 'remove' && value !== undefined) {
    closeTagByPath(String(value));
  }
};

const openTag = (pane: TabsPaneContext) => {
  const value = pane.props.name;
  const { tag } = findTag(value == null ? '' : String(value));
  if (!tag) return;
  void router.push({ path: tag.path, query: tag.query });
};

const handleTabMouseDown = (event: MouseEvent) => {
  if (event.button !== 1) return;
  const tabEl = (event.target as HTMLElement | null)?.closest<HTMLElement>('.el-tabs__item');
  if (tabEl) event.preventDefault();
};

const handleTabAuxClick = (event: MouseEvent) => {
  if (event.button !== 1) return;
  const tabEl = (event.target as HTMLElement | null)?.closest<HTMLElement>('.el-tabs__item');
  const fullPath = resolveTabFullPathFromElement(tabEl);
  if (!fullPath) return;
  event.preventDefault();
  closeTagByPath(fullPath);
};

type DropdownCommand =
  | 'refresh'
  | 'search'
  | 'closeLeft'
  | 'closeRight'
  | 'closeOthers'
  | 'closeAll';

const handleDropdownCommand = (command: DropdownCommand) => {
  if (command === 'refresh') handleRefresh();
  else if (command === 'search') openSearch();
  else if (command === 'closeLeft') closeLeftFor(currentTag.value);
  else if (command === 'closeRight') closeRightFor(currentTag.value);
  else if (command === 'closeOthers') closeOthersFor(currentTag.value);
  else if (command === 'closeAll') closeAllTags();
};

onBeforeUnmount(() => {
  window.removeEventListener('mousedown', handleOutsideMousedown);
  window.removeEventListener('keydown', handleContextKeydown);
  clearRefreshTimers();
  commonStore.setRefresh(true);
});
</script>


