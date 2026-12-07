<template>
  <div class="mail-channel-panel">
    <el-alert
      v-if="blockingAlert"
      type="warning"
      :closable="false"
      show-icon
      :title="blockingAlert.title"
      :description="blockingAlert.description"
    />

    <section v-loading="loadingOverview" class="mail-channel-panel__card">
      <header class="mail-channel-panel__card-header">
        <div class="mail-channel-panel__card-heading">
          <div class="mail-channel-panel__card-title-row">
            <h2 class="mail-channel-panel__card-title">{{ t('system.mail.policy.title') }}</h2>
            <el-tooltip
              v-if="overview?.effectiveSource === 'ENV_FALLBACK'"
              :content="t('system.mail.policy.envFallbackAlertDesc')"
              placement="top"
            >
              <status-tag tone="info" :label="t('system.mail.policy.envFallbackAlertTitle')" />
            </el-tooltip>
          </div>
          <p class="mail-channel-panel__card-desc">{{ t('system.mail.policy.description') }}</p>
        </div>
        <div class="mail-channel-panel__card-actions">
          <el-button
            v-if="canTest && overview?.ready"
            plain
            :icon="Connection"
            @click="emit('open-diagnostic', { channel: null })"
          >
            {{ t('system.mail.channels.testEffective') }}
          </el-button>
        </div>
      </header>

      <div class="mail-channel-panel__policy-block">
        <div class="mail-channel-panel__policy-label">
          {{ t('system.mail.policy.channelModeLabel') }}
        </div>
        <div class="mail-channel-panel__mode-grid" role="radiogroup">
          <button
            v-for="mode in POLICY_MODES"
            :key="mode"
            type="button"
            role="radio"
            class="mail-channel-panel__mode-option"
            :class="{
              'is-selected': policyDraft.channelMode === mode,
              'is-disabled': isModeDisabled(mode),
            }"
            :aria-checked="policyDraft.channelMode === mode"
            :disabled="isModeDisabled(mode)"
            @click="selectPolicyMode(mode)"
          >
            <div class="mail-channel-panel__mode-top">
              <span class="mail-channel-panel__mode-title">
                {{ t(`system.mail.policy.modes.${mode}`) }}
              </span>
              <span class="mail-channel-panel__mode-dot" aria-hidden="true" />
            </div>
            <p class="mail-channel-panel__mode-desc">
              {{ t(`system.mail.policy.modes.${mode}_DESC`) }}
            </p>
          </button>
        </div>

        <p v-if="isPlatformTenant" class="mail-channel-panel__policy-hint">
          {{ t('system.mail.policy.platformInheritDisabledHint') }}
        </p>

        <div v-if="canEdit && policyDirty" class="mail-channel-panel__policy-bar">
          <el-button :disabled="savingPolicy" @click="handleResetPolicyDraft">
            {{ t('common.reset') }}
          </el-button>
          <el-button type="primary" :loading="savingPolicy" @click="handleSavePolicy">
            {{ t('system.mail.policy.savePolicy') }}
          </el-button>
        </div>
      </div>

      <detail-section
        :title="t('system.mail.policy.effectiveTitle')"
        :columns="2"
        variant="bordered"
      >
        <field-value :label="t('system.mail.policy.effectiveSource')">
          <div class="mail-channel-panel__tag-group">
            <status-tag
              :tone="effectiveSourceTone"
              :label="effectiveSourceLabel"
            />
            <el-tag v-if="effectiveSummary?.readOnly" type="info" effect="plain" size="small">
              {{ t('system.mail.policy.effectiveReadOnlyBadge') }}
            </el-tag>
          </div>
        </field-value>

        <field-value :label="t('system.mail.policy.effectiveStatus')">
          <status-tag
            :tone="overview?.ready ? 'success' : 'warning'"
            :label="
              overview?.ready
                ? t('system.mail.policy.effectiveReady')
                : t('system.mail.policy.effectiveUnavailable')
            "
          />
        </field-value>

        <field-value
          :label="t('system.mail.policy.effectiveChannel')"
          :value="effectiveSummary?.channelName || ''"
        />

        <field-value
          :label="t('system.mail.policy.effectiveProvider')"
          :value="
            effectiveSummary?.provider
              ? t(`system.mail.providers.${effectiveSummary.provider}`)
              : ''
          "
        />

        <field-value
          :label="t('system.mail.policy.effectiveEndpoint')"
          :value="effectiveEndpointDisplay"
          :mono="Boolean(effectiveSummary?.host)"
        />

        <field-value
          :label="t('system.mail.policy.effectiveFrom')"
          :value="effectiveFromDisplay"
          mono
        />
      </detail-section>
    </section>

    <list-panel
      :title="t('system.mail.channels.listTitle')"
      :failed="loadFailed"
      :loading="loadingChannels"
      @retry="loadChannels"
    >
      <template #actions>
        <el-select
          v-model="providerFilter"
          clearable
          class="mail-channel-panel__provider-filter"
          :placeholder="t('system.mail.channels.filterProvider')"
          @change="loadChannels"
        >
          <el-option :label="t('system.mail.channels.allProviders')" value="" />
          <el-option :label="t('system.mail.providers.SMTP')" value="SMTP" />
          <el-option :label="t('system.mail.providers.RESEND_API')" value="RESEND_API" />
        </el-select>

        <template v-if="canEdit">
          <el-tooltip
            v-if="!keyringReady"
            :content="t('system.mail.policy.keyringNotReadyTitle')"
            placement="top"
          >
            <span>
              <el-button type="primary" :icon="Plus" disabled>
                {{ t('system.mail.channels.addChannel') }}
              </el-button>
            </span>
          </el-tooltip>
          <el-button v-else type="primary" :icon="Plus" @click="openCreateDrawer">
            {{ t('system.mail.channels.addChannel') }}
          </el-button>
        </template>
      </template>

      <template #tools>
        <el-tooltip :content="t('common.refresh')" placement="top">
          <el-button
            circle
            :icon="Refresh"
            :loading="loadingChannels"
            :aria-label="t('common.refresh')"
            @click="loadChannels"
          />
        </el-tooltip>
      </template>

      <p class="mail-channel-panel__list-subtitle">
        {{ t('system.mail.channels.listSubtitle') }}
      </p>

      <el-table v-loading="loadingChannels" :data="channels" row-key="id">
        <template #empty>
          <el-empty :description="t('system.mail.channels.emptyTitle')">
            <p class="mail-channel-panel__empty-desc">
              {{ t('system.mail.channels.emptyDesc') }}
            </p>
          </el-empty>
        </template>

        <el-table-column :label="t('system.mail.channels.name')" min-width="180">
          <template #default="{ row }">
            <div class="mail-channel-panel__cell-stack">
              <span class="mail-channel-panel__cell-primary">{{ row.name }}</span>
              <span v-if="row.remark || row.preset" class="mail-channel-panel__cell-sub">
                {{ row.remark || presetLabel(row.preset) }}
              </span>
            </div>
          </template>
        </el-table-column>

        <el-table-column :label="t('system.mail.channels.provider')" min-width="140">
          <template #default="{ row }">
            <div class="mail-channel-panel__cell-stack">
              <span class="mail-channel-panel__cell-primary">
                {{ t(`system.mail.providers.${row.provider}`) }}
              </span>
              <span class="mail-channel-panel__cell-sub">
                {{ securityModeLabel(row.securityMode) }}
              </span>
            </div>
          </template>
        </el-table-column>

        <el-table-column
          :label="t('system.mail.channels.endpoint')"
          min-width="200"
          show-overflow-tooltip
        >
          <template #default="{ row }">
            <span class="saber-mono">{{ formatChannelEndpoint(row as MailChannel) }}</span>
          </template>
        </el-table-column>

        <el-table-column :label="t('system.mail.channels.fromAddress')" min-width="200">
          <template #default="{ row }">
            <div class="mail-channel-panel__cell-stack">
              <span class="mail-channel-panel__cell-primary saber-mono">
                {{ row.fromAddress || '—' }}
              </span>
              <span v-if="row.fromName" class="mail-channel-panel__cell-sub">
                {{ row.fromName }}
              </span>
            </div>
          </template>
        </el-table-column>

        <el-table-column :label="t('system.mail.channels.status')" min-width="140">
          <template #default="{ row }">
            <div class="mail-channel-panel__cell-stack">
              <status-tag
                :tone="row.isActive ? 'success' : 'neutral'"
                :label="
                  row.isActive
                    ? t('system.mail.channels.active')
                    : t('system.mail.channels.inactive')
                "
              />
              <span class="mail-channel-panel__cell-sub">
                {{
                  row.credentialConfigured
                    ? t('system.mail.channels.credentialConfigured', {
                        version: row.credentialVersion || '1',
                      })
                    : t('system.mail.channels.credentialMissing')
                }}
              </span>
            </div>
          </template>
        </el-table-column>

        <el-table-column :label="t('system.mail.channels.lastTest')" min-width="170">
          <template #default="{ row }">
            <div class="mail-channel-panel__cell-stack">
              <el-tooltip
                v-if="row.lastTestSummary"
                :content="row.lastTestSummary"
                placement="top"
              >
                <span>
                  <status-tag
                    :tone="lastTestTone(row as MailChannel)"
                    :label="lastTestLabel(row as MailChannel)"
                  />
                </span>
              </el-tooltip>
              <status-tag
                v-else
                :tone="lastTestTone(row as MailChannel)"
                :label="lastTestLabel(row as MailChannel)"
              />
              <span v-if="row.lastTestedAt" class="mail-channel-panel__cell-sub saber-mono">
                {{ formatTimestamp(row.lastTestedAt) }}
              </span>
            </div>
          </template>
        </el-table-column>

        <el-table-column
          v-if="canEdit || canTest"
          :label="t('common.actions')"
          width="220"
          fixed="right"
          align="center"
        >
          <template #default="{ row }">
            <row-actions
              :show-edit="canEdit"
              :show-delete="canEdit"
              :delete-disabled="row.isActive"
              :delete-disabled-reason="
                row.isActive ? t('system.mail.channels.activeDeleteDisabledTip') : undefined
              "
              :actions="buildRowActions(row as MailChannel)"
              :disabled="Boolean(actionBusyId)"
              :max-inline="2"
              @edit="openEditDrawer(row as MailChannel)"
              @delete="handleDeleteChannel(row as MailChannel)"
              @action="key => handleRowAction(key, row as MailChannel)"
            />
          </template>
        </el-table-column>
      </el-table>
    </list-panel>

    <mail-channel-drawer
      v-model="drawerVisible"
      :channel="editingChannel"
      :keyring-ready="keyringReady"
      @saved="handleChannelSaved"
      @reloaded="handleChannelReloaded"
    />
  </div>
</template>

<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue';
import { useI18n } from 'vue-i18n';
import dayjs from 'dayjs';
import { Connection, Plus, Refresh } from '@element-plus/icons-vue';
import DetailSection from '@/components/detail-section/main.vue';
import FieldValue from '@/components/field-value/main.vue';
import ListPanel from '@/components/list-panel/main.vue';
import RowActions, { type RowActionItem } from '@/components/row-actions/main.vue';
import StatusTag from '@/components/status-tag/main.vue';
import { BladeBusinessError } from '@/axios';
import { useFormDirty } from '@/composables/useFormDirty';
import { useUserStore } from '@/store/user';
import {
  confirmAction,
  notifyConflictReload,
  showErrorMessage,
  showSuccessMessage,
} from '@/utils/feedback';
import type { StatusTone } from '@/types/primitives';
import {
  activateMailChannel,
  deactivateMailChannel,
  deleteMailChannel,
  listMailChannels,
  MAIL_ERROR_CODES,
  updateMailPolicy,
  type MailChannel,
  type MailChannelMode,
  type MailOverview,
  type MailProvider,
  type MailSecurityMode,
} from '@/api/system/mail';
import { getMailProviderPreset } from '../mailPresets';
import MailChannelDrawer from './mail-channel-drawer.vue';

interface MailChannelPanelProps {
  overview: MailOverview | null;
  loadingOverview?: boolean;
  canEdit: boolean;
  canTest: boolean;
}

const POLICY_MODES: readonly MailChannelMode[] = ['INHERIT_PLATFORM', 'CUSTOM', 'DISABLED'];

const props = withDefaults(defineProps<MailChannelPanelProps>(), {
  loadingOverview: false,
});

const emit = defineEmits<{
  'dirty-change': [dirty: boolean];
  'overview-updated': [overview: MailOverview];
  'refresh-overview': [];
  'open-diagnostic': [payload: { channel: MailChannel | null }];
}>();

const { t } = useI18n();
const userStore = useUserStore();

const channels = ref<MailChannel[]>([]);
const providerFilter = ref<MailProvider | ''>('');
const loadingChannels = ref(false);
const loadFailed = ref(false);
const savingPolicy = ref(false);
const actionBusyId = ref('');
const drawerVisible = ref(false);
const editingChannel = ref<MailChannel | null>(null);
let listRequestSeq = 0;

const policyDraft = ref<{ channelMode: MailChannelMode }>({
  channelMode: props.overview?.channelMode || 'INHERIT_PLATFORM',
});

const {
  dirty: policyDirty,
  markClean: markPolicyClean,
  reset: resetPolicyDraft,
} = useFormDirty(policyDraft, {
  enabled: () => props.canEdit && Boolean(props.overview),
});

const isPlatformTenant = computed(() =>
  Boolean(
    props.overview?.isPlatformTenant ||
      userStore.userInfo?.tenantId === '000000' ||
      userStore.tenantId === '000000'
  )
);

const keyringReady = computed(() => props.overview?.keyringReady ?? true);
const blockingAlert = computed(() => {
  if (!props.overview) return null;
  if (!props.overview.keyringReady) {
    return {
      title: t('system.mail.policy.keyringNotReadyTitle'),
      description: t('system.mail.policy.keyringNotReadyDesc'),
    };
  }
  if (props.overview.channelMode === 'CUSTOM' && !props.overview.ready) {
    return {
      title: t('system.mail.policy.customNoActiveTitle'),
      description: t('system.mail.policy.customNoActiveDesc'),
    };
  }
  return null;
});
const effectiveSummary = computed(() => props.overview?.effectiveSummary ?? null);

const effectiveSourceLabel = computed(() => {
  const source = props.overview?.effectiveSource || 'UNCONFIGURED';
  return t(`system.mail.policy.sources.${source}`);
});

const effectiveSourceTone = computed<StatusTone>(() => {
  const source = props.overview?.effectiveSource;
  if (source === 'CUSTOM') return props.overview?.ready ? 'success' : 'warning';
  if (source === 'INHERIT_PLATFORM') return props.overview?.ready ? 'info' : 'warning';
  if (source === 'ENV_FALLBACK') return 'info';
  if (source === 'DISABLED') return 'neutral';
  return 'warning';
});

const effectiveEndpointDisplay = computed(() => {
  const summary = effectiveSummary.value;
  if (!summary) return '';
  if (summary.host) {
    if (summary.provider === 'RESEND_API') return summary.host;
    return summary.port > 0 ? `${summary.host}:${summary.port}` : summary.host;
  }
  if (props.overview?.effectiveSource === 'INHERIT_PLATFORM' && summary.available) {
    return t('system.mail.policy.inheritHiddenHint');
  }
  return '';
});

const effectiveFromDisplay = computed(() => {
  const summary = effectiveSummary.value;
  if (!summary?.fromAddress) return '';
  return summary.fromName
    ? `${summary.fromName} <${summary.fromAddress}>`
    : summary.fromAddress;
});

watch(
  () => [props.overview?.channelMode, props.overview?.policyRevision] as const,
  ([nextMode]) => {
    if (!nextMode) return;
    if (!policyDirty.value) {
      policyDraft.value = { channelMode: nextMode };
      markPolicyClean(policyDraft.value);
    }
  },
  { immediate: true }
);

watch(
  policyDirty,
  dirty => {
    emit('dirty-change', dirty);
  },
  { immediate: true }
);

const isModeDisabled = (mode: MailChannelMode) =>
  !props.canEdit || savingPolicy.value || (mode === 'INHERIT_PLATFORM' && isPlatformTenant.value);

const selectPolicyMode = (mode: MailChannelMode) => {
  if (isModeDisabled(mode)) return;
  policyDraft.value.channelMode = mode;
};

const handleResetPolicyDraft = () => {
  resetPolicyDraft();
};

const handleReloadPolicy = () => {
  if (props.overview?.channelMode) {
    policyDraft.value = { channelMode: props.overview.channelMode };
    markPolicyClean(policyDraft.value);
  }
  emit('refresh-overview');
};

const handlePolicyConflict = async () => {
  await notifyConflictReload({
    message: t('system.mail.policy.policyConflict'),
    reloadLabel: t('system.mail.page.reloadLatest'),
    onReload: handleReloadPolicy,
  });
};

const handleSavePolicy = async () => {
  if (!props.canEdit || !props.overview || savingPolicy.value) return;
  savingPolicy.value = true;
  try {
    const updated = await updateMailPolicy(
      {
        channelMode: policyDraft.value.channelMode,
        revision: props.overview.policyRevision ?? 0,
      },
      { silentError: true }
    );
    policyDraft.value = { channelMode: updated.channelMode };
    markPolicyClean(policyDraft.value);
    showSuccessMessage(t('system.mail.policy.policySaved'));
    emit('overview-updated', updated);
  } catch (error) {
    if (
      error instanceof BladeBusinessError &&
      (error.code === MAIL_ERROR_CODES.channelConflict ||
        error.code === MAIL_ERROR_CODES.templateConflict)
    ) {
      await handlePolicyConflict();
      return;
    }
    showErrorMessage(
      error instanceof BladeBusinessError ? error.message : t('system.mail.policy.policySaveFailed')
    );
  } finally {
    savingPolicy.value = false;
  }
};

const loadChannels = async () => {
  const currentSeq = ++listRequestSeq;
  loadingChannels.value = true;
  loadFailed.value = false;
  try {
    const response = await listMailChannels({
      provider: providerFilter.value || undefined,
    });
    if (currentSeq !== listRequestSeq) return;
    channels.value = Array.isArray(response.records) ? response.records : [];
  } catch {
    if (currentSeq !== listRequestSeq) return;
    loadFailed.value = true;
  } finally {
    if (currentSeq === listRequestSeq) {
      loadingChannels.value = false;
    }
  }
};

const presetLabel = (code?: string) => {
  const preset = getMailProviderPreset(code);
  return preset ? t(preset.labelKey) : code || '';
};

const securityModeLabel = (mode?: MailSecurityMode | string) => {
  if (!mode) return '—';
  return t(`system.mail.securityModes.${mode}`);
};

const formatChannelEndpoint = (row: MailChannel) => {
  if (!row.host) return '—';
  if (row.provider === 'RESEND_API') return row.host;
  return row.port > 0 ? `${row.host}:${row.port}` : row.host;
};

const lastTestTone = (row: MailChannel): StatusTone => {
  if (row.lastTestOk === true) return 'success';
  if (row.lastTestOk === false) return 'danger';
  return 'neutral';
};

const lastTestLabel = (row: MailChannel) => {
  if (row.lastTestOk === true) return t('system.mail.channels.testPassed');
  if (row.lastTestOk === false) return t('system.mail.channels.testFailed');
  return t('system.mail.channels.neverTested');
};

const formatTimestamp = (value?: string) => {
  if (!value) return '—';
  const parsed = dayjs(value);
  return parsed.isValid() ? parsed.format('YYYY-MM-DD HH:mm:ss') : value;
};

const buildRowActions = (row: MailChannel): RowActionItem[] => {
  const actions: RowActionItem[] = [];
  if (props.canEdit) {
    actions.push({
      key: row.isActive ? 'deactivate' : 'activate',
      label: row.isActive
        ? t('system.mail.channels.deactivate')
        : t('system.mail.channels.activate'),
      loading: actionBusyId.value === row.id,
    });
  }
  if (props.canTest) {
    actions.push({
      key: 'diagnose',
      label: t('system.mail.channels.diagnose'),
    });
  }
  return actions;
};

const openCreateDrawer = () => {
  if (!props.canEdit || !keyringReady.value) return;
  editingChannel.value = null;
  drawerVisible.value = true;
};

const openEditDrawer = (row: MailChannel) => {
  if (!props.canEdit) return;
  editingChannel.value = { ...row };
  drawerVisible.value = true;
};

const maybeOfferSwitchToCustomPolicy = async () => {
  if (
    !props.canEdit ||
    isPlatformTenant.value ||
    props.overview?.channelMode !== 'INHERIT_PLATFORM'
  ) {
    return;
  }
  const confirmed = await confirmAction({
    title: t('system.mail.policy.switchToCustomTitle'),
    message: t('system.mail.policy.switchToCustomPrompt'),
    type: 'info',
    confirmText: t('system.mail.policy.switchToCustomConfirm'),
    cancelText: t('common.cancel'),
  });
  if (!confirmed) return;
  savingPolicy.value = true;
  try {
    const updated = await updateMailPolicy(
      {
        channelMode: 'CUSTOM',
        revision: props.overview.policyRevision ?? 0,
      },
      { silentError: true }
    );
    policyDraft.value = { channelMode: updated.channelMode };
    markPolicyClean(policyDraft.value);
    showSuccessMessage(t('system.mail.policy.policySaved'));
    emit('overview-updated', updated);
  } catch (error) {
    if (
      error instanceof BladeBusinessError &&
      (error.code === MAIL_ERROR_CODES.channelConflict ||
        error.code === MAIL_ERROR_CODES.templateConflict)
    ) {
      await handlePolicyConflict();
      return;
    }
    showErrorMessage(
      error instanceof BladeBusinessError ? error.message : t('system.mail.policy.policySaveFailed')
    );
  } finally {
    savingPolicy.value = false;
  }
};

const handleActivateChannel = async (row: MailChannel) => {
  if (!props.canEdit || actionBusyId.value) return;
  const confirmed = await confirmAction({
    title: t('system.mail.channels.activateConfirmTitle'),
    message: t('system.mail.channels.activateConfirmMsg', { name: row.name }),
    type: 'warning',
    confirmText: t('system.mail.channels.activate'),
    cancelText: t('common.cancel'),
  });
  if (!confirmed) return;

  actionBusyId.value = row.id;
  try {
    await activateMailChannel({ id: row.id, revision: row.revision });
    showSuccessMessage(t('system.mail.channels.activateSuccess'));
    await loadChannels();
    emit('refresh-overview');
    await maybeOfferSwitchToCustomPolicy();
  } catch (error) {
    if (error instanceof BladeBusinessError && error.code === MAIL_ERROR_CODES.channelConflict) {
      await loadChannels();
    }
  } finally {
    actionBusyId.value = '';
  }
};

const handleDeactivateChannel = async (row: MailChannel) => {
  if (!props.canEdit || actionBusyId.value) return;
  const confirmed = await confirmAction({
    title: t('system.mail.channels.deactivateConfirmTitle'),
    message: t('system.mail.channels.deactivateConfirmMsg', { name: row.name }),
    type: 'warning',
    danger: true,
    confirmText: t('system.mail.channels.deactivate'),
    cancelText: t('common.cancel'),
  });
  if (!confirmed) return;

  actionBusyId.value = row.id;
  try {
    await deactivateMailChannel({ id: row.id, revision: row.revision });
    showSuccessMessage(t('system.mail.channels.deactivateSuccess'));
    await loadChannels();
    emit('refresh-overview');
  } catch (error) {
    if (error instanceof BladeBusinessError && error.code === MAIL_ERROR_CODES.channelConflict) {
      await loadChannels();
    }
  } finally {
    actionBusyId.value = '';
  }
};

const handleDeleteChannel = async (row: MailChannel) => {
  if (!props.canEdit || row.isActive || actionBusyId.value) return;
  const confirmed = await confirmAction({
    title: t('system.mail.channels.deleteConfirmTitle'),
    message: t('system.mail.channels.deleteConfirmMsg', { name: row.name }),
    type: 'warning',
    danger: true,
    confirmText: t('system.mail.channels.delete'),
    cancelText: t('common.cancel'),
  });
  if (!confirmed) return;

  actionBusyId.value = row.id;
  try {
    await deleteMailChannel({ id: row.id, revision: row.revision });
    showSuccessMessage(t('system.mail.channels.deleteSuccess'));
    await loadChannels();
    emit('refresh-overview');
  } catch (error) {
    if (error instanceof BladeBusinessError && error.code === MAIL_ERROR_CODES.channelConflict) {
      await loadChannels();
    }
  } finally {
    actionBusyId.value = '';
  }
};

const handleRowAction = (key: string, row: MailChannel) => {
  if (key === 'activate') {
    void handleActivateChannel(row);
    return;
  }
  if (key === 'deactivate') {
    void handleDeactivateChannel(row);
    return;
  }
  if (key === 'diagnose') {
    emit('open-diagnostic', { channel: row });
  }
};

const handleChannelSaved = async () => {
  await loadChannels();
  emit('refresh-overview');
};

const handleChannelReloaded = (latest: MailChannel) => {
  const index = channels.value.findIndex(item => item.id === latest.id);
  if (index >= 0) {
    channels.value.splice(index, 1, latest);
  } else {
    void loadChannels();
  }
};

const refresh = async () => {
  if (props.overview?.channelMode) {
    policyDraft.value = { channelMode: props.overview.channelMode };
    markPolicyClean(policyDraft.value);
  }
  await loadChannels();
};

onMounted(() => {
  void loadChannels();
});

defineExpose({
  refresh,
  isDirty: policyDirty,
});
</script>

<style scoped lang="scss">
.mail-channel-panel {
  display: flex;
  flex-direction: column;
  gap: var(--saber-space-5);
  min-width: 0;
}

.mail-channel-panel__card {
  display: flex;
  flex-direction: column;
  gap: var(--saber-space-5);
  padding: var(--saber-space-5) var(--saber-space-6);
  border: 1px solid var(--saber-border);
  border-radius: var(--saber-radius-surface);
  background: var(--saber-surface);
  min-width: 0;
}

.mail-channel-panel__card-header {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: var(--saber-space-4);
  flex-wrap: wrap;
}

.mail-channel-panel__card-heading {
  min-width: 0;
  flex: 1 1 auto;
}

.mail-channel-panel__card-title-row {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--saber-space-2);
}

.mail-channel-panel__card-title {
  margin: 0;
  color: var(--saber-text-primary);
  font-size: var(--saber-font-size-lg);
  font-weight: 600;
  line-height: var(--saber-line-height-tight);
}

.mail-channel-panel__card-desc {
  margin: var(--saber-space-1) 0 0;
  color: var(--saber-text-secondary);
  font-size: var(--saber-font-size-sm);
  line-height: var(--saber-line-height-normal);
}

.mail-channel-panel__card-actions {
  display: flex;
  align-items: center;
  gap: var(--saber-space-2);
  flex-wrap: wrap;
}

.mail-channel-panel__policy-block {
  display: flex;
  flex-direction: column;
  gap: var(--saber-space-3);
}

.mail-channel-panel__policy-label {
  color: var(--saber-text-primary);
  font-size: var(--saber-font-size-sm);
  font-weight: 600;
}

.mail-channel-panel__mode-grid {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: var(--saber-space-3);
}

.mail-channel-panel__mode-option {
  display: flex;
  flex-direction: column;
  gap: var(--saber-space-2);
  padding: var(--saber-space-4);
  border: 1px solid var(--saber-border);
  border-radius: var(--saber-radius-control);
  background: var(--saber-surface);
  color: var(--saber-text-primary);
  text-align: left;
  cursor: pointer;
  transition:
    border-color var(--saber-motion-fast) ease,
    background-color var(--saber-motion-fast) ease;

  &:hover:not(:disabled) {
    border-color: var(--saber-border-strong);
    background: var(--saber-surface-muted);
  }

  &.is-selected {
    border-color: var(--saber-settings-accent-border);
    background: var(--saber-settings-accent-soft);
  }

  &.is-disabled,
  &:disabled {
    opacity: 0.56;
    cursor: not-allowed;
  }
}

.mail-channel-panel__mode-top {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--saber-space-2);
}

.mail-channel-panel__mode-title {
  color: var(--saber-text-primary);
  font-size: var(--saber-font-size-sm);
  font-weight: 600;
  line-height: var(--saber-line-height-tight);
}

.mail-channel-panel__mode-dot {
  width: 10px;
  height: 10px;
  flex: 0 0 auto;
  border: 2px solid var(--saber-border-strong);
  border-radius: var(--saber-radius-round);
  background: transparent;
}

.mail-channel-panel__mode-option.is-selected .mail-channel-panel__mode-dot {
  border-color: var(--el-color-primary);
  background: var(--el-color-primary);
}

.mail-channel-panel__mode-desc {
  margin: 0;
  color: var(--saber-text-secondary);
  font-size: var(--saber-font-size-xs);
  line-height: var(--saber-line-height-normal);
}

.mail-channel-panel__policy-hint {
  margin: 0;
  color: var(--saber-text-tertiary);
  font-size: var(--saber-font-size-xs);
  line-height: var(--saber-line-height-normal);
}

.mail-channel-panel__policy-bar {
  display: flex;
  align-items: center;
  justify-content: flex-end;
  gap: var(--saber-space-2);
  padding-top: var(--saber-space-2);
  border-top: 1px solid var(--saber-border);
}

.mail-channel-panel__tag-group {
  display: inline-flex;
  align-items: center;
  flex-wrap: wrap;
  gap: var(--saber-space-2);
}

.mail-channel-panel__provider-filter {
  width: 160px;
}

.mail-channel-panel__list-subtitle {
  margin: 0 0 var(--saber-space-3);
  color: var(--saber-text-secondary);
  font-size: var(--saber-font-size-sm);
  line-height: var(--saber-line-height-normal);
}

.mail-channel-panel__cell-stack {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: var(--saber-space-1);
  min-width: 0;
}

.mail-channel-panel__cell-primary {
  color: var(--saber-text-primary);
  font-weight: 500;
  line-height: var(--saber-line-height-tight);
  overflow-wrap: anywhere;
}

.mail-channel-panel__cell-sub {
  color: var(--saber-text-tertiary);
  font-size: var(--saber-font-size-xs);
  line-height: var(--saber-line-height-tight);
  overflow-wrap: anywhere;
}

.mail-channel-panel__empty-desc {
  margin: var(--saber-space-1) 0 0;
  color: var(--saber-text-tertiary);
  font-size: var(--saber-font-size-xs);
}

@media (max-width: 900px) {
  .mail-channel-panel__mode-grid {
    grid-template-columns: minmax(0, 1fr);
  }
}

@media (max-width: 767px) {
  .mail-channel-panel__card {
    padding: var(--saber-space-4);
  }

  .mail-channel-panel__provider-filter {
    width: 100%;
  }
}
</style>
