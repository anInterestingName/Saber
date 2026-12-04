<template>
  <teleport to="body">
    <div
      v-if="isSearch"
      class="command-palette-backdrop"
      role="dialog"
      aria-modal="true"
      :aria-label="t('layout.searchTitle')"
      @click.self="close"
    >
      <div class="command-palette">
        <div class="command-palette__header">
          <el-icon class="command-palette__search-icon"><Search /></el-icon>
          <input
            ref="inputRef"
            v-model="keyword"
            type="text"
            class="command-palette__input"
            :placeholder="t('layout.searchPlaceholder')"
            @keydown.down.prevent="moveSelection(1)"
            @keydown.up.prevent="moveSelection(-1)"
            @keydown.enter.prevent="executeSelected"
            @keydown.esc.prevent="close"
          />
          <kbd class="command-palette__kbd">ESC</kbd>
        </div>

        <el-scrollbar max-height="380px" class="command-palette__body">
          <template v-if="flatResults.length">
            <div v-if="menuItems.length" class="command-palette__group">
              <div class="command-palette__group-title">{{ t('layout.commandPagesGroup') }}</div>
              <button
                v-for="item in menuItems"
                :key="item.id"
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
                  <span class="command-palette__item-title">{{ item.title }}</span>
                </span>
                <span class="command-palette__item-meta saber-mono">{{ item.subtitle }}</span>
              </button>
            </div>

            <div v-if="actionItems.length" class="command-palette__group">
              <div class="command-palette__group-title">{{ t('layout.commandActionsGroup') }}</div>
              <button
                v-for="item in actionItems"
                :key="item.id"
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
import { computed, nextTick, ref, watch, type Component } from 'vue';
import { useI18n } from 'vue-i18n';
import { useRouter } from 'vue-router';
import { storeToRefs } from 'pinia';
import { Document, House, Monitor, Moon, Search, Sunny, User } from '@element-plus/icons-vue';
import { isElementMenuIcon } from '@/router/menu';
import { useCommonStore } from '@/store/common';
import { useUserStore } from '@/store/user';
import type { MenuItem } from '@/types/menu';
import { applyTheme } from '@/utils/theme';
import { validateNull } from '@/utils/validate';

interface CommandEntry {
  id: string;
  group: 'pages' | 'actions';
  title: string;
  rawName: string;
  subtitle: string;
  elIcon?: string | Component;
  iconClass?: string;
  run: () => void;
}

interface IndexedCommandEntry extends CommandEntry {
  flatIndex: number;
}

const { t } = useI18n();
const router = useRouter();
const commonStore = useCommonStore();
const userStore = useUserStore();
const { isSearch, setting } = storeToRefs(commonStore);
const { menu } = storeToRefs(userStore);

const inputRef = ref<HTMLInputElement>();
const keyword = ref('');
const activeIndex = ref(0);

const close = () => {
  commonStore.setSearch(false);
};

const flattenedMenu = computed<CommandEntry[]>(() => {
  const entries: CommandEntry[] = [];
  const walk = (nodes: MenuItem[]) => {
    for (const node of nodes) {
      if (validateNull(node.children)) {
        if (!node.path) continue;
        const title = router.$dynamicRouter.generateTitle(node) || node.name || node.path;
        const iconName = node.source || '';
        entries.push({
          id: `page:${node.id ?? node.path}`,
          group: 'pages',
          title,
          rawName: node.name || '',
          subtitle: node.path,
          elIcon: isElementMenuIcon(iconName) ? iconName : undefined,
          iconClass: !isElementMenuIcon(iconName) && iconName ? iconName : undefined,
          run: () => {
            void router.push({ path: node.path!, query: node.query });
          },
        });
      } else if (node.children?.length) {
        walk(node.children);
      }
    }
  };
  walk(menu.value);
  return entries;
});

const quickActions = computed<CommandEntry[]>(() => [
  {
    id: 'action:home',
    group: 'actions',
    title: t('navbar.dashboard'),
    rawName: 'home dashboard',
    subtitle: t('layout.commandActionNavigate'),
    elIcon: House,
    run: () => void router.push('/'),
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
      applyTheme(setting.value);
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
      applyTheme(setting.value);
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
      applyTheme(setting.value);
    },
  },
]);

const matchesKeyword = (entry: CommandEntry, q: string) => {
  if (!q) return true;
  return (
    entry.title.toLowerCase().includes(q) ||
    entry.rawName.toLowerCase().includes(q) ||
    entry.subtitle.toLowerCase().includes(q)
  );
};

const flatResults = computed<IndexedCommandEntry[]>(() => {
  const q = keyword.value.trim().toLowerCase();
  const matchedPages = flattenedMenu.value.filter(item => matchesKeyword(item, q));
  const matchedActions = quickActions.value.filter(item => matchesKeyword(item, q));
  return [...matchedPages, ...matchedActions].map((item, idx) => ({
    ...item,
    flatIndex: idx,
  }));
});

const menuItems = computed(() => flatResults.value.filter(item => item.group === 'pages'));
const actionItems = computed(() => flatResults.value.filter(item => item.group === 'actions'));

watch(
  isSearch,
  open => {
    if (!open) return;
    keyword.value = '';
    activeIndex.value = 0;
    void nextTick(() => inputRef.value?.focus());
  },
  { immediate: true }
);

watch(flatResults, items => {
  if (activeIndex.value >= items.length) activeIndex.value = 0;
});

const moveSelection = (delta: number) => {
  const len = flatResults.value.length;
  if (!len) return;
  activeIndex.value = (activeIndex.value + delta + len) % len;
};

const runItem = (item: CommandEntry) => {
  close();
  item.run();
};

const executeSelected = () => {
  const target = flatResults.value[activeIndex.value] ?? flatResults.value[0];
  if (target) runItem(target);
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
    color: var(--el-color-primary);
  }
}

.command-palette__item-left {
  display: flex;
  min-width: 0;
  align-items: center;
  gap: var(--saber-space-2);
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
