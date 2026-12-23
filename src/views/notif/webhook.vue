<template>
  <page-container
    layout="workspace"
    :title="t('notif.webhook.title')"
    :description="t('notif.webhook.description')"
    :show-breadcrumb="false"
  >
    <template v-if="canView" #status>
      <div class="notif-wh-status">
        <el-tag type="info" effect="plain" class="saber-mono">
          {{ t('notif.webhook.tenantBadge', { tenant: tenantLabel }) }}
        </el-tag>
        <status-tag
          v-if="!canEdit"
          tone="neutral"
          :label="t('notif.webhook.readOnlyBadge')"
        />
      </div>
    </template>

    <template v-if="canView" #actions>
      <el-button :icon="Refresh" :loading="loading" @click="loadChannels">
        {{ t('common.refresh') }}
      </el-button>
      <el-button
        v-if="canTest && records.length > 0"
        :icon="Connection"
        @click="openTestDialog()"
      >
        {{ t('notif.webhook.actions.test') }}
      </el-button>
      <el-button v-if="canEdit" type="primary" :icon="Plus" @click="openCreate">
        {{ t('notif.webhook.actions.create') }}
      </el-button>
    </template>

    <el-result
      v-if="!canView"
      icon="warning"
      :title="t('notif.webhook.noPermissionTitle')"
      :sub-title="t('notif.webhook.noPermissionDesc')"
    />

    <div v-else class="notif-wh-page">
      <search-panel
        :model="query"
        :loading="loading"
        @search="handleSearch"
        @reset="handleReset"
      >
        <el-col :xs="24" :sm="12" :md="6">
          <el-form-item :label="t('notif.webhook.search.driver')" prop="driver">
            <el-select
              v-model="query.driver"
              clearable
              :placeholder="t('notif.webhook.search.driverPlaceholder')"
            >
              <el-option
                v-for="driver in WEBHOOK_DRIVERS"
                :key="driver"
                :value="driver"
                :label="driverLabel(driver)"
              />
            </el-select>
          </el-form-item>
        </el-col>
        <el-col :xs="24" :sm="12" :md="6">
          <el-form-item :label="t('notif.webhook.search.status')" prop="status">
            <el-select
              v-model="query.status"
              clearable
              :placeholder="t('notif.webhook.search.statusPlaceholder')"
            >
              <el-option
                :value="WEBHOOK_STATUS_ENABLED"
                :label="t('notif.webhook.status.enabled')"
              />
              <el-option
                :value="WEBHOOK_STATUS_DISABLED"
                :label="t('notif.webhook.status.disabled')"
              />
            </el-select>
          </el-form-item>
        </el-col>
      </search-panel>

      <list-panel :failed="failed" :loading="loading" @retry="loadChannels">
        <el-table v-loading="loading" :data="records" row-key="id">
          <el-table-column :label="t('notif.webhook.columns.name')" min-width="200">
            <template #default="{ row }">
              <div class="notif-wh-name">
                <button
                  type="button"
                  class="saber-table-link notif-wh-name__link"
                  @click="openEditor(row as WebhookChannel)"
                >
                  {{ row.name }}
                </button>
                <div class="notif-wh-name__meta">
                  <status-tag
                    v-if="row.secret_configured"
                    tone="neutral"
                    :dot="false"
                    :label="t('notif.webhook.security.secretConfigured')"
                  />
                  <status-tag
                    v-if="row.custom_headers_configured"
                    tone="neutral"
                    :dot="false"
                    :label="t('notif.webhook.security.headersConfigured')"
                  />
                </div>
              </div>
            </template>
          </el-table-column>

          <el-table-column :label="t('notif.webhook.columns.driver')" min-width="140">
            <template #default="{ row }">
              <status-tag variant="category" :label="driverLabel(row.driver)" />
            </template>
          </el-table-column>

          <el-table-column :label="t('notif.webhook.columns.endpoint')" min-width="200">
            <template #default="{ row }">
              <span class="saber-mono notif-wh-endpoint">
                {{ row.endpoint_host_masked || '—' }}
              </span>
            </template>
          </el-table-column>

          <el-table-column :label="t('notif.webhook.columns.events')" min-width="130">
            <template #default="{ row }">
              <status-tag
                variant="category"
                :label="eventsSummary(row as WebhookChannel)"
              />
            </template>
          </el-table-column>

          <el-table-column :label="t('notif.webhook.columns.status')" min-width="110">
            <template #default="{ row }">
              <status-tag
                :tone="row.status === WEBHOOK_STATUS_ENABLED ? 'success' : 'neutral'"
                :label="
                  t(
                    row.status === WEBHOOK_STATUS_ENABLED
                      ? 'notif.webhook.status.enabled'
                      : 'notif.webhook.status.disabled'
                  )
                "
              />
            </template>
          </el-table-column>

          <el-table-column :label="t('notif.webhook.columns.lastTest')" min-width="150">
            <template #default="{ row }">
              <el-tooltip
                v-if="row.last_test_summary"
                :content="row.last_test_summary"
                placement="top"
              >
                <span class="notif-wh-test-wrap">
                  <status-tag
                    :tone="lastTestTone(row as WebhookChannel)"
                    :label="lastTestLabel(row as WebhookChannel)"
                  />
                </span>
              </el-tooltip>
              <status-tag
                v-else
                :tone="lastTestTone(row as WebhookChannel)"
                :label="lastTestLabel(row as WebhookChannel)"
              />
            </template>
          </el-table-column>

          <el-table-column :label="t('notif.webhook.columns.version')" min-width="88">
            <template #default="{ row }">
              <span class="saber-mono">v{{ row.lock_version }}</span>
            </template>
          </el-table-column>

          <el-table-column :label="t('notif.webhook.columns.updateTime')" min-width="180">
            <template #default="{ row }">
              <span class="saber-mono">{{ row.update_time || '—' }}</span>
            </template>
          </el-table-column>

          <el-table-column
            :label="t('common.actions')"
            fixed="right"
            align="center"
            width="104"
          >
            <template #default="{ row }">
              <row-actions
                :actions="buildRowActions(row as WebhookChannel)"
                @action="key => handleRowAction(key, row as WebhookChannel)"
              />
            </template>
          </el-table-column>

          <template #empty>
            <el-empty :description="t('notif.webhook.empty')" :image-size="72" />
          </template>
        </el-table>
      </list-panel>
    </div>

    <webhook-editor-drawer
      v-model="editorVisible"
      :channel="selectedChannel"
      :can-edit="canEdit"
      @saved="handleChannelSaved"
    />

    <webhook-test-dialog
      v-model="testDialogVisible"
      :channels="records"
      :initial-channel-id="testChannelId"
      @tested="loadChannels"
    />
  </page-container>
</template>

<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, reactive, ref } from 'vue';
import { useI18n } from 'vue-i18n';
import { storeToRefs } from 'pinia';
import { Connection, Delete, Edit, Plus, Refresh, View } from '@element-plus/icons-vue';
import { BladeBusinessError } from '@/axios';
import ListPanel from '@/components/list-panel/main.vue';
import PageContainer from '@/components/page-container/main.vue';
import RowActions, { type RowActionItem } from '@/components/row-actions/main.vue';
import SearchPanel from '@/components/search-panel/main.vue';
import StatusTag from '@/components/status-tag/main.vue';
import {
  deleteWebhookChannel,
  listWebhookChannels,
  NOTIF_WEBHOOK_CONFLICT_CODE,
  WEBHOOK_DRIVERS,
  WEBHOOK_STATUS_DISABLED,
  WEBHOOK_STATUS_ENABLED,
  type ListWebhookChannelsQuery,
  type WebhookChannel,
  type WebhookDriver,
  type WebhookStatus,
} from '@/api/notif/webhook';
import { useUserStore } from '@/store/user';
import {
  confirmAction,
  showErrorMessage,
  showSuccessMessage,
} from '@/utils/feedback';
import { getAuthSession } from '@/utils/session';
import WebhookEditorDrawer from './components/webhook-editor-drawer.vue';
import WebhookTestDialog from './components/webhook-test-dialog.vue';

const { t } = useI18n();
const { permission } = storeToRefs(useUserStore());

const canView = computed(() => permission.value?.['notif:webhook:view'] === true);
const canEdit = computed(() => permission.value?.['notif:webhook:edit'] === true);
const canTest = computed(() => permission.value?.['notif:webhook:test'] === true);
const tenantLabel = computed(() => getAuthSession()?.tenantId || '—');

const query = reactive<{ driver: WebhookDriver | ''; status: WebhookStatus | '' }>({
  driver: '',
  status: '',
});
const appliedQuery = ref<ListWebhookChannelsQuery>({});
const records = ref<WebhookChannel[]>([]);
const loading = ref(false);
const failed = ref(false);
const deletingId = ref('');

const editorVisible = ref(false);
const selectedChannel = ref<WebhookChannel | null>(null);

const testDialogVisible = ref(false);
const testChannelId = ref('');

let loadSeq = 0;
let activeController: AbortController | null = null;

const driverLabel = (driver: WebhookDriver): string => {
  const map: Record<WebhookDriver, string> = {
    FEISHU: t('notif.webhook.drivers.FEISHU'),
    DINGTALK: t('notif.webhook.drivers.DINGTALK'),
    WECOM: t('notif.webhook.drivers.WECOM'),
    GENERIC_WEBHOOK: t('notif.webhook.drivers.GENERIC_WEBHOOK'),
  };
  return map[driver] || driver;
};

const eventsSummary = (row: WebhookChannel): string =>
  row.event_codes.length > 0
    ? t('notif.webhook.events.countBadge', { count: row.event_codes.length })
    : t('notif.webhook.events.allEventsBadge');

const lastTestTone = (row: WebhookChannel): 'success' | 'danger' | 'neutral' => {
  if (row.last_test_ok === true) return 'success';
  if (row.last_test_ok === false) return 'danger';
  return 'neutral';
};

const lastTestLabel = (row: WebhookChannel): string => {
  if (row.last_test_ok === true) return t('notif.webhook.testStatus.ok');
  if (row.last_test_ok === false) return t('notif.webhook.testStatus.failed');
  return t('notif.webhook.testStatus.untested');
};

const loadChannels = async () => {
  if (!canView.value) return;
  activeController?.abort();
  const controller = new AbortController();
  activeController = controller;
  const seq = ++loadSeq;
  loading.value = true;
  failed.value = false;
  try {
    const list = await listWebhookChannels(appliedQuery.value, {
      silentError: true,
      signal: controller.signal,
    });
    if (seq !== loadSeq) return;
    records.value = list;
  } catch {
    if (seq !== loadSeq || controller.signal.aborted) return;
    records.value = [];
    failed.value = true;
  } finally {
    if (seq === loadSeq) {
      loading.value = false;
      if (activeController === controller) activeController = null;
    }
  }
};

const handleSearch = () => {
  appliedQuery.value = {
    driver: query.driver || '',
    status: query.status === '' ? 0 : query.status,
  };
  void loadChannels();
};

const handleReset = () => {
  query.driver = '';
  query.status = '';
  appliedQuery.value = {};
  void loadChannels();
};

const openCreate = () => {
  if (!canEdit.value) return;
  selectedChannel.value = null;
  editorVisible.value = true;
};

const openEditor = (row: WebhookChannel) => {
  selectedChannel.value = { ...row, event_codes: [...row.event_codes] };
  editorVisible.value = true;
};

const openTestDialog = (channelId = '') => {
  if (!canTest.value) return;
  testChannelId.value = channelId || records.value[0]?.id || '';
  testDialogVisible.value = true;
};

const handleDeleteRow = async (row: WebhookChannel) => {
  if (!canEdit.value || deletingId.value) return;
  const confirmed = await confirmAction({
    title: t('notif.webhook.delete.confirmTitle'),
    message: t('notif.webhook.delete.confirmMessage', { name: row.name }),
    type: 'warning',
    danger: true,
    confirmText: t('notif.webhook.actions.delete'),
    cancelText: t('common.cancel'),
  });
  if (!confirmed) return;

  deletingId.value = row.id;
  try {
    await deleteWebhookChannel(
      { id: row.id, lock_version: row.lock_version },
      { silentError: true }
    );
    showSuccessMessage(t('notif.webhook.delete.success'));
    await loadChannels();
  } catch (error) {
    if (error instanceof BladeBusinessError && error.code === NOTIF_WEBHOOK_CONFLICT_CODE) {
      showErrorMessage(t('notif.webhook.editor.conflictHint'));
      void loadChannels();
      return;
    }
    showErrorMessage(
      error instanceof BladeBusinessError ? error.message : t('common.operationFailed')
    );
  } finally {
    deletingId.value = '';
  }
};

const buildRowActions = (row: WebhookChannel): RowActionItem[] => {
  const actions: RowActionItem[] = [
    canEdit.value
      ? {
          key: 'edit',
          label: t('notif.webhook.actions.edit'),
          icon: Edit,
        }
      : {
          key: 'view',
          label: t('notif.webhook.actions.view'),
          icon: View,
        },
  ];
  if (canTest.value) {
    actions.push({
      key: 'test',
      label: t('notif.webhook.actions.test'),
      icon: Connection,
    });
  }
  if (canEdit.value) {
    actions.push({
      key: 'delete',
      label: t('notif.webhook.actions.delete'),
      icon: Delete,
      danger: true,
      loading: deletingId.value === row.id,
    });
  }
  return actions;
};

const handleRowAction = (actionKey: string, row: WebhookChannel) => {
  if (actionKey === 'edit' || actionKey === 'view') {
    openEditor(row);
    return;
  }
  if (actionKey === 'test') {
    openTestDialog(row.id);
    return;
  }
  if (actionKey === 'delete') {
    void handleDeleteRow(row);
  }
};

const handleChannelSaved = (saved: WebhookChannel) => {
  const idx = records.value.findIndex(item => item.id === saved.id);
  if (idx >= 0) {
    records.value = records.value.map((item, index) => (index === idx ? saved : item));
  } else {
    void loadChannels();
  }
  if (selectedChannel.value && selectedChannel.value.id === saved.id) {
    selectedChannel.value = { ...saved, event_codes: [...saved.event_codes] };
  }
};

onMounted(() => {
  if (canView.value) {
    void loadChannels();
  }
});

onBeforeUnmount(() => {
  activeController?.abort();
});
</script>

<style scoped>
.notif-wh-status {
  display: inline-flex;
  align-items: center;
  flex-wrap: wrap;
  gap: var(--saber-space-2);
}

.notif-wh-page {
  display: flex;
  flex-direction: column;
  gap: var(--saber-space-4);
}

.notif-wh-name {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: var(--saber-space-1);
}

.notif-wh-name__link {
  padding: 0;
  border: 0;
  background: transparent;
  font-size: var(--saber-font-size-sm);
  font-weight: 500;
  text-align: left;
  cursor: pointer;
}

.notif-wh-name__meta {
  display: inline-flex;
  align-items: center;
  flex-wrap: wrap;
  gap: var(--saber-space-1);
}

.notif-wh-endpoint {
  color: var(--saber-text-secondary);
  font-size: var(--saber-font-size-xs);
  overflow-wrap: anywhere;
}

.notif-wh-test-wrap {
  display: inline-flex;
  align-items: center;
}
</style>
