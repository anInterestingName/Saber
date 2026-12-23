<template>
  <page-container
    layout="workspace"
    :title="t('notif.delivery.title')"
    :description="t('notif.delivery.description')"
    :show-breadcrumb="false"
  >
    <template v-if="canView" #status>
      <status-tag
        v-if="!canReplay"
        tone="neutral"
        :label="t('notif.delivery.readOnlyBadge')"
      />
    </template>

    <template v-if="canView" #actions>
      <el-button :icon="Refresh" :loading="loading" @click="refresh">
        {{ t('common.refresh') }}
      </el-button>
    </template>

    <template v-if="canView" #tabs>
      <status-tabs
        v-model="activeStatus"
        :items="statusTabItems"
        :disabled="loading"
        @change="handleStatusTabChange"
      />
    </template>

    <el-result
      v-if="!canView"
      icon="warning"
      :title="t('notif.delivery.noPermissionTitle')"
      :sub-title="t('notif.delivery.noPermissionDesc')"
    />

    <div v-else class="notif-delivery-page">
      <search-panel
        :model="searchForm"
        :loading="loading"
        @search="handleSearch"
        @reset="handleReset"
      >
        <el-col :xs="24" :sm="12" :md="6">
          <el-form-item :label="t('notif.delivery.search.channel')" prop="channel">
            <el-select
              v-model="searchForm.channel"
              clearable
              :placeholder="t('notif.delivery.search.channelPlaceholder')"
            >
              <el-option value="INBOX" :label="t('notif.delivery.channels.INBOX')" />
              <el-option value="EMAIL" :label="t('notif.delivery.channels.EMAIL')" />
              <el-option value="WEBHOOK" :label="t('notif.delivery.channels.WEBHOOK')" />
              <el-option value="NOTICE" :label="t('notif.delivery.channels.NOTICE')" />
            </el-select>
          </el-form-item>
        </el-col>
        <el-col :xs="24" :sm="12" :md="6">
          <el-form-item :label="t('notif.delivery.search.eventCode')" prop="event_code">
            <el-select
              v-model="searchForm.event_code"
              clearable
              filterable
              :placeholder="t('notif.delivery.search.eventCodePlaceholder')"
            >
              <el-option
                v-for="option in eventCodeOptions"
                :key="option.value"
                :value="option.value"
                :label="option.label"
              />
            </el-select>
          </el-form-item>
        </el-col>
        <el-col :xs="24" :sm="24" :md="10">
          <el-form-item :label="t('notif.delivery.search.timeRange')" data-search-prop="time_range">
            <el-date-picker
              v-model="timeRange"
              type="datetimerange"
              format="YYYY-MM-DD HH:mm:ss"
              value-format="YYYY-MM-DD HH:mm:ss"
              :start-placeholder="t('notif.delivery.search.startTime')"
              :end-placeholder="t('notif.delivery.search.endTime')"
              clearable
              class="notif-delivery-date-picker"
            />
          </el-form-item>
        </el-col>
      </search-panel>

      <list-panel
        :selected-count="selectedRows.length"
        :failed="listFailed"
        :loading="loading"
        @clear-selection="clearSelection"
        @retry="refresh"
      >
        <template #actions>
          <el-button
            v-if="canReplay"
            type="primary"
            plain
            :icon="RefreshRight"
            :loading="replaying"
            :disabled="loading || replaying || selectedRows.length === 0"
            @click="handleBatchReplay"
          >
            {{
              selectedRows.length > 0
                ? t('notif.delivery.actions.batchReplayCount', { count: selectedRows.length })
                : t('notif.delivery.actions.batchReplay')
            }}
          </el-button>
        </template>

        <el-table
          ref="tableRef"
          v-loading="loading"
          :data="data"
          row-key="id"
          @selection-change="handleSelectionChange"
        >
          <el-table-column
            v-if="canReplay"
            type="selection"
            fixed="left"
            width="48"
            :selectable="isRowSelectable"
          />

          <el-table-column :label="t('notif.delivery.columns.eventCode')" min-width="210">
            <template #default="{ row }">
              <div class="notif-delivery-event">
                <button
                  type="button"
                  class="saber-table-link notif-delivery-event__link saber-mono"
                  @click="openDetailDrawer(row as DeliveryLog)"
                >
                  {{ row.event_code || row.id }}
                </button>
                <span v-if="row.trace_id" class="notif-delivery-event__sub saber-mono">
                  {{ row.trace_id }}
                </span>
              </div>
            </template>
          </el-table-column>

          <el-table-column :label="t('notif.delivery.columns.channel')" min-width="110">
            <template #default="{ row }">
              <status-tag variant="category" :label="channelLabel(row.channel)" />
            </template>
          </el-table-column>

          <el-table-column
            :label="t('notif.delivery.columns.target')"
            min-width="180"
            show-overflow-tooltip
          >
            <template #default="{ row }">
              <span class="saber-mono">{{ row.target_masked || '—' }}</span>
            </template>
          </el-table-column>

          <el-table-column :label="t('notif.delivery.columns.status')" min-width="120">
            <template #default="{ row }">
              <status-tag
                :tone="statusTone(row.delivery_status)"
                :label="statusLabel(row.delivery_status)"
              />
            </template>
          </el-table-column>

          <el-table-column
            :label="t('notif.delivery.columns.reason')"
            min-width="220"
            show-overflow-tooltip
          >
            <template #default="{ row }">
              <span>{{ formatRowReason(row as DeliveryLog) }}</span>
            </template>
          </el-table-column>

          <el-table-column :label="t('notif.delivery.columns.retryCount')" min-width="100">
            <template #default="{ row }">
              <span class="saber-mono">{{ row.retry_count }}</span>
            </template>
          </el-table-column>

          <el-table-column :label="t('notif.delivery.columns.lastAttemptAt')" min-width="180">
            <template #default="{ row }">
              <span class="saber-mono">{{ row.last_attempt_at || row.create_time || '—' }}</span>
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
                :actions="buildRowActions(row as DeliveryLog)"
                @action="key => handleRowAction(key, row as DeliveryLog)"
              />
            </template>
          </el-table-column>

          <template #empty>
            <el-empty :description="t('notif.delivery.empty')" :image-size="72" />
          </template>
        </el-table>

        <template #footer>
          <list-pagination
            v-model:current-page="page.currentPage"
            v-model:page-size="page.pageSize"
            :total="page.total"
            :disabled="loading"
            @change="handlePageChange"
          />
        </template>
      </list-panel>
    </div>

    <delivery-detail-drawer
      v-model="detailDrawerVisible"
      :delivery-id="selectedDeliveryId"
      :can-replay="canReplay"
      :replaying="replaying"
      :reload-key="detailReloadKey"
      @replay="handleSingleReplay"
    />

    <batch-result-dialog
      v-model="batchResultVisible"
      :title="t('notif.delivery.replay.resultTitle')"
      :subtitle="t('notif.delivery.replay.resultSubtitle')"
      :total="batchResultTotal"
      :success-count="batchResultSucceeded"
      :items="batchFailedItems"
      :target-label="t('notif.delivery.replay.targetColumn')"
      :reason-label="t('notif.delivery.replay.reasonColumn')"
      :retrying="replaying"
      show-retry
      :retry-handler="handleRetryFailedBatch"
    />
  </page-container>
</template>

<script setup lang="ts">
import { computed, onMounted, reactive, ref, watch } from 'vue';
import { storeToRefs } from 'pinia';
import { useI18n } from 'vue-i18n';
import dayjs from 'dayjs';
import { Refresh, RefreshRight, View } from '@element-plus/icons-vue';
import type { TableInstance } from 'element-plus';
import {
  isReplayableDeliveryStatus,
  listDeliveryLogs,
  MAX_REPLAY_BATCH_SIZE,
  replayDeliveries,
  type DeliveryLog,
  type DeliveryStatus,
  type ListDeliveryLogsQuery,
} from '@/api/notif/delivery';
import BatchResultDialog, {
  type BatchResultItem,
} from '@/components/batch-result-dialog/main.vue';
import ListPagination from '@/components/list-pagination/main.vue';
import ListPanel from '@/components/list-panel/main.vue';
import PageContainer from '@/components/page-container/main.vue';
import RowActions, { type RowActionItem } from '@/components/row-actions/main.vue';
import SearchPanel from '@/components/search-panel/main.vue';
import StatusTabs from '@/components/status-tabs/main.vue';
import StatusTag from '@/components/status-tag/main.vue';
import { usePagedList } from '@/composables/usePagedList';
import { useTableSelection } from '@/composables/useTableSelection';
import { useUserStore } from '@/store/user';
import type { StatusTabItem, StatusTone } from '@/types/primitives';
import {
  confirmAction,
  notifyAction,
  showSuccessMessage,
  showWarningMessage,
} from '@/utils/feedback';
import DeliveryDetailDrawer from './components/delivery-detail-drawer.vue';

const KNOWN_EVENT_CODES = [
  'commerce.refund.pending',
  'commerce.refund.result',
  'commerce.direct_purchase.fallback',
  'security.account.alert',
  'desk.notice.published',
] as const;

const toRfc3339 = (raw?: string): string => {
  if (!raw || !raw.trim()) return '';
  const parsed = dayjs(raw);
  return parsed.isValid() ? parsed.toISOString() : '';
};

const { t, te } = useI18n();
const { permission } = storeToRefs(useUserStore());

const canView = computed(() => permission.value?.['notif:delivery:view'] === true);
const canReplay = computed(() => permission.value?.['notif:delivery:replay'] === true);

const eventCodeOptions = computed(() =>
  KNOWN_EVENT_CODES.map(code => {
    const key = `notif.webhook.eventNames.${code}`;
    return {
      value: code,
      label: te(key) ? `${t(key)} (${code})` : code,
    };
  })
);

const activeStatus = ref<string>('');
const timeRange = ref<[string, string] | null>(null);
const searchForm = reactive<ListDeliveryLogsQuery>({
  channel: '',
  event_code: '',
  delivery_status: '',
});

const tableRef = ref<TableInstance>();
const detailDrawerVisible = ref(false);
const selectedDeliveryId = ref<string>();
const detailReloadKey = ref(0);

const replaying = ref(false);
const replayingRowId = ref('');
const batchResultVisible = ref(false);
const batchResultTotal = ref(0);
const batchResultSucceeded = ref(0);
const batchFailedItems = ref<BatchResultItem[]>([]);

const createInitialQuery = (): ListDeliveryLogsQuery => ({
  channel: '',
  event_code: '',
  delivery_status: '',
  start_time: '',
  end_time: '',
});

const {
  data,
  page,
  loading,
  failed: listFailed,
  load,
  search,
  reset,
  refresh,
  handlePageChange,
} = usePagedList<
  DeliveryLog,
  ListDeliveryLogsQuery,
  Awaited<ReturnType<typeof listDeliveryLogs>>
>({
  fetcher: (current, size, query, signal) =>
    listDeliveryLogs(current, size, query, { silentError: true, signal }),
  resolveResponse: res => ({
    records: res.records,
    total: res.total,
  }),
  createInitialQuery,
  initialPageSize: 20,
});

const { selectedRows, handleSelectionChange, clearSelection } =
  useTableSelection<DeliveryLog>(undefined, tableRef);

watch(data, () => {
  clearSelection();
}, { flush: 'post' });

const statusTabItems = computed<StatusTabItem[]>(() => [
  {
    name: '',
    label: t('notif.delivery.tabs.all'),
    tone: 'neutral',
    count: activeStatus.value === '' && !listFailed.value ? page.value.total : undefined,
  },
  {
    name: 'SENT',
    label: t('notif.delivery.statuses.SENT'),
    tone: 'success',
    count: activeStatus.value === 'SENT' && !listFailed.value ? page.value.total : undefined,
  },
  {
    name: 'SUPPRESSED',
    label: t('notif.delivery.statuses.SUPPRESSED'),
    tone: 'neutral',
    count:
      activeStatus.value === 'SUPPRESSED' && !listFailed.value ? page.value.total : undefined,
  },
  {
    name: 'FAILED',
    label: t('notif.delivery.statuses.FAILED'),
    tone: 'warning',
    highlight: true,
    count: activeStatus.value === 'FAILED' && !listFailed.value ? page.value.total : undefined,
  },
  {
    name: 'DEAD_LETTER',
    label: t('notif.delivery.statuses.DEAD_LETTER'),
    tone: 'danger',
    highlight: true,
    count:
      activeStatus.value === 'DEAD_LETTER' && !listFailed.value ? page.value.total : undefined,
  },
]);

const statusTone = (status: string): StatusTone => {
  if (status === 'SENT') return 'success';
  if (status === 'FAILED') return 'warning';
  if (status === 'DEAD_LETTER') return 'danger';
  if (status === 'PENDING') return 'info';
  return 'neutral';
};

const statusLabel = (status: string): string => {
  const key = `notif.delivery.statuses.${status}`;
  return te(key) ? t(key) : status || '—';
};

const channelLabel = (channel: string): string => {
  const key = `notif.delivery.channels.${channel}`;
  return te(key) ? t(key) : channel || '—';
};

const formatRowReason = (row: DeliveryLog): string => {
  if (row.suppress_reason) {
    const key = `notif.delivery.suppressReasons.${row.suppress_reason}`;
    return te(key) ? t(key) : row.suppress_reason;
  }
  if (row.error_code && row.error_message) {
    return `[${row.error_code}] ${row.error_message}`;
  }
  return row.error_message || row.error_code || '—';
};

const isRowSelectable = (row: DeliveryLog): boolean =>
  canReplay.value && isReplayableDeliveryStatus(row.delivery_status);

const buildQuery = (): ListDeliveryLogsQuery => ({
  channel: searchForm.channel || '',
  event_code: searchForm.event_code?.trim() || '',
  delivery_status: (activeStatus.value as DeliveryStatus | '') || '',
  start_time: toRfc3339(timeRange.value?.[0]),
  end_time: toRfc3339(timeRange.value?.[1]),
});

const handleStatusTabChange = (status: string) => {
  activeStatus.value = status;
  searchForm.delivery_status = status as DeliveryStatus | '';
  void search(buildQuery());
};

const handleSearch = () => {
  void search(buildQuery());
};

const handleReset = () => {
  searchForm.channel = '';
  searchForm.event_code = '';
  searchForm.delivery_status = '';
  activeStatus.value = '';
  timeRange.value = null;
  void reset();
};

const openDetailDrawer = (row: DeliveryLog) => {
  selectedDeliveryId.value = row.id;
  detailDrawerVisible.value = true;
};

const executeReplay = async (targetIds: string[], labelMap: Map<string, string>) => {
  if (!canReplay.value || replaying.value || targetIds.length === 0) return;
  if (targetIds.length > MAX_REPLAY_BATCH_SIZE) {
    showWarningMessage(
      t('notif.delivery.replay.batchLimitExceeded', { max: MAX_REPLAY_BATCH_SIZE })
    );
    return;
  }

  replaying.value = true;
  if (targetIds.length === 1) {
    replayingRowId.value = targetIds[0];
  }
  try {
    const res = await replayDeliveries(targetIds);
    const failedList: BatchResultItem[] = res.results
      .filter(item => !item.ok)
      .map(item => ({
        id: item.id,
        label: labelMap.get(item.id),
        reason: item.error_message || statusLabel(item.status) || t('common.operationFailed'),
      }));

    batchResultTotal.value = targetIds.length;
    batchResultSucceeded.value = res.succeeded;
    batchFailedItems.value = failedList;

    if (failedList.length === 0) {
      batchResultVisible.value = false;
      showSuccessMessage(
        t('notif.delivery.replay.allSucceeded', { count: res.succeeded || targetIds.length })
      );
    } else {
      batchResultVisible.value = true;
      notifyAction({
        key: 'notif-delivery-replay-partial',
        title: t('notif.delivery.replay.partialTitle'),
        message: t('notif.delivery.replay.partialMessage', {
          succeeded: res.succeeded,
          failed: failedList.length,
        }),
        type: 'warning',
        duration: 0,
        actions: [
          {
            label: t('notif.delivery.replay.viewDetails'),
            onClick: () => {
              batchResultVisible.value = true;
            },
          },
        ],
      });
    }

    const attemptedIds = new Set(targetIds);
    if (
      detailDrawerVisible.value &&
      selectedDeliveryId.value &&
      attemptedIds.has(selectedDeliveryId.value)
    ) {
      detailReloadKey.value += 1;
    }

    clearSelection();
    await refresh();
  } catch {
    // Axios 统一提示错误，保留选择与当前页状态。
  } finally {
    replaying.value = false;
    replayingRowId.value = '';
  }
};

const handleSingleReplay = async (row: DeliveryLog) => {
  if (!canReplay.value || !isReplayableDeliveryStatus(row.delivery_status) || replaying.value) {
    return;
  }
  const confirmed = await confirmAction({
    title: t('notif.delivery.replay.confirmTitle'),
    message: t('notif.delivery.replay.confirmSingleMessage', {
      id: row.id,
      event: row.event_code,
    }),
    confirmText: t('notif.delivery.actions.replay'),
    cancelText: t('common.cancel'),
  });
  if (!confirmed) return;
  const labelMap = new Map<string, string>([[row.id, row.event_code]]);
  await executeReplay([row.id], labelMap);
};

const handleBatchReplay = async () => {
  if (!canReplay.value || replaying.value) return;
  const replayable = selectedRows.value.filter(row =>
    isReplayableDeliveryStatus(row.delivery_status)
  );
  if (replayable.length === 0) {
    showWarningMessage(t('notif.delivery.replay.selectReplayable'));
    return;
  }
  if (replayable.length > MAX_REPLAY_BATCH_SIZE) {
    showWarningMessage(
      t('notif.delivery.replay.batchLimitExceeded', { max: MAX_REPLAY_BATCH_SIZE })
    );
    return;
  }
  const confirmed = await confirmAction({
    title: t('notif.delivery.replay.confirmTitle'),
    message: t('notif.delivery.replay.confirmBatchMessage', { count: replayable.length }),
    confirmText: t('notif.delivery.actions.replay'),
    cancelText: t('common.cancel'),
  });
  if (!confirmed) return;
  const labelMap = new Map<string, string>(replayable.map(row => [row.id, row.event_code]));
  await executeReplay(
    replayable.map(row => row.id),
    labelMap
  );
};

const handleRetryFailedBatch = async () => {
  if (!batchFailedItems.value.length) return;
  const labelMap = new Map<string, string>(
    batchFailedItems.value.map(item => [item.id, item.label || item.id])
  );
  await executeReplay(
    batchFailedItems.value.map(item => item.id),
    labelMap
  );
};

const buildRowActions = (row: DeliveryLog): RowActionItem[] => {
  const actions: RowActionItem[] = [
    {
      key: 'view',
      label: t('notif.delivery.actions.view'),
      icon: View,
    },
  ];
  if (canReplay.value && isReplayableDeliveryStatus(row.delivery_status)) {
    actions.push({
      key: 'replay',
      label: t('notif.delivery.actions.replay'),
      icon: RefreshRight,
      loading: replayingRowId.value === row.id,
    });
  }
  return actions;
};

const handleRowAction = (actionKey: string, row: DeliveryLog) => {
  if (actionKey === 'view') {
    openDetailDrawer(row);
    return;
  }
  if (actionKey === 'replay') {
    void handleSingleReplay(row);
  }
};

onMounted(() => {
  if (canView.value) {
    void load();
  }
});
</script>

<style scoped>
.notif-delivery-page {
  display: flex;
  flex-direction: column;
  gap: var(--saber-space-4);
}

.notif-delivery-date-picker {
  width: 100%;
}

.notif-delivery-event {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: var(--saber-space-1);
}

.notif-delivery-event__link {
  padding: 0;
  border: 0;
  background: transparent;
  font-size: var(--saber-font-size-sm);
  font-weight: 500;
  text-align: left;
  cursor: pointer;
}

.notif-delivery-event__sub {
  font-size: var(--saber-font-size-xs);
  color: var(--saber-text-tertiary);
}
</style>
