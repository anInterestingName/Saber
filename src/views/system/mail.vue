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

    <el-result
      v-if="!hasAnyAccess"
      icon="warning"
      :title="t('system.mail.page.noPermissionTitle')"
      :sub-title="t('system.mail.page.noPermissionDesc')"
    />

    <div v-else class="mail-settings-shell">
      <settings-rail
        :groups="railGroups"
        :active-key="activeSection"
        :aria-label="t('system.mail.page.railAriaLabel')"
        @select="handleSelectSection"
      />

      <main class="mail-settings-main">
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
    </div>

    <mail-diagnostic-dialog
      v-if="canTest"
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
import { computed, ref, watch } from 'vue';
import { useI18n } from 'vue-i18n';
import { onBeforeRouteLeave, useRoute, useRouter } from 'vue-router';
import { Brush, Connection, Document, List, Refresh } from '@element-plus/icons-vue';
import PageContainer from '@/components/page-container/main.vue';
import SettingsRail from '@/components/settings-rail/main.vue';
import StatusTag from '@/components/status-tag/main.vue';
import { useUserStore } from '@/store/user';
import { confirmAction } from '@/utils/feedback';
import type { SettingsRailGroup, SettingsRailItem } from '@/types/primitives';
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
import MailBrandPanel from './components/mail-brand-panel.vue';
import MailChannelPanel from './components/mail-channel-panel.vue';
import MailDeliveryLogPanel from './components/mail-delivery-log-panel.vue';
import MailDiagnosticDialog from './components/mail-diagnostic-dialog.vue';
import MailTemplatePanel from './components/mail-template-panel.vue';

type MailSettingsSection = 'channels' | 'brand' | 'templates' | 'logs';

interface DiagnosticDialogState {
  visible: boolean;
  channel: MailChannel | null;
  channelId: string;
  mode: 'connect' | 'delivery';
  sceneCode: MailSceneCode;
  locale?: MailLocale;
}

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

const channelPanelRef = ref<InstanceType<typeof MailChannelPanel>>();
const brandPanelRef = ref<InstanceType<typeof MailBrandPanel>>();
const templatePanelRef = ref<InstanceType<typeof MailTemplatePanel>>();
const logPanelRef = ref<InstanceType<typeof MailDeliveryLogPanel>>();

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

const railGroups = computed<SettingsRailGroup[]>(() => {
  const items: SettingsRailItem[] = [];
  if (canView.value) {
    const channelBadge = overview.value
      ? overview.value.effectiveSource === 'ENV_FALLBACK'
        ? { text: t('system.mail.page.envFallbackBadge'), tone: 'info' as const }
        : overview.value.ready
          ? { text: t('system.mail.page.readyBadge'), tone: 'success' as const }
          : { text: t('system.mail.page.unavailableBadge'), tone: 'warning' as const }
      : undefined;

    items.push(
      {
        key: 'channels',
        label: t('system.mail.sections.channels.title'),
        description: t('system.mail.sections.channels.description'),
        icon: Connection,
        dirty: dirtySections.value.channels,
        badge: channelBadge,
      },
      {
        key: 'brand',
        label: t('system.mail.sections.brand.title'),
        description: t('system.mail.sections.brand.description'),
        icon: Brush,
        dirty: dirtySections.value.brand,
      },
      {
        key: 'templates',
        label: t('system.mail.sections.templates.title'),
        description: t('system.mail.sections.templates.description'),
        icon: Document,
        dirty: dirtySections.value.templates,
      }
    );
  }
  if (canViewLogs.value) {
    items.push({
      key: 'logs',
      label: t('system.mail.sections.logs.title'),
      description: t('system.mail.sections.logs.description'),
      icon: List,
      dirty: false,
    });
  }
  if (items.length === 0) return [];
  return [
    {
      id: 'mail-settings',
      title: t('system.mail.page.title'),
      items,
    },
  ];
});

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

.mail-settings-shell {
  display: grid;
  grid-template-columns: 260px minmax(0, 1fr);
  gap: var(--saber-space-6);
  align-items: start;
  min-width: 0;
}

.mail-settings-main {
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

@media (max-width: 1023px) {
  .mail-settings-shell {
    grid-template-columns: minmax(0, 1fr);
    gap: var(--saber-space-4);
  }
}
</style>
