<template>
  <teleport to="body">
    <div
      v-if="isSearch"
      class="command-palette-backdrop"
      role="dialog"
      aria-modal="true"
      :aria-label="t('layout.searchTitle')"
      @click.self="close"
      @keydown="handlePaletteKeydown"
    >
      <div ref="paletteRef" class="command-palette">
        <div class="command-palette__header">
          <el-icon class="command-palette__search-icon"><Search /></el-icon>
          <input
            ref="inputRef"
            v-model="keyword"
            type="text"
            class="command-palette__input"
            :placeholder="t('layout.searchPlaceholder')"
            @compositionstart="isComposing = true"
            @compositionend="isComposing = false"
            @keydown.down="handleArrowKey($event, 1)"
            @keydown.up="handleArrowKey($event, -1)"
            @keydown.enter="handleEnterKey"
            @keydown.esc="handleEscapeKey"
          />
          <kbd class="command-palette__kbd">ESC</kbd>
        </div>

        <el-scrollbar max-height="380px" class="command-palette__body">
          <template v-if="flatResults.length">
            <div v-if="recentItems.length" class="command-palette__group">
              <div class="command-palette__group-title">{{ t('layout.commandRecentGroup') }}</div>
              <button
                v-for="item in recentItems"
                :key="item.id"
                :ref="el => setItemRef(item.flatIndex, el)"
                type="button"
                class="command-palette__item"
                :class="{ 'is-active': item.flatIndex === activeIndex }"
                @mouseenter="activeIndex = item.flatIndex"
                @click="runItem(item)"
              >
                <span class="command-palette__item-left">
                  <el-icon v-if="item.elIcon" class="command-palette__item-icon">
                    <component :is="item.elIcon" />
                  </el-icon>
                  <i v-else-if="item.iconClass" :class="[item.iconClass, 'command-palette__item-icon']" />
                  <el-icon v-else class="command-palette__item-icon"><Clock /></el-icon>
                  <span class="command-palette__item-text">
                    <span class="command-palette__item-title">{{ item.title }}</span>
                    <span v-if="item.parentPath" class="command-palette__item-crumb">
                      {{ item.parentPath }}
                    </span>
                  </span>
                </span>
                <span class="command-palette__item-meta saber-mono">{{ item.subtitle }}</span>
              </button>
            </div>

            <div v-if="menuItems.length" class="command-palette__group">
              <div class="command-palette__group-title">{{ t('layout.commandPagesGroup') }}</div>
              <button
                v-for="item in menuItems"
                :key="item.id"
                :ref="el => setItemRef(item.flatIndex, el)"
                type="button"
                class="command-palette__item"
                :class="{ 'is-active': item.flatIndex === activeIndex }"
                @mouseenter="activeIndex = item.flatIndex"
                @click="runItem(item)"
              >
                <span class="command-palette__item-left">
                  <el-icon v-if="item.elIcon" class="command-palette__item-icon">
                    <component :is="item.elIcon" />
                  </el-icon>
                  <i v-else-if="item.iconClass" :class="[item.iconClass, 'command-palette__item-icon']" />
                  <el-icon v-else class="command-palette__item-icon"><Document /></el-icon>
                  <span class="command-palette__item-text">
                    <span class="command-palette__item-title">{{ item.title }}</span>
                    <span v-if="item.parentPath" class="command-palette__item-crumb">
                      {{ item.parentPath }}
                    </span>
                  </span>
                </span>
                <span class="command-palette__item-meta saber-mono">{{ item.subtitle }}</span>
              </button>
            </div>

            <div v-if="actionItems.length" class="command-palette__group">
              <div class="command-palette__group-title">{{ t('layout.commandActionsGroup') }}</div>
              <button
                v-for="item in actionItems"
                :key="item.id"
                :ref="el => setItemRef(item.flatIndex, el)"
                type="button"
                class="command-palette__item"
                :class="{ 'is-active': item.flatIndex === activeIndex }"
                @mouseenter="activeIndex = item.flatIndex"
                @click="runItem(item)"
              >
                <span class="command-palette__item-left">
                  <el-icon v-if="item.elIcon" class="command-palette__item-icon">
                    <component :is="item.elIcon" />
                  </el-icon>
                  <span class="command-palette__item-title">{{ item.title }}</span>
                </span>
                <span class="command-palette__item-meta">{{ item.subtitle }}</span>
              </button>
            </div>
          </template>

          <div v-else class="command-palette__empty">
            {{ t('layout.searchEmpty') }}
          </div>
        </el-scrollbar>

        <footer class="command-palette__footer">
          <span class="command-palette__hint">
            <kbd class="command-palette__kbd">↑</kbd>
            <kbd class="command-palette__kbd">↓</kbd>
            <span>{{ t('layout.commandHintNavigate') }}</span>
          </span>
          <span class="command-palette__hint">
            <kbd class="command-palette__kbd">Enter</kbd>
            <span>{{ t('layout.commandHintSelect') }}</span>
          </span>
          <span class="command-palette__hint">
            <kbd class="command-palette__kbd">Esc</kbd>
            <span>{{ t('layout.commandHintClose') }}</span>
          </span>
        </footer>
      </div>
    </div>
  </teleport>
</template>

<script setup lang="ts">
import { computed, nextTick, ref, watch, type Component, type ComponentPublicInstance } from 'vue';
import { useI18n } from 'vue-i18n';
import { useRoute, useRouter } from 'vue-router';
import { storeToRefs } from 'pinia';
import {
  Clock,
  DataBoard,
  Document,
  House,
  Monitor,
  Moon,
  Search,
  Sunny,
  User,
} from '@element-plus/icons-vue';
import { isElementMenuIcon } from '@/router/menu';
import { resolveElementMenuIcon } from '@/router/menuIcons';
import { useCommonStore } from '@/store/common';
import { useUserStore } from '@/store/user';
import type { MenuItem } from '@/types/menu';
import { getStore, setStore } from '@/utils/store';
import { applyTheme } from '@/utils/theme';
import { validateNull } from '@/utils/validate';
import {
  isAdminWorkspace,
  isWorkspaceHomePath,
  resolveWorkspaceHomeMeta,
  resolveWorkspaceHomeTitle,
  WORKSPACE_HOME_PATH,
} from '@/utils/workspaceView';

interface CommandEntry {
  id: string;
  group: 'recent' | 'pages' | 'actions';
  title: string;
  rawName: string;
  parentPath?: string;
  subtitle: string;
  elIcon?: Component;
  iconClass?: string;
  run: () => void;
}

interface IndexedCommandEntry extends CommandEntry {
  flatIndex: number;
}

const RECENT_STORAGE_KEY = 'commandRecentPaths';
const MAX_RECENT_PATHS = 5;
const IGNORED_RECENT_PREFIXES = ['/login', '/lock', '/403', '/404', '/500', '/oidc/'];

const { t } = useI18n();
const route = useRoute();
const router = useRouter();
const commonStore = useCommonStore();
const userStore = useUserStore();
const { isSearch, setting } = storeToRefs(commonStore);
const { menu, isAdmin, permission } = storeToRefs(userStore);

const isAdminView = computed(() =>
  isAdminWorkspace({ isAdmin: isAdmin.value, permission: permission.value })
);
const homeMeta = computed(() => resolveWorkspaceHomeMeta(isAdminView.value));
const homeTitle = computed(() => resolveWorkspaceHomeTitle(t, isAdminView.value));
const homeIcon = computed(() => (homeMeta.value.icon === 'DataBoard' ? DataBoard : House));

const paletteRef = ref<HTMLElement>();
const inputRef = ref<HTMLInputElement>();
const keyword = ref('');
const activeIndex = ref(0);
const isComposing = ref(false);
const itemRefs = new Map<number, HTMLButtonElement>();
let previousFocusedElement: HTMLElement | null = null;

const readStoredRecentPaths = (): string[] => {
  const stored = getStore({ name: RECENT_STORAGE_KEY });
  if (!Array.isArray(stored)) return [];
  return stored.filter((item): item is string => typeof item === 'string' && item.startsWith('/'));
};

const recentPaths = ref<string[]>(readStoredRecentPaths());

const recordRecentPath = (path: string) => {
  if (!path || !path.startsWith('/')) return;
  if (IGNORED_RECENT_PREFIXES.some(prefix => path.startsWith(prefix))) return;
  const next = [path, ...recentPaths.value.filter(item => item !== path)].slice(0, MAX_RECENT_PATHS);
  recentPaths.value = next;
  setStore({ name: RECENT_STORAGE_KEY, content: next });
};

watch(
  () => route.path,
  path => {
    recordRecentPath(path);
  },
  { immediate: true }
);

const setItemRef = (index: number, el: Element | ComponentPublicInstance | null) => {
  if (el instanceof HTMLButtonElement) {
    itemRefs.set(index, el);
  } else {
    itemRefs.delete(index);
  }
};

const close = () => {
  commonStore.setSearch(false);
};

const flattenedMenu = computed<CommandEntry[]>(() => {
  const entries: CommandEntry[] = [];
  const walk = (nodes: MenuItem[], ancestors: string[]) => {
    for (const node of nodes) {
      const title = router.$dynamicRouter?.generateTitle(node) || node.name || node.path || '';
      if (validateNull(node.children)) {
        if (!node.path || isWorkspaceHomePath(node.path)) continue;
        const iconName = node.source || '';
        entries.push({
          id: `page:${node.id ?? node.path}`,
          group: 'pages',
          title,
          rawName: node.name || '',
          parentPath: ancestors.length ? ancestors.join(' / ') : undefined,
          subtitle: node.path,
          elIcon: resolveElementMenuIcon(iconName),
          iconClass: !isElementMenuIcon(iconName) && iconName ? iconName : undefined,
          run: () => {
            void router.push({ path: node.path!, query: node.query });
          },
        });
      } else if (node.children?.length) {
        walk(node.children, title ? [...ancestors, title] : ancestors);
      }
    }
  };
  walk(menu.value, []);
  return entries;
});

const staticPages = computed<CommandEntry[]>(() => [
  {
    id: 'static:/wel/index',
    group: 'pages',
    title: homeTitle.value,
    rawName: homeMeta.value.searchKeywords,
    subtitle: WORKSPACE_HOME_PATH,
    elIcon: homeIcon.value,
    run: () => void router.push(WORKSPACE_HOME_PATH),
  },
  {
    id: 'static:/info/index',
    group: 'pages',
    title: t('navbar.userinfo'),
    rawName: 'profile user center',
    subtitle: '/info/index',
    elIcon: User,
    run: () => void router.push('/info/index'),
  },
]);

const recentEntries = computed<CommandEntry[]>(() => {
  const byPath = new Map<string, CommandEntry>();
  for (const item of [...flattenedMenu.value, ...staticPages.value]) {
    if (!byPath.has(item.subtitle)) byPath.set(item.subtitle, item);
  }
  const results: CommandEntry[] = [];
  for (const path of recentPaths.value) {
    if (path === route.path) continue;
    const matched = byPath.get(path);
    if (!matched) continue;
    results.push({
      ...matched,
      id: `recent:${matched.subtitle}`,
      group: 'recent',
    });
  }
  return results;
});

const quickActions = computed<CommandEntry[]>(() => [
  {
    id: 'action:home',
    group: 'actions',
    title: homeTitle.value,
    rawName: homeMeta.value.searchKeywords,
    subtitle: t('layout.commandActionNavigate'),
    elIcon: homeIcon.value,
    run: () => void router.push(WORKSPACE_HOME_PATH),
  },
  {
    id: 'action:profile',
    group: 'actions',
    title: t('navbar.userinfo'),
    rawName: 'profile user center',
    subtitle: t('layout.commandActionNavigate'),
    elIcon: User,
    run: () => void router.push('/info/index'),
  },
  {
    id: 'action:theme-light',
    group: 'actions',
    title: t('layout.commandThemeLight'),
    rawName: 'light theme',
    subtitle: t('layout.commandActionTheme'),
    elIcon: Sunny,
    run: () => {
      commonStore.setSetting({ theme: 'light' });
      applyTheme(setting.value, { transition: true });
    },
  },
  {
    id: 'action:theme-dark',
    group: 'actions',
    title: t('layout.commandThemeDark'),
    rawName: 'dark theme',
    subtitle: t('layout.commandActionTheme'),
    elIcon: Moon,
    run: () => {
      commonStore.setSetting({ theme: 'dark' });
      applyTheme(setting.value, { transition: true });
    },
  },
  {
    id: 'action:theme-system',
    group: 'actions',
    title: t('layout.commandThemeSystem'),
    rawName: 'system theme auto',
    subtitle: t('layout.commandActionTheme'),
    elIcon: Monitor,
    run: () => {
      commonStore.setSetting({ theme: 'system' });
      applyTheme(setting.value, { transition: true });
    },
  },
]);

const matchesKeyword = (entry: CommandEntry, q: string) => {
  if (!q) return true;
  return (
    entry.title.toLowerCase().includes(q) ||
    entry.rawName.toLowerCase().includes(q) ||
    (entry.parentPath?.toLowerCase().includes(q) ?? false) ||
    entry.subtitle.toLowerCase().includes(q)
  );
};

const flatResults = computed<IndexedCommandEntry[]>(() => {
  const q = keyword.value.trim().toLowerCase();
  const matchedRecent = q ? [] : recentEntries.value;
  const matchedPages = flattenedMenu.value.filter(item => matchesKeyword(item, q));
  const matchedActions = quickActions.value.filter(item => matchesKeyword(item, q));
  return [...matchedRecent, ...matchedPages, ...matchedActions].map((item, idx) => ({
    ...item,
    flatIndex: idx,
  }));
});

const recentItems = computed(() => flatResults.value.filter(item => item.group === 'recent'));
const menuItems = computed(() => flatResults.value.filter(item => item.group === 'pages'));
const actionItems = computed(() => flatResults.value.filter(item => item.group === 'actions'));

watch(
  isSearch,
  open => {
    if (open) {
      previousFocusedElement =
        document.activeElement instanceof HTMLElement ? document.activeElement : null;
      keyword.value = '';
      activeIndex.value = 0;
      isComposing.value = false;
      void nextTick(() => inputRef.value?.focus());
      return;
    }
    itemRefs.clear();
    const target = previousFocusedElement;
    previousFocusedElement = null;
    if (target && target.isConnected) {
      void nextTick(() => target.focus());
    }
  },
  { immediate: true }
);

watch(flatResults, items => {
  if (activeIndex.value >= items.length) activeIndex.value = 0;
});

const isCompositionEvent = (event: KeyboardEvent) =>
  event.isComposing || isComposing.value || event.keyCode === 229;

const moveSelection = (delta: number) => {
  const len = flatResults.value.length;
  if (!len) return;
  activeIndex.value = (activeIndex.value + delta + len) % len;
  void nextTick(() => {
    itemRefs.get(activeIndex.value)?.scrollIntoView({ block: 'nearest' });
  });
};

const handleArrowKey = (event: KeyboardEvent, delta: number) => {
  if (isCompositionEvent(event)) return;
  event.preventDefault();
  moveSelection(delta);
};

const runItem = (item: CommandEntry) => {
  close();
  item.run();
};

const executeSelected = () => {
  const target = flatResults.value[activeIndex.value] ?? flatResults.value[0];
  if (target) runItem(target);
};

const handleEnterKey = (event: KeyboardEvent) => {
  if (isCompositionEvent(event)) return;
  event.preventDefault();
  executeSelected();
};

const handleEscapeKey = (event: KeyboardEvent) => {
  if (isCompositionEvent(event)) return;
  event.preventDefault();
  event.stopPropagation();
  close();
};

const handlePaletteKeydown = (event: KeyboardEvent) => {
  if (isCompositionEvent(event)) return;
  if (event.key === 'Escape') {
    event.preventDefault();
    event.stopPropagation();
    close();
    return;
  }
  if (event.key !== 'Tab' || !paletteRef.value) return;
  const focusables = Array.from(
    paletteRef.value.querySelectorAll<HTMLElement>(
      'input:not([disabled]), button:not([disabled]), [tabindex]:not([tabindex="-1"])'
    )
  ).filter(el => el.offsetParent !== null);
  if (!focusables.length) return;
  const first = focusables[0];
  const last = focusables[focusables.length - 1];
  const current = document.activeElement;
  if (event.shiftKey) {
    if (current === first || !paletteRef.value.contains(current)) {
      event.preventDefault();
      last.focus();
    }
  } else if (current === last || !paletteRef.value.contains(current)) {
    event.preventDefault();
    first.focus();
  }
};
</script>

<style scoped lang="scss">
.command-palette-backdrop {
  position: fixed;
  inset: 0;
  z-index: 2500;
  display: flex;
  align-items: flex-start;
  justify-content: center;
  padding: var(--saber-space-9) var(--saber-space-4) var(--saber-space-5);
  background: var(--saber-mobile-backdrop);
  backdrop-filter: blur(4px);
}

.command-palette {
  display: flex;
  flex-direction: column;
  width: min(100%, 580px);
  overflow: hidden;
  border: 1px solid var(--saber-overlay-border);
  border-radius: var(--saber-radius-overlay);
  background: var(--saber-surface-overlay);
  box-shadow: var(--saber-shadow-overlay);
}

.command-palette__header {
  display: flex;
  align-items: center;
  gap: var(--saber-space-3);
  padding: var(--saber-space-3) var(--saber-space-4);
  border-bottom: 1px solid var(--saber-border);
}

.command-palette__search-icon {
  flex: none;
  color: var(--saber-text-tertiary);
  font-size: var(--saber-font-size-lg);
}

.command-palette__input {
  flex: 1 1 auto;
  min-width: 0;
  height: var(--saber-control-height);
  border: 0;
  color: var(--saber-text-primary);
  font-family: var(--saber-font-sans);
  font-size: var(--saber-font-size-md);
  background: transparent;

  &::placeholder {
    color: var(--saber-text-tertiary);
  }
}

.command-palette__kbd {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  padding: 0 var(--saber-space-1);
  border: 1px solid var(--saber-border-strong);
  border-radius: var(--saber-radius-xs);
  color: var(--saber-text-tertiary);
  font-family: var(--saber-font-mono);
  font-size: var(--saber-font-size-xs);
  line-height: 1.5;
  background: var(--saber-surface-muted);
}

.command-palette__body {
  padding: var(--saber-space-2);
}

.command-palette__group + .command-palette__group {
  margin-top: var(--saber-space-2);
  padding-top: var(--saber-space-2);
  border-top: 1px solid var(--saber-border);
}

.command-palette__group-title {
  padding: var(--saber-space-1) var(--saber-space-3);
  color: var(--saber-text-tertiary);
  font-size: var(--saber-font-size-xs);
  font-weight: 600;
}

.command-palette__item {
  display: flex;
  width: 100%;
  align-items: center;
  justify-content: space-between;
  gap: var(--saber-space-3);
  padding: var(--saber-space-2) var(--saber-space-3);
  border: 0;
  border-radius: var(--saber-radius-surface);
  color: var(--saber-text-primary);
  font-size: var(--saber-font-size-base);
  text-align: left;
  background: transparent;
  cursor: pointer;
  transition: background-color var(--saber-motion-fast), color var(--saber-motion-fast);

  &.is-active,
  &:hover {
    background: var(--saber-accent-soft);
    color: var(--saber-accent-text);
  }
}

.command-palette__item-left {
  display: flex;
  min-width: 0;
  align-items: center;
  gap: var(--saber-space-2);
}

.command-palette__item-text {
  display: flex;
  min-width: 0;
  flex-direction: column;
  gap: var(--saber-space-1);
}

.command-palette__item-icon {
  flex: none;
  font-size: var(--saber-font-size-md);
}

.command-palette__item-title {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  font-weight: 500;
}

.command-palette__item-crumb {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  color: var(--saber-text-tertiary);
  font-size: var(--saber-font-size-xs);
}

.command-palette__item-meta {
  flex: 0 1 auto;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  color: var(--saber-text-tertiary);
  font-size: var(--saber-font-size-xs);
}

.command-palette__empty {
  padding: var(--saber-space-7) var(--saber-space-4);
  text-align: center;
  color: var(--saber-text-tertiary);
  font-size: var(--saber-font-size-sm);
}

.command-palette__footer {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--saber-space-4);
  padding: var(--saber-space-2) var(--saber-space-4);
  border-top: 1px solid var(--saber-border);
  background: var(--saber-surface-muted);
  color: var(--saber-text-tertiary);
  font-size: var(--saber-font-size-xs);
}

.command-palette__hint {
  display: inline-flex;
  align-items: center;
  gap: var(--saber-space-1);
}
</style>
