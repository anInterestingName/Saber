<template>
  <button
    type="button"
    class="top-inbox-trigger"
    :aria-label="t('desk.inbox.bellTooltip')"
    @click="openDrawer()"
  >
    <el-badge
      class="top-inbox-trigger__badge"
      :value="unreadCount"
      :hidden="unreadCount <= 0"
      :max="99"
    >
      <el-icon><Bell /></el-icon>
    </el-badge>
  </button>

  <detail-drawer
    v-model="drawerVisible"
    :title="t('desk.inbox.title')"
    size="sm"
    padding="compact"
    @close="handleDrawerClose"
  >
    <template v-if="openCount > 0 || unreadCount > 0" #status>
      <el-tag v-if="openCount > 0" size="small" type="warning" effect="light" round>
        {{ t('desk.inbox.openCountBadge', { count: openCount }) }}
      </el-tag>
      <el-tag v-else size="small" type="primary" effect="light" round>
        {{ t('desk.inbox.unreadBadge', { count: unreadCount }) }}
      </el-tag>
    </template>

    <div class="inbox-drawer">
      <el-tabs v-model="activeTab" class="inbox-drawer__tabs" @tab-change="handleTabChange">
        <el-tab-pane name="open">
          <template #label>
            <span class="inbox-drawer__tab-label">
              <span>{{ t('desk.inbox.openTab') }}</span>
              <el-tag v-if="openCount > 0" size="small" type="warning" effect="light" round>
                {{ openCount }}
              </el-tag>
            </span>
          </template>
        </el-tab-pane>
        <el-tab-pane name="all">
          <template #label>
            <span class="inbox-drawer__tab-label">
              <span>{{ t('desk.inbox.allTab') }}</span>
              <el-tag v-if="unreadCount > 0" size="small" type="primary" effect="light" round>
                {{ unreadCount }}
              </el-tag>
            </span>
          </template>
        </el-tab-pane>
        <el-tab-pane :label="t('desk.inbox.preferencesTab')" name="preferences" />
      </el-tabs>

      <div class="inbox-drawer__toolbar">
        <span class="inbox-drawer__summary">
          <template v-if="activeTab === 'open'">
            {{ t('desk.inbox.openCountBadge', { count: openCount }) }}
          </template>
          <template v-else-if="activeTab === 'all'">
            {{ t('desk.inbox.unreadBadge', { count: unreadCount }) }}
          </template>
          <template v-else>
            {{ t('desk.inbox.preferencesTab') }}
          </template>
        </span>
        <div class="inbox-drawer__toolbar-actions">
          <el-button
            v-if="activeTab !== 'preferences' && unreadCount > 0"
            size="small"
            plain
            :loading="markingAll"
            :disabled="loading"
            @click="handleMarkAllRead"
          >
            {{ t('desk.inbox.markAllRead') }}
          </el-button>
          <el-button
            size="small"
            :icon="Refresh"
            :loading="activeTab === 'preferences' ? preferencesLoading : loading"
            @click="loadCurrentTab(activeTab === 'preferences' ? 1 : current)"
          >
            {{ t('common.refresh') }}
          </el-button>
        </div>
      </div>

      <template v-if="activeTab === 'preferences'">
        <el-result
          v-if="prefFailed"
          icon="error"
          :title="t('desk.inbox.loadFailed')"
        >
          <template #extra>
            <el-button type="primary" :loading="preferencesLoading" @click="loadPreferences">
              {{ t('common.reload') }}
            </el-button>
          </template>
        </el-result>

        <el-skeleton v-else-if="preferencesLoading && !preferences.length" :rows="4" animated />

        <el-empty
          v-else-if="!preferences.length"
          :description="t('desk.inbox.emptyPreferences')"
          :image-size="72"
        />

        <div v-else class="inbox-pref-list">
          <section v-for="pref in preferences" :key="pref.event_type" class="inbox-pref-card">
            <header class="inbox-pref-card__header">
              <strong class="inbox-pref-card__title">{{ eventTypeLabel(pref.event_type) }}</strong>
            </header>

            <div class="inbox-pref-row">
              <span class="inbox-pref-row__label">{{ t('desk.inbox.prefInboxEnabled') }}</span>
              <el-switch
                :model-value="pref.inbox_enabled"
                :loading="savingPrefType === pref.event_type"
                :disabled="Boolean(savingPrefType)"
                @change="val => handleToggleInboxPref(pref, Boolean(val))"
              />
            </div>

            <div class="inbox-pref-row inbox-pref-row--reserved">
              <span class="inbox-pref-row__label">{{ t('desk.inbox.prefEmailEnabled') }}</span>
              <el-switch :model-value="pref.email_enabled" disabled />
            </div>
            <p class="inbox-pref-card__hint">{{ t('desk.inbox.prefEmailReservedHint') }}</p>
          </section>
        </div>
      </template>

      <template v-else>
        <el-result
          v-if="listFailed"
          icon="error"
          :title="t('desk.inbox.loadFailed')"
        >
          <template #extra>
            <el-button type="primary" :loading="loading" @click="loadInboxPage(current)">
              {{ t('common.reload') }}
            </el-button>
          </template>
        </el-result>

        <el-skeleton v-else-if="loading && !items.length" :rows="4" animated />

        <el-empty
          v-else-if="!items.length"
          :description="activeTab === 'open' ? t('desk.inbox.emptyOpen') : t('desk.inbox.emptyAll')"
          :image-size="72"
        />

        <div v-else v-loading="loading" class="inbox-list">
          <article
            v-for="item in items"
            :key="item.id"
            class="inbox-item"
            :class="{
              'inbox-item--unread': !item.is_read,
              'inbox-item--clickable': Boolean(resolveTarget(item)),
            }"
            @click="handleCardClick(item)"
          >
            <header class="inbox-item__header">
              <div class="inbox-item__title-wrap">
                <span v-if="!item.is_read" class="inbox-item__dot" aria-hidden="true" />
                <strong class="inbox-item__title">{{ item.title }}</strong>
              </div>
              <el-tag size="small" :type="statusTagType(item.action_status)" effect="light">
                {{ actionStatusLabel(item.action_status) }}
              </el-tag>
            </header>

            <div class="inbox-item__meta">
              <span class="inbox-item__event">{{ eventTypeLabel(item.event_type) }}</span>
              <span class="inbox-item__time saber-mono">{{ formatTime(item.create_time) }}</span>
            </div>

            <p v-if="item.summary" class="inbox-item__summary">{{ item.summary }}</p>

            <div
              v-if="item.action_status === 'HANDLED' || item.handle_result || item.handled_by_name"
              class="inbox-item__resolved"
            >
              <span>{{ formatResolvedSummary(item.handled_by_name, item.handle_result) }}</span>
              <span v-if="item.handled_at" class="saber-mono">
                {{ formatTime(item.handled_at) }}
              </span>
            </div>

            <footer
              v-if="!item.is_read || resolveTarget(item)"
              class="inbox-item__actions"
            >
              <el-button
                v-if="!item.is_read"
                size="small"
                text
                :loading="markingId === item.id"
                @click.stop="handleMarkRead(item)"
              >
                {{ t('desk.inbox.markRead') }}
              </el-button>
              <el-button
                v-if="resolveTarget(item)"
                size="small"
                type="primary"
                link
                @click.stop="handleOpenItem(item)"
              >
                {{ t('desk.inbox.viewNow') }}
              </el-button>
            </footer>
          </article>
        </div>

        <div v-if="total > pageSize" class="inbox-drawer__pagination">
          <el-pagination
            background
            small
            layout="total, prev, pager, next"
            :current-page="current"
            :page-size="pageSize"
            :total="total"
            :disabled="loading"
            @current-change="handlePageChange"
          />
        </div>
      </template>
    </div>
  </detail-drawer>
</template>

<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref } from 'vue';
import { storeToRefs } from 'pinia';
import { useI18n } from 'vue-i18n';
import { useRouter, type RouteLocationRaw } from 'vue-router';
import dayjs from 'dayjs';
import { Bell, Refresh } from '@element-plus/icons-vue';
import { ElMessage, type TabPaneName, type TagProps } from 'element-plus';
import type {
  InboxActionStatus,
  InboxItem,
  NotificationPreference,
} from '@/api/desk/inbox';
import DetailDrawer from '@/components/detail-drawer/main.vue';
import { useInboxStore } from '@/store/inbox';

type InboxDrawerTab = 'open' | 'all' | 'preferences';

const props = withDefaults(
  defineProps<{
    primary?: boolean;
  }>(),
  {
    primary: false,
  }
);

const { t, te } = useI18n();
const router = useRouter();
const inboxStore = useInboxStore();
const {
  items,
  total,
  current,
  pageSize,
  unreadCount,
  openCount,
  preferences,
  loading,
  preferencesLoading,
} = storeToRefs(inboxStore);

const drawerVisible = ref(false);
const activeTab = ref<InboxDrawerTab>('open');
const listFailed = ref(false);
const prefFailed = ref(false);
const markingId = ref('');
const markingAll = ref(false);
const savingPrefType = ref('');

const formatTime = (value?: string) => {
  if (!value) return '—';
  const parsed = dayjs(value);
  return parsed.isValid() ? parsed.format('YYYY-MM-DD HH:mm:ss') : value;
};

const eventTypeLabel = (eventType: string) => {
  const key = `desk.inbox.eventType.${eventType}`;
  return te(key) ? t(key) : eventType;
};

const actionStatusLabel = (status: InboxActionStatus) => {
  const key = `desk.inbox.actionStatus.${status}`;
  return te(key) ? t(key) : status;
};

const statusTagType = (status: InboxActionStatus): TagProps['type'] => {
  if (status === 'OPEN') return 'warning';
  if (status === 'HANDLED') return 'success';
  return 'info';
};

const formatHandleResult = (result?: string) => {
  if (!result) return t('desk.inbox.actionStatus.HANDLED');
  const key = `desk.inbox.handleResult.${result}`;
  return te(key) ? t(key) : result;
};

const formatResolvedSummary = (name?: string, result?: string) => {
  const resultLabel = formatHandleResult(result);
  if (name && name.trim()) {
    return t('desk.inbox.handledBySummary', { name: name.trim(), result: resultLabel });
  }
  return t('desk.inbox.handledGenericSummary', { result: resultLabel });
};

const resolveTarget = (item: InboxItem): RouteLocationRaw | null => {
  const raw = (item.action_url || '').trim();
  if (raw.startsWith('/') && !raw.startsWith('//')) {
    if (item.event_type === 'PAYMENT_REFUND_PENDING') {
      const parsed = new URL(raw, 'http://localhost');
      if (parsed.pathname === '/commerce/orders') {
        const query: Record<string, string> = {};
        parsed.searchParams.forEach((value, key) => {
          query[key] = value;
        });
        if (!query.tab) query.tab = 'refund-review';
        if (!query.refund_id && item.biz_id) query.refund_id = item.biz_id;
        return { path: parsed.pathname, query };
      }
    }
    return raw;
  }
  if (!raw && item.event_type === 'PAYMENT_REFUND_PENDING' && item.biz_id) {
    return {
      path: '/commerce/orders',
      query: { tab: 'refund-review', refund_id: item.biz_id },
    };
  }
  return null;
};

const loadInboxPage = async (page = 1) => {
  listFailed.value = false;
  const query = activeTab.value === 'open' ? { action_status: 'OPEN' as const } : {};
  try {
    await inboxStore.fetchInbox(page, pageSize.value, query, true);
  } catch {
    listFailed.value = true;
  }
};

const loadPreferences = async () => {
  prefFailed.value = false;
  try {
    await inboxStore.fetchPreferences(true);
  } catch {
    prefFailed.value = true;
  }
};

const loadCurrentTab = (page = 1) => {
  if (activeTab.value === 'preferences') {
    void loadPreferences();
    return;
  }
  void loadInboxPage(page);
};

const openDrawer = (preferredTab?: InboxDrawerTab) => {
  activeTab.value = preferredTab ?? (openCount.value > 0 ? 'open' : 'all');
  drawerVisible.value = true;
  loadCurrentTab(1);
};

const handleTabChange = (tab: TabPaneName) => {
  if (tab === 'open' || tab === 'all' || tab === 'preferences') {
    activeTab.value = tab;
    loadCurrentTab(1);
  }
};

const handlePageChange = (page: number) => {
  void loadInboxPage(page);
};

const handleMarkRead = async (item: InboxItem) => {
  if (item.is_read || markingId.value) return;
  markingId.value = item.id;
  try {
    await inboxStore.markRead(item.id);
    ElMessage.success(t('desk.inbox.markReadSuccess'));
  } finally {
    markingId.value = '';
  }
};

const handleMarkAllRead = async () => {
  if (markingAll.value || unreadCount.value <= 0) return;
  markingAll.value = true;
  try {
    await inboxStore.markAllRead();
    ElMessage.success(t('desk.inbox.markAllReadSuccess'));
  } finally {
    markingAll.value = false;
  }
};

const handleOpenItem = (item: InboxItem) => {
  const target = resolveTarget(item);
  if (!item.is_read && item.id) {
    void inboxStore.markRead(item.id).catch(() => undefined);
  }
  if (!target) return;
  drawerVisible.value = false;
  void router.push(target);
};

const handleCardClick = (item: InboxItem) => {
  if (!resolveTarget(item)) return;
  handleOpenItem(item);
};

const handleToggleInboxPref = async (pref: NotificationPreference, enabled: boolean) => {
  if (savingPrefType.value) return;
  savingPrefType.value = pref.event_type;
  try {
    await inboxStore.savePreference({
      event_type: pref.event_type,
      inbox_enabled: enabled,
      email_enabled: pref.email_enabled,
    });
    ElMessage.success(t('desk.inbox.savePrefSuccess'));
  } finally {
    savingPrefType.value = '';
  }
};

const handleDrawerClose = () => {
  listFailed.value = false;
  prefFailed.value = false;
};

const handleExternalOpen = (event: Event) => {
  if (!props.primary) return;
  const custom = event as CustomEvent<{ tab?: InboxDrawerTab }>;
  openDrawer(custom.detail?.tab);
};

onMounted(() => {
  inboxStore.start();
  window.addEventListener('saber:open-inbox', handleExternalOpen);
});

onBeforeUnmount(() => {
  window.removeEventListener('saber:open-inbox', handleExternalOpen);
});
</script>

<style scoped lang="scss">
.top-inbox-trigger {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 100%;
  height: 100%;
  padding: 0;
  border: 0;
  color: inherit;
  font: inherit;
  background: transparent;
  cursor: pointer;
}

.top-inbox-trigger__badge {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  line-height: 1;
}

.inbox-drawer {
  display: flex;
  flex-direction: column;
  gap: var(--saber-space-3);
}

.inbox-drawer__tab-label {
  display: inline-flex;
  align-items: center;
  gap: var(--saber-space-2);
}

.inbox-drawer__toolbar {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: var(--saber-space-2);
}

.inbox-drawer__summary {
  color: var(--saber-text-tertiary);
  font-size: var(--saber-font-size-xs);
}

.inbox-drawer__toolbar-actions {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--saber-space-2);

  :deep(.el-button + .el-button) {
    margin-left: 0;
  }
}

.inbox-list,
.inbox-pref-list {
  display: grid;
  gap: var(--saber-space-3);
}

.inbox-item,
.inbox-pref-card {
  display: grid;
  gap: var(--saber-space-2);
  padding: var(--saber-space-3) var(--saber-space-4);
  border: 1px solid var(--saber-border);
  border-radius: var(--saber-radius-surface);
  background: var(--saber-surface-muted);
}

.inbox-item {
  transition:
    border-color var(--saber-motion-fast),
    background-color var(--saber-motion-fast);

  &--unread {
    border-color: var(--el-color-primary-light-5);
    background: var(--saber-accent-soft);
  }

  &--clickable {
    cursor: pointer;

    &:hover {
      border-color: var(--el-color-primary);
    }
  }
}

.inbox-item__header,
.inbox-pref-card__header {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: var(--saber-space-2);
}

.inbox-item__title-wrap {
  display: flex;
  align-items: center;
  gap: var(--saber-space-2);
  min-width: 0;
}

.inbox-item__dot {
  flex: none;
  width: 8px;
  height: 8px;
  border-radius: var(--saber-radius-round);
  background: var(--el-color-primary);
}

.inbox-item__title,
.inbox-pref-card__title {
  color: var(--saber-text-primary);
  font-size: var(--saber-font-size-sm);
  font-weight: 600;
  line-height: var(--saber-line-height-tight);
  overflow-wrap: anywhere;
}

.inbox-item__meta {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: var(--saber-space-2);
  color: var(--saber-text-tertiary);
  font-size: var(--saber-font-size-xs);
}

.inbox-item__summary {
  margin: 0;
  color: var(--saber-text-secondary);
  font-size: var(--saber-font-size-sm);
  line-height: var(--saber-line-height-normal);
  overflow-wrap: anywhere;
}

.inbox-item__resolved {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: var(--saber-space-2);
  padding: var(--saber-space-2) var(--saber-space-3);
  border-radius: var(--saber-radius-control);
  background: var(--saber-surface-subtle);
  color: var(--saber-text-secondary);
  font-size: var(--saber-font-size-xs);
}

.inbox-item__actions {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: flex-end;
  gap: var(--saber-space-2);

  :deep(.el-button + .el-button) {
    margin-left: 0;
  }
}

.inbox-pref-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--saber-space-3);

  &--reserved {
    opacity: 0.75;
  }
}

.inbox-pref-row__label {
  color: var(--saber-text-secondary);
  font-size: var(--saber-font-size-sm);
}

.inbox-pref-card__hint {
  margin: 0;
  color: var(--saber-text-tertiary);
  font-size: var(--saber-font-size-xs);
  line-height: var(--saber-line-height-normal);
}

.inbox-drawer__pagination {
  display: flex;
  justify-content: flex-end;
  padding-top: var(--saber-space-2);
  overflow-x: auto;
}
</style>
