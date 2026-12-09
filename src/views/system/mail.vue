<template>
  <page-container
    layout="content"
    :title="t('system.mail.page.title')"
    :description="t('system.mail.page.description')"
    :show-breadcrumb="false"
  >
    <template v-if="hasAnyAccess" #status>
      <div class="mail-settings-status">
        <el-tag type="info" effect="plain" class="saber-mono">
          {{ t('system.mail.page.tenantBadge', { tenant: tenantLabel }) }}
        </el-tag>

        <template v-if="canView && overview">
          <status-tag
            v-if="overview.effectiveSource === 'ENV_FALLBACK'"
            tone="info"
            :label="t('system.mail.page.envFallbackBadge')"
          />
          <status-tag
            v-else-if="overview.ready"
            tone="success"
            :label="t('system.mail.page.readyBadge')"
          />
          <status-tag
            v-else
            tone="warning"
            :label="t('system.mail.page.unavailableBadge')"
          />
        </template>

        <status-tag
          v-if="isCurrentSectionReadOnly"
          tone="neutral"
          :label="t('system.mail.page.readOnlyBadge')"
        />
      </div>
    </template>

    <template v-if="hasAnyAccess" #actions>
      <el-button
        v-if="canTest && canView && overview?.ready"
        plain
        :icon="Connection"
        @click="openDiagnostic({ channel: null })"
      >
        {{ t('system.mail.channels.testEffective') }}
      </el-button>
      <el-button :icon="Refresh" :loading="refreshing" @click="handleRefreshCurrent">
        {{ t('system.mail.page.refresh') }}
      </el-button>
    </template>

    <template v-if="hasAnyAccess" #tabs>
      <el-tabs :model-value="activeSection || undefined" @update:model-value="handleTabChange">
        <el-tab-pane v-for="tab in tabItems" :key="tab.key" :name="tab.key">
          <template #label>
            <span class="mail-settings-tab-label">
              <span>{{ tab.label }}</span>
              <status-tag
                v-if="tab.dirty"
                tone="warning"
                round
                :label="t('system.mail.page.unsavedBadge')"
              />
            </span>
          </template>
        </el-tab-pane>
      </el-tabs>
    </template>

    <el-result
      v-if="!hasAnyAccess"
      icon="warning"
      :title="t('system.mail.page.noPermissionTitle')"
      :sub-title="t('system.mail.page.noPermissionDesc')"
    />

    <main v-else class="mail-settings-main">
      <div
        v-if="canView && overviewFailed && activeSection === 'channels'"
        class="mail-settings-error-card"
      >
        <el-result
          status="error"
          :title="t('system.mail.page.loadFailed')"
          :sub-title="t('common.loadFailedHint')"
        >
          <template #extra>
            <el-button type="primary" :loading="overviewLoading" @click="loadOverview">
              {{ t('common.reload') }}
            </el-button>
          </template>
        </el-result>
      </div>

      <section
        v-if="canView && visitedSections.channels"
        v-show="activeSection === 'channels'"
        class="mail-settings-panel"
      >
        <mail-channel-panel
          ref="channelPanelRef"
          :overview="overview"
          :loading-overview="overviewLoading"
          :can-edit="canEditChannel"
          :can-test="canTest"
          @dirty-change="value => handleDirtyChange('channels', value)"
          @overview-updated="handleOverviewUpdated"
          @refresh-overview="loadOverview"
          @open-diagnostic="payload => openDiagnostic({ channel: payload.channel })"
        />
      </section>

      <section
        v-if="canView && visitedSections.brand"
        v-show="activeSection === 'brand'"
        class="mail-settings-panel"
      >
        <mail-brand-panel
          ref="brandPanelRef"
          :can-edit="canEditChannel"
          @dirty-change="value => handleDirtyChange('brand', value)"
          @saved="handleBrandSaved"
        />
      </section>

      <section
        v-if="canView && visitedSections.templates"
        v-show="activeSection === 'templates'"
        class="mail-settings-panel"
      >
        <mail-template-panel
          ref="templatePanelRef"
          :can-edit="canEditTemplate"
          :can-test="canTest"
          :brand-profile="brandProfile"
          :active-channel-id="activeChannelId"
          @dirty-change="value => handleDirtyChange('templates', value)"
          @saved="handleTemplateSaved"
          @request-test-send="handleRequestTestSend"
        />
      </section>

      <section
        v-if="canViewLogs && visitedSections.logs"
        v-show="activeSection === 'logs'"
        class="mail-settings-panel"
      >
        <mail-delivery-log-panel ref="logPanelRef" :can-view="canViewLogs" />
      </section>
    </main>

    <mail-diagnostic-dialog
      v-if="canTest && diagnosticMounted"
      v-model="diagnosticState.visible"
      :channel="diagnosticState.channel"
      :channel-id="diagnosticState.channelId"
      :effective-summary="overview?.effectiveSummary ?? null"
      :initial-mode="diagnosticState.mode"
      :initial-scene-code="diagnosticState.sceneCode"
      :initial-locale="diagnosticState.locale"
      @completed="handleDiagnosticCompleted"
    />
  </page-container>
</template>

<script setup lang="ts">
import { computed, defineAsyncComponent, ref, watch } from 'vue';
import { useI18n } from 'vue-i18n';
import { onBeforeRouteLeave, useRoute, useRouter } from 'vue-router';
import { Connection, Refresh } from '@element-plus/icons-vue';
import PageContainer from '@/components/page-container/main.vue';
import StatusTag from '@/components/status-tag/main.vue';
import { useUserStore } from '@/store/user';
import { confirmAction } from '@/utils/feedback';
import {
  getMailBrandProfile,
  getMailOverview,
  MAIL_PERMISSIONS,
  type MailBrandProfile,
  type MailChannel,
  type MailLocale,
  type MailOverview,
  type MailSceneCode,
} from '@/api/system/mail';
import MailChannelPanel from './components/mail-channel-panel.vue';

const MailBrandPanel = defineAsyncComponent(() => import('./components/mail-brand-panel.vue'));
const MailDeliveryLogPanel = defineAsyncComponent(
  () => import('./components/mail-delivery-log-panel.vue')
);
const MailDiagnosticDialog = defineAsyncComponent(
  () => import('./components/mail-diagnostic-dialog.vue')
);
const MailTemplatePanel = defineAsyncComponent(() => import('./components/mail-template-panel.vue'));

type MailSettingsSection = 'channels' | 'brand' | 'templates' | 'logs';

interface DiagnosticDialogState {
  visible: boolean;
  channel: MailChannel | null;
  channelId: string;
  mode: 'connect' | 'delivery';
  sceneCode: MailSceneCode;
  locale?: MailLocale;
}

const diagnosticMounted = ref(false);

const ALL_SECTIONS: readonly MailSettingsSection[] = ['channels', 'brand', 'templates', 'logs'];

const { t } = useI18n();
const route = useRoute();
const router = useRouter();
const userStore = useUserStore();

const canView = computed(() => userStore.permission[MAIL_PERMISSIONS.view] === true);
const canEditChannel = computed(() => userStore.permission[MAIL_PERMISSIONS.channelEdit] === true);
const canEditTemplate = computed(
  () => userStore.permission[MAIL_PERMISSIONS.templateEdit] === true
);
const canTest = computed(() => userStore.permission[MAIL_PERMISSIONS.test] === true);
const canViewLogs = computed(() => userStore.permission[MAIL_PERMISSIONS.logView] === true);

const accessibleSections = computed<MailSettingsSection[]>(() => {
  const list: MailSettingsSection[] = [];
  if (canView.value) {
    list.push('channels', 'brand', 'templates');
  }
  if (canViewLogs.value) {
    list.push('logs');
  }
  return list;
});

const hasAnyAccess = computed(() => accessibleSections.value.length > 0);
const tenantLabel = computed(() => overview.value?.tenantId || userStore.tenantId || '—');

const resolveSection = (raw: unknown): MailSettingsSection | null => {
  const value = Array.isArray(raw) ? raw[0] : raw;
  if (
    typeof value === 'string' &&
    ALL_SECTIONS.includes(value as MailSettingsSection) &&
    accessibleSections.value.includes(value as MailSettingsSection)
  ) {
    return value as MailSettingsSection;
  }
  return accessibleSections.value[0] ?? null;
};

const activeSection = computed<MailSettingsSection | null>(() =>
  resolveSection(route.query.section)
);

const visitedSections = ref<Record<MailSettingsSection, boolean>>({
  channels: false,
  brand: false,
  templates: false,
  logs: false,
});

const dirtySections = ref<Record<MailSettingsSection, boolean>>({
  channels: false,
  brand: false,
  templates: false,
  logs: false,
});

interface MailPanelInstance {
  isDirty?: boolean;
  refresh?: () => Promise<void> | void;
  discardDraft?: () => void;
}

const channelPanelRef = ref<InstanceType<typeof MailChannelPanel>>();
const brandPanelRef = ref<MailPanelInstance>();
const templatePanelRef = ref<MailPanelInstance>();
const logPanelRef = ref<{ refresh?: () => Promise<void> | void }>();

const overview = ref<MailOverview | null>(null);
const overviewLoading = ref(false);
const overviewFailed = ref(false);
const brandProfile = ref<MailBrandProfile | null>(null);
const refreshing = ref(false);
let overviewRequestSeq = 0;
let brandRequestSeq = 0;

const diagnosticState = ref<DiagnosticDialogState>({
  visible: false,
  channel: null,
  channelId: '',
  mode: 'connect',
  sceneCode: 'system.test_mail',
  locale: undefined,
});

const activeChannelId = computed<string | undefined>(() => {
  const id = overview.value?.effectiveSummary?.channelId;
  return id && id !== '0' ? id : undefined;
});

const isCurrentSectionReadOnly = computed(() => {
  if (activeSection.value === 'channels' || activeSection.value === 'brand') {
    return !canEditChannel.value;
  }
  if (activeSection.value === 'templates') {
    return !canEditTemplate.value;
  }
  return false;
});

const isSectionDirty = (section: MailSettingsSection | null): boolean => {
  if (!section) return false;
  if (dirtySections.value[section]) return true;
  if (section === 'channels') return Boolean(channelPanelRef.value?.isDirty);
  if (section === 'brand') return Boolean(brandPanelRef.value?.isDirty);
  if (section === 'templates') return Boolean(templatePanelRef.value?.isDirty);
  return false;
};

const hasUnsavedChanges = computed(() =>
  ALL_SECTIONS.some(section => isSectionDirty(section))
);

interface MailTabItem {
  key: MailSettingsSection;
  label: string;
  dirty: boolean;
}

const tabItems = computed<MailTabItem[]>(() => {
  const items: MailTabItem[] = [];
  if (canView.value) {
    items.push(
      {
        key: 'channels',
        label: t('system.mail.sections.channels.title'),
        dirty: dirtySections.value.channels,
      },
      {
        key: 'brand',
        label: t('system.mail.sections.brand.title'),
        dirty: dirtySections.value.brand,
      },
      {
        key: 'templates',
        label: t('system.mail.sections.templates.title'),
        dirty: dirtySections.value.templates,
      }
    );
  }
  if (canViewLogs.value) {
    items.push({
      key: 'logs',
      label: t('system.mail.sections.logs.title'),
      dirty: false,
    });
  }
  return items;
});

const handleTabChange = (nextKey: string | number) => {
  void handleSelectSection(String(nextKey));
};

const loadOverview = async () => {
  if (!canView.value) return;
  const currentSeq = ++overviewRequestSeq;
  overviewLoading.value = true;
  overviewFailed.value = false;
  try {
    const data = await getMailOverview();
    if (currentSeq !== overviewRequestSeq) return;
    overview.value = data;
  } catch {
    if (currentSeq !== overviewRequestSeq) return;
    overviewFailed.value = true;
  } finally {
    if (currentSeq === overviewRequestSeq) {
      overviewLoading.value = false;
    }
  }
};

const loadBrandProfile = async () => {
  if (!canView.value) return;
  const currentSeq = ++brandRequestSeq;
  try {
    const profile = await getMailBrandProfile({ silentError: true });
    if (currentSeq !== brandRequestSeq) return;
    brandProfile.value = profile;
  } catch {
    // 品牌信息将由品牌面板或重试刷新补齐，此处静默降级。
  }
};

const handleDirtyChange = (section: MailSettingsSection, dirty: boolean) => {
  dirtySections.value[section] = dirty;
};

const handleOverviewUpdated = (nextOverview: MailOverview) => {
  overview.value = nextOverview;
  overviewFailed.value = false;
};

const handleBrandSaved = (profile: MailBrandProfile) => {
  brandProfile.value = profile;
};

const handleTemplateSaved = () => {
  void loadOverview();
};

const discardSectionDraft = async (section: MailSettingsSection) => {
  if (section === 'channels') {
    await channelPanelRef.value?.refresh();
  } else if (section === 'brand') {
    await brandPanelRef.value?.refresh();
  } else if (section === 'templates') {
    await templatePanelRef.value?.refresh();
  }
  dirtySections.value[section] = false;
};

const handleSelectSection = async (nextKey: string) => {
  if (!ALL_SECTIONS.includes(nextKey as MailSettingsSection)) return;
  const target = nextKey as MailSettingsSection;
  if (!accessibleSections.value.includes(target)) return;
  if (activeSection.value === target) return;

  if (activeSection.value && isSectionDirty(activeSection.value)) {
    const confirmed = await confirmAction({
      title: t('system.mail.page.unsavedTitle'),
      message: t('system.mail.page.unsavedSwitchConfirm'),
      type: 'warning',
      danger: true,
      confirmText: t('system.mail.page.discardAndLeave'),
      cancelText: t('system.mail.page.stayOnPage'),
    });
    if (!confirmed) return;
    await discardSectionDraft(activeSection.value);
  }

  visitedSections.value[target] = true;
  await router.replace({
    query: {
      ...route.query,
      section: target,
    },
  });
};

const handleRefreshCurrent = async () => {
  if (!activeSection.value || refreshing.value) return;
  refreshing.value = true;
  try {
    if (activeSection.value === 'channels') {
      await Promise.all([loadOverview(), channelPanelRef.value?.refresh()]);
    } else if (activeSection.value === 'brand') {
      await Promise.all([loadBrandProfile(), brandPanelRef.value?.refresh()]);
    } else if (activeSection.value === 'templates') {
      await Promise.all([loadOverview(), loadBrandProfile(), templatePanelRef.value?.refresh()]);
    } else if (activeSection.value === 'logs') {
      await logPanelRef.value?.refresh();
    }
  } finally {
    refreshing.value = false;
  }
};

const openDiagnostic = (options: {
  channel?: MailChannel | null;
  channelId?: string;
  mode?: 'connect' | 'delivery';
  sceneCode?: MailSceneCode;
  locale?: MailLocale;
}) => {
  if (!canTest.value) return;
  diagnosticMounted.value = true;
  diagnosticState.value = {
    visible: true,
    channel: options.channel ?? null,
    channelId: options.channelId ?? '',
    mode: options.mode ?? 'connect',
    sceneCode: options.sceneCode ?? 'system.test_mail',
    locale: options.locale,
  };
};

const handleRequestTestSend = (payload: {
  sceneCode: MailSceneCode;
  locale: MailLocale;
  channelId?: string;
}) => {
  openDiagnostic({
    channel: null,
    channelId: payload.channelId || activeChannelId.value || '',
    mode: 'delivery',
    sceneCode: payload.sceneCode,
    locale: payload.locale,
  });
};

const handleDiagnosticCompleted = () => {
  void loadOverview();
  if (visitedSections.value.channels) {
    void channelPanelRef.value?.refresh();
  }
  if (visitedSections.value.logs) {
    void logPanelRef.value?.refresh();
  }
};

watch(
  [() => route.query.section, accessibleSections],
  ([requestedSection]) => {
    const resolved = resolveSection(requestedSection);
    if (!resolved) return;
    visitedSections.value[resolved] = true;
    const currentRaw = Array.isArray(requestedSection) ? requestedSection[0] : requestedSection;
    if (currentRaw !== resolved) {
      void router.replace({
        query: {
          ...route.query,
          section: resolved,
        },
      });
    }
  },
  { immediate: true }
);

watch(
  canView,
  allowed => {
    if (!allowed) return;
    void loadOverview();
    void loadBrandProfile();
  },
  { immediate: true }
);

onBeforeRouteLeave(async () => {
  if (!hasUnsavedChanges.value) return true;
  return confirmAction({
    title: t('system.mail.page.unsavedTitle'),
    message: t('system.mail.page.unsavedLeaveConfirm'),
    type: 'warning',
    danger: true,
    confirmText: t('system.mail.page.discardAndLeave'),
    cancelText: t('system.mail.page.stayOnPage'),
  });
});
</script>

<style scoped lang="scss">
.mail-settings-status {
  display: inline-flex;
  align-items: center;
  flex-wrap: wrap;
  gap: var(--saber-space-2);
}

.mail-settings-tab-label {
  display: inline-flex;
  align-items: center;
  gap: var(--saber-space-2);
}

.mail-settings-main {
  width: 100%;
  min-width: 0;
  display: grid;
  gap: var(--saber-space-5);
}

.mail-settings-panel {
  min-width: 0;
}

.mail-settings-error-card {
  border: 1px solid var(--saber-border);
  border-radius: var(--saber-radius-surface);
  background: var(--saber-surface);
}
</style>
