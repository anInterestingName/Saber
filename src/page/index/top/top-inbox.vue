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
      <status-tag
        v-if="openCount > 0"
        tone="warning"
        round
        :label="t('desk.inbox.openCountBadge', { count: openCount })"
      />
      <status-tag
        v-else
        tone="primary"
        :dot="false"
        round
        :label="t('desk.inbox.unreadBadge', { count: unreadCount })"
      />
    </template>

    <div class="inbox-drawer">
      <el-tabs v-model="activeTab" class="inbox-drawer__tabs" @tab-change="handleTabChange">
        <el-tab-pane name="open">
          <template #label>
            <span class="inbox-drawer__tab-label">
              <span>{{ t('desk.inbox.openTab') }}</span>
              <status-tag
                v-if="openCount > 0"
                tone="warning"
                :dot="false"
                round
                :label="String(openCount)"
                class="saber-mono"
              />
            </span>
          </template>
        </el-tab-pane>
        <el-tab-pane name="all">
          <template #label>
            <span class="inbox-drawer__tab-label">
              <span>{{ t('desk.inbox.allTab') }}</span>
              <status-tag
                v-if="unreadCount > 0"
                tone="primary"
                :dot="false"
                round
                :label="String(unreadCount)"
                class="saber-mono"
              />
            </span>
          </template>
        </el-tab-pane>
        <el-tab-pane :label="t('desk.inbox.preferencesTab')" name="preferences" />
      </el-tabs>

      <div class="inbox-drawer__toolbar">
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
        <div class="inbox-pref-list">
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

          <template v-else>
            <section v-for="pref in preferences" :key="pref.event_type" class="inbox-pref-card">
              <header class="inbox-pref-card__header">
                <strong class="inbox-pref-card__title">{{ eventTypeLabel(pref.event_type) }}</strong>
                <status-tag
                  v-if="pref.mandatory"
                  tone="neutral"
                  :dot="false"
                  :label="t('desk.inbox.prefMandatoryBadge')"
                />
              </header>

              <div class="inbox-pref-row">
                <span class="inbox-pref-row__label">{{ t('desk.inbox.prefInboxEnabled') }}</span>
                <el-switch
                  :model-value="pref.mandatory ? true : pref.inbox_enabled"
                  :loading="savingPrefType === pref.event_type"
                  :disabled="Boolean(pref.mandatory) || Boolean(savingPrefType)"
                  @change="val => handleToggleInboxPref(pref, Boolean(val))"
                />
              </div>
              <inline-hint
                v-if="pref.mandatory"
                tone="neutral"
                compact
                :text="t('desk.inbox.prefMandatoryHint')"
              />

              <div class="inbox-pref-row">
                <span class="inbox-pref-row__label">{{ t('desk.inbox.prefEmailEnabled') }}</span>
                <el-switch
                  :model-value="pref.email_enabled"
                  :loading="savingPrefType === pref.event_type"
                  :disabled="Boolean(savingPrefType)"
                  @change="val => handleToggleEmailPref(pref, Boolean(val))"
                />
              </div>

              <div v-if="pref.email_enabled" class="inbox-pref-row inbox-pref-row--select">
                <span class="inbox-pref-row__label">{{ t('desk.inbox.prefEmailDigestMode') }}</span>
                <el-select
                  :model-value="pref.email_digest_mode || 'IMMEDIATE'"
                  size="small"
                  class="inbox-pref-select"
                  :disabled="Boolean(savingPrefType)"
                  @change="val => handleChangeDigestMode(pref, val)"
                >
                  <el-option
                    v-for="option in digestModeOptions"
                    :key="option.value"
                    :label="option.label"
                    :value="option.value"
                  />
                </el-select>
              </div>
              <inline-hint
                v-else
                tone="neutral"
                compact
                :text="t('desk.inbox.prefEmailDisabledHint')"
              />
            </section>
          </template>

          <section class="inbox-pref-card inbox-quiet-card">
            <header class="inbox-pref-card__header">
              <strong class="inbox-pref-card__title">{{ t('desk.inbox.quietHoursTitle') }}</strong>
              <status-tag
                v-if="quietHoursForm.quiet_hours_enabled && isCrossMidnight"
                tone="info"
                :dot="false"
                :label="t('desk.inbox.quietHoursNextDay', { time: quietEndText })"
              />
            </header>

            <el-result
              v-if="quietHoursFailed"
              icon="error"
              :title="t('desk.inbox.quietHoursLoadFailed')"
            >
              <template #extra>
                <el-button type="primary" size="small" :loading="quietHoursLoading" @click="loadQuietHours">
                  {{ t('common.reload') }}
                </el-button>
              </template>
            </el-result>

            <el-skeleton v-else-if="quietHoursLoading && !quietHoursLoaded" :rows="3" animated />

            <template v-else>
              <div class="inbox-pref-row">
                <span class="inbox-pref-row__label">{{ t('desk.inbox.quietHoursEnabled') }}</span>
                <el-switch
                  v-model="quietHoursForm.quiet_hours_enabled"
                  :disabled="quietHoursSaving"
                />
              </div>

              <div class="inbox-quiet-grid">
                <div class="inbox-quiet-field">
                  <span class="inbox-pref-row__label">{{ t('desk.inbox.quietHoursStart') }}</span>
                  <el-time-select
                    :model-value="quietStartText"
                    size="small"
                    start="00:00"
                    step="00:15"
                    end="23:45"
                    :clearable="false"
                    :disabled="!quietHoursForm.quiet_hours_enabled || quietHoursSaving"
                    @update:model-value="handleQuietStartChange"
                  />
                </div>
                <div class="inbox-quiet-field">
                  <span class="inbox-pref-row__label">{{ t('desk.inbox.quietHoursEnd') }}</span>
                  <el-time-select
                    :model-value="quietEndText"
                    size="small"
                    start="00:00"
                    step="00:15"
                    end="23:45"
                    :clearable="false"
                    :disabled="!quietHoursForm.quiet_hours_enabled || quietHoursSaving"
                    @update:model-value="handleQuietEndChange"
                  />
                </div>
              </div>

              <div class="inbox-quiet-field">
                <span class="inbox-pref-row__label">{{ t('desk.inbox.quietHoursTimezone') }}</span>
                <el-select
                  v-model="quietHoursForm.timezone"
                  size="small"
                  filterable
                  :disabled="quietHoursSaving"
                  class="inbox-quiet-tz"
                >
                  <el-option
                    v-for="tz in timezoneOptions"
                    :key="tz"
                    :label="tz"
                    :value="tz"
                  />
                </el-select>
              </div>

              <inline-hint
                v-if="quietHoursForm.quiet_hours_enabled && isSameTimeWindow"
                tone="warning"
                compact
                :text="t('desk.inbox.quietHoursSameTimeWarning')"
              />
              <inline-hint
                v-else-if="quietHoursForm.quiet_hours_enabled"
                tone="info"
                compact
                :text="quietHoursWindowHint"
              />

              <div class="inbox-quiet-footer">
                <el-button
                  type="primary"
                  size="small"
                  :loading="quietHoursSaving"
                  :disabled="quietHoursSaveDisabled"
                  @click="handleSaveQuietHours"
                >
                  {{ t('desk.inbox.quietHoursSave') }}
                </el-button>
              </div>
            </template>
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
              <status-tag
                :tone="statusTone(item.action_status)"
                :label="actionStatusLabel(item.action_status)"
              />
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
            size="small"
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
import { computed, onBeforeUnmount, onMounted, reactive, ref } from 'vue';
import { storeToRefs } from 'pinia';
import { useI18n } from 'vue-i18n';
import { useRouter } from 'vue-router';
import dayjs from 'dayjs';
import { Bell, Refresh } from '@element-plus/icons-vue';
import type { TabPaneName } from 'element-plus';
import type {
  EmailDigestMode,
  InboxActionStatus,
  InboxItem,
  NotificationPreference,
} from '@/api/desk/inbox';
import { getQuietHours, saveQuietHours, type QuietHoursConfig } from '@/api/notif';
import DetailDrawer from '@/components/detail-drawer/main.vue';
import InlineHint from '@/components/inline-hint/main.vue';
import StatusTag from '@/components/status-tag/main.vue';
import { useInboxStore } from '@/store/inbox';
import type { StatusTone } from '@/types/primitives';
import { showSuccessMessage } from '@/utils/feedback';
import { resolveInboxTarget } from '@/utils/inboxRoute';

type InboxDrawerTab = 'open' | 'all' | 'preferences';

const DEFAULT_QUIET_START_MIN = 22 * 60;
const DEFAULT_QUIET_END_MIN = 8 * 60;
const DEFAULT_TIMEZONE = 'Asia/Shanghai';
const COMMON_TIMEZONES = [
  'Asia/Shanghai',
  'Asia/Tokyo',
  'Asia/Singapore',
  'Asia/Hong_Kong',
  'Europe/London',
  'Europe/Paris',
  'America/New_York',
  'America/Los_Angeles',
  'UTC',
];

const minutesToHHmm = (minutes: number): string => {
  const safe = Number.isFinite(minutes) ? Math.max(0, Math.min(1439, Math.trunc(minutes))) : 0;
  const h = Math.floor(safe / 60);
  const m = safe % 60;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
};

const hhmmToMinutes = (value: string): number | null => {
  const match = /^([01]\d|2[0-3]):([0-5]\d)$/.exec(String(value || '').trim());
  if (!match) return null;
  return Number(match[1]) * 60 + Number(match[2]);
};

const detectBrowserTimezone = (): string => {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || '';
  } catch {
    return '';
  }
};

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
const quietHoursLoading = ref(false);
const quietHoursLoaded = ref(false);
const quietHoursSaving = ref(false);
const quietHoursFailed = ref(false);
const quietHoursForm = reactive<QuietHoursConfig>({
  quiet_hours_enabled: false,
  quiet_start_min: DEFAULT_QUIET_START_MIN,
  quiet_end_min: DEFAULT_QUIET_END_MIN,
  timezone: detectBrowserTimezone() || DEFAULT_TIMEZONE,
});

const digestModeOptions = computed<Array<{ value: EmailDigestMode; label: string }>>(() => [
  { value: 'IMMEDIATE', label: t('desk.inbox.prefDigestImmediate') },
  { value: 'DIGEST_5M', label: t('desk.inbox.prefDigest5m') },
  { value: 'DIGEST_1H', label: t('desk.inbox.prefDigest1h') },
]);

const timezoneOptions = computed(() => {
  const list = [...COMMON_TIMEZONES];
  const browserTz = detectBrowserTimezone();
  if (browserTz && !list.includes(browserTz)) {
    list.unshift(browserTz);
  }
  if (quietHoursForm.timezone && !list.includes(quietHoursForm.timezone)) {
    list.unshift(quietHoursForm.timezone);
  }
  return list;
});

const quietStartText = computed(() => minutesToHHmm(quietHoursForm.quiet_start_min));
const quietEndText = computed(() => minutesToHHmm(quietHoursForm.quiet_end_min));
const isCrossMidnight = computed(
  () => quietHoursForm.quiet_start_min > quietHoursForm.quiet_end_min
);
const isSameTimeWindow = computed(
  () => quietHoursForm.quiet_start_min === quietHoursForm.quiet_end_min
);
const quietHoursWindowHint = computed(() =>
  isCrossMidnight.value
    ? t('desk.inbox.quietHoursCrossMidnightHint', {
        start: quietStartText.value,
        end: quietEndText.value,
      })
    : t('desk.inbox.quietHoursSameDayHint', {
        start: quietStartText.value,
        end: quietEndText.value,
      })
);
const quietHoursSaveDisabled = computed(
  () =>
    quietHoursSaving.value ||
    !quietHoursForm.timezone ||
    (quietHoursForm.quiet_hours_enabled && isSameTimeWindow.value)
);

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

const statusTone = (status: InboxActionStatus): StatusTone => {
  if (status === 'OPEN') return 'warning';
  if (status === 'HANDLED') return 'success';
  return 'neutral';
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

const resolveTarget = (item: InboxItem) => resolveInboxTarget(item);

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

const loadQuietHours = async () => {
  quietHoursFailed.value = false;
  quietHoursLoading.value = true;
  try {
    const res = await getQuietHours(true);
    quietHoursForm.quiet_hours_enabled = Boolean(res?.quiet_hours_enabled);
    quietHoursForm.quiet_start_min = Number.isFinite(Number(res?.quiet_start_min))
      ? Number(res.quiet_start_min)
      : DEFAULT_QUIET_START_MIN;
    quietHoursForm.quiet_end_min = Number.isFinite(Number(res?.quiet_end_min))
      ? Number(res.quiet_end_min)
      : DEFAULT_QUIET_END_MIN;
    quietHoursForm.timezone = res?.timezone || detectBrowserTimezone() || DEFAULT_TIMEZONE;
    quietHoursLoaded.value = true;
  } catch {
    quietHoursFailed.value = true;
  } finally {
    quietHoursLoading.value = false;
  }
};

const loadCurrentTab = (page = 1) => {
  if (activeTab.value === 'preferences') {
    void Promise.allSettled([loadPreferences(), loadQuietHours()]);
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
    showSuccessMessage(t('desk.inbox.markReadSuccess'));
  } finally {
    markingId.value = '';
  }
};

const handleMarkAllRead = async () => {
  if (markingAll.value || unreadCount.value <= 0) return;
  markingAll.value = true;
  try {
    await inboxStore.markAllRead();
    showSuccessMessage(t('desk.inbox.markAllReadSuccess'));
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

const savePrefUpdate = async (
  pref: NotificationPreference,
  patch: { inbox_enabled?: boolean; email_enabled?: boolean; email_digest_mode?: EmailDigestMode }
) => {
  if (savingPrefType.value) return;
  savingPrefType.value = pref.event_type;
  try {
    await inboxStore.savePreference({
      event_type: pref.event_type,
      inbox_enabled: pref.mandatory ? true : (patch.inbox_enabled ?? pref.inbox_enabled),
      email_enabled: patch.email_enabled ?? pref.email_enabled,
      email_digest_mode: patch.email_digest_mode ?? pref.email_digest_mode ?? 'IMMEDIATE',
    });
    showSuccessMessage(t('desk.inbox.savePrefSuccess'));
  } catch {
    // Axios 统一提示错误；本地未提前乐观修改，开关/下拉自动保持后端原状态。
  } finally {
    savingPrefType.value = '';
  }
};

const handleToggleInboxPref = (pref: NotificationPreference, enabled: boolean) => {
  if (pref.mandatory) return;
  void savePrefUpdate(pref, { inbox_enabled: enabled });
};

const handleToggleEmailPref = (pref: NotificationPreference, enabled: boolean) => {
  void savePrefUpdate(pref, { email_enabled: enabled });
};

const handleChangeDigestMode = (pref: NotificationPreference, mode: EmailDigestMode) => {
  void savePrefUpdate(pref, { email_digest_mode: mode });
};

const handleQuietStartChange = (value: string) => {
  const next = hhmmToMinutes(value);
  if (next !== null) {
    quietHoursForm.quiet_start_min = next;
  }
};

const handleQuietEndChange = (value: string) => {
  const next = hhmmToMinutes(value);
  if (next !== null) {
    quietHoursForm.quiet_end_min = next;
  }
};

const handleSaveQuietHours = async () => {
  if (quietHoursSaveDisabled.value) return;
  quietHoursSaving.value = true;
  try {
    const saved = await saveQuietHours({
      quiet_hours_enabled: quietHoursForm.quiet_hours_enabled,
      quiet_start_min: quietHoursForm.quiet_start_min,
      quiet_end_min: quietHoursForm.quiet_end_min,
      timezone: quietHoursForm.timezone,
    });
    quietHoursForm.quiet_hours_enabled = Boolean(saved.quiet_hours_enabled);
    quietHoursForm.quiet_start_min = Number(saved.quiet_start_min);
    quietHoursForm.quiet_end_min = Number(saved.quiet_end_min);
    quietHoursForm.timezone = saved.timezone;
    showSuccessMessage(t('desk.inbox.quietHoursSaveSuccess'));
  } catch {
    // Axios 统一提示错误，保留用户草稿以便重试。
  } finally {
    quietHoursSaving.value = false;
  }
};

const handleDrawerClose = () => {
  listFailed.value = false;
  prefFailed.value = false;
  quietHoursFailed.value = false;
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
  justify-content: flex-end;
  gap: var(--saber-space-2);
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

  &--select {
    flex-wrap: wrap;
  }
}

.inbox-pref-select {
  width: 148px;
  max-width: 100%;
}

.inbox-pref-row__label {
  color: var(--saber-text-secondary);
  font-size: var(--saber-font-size-sm);
}

.inbox-quiet-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: var(--saber-space-3);
}

.inbox-quiet-field {
  display: grid;
  gap: var(--saber-space-1);
  min-width: 0;

  :deep(.el-select),
  :deep(.el-date-editor) {
    width: 100%;
  }
}

.inbox-quiet-tz {
  width: 100%;
}

.inbox-quiet-footer {
  display: flex;
  justify-content: flex-end;
  padding-top: var(--saber-space-1);
}

@media (max-width: 480px) {
  .inbox-quiet-grid {
    grid-template-columns: 1fr;
  }
}

.inbox-drawer__pagination {
  display: flex;
  justify-content: flex-end;
  padding-top: var(--saber-space-2);
  overflow-x: auto;
}
</style>
