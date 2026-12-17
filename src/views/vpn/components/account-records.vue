<template>
  <el-result
    v-if="panelId && !canView"
    icon="warning"
    :title="t('vpn.accountRecords.viewDenied')"
  />
  <template v-else>
    <metric-strip
      v-if="!panelId && canView"
      :active-key="statusFilter"
      :items="metricItems"
      @select="toggleStatusFilter"
    />

    <list-panel
      :compact="!!panelId"
      :failed="failed"
      :loading="loading"
      :error-text="t('vpn.accountRecords.listUnavailable')"
      @retry="reloadList"
    >
      <template v-if="$slots.actions" #actions>
        <slot name="actions" />
      </template>
      <template v-if="canView" #tools>
        <el-tooltip :content="t('common.refresh')" placement="top">
          <el-button
            circle
            :icon="Refresh"
            :loading="loading"
            :aria-label="t('common.refresh')"
            @click="refresh"
          />
        </el-tooltip>
      </template>

      <div v-if="canView && !panelId" class="account-filter-bar">
        <el-segmented
          v-model="statusFilter"
          :options="statusTabs"
          @change="handleStatusFilterChange"
        />
        <div class="account-filter-controls">
          <el-select
            v-if="panelOptions.length > 0 || panelFilter"
            v-model="panelFilter"
            clearable
            :placeholder="t('vpn.accountRecords.filterAllPanels')"
            class="account-panel-select"
            @change="handlePanelFilterChange"
          >
            <el-option v-for="pk in panelOptions" :key="pk" :label="pk" :value="pk" />
          </el-select>
          <el-input
            v-model.trim="keyword"
            :prefix-icon="Search"
            :placeholder="t('vpn.accountRecords.searchPlaceholder')"
            clearable
            class="account-search-input"
            @keyup.enter="triggerKeywordSearch"
            @clear="triggerKeywordSearch"
          />
          <el-button v-if="hasFilters" @click="clearFilters">
            {{ t('vpn.common.clearFilters') }}
          </el-button>
        </div>
      </div>

      <div v-if="canView">
        <el-table v-loading="loading" :data="rows" row-key="id">
          <template #empty>
            <span v-if="loading" role="status">{{ t('vpn.accountRecords.loading') }}</span>
            <div v-else-if="hasFilters" class="account-list-error">
              <span>{{ t('vpn.common.filterEmpty') }}</span>
              <el-button link type="primary" @click="clearFilters">
                {{ t('vpn.common.clearFilters') }}
              </el-button>
            </div>
            <span v-else>{{ t('vpn.accountRecords.empty') }}</span>
          </template>
          <el-table-column
            :label="t('vpn.accountRecords.accountCol')"
            min-width="175"
            show-overflow-tooltip
          >
            <template #default="{ row }">
              <strong class="account-name">
                <button
                  type="button"
                  class="saber-table-link"
                  @click="showDetail(row as VpnAccount)"
                >
                  {{ row.username }}
                </button>
              </strong>
              <span v-if="row.ownerUserId" class="account-meta saber-mono">
                ID: {{ row.ownerUserId }}
              </span>
            </template>
          </el-table-column>
          <el-table-column
            v-if="!panelId"
            key="panel"
            :label="t('vpn.accountRecords.panelCol')"
            min-width="130"
            show-overflow-tooltip
          >
            <template #default="{ row }">
              <el-tag v-if="row.panelKey" size="small" type="info" effect="plain" class="saber-mono">
                {{ row.panelKey }}
              </el-tag>
              <span v-else>—</span>
            </template>
          </el-table-column>
          <el-table-column :label="t('vpn.accountRecords.statusCol')" min-width="130">
            <template #default="{ row }">
              <div class="account-status-cell">
                <status-tag
                  :tone="statusTone(row.remoteState, row.snapshot, row.frozen)"
                  :label="statusText(row.remoteState, row.snapshot, row.frozen)"
                />
                <status-tag
                  v-if="row.frozen && row.remoteState !== 'available'"
                  tone="neutral"
                  :label="t('vpn.accountStatus.frozen')"
                />
              </div>
            </template>
          </el-table-column>
          <el-table-column
            key="plan"
            :label="t('vpn.accountRecords.planVersionCol')"
            min-width="165"
            show-overflow-tooltip
          >
            <template #default="{ row }">
              <span v-if="row.subscription">{{ planText(row as VpnAccount) }}</span>
              <span v-else class="account-meta">{{ t('vpn.accountRecords.manualAccountTag') }}</span>
            </template>
          </el-table-column>
          <el-table-column key="traffic" :label="t('vpn.accountRecords.trafficCol')" min-width="205">
            <template #default="{ row }">
              <vpn-traffic-meter
                :used-bytes="row.snapshot?.usedBytes"
                :quota-bytes="row.snapshot?.quotaBytes"
                :unavailable="row.remoteState !== 'available'"
                compact
              />
            </template>
          </el-table-column>
          <el-table-column key="expiry" :label="t('vpn.accountRecords.expiryCol')" min-width="175">
            <template #default="{ row }">
              <div class="account-expiry-cell">
                <span class="saber-mono">{{ dateText(row.snapshot?.expiresAt) }}</span>
                <status-tag
                  v-if="expiryBadge(row.snapshot?.expiresAt)"
                  :tone="expiryBadge(row.snapshot?.expiresAt)?.tone"
                  :label="expiryBadge(row.snapshot?.expiresAt)?.label"
                />
              </div>
            </template>
          </el-table-column>
          <el-table-column
            :label="t('common.actions')"
            fixed="right"
            align="center"
            width="96"
          >
            <template #default="{ row }">
              <row-actions
                :actions="buildRowActions(row as VpnAccount)"
                @action="key => handleRowAction(key, row as VpnAccount)"
              />
            </template>
          </el-table-column>
        </el-table>
      </div>

      <template v-if="canView" #footer>
        <list-pagination
          v-model:current-page="page.currentPage"
          v-model:page-size="page.pageSize"
          :page-sizes="[10, 20, 50]"
          :total="page.total"
          :disabled="loading || failed"
          @change="reloadList"
        />
      </template>
    </list-panel>
  </template>

  <detail-drawer
    :model-value="!!selected"
    :title="
      detailFailed
        ? t('vpn.accountRecords.detailTitle')
        : detail?.username || selected?.username || t('vpn.accountRecords.detailTitle')
    "
    :subtitle="detailSubtitle"
    class="vpn-account-drawer"
    size="sm"
    padding="compact"
    :loading="detailLoading"
    :failed="detailFailed"
    @update:model-value="closeDetail"
    @retry="retryDetail"
  >
    <template v-if="detail" #status>
      <status-tag
        :tone="statusTone(detail.remoteState, detail.snapshot, detail.frozen)"
        :label="statusText(detail.remoteState, detail.snapshot, detail.frozen)"
      />
      <status-tag
        v-if="detail.frozen && detail.remoteState !== 'available'"
        tone="neutral"
        :label="t('vpn.accountStatus.frozen')"
      />
    </template>

    <div v-if="detail" class="account-detail-overview">
      <section class="account-summary-card">
        <div class="account-summary-card__head">
          <span class="account-summary-card__title">{{ t('vpn.accountRecords.trafficCardTitle') }}</span>
          <status-tag
            v-if="expiryBadge(detail.snapshot?.expiresAt)"
            :tone="expiryBadge(detail.snapshot?.expiresAt)?.tone"
            :label="expiryBadge(detail.snapshot?.expiresAt)?.label"
          />
        </div>
        <vpn-traffic-meter
          :used-bytes="detail.snapshot?.usedBytes"
          :quota-bytes="detail.snapshot?.quotaBytes"
          :unavailable="detail.remoteState !== 'available'"
        />
      </section>

      <detail-section
        :title="t('vpn.accountRecords.infoSectionTitle')"
        variant="bordered"
        :columns="1"
      >
        <field-value :label="t('vpn.accountRecords.panelCol')">
          <el-tag v-if="detail.panelKey" size="small" type="info" class="account-panel-tag saber-mono">
            {{ detail.panelKey }}
          </el-tag>
          <span v-else>{{ panelName || '—' }}</span>
        </field-value>
        <field-value
          :label="t('vpn.accountRecords.ownerUserIdLabel')"
          :value="detail.ownerUserId"
          empty-text="—"
          mono
          copyable
        />
        <field-value
          :label="t('vpn.accountRecords.planVersionCol')"
          :value="planText(detail, t('vpn.accountRecords.noSubscription'))"
        />
        <field-value v-if="detail.frozen" :label="t('vpn.accountRecords.freezeStatusLabel')">
          <status-tag tone="neutral" :label="t('vpn.accountStatus.frozen')" />
        </field-value>
        <field-value
          v-if="detail.frozen"
          :label="t('vpn.accountRecords.freezeReasonLabel')"
          :value="detail.freezeReason"
          :empty-text="t('vpn.accountRecords.noFreezeReason')"
        />
      </detail-section>

      <detail-section
        :title="t('vpn.accountRecords.snapshotSectionTitle')"
        variant="bordered"
        :columns="1"
      >
        <field-value
          v-if="detail.frozen && detail.remoteState === 'available' && detail.snapshot"
          :label="t('vpn.accountRecords.panelSnapshotStatusLabel')"
        >
          <status-tag
            :tone="statusTone(detail.remoteState, detail.snapshot)"
            :label="statusText(detail.remoteState, detail.snapshot)"
          />
        </field-value>
        <field-value
          :label="t('vpn.accountRecords.usedTrafficLabel')"
          :value="formatBytes(detail.snapshot?.usedBytes)"
          mono
        />
        <field-value
          :label="t('vpn.accountRecords.quotaLabel')"
          :value="formatQuota(detail.snapshot?.quotaBytes)"
          mono
        />
        <field-value
          :label="t('vpn.accountRecords.expiryCol')"
          :value="dateText(detail.snapshot?.expiresAt)"
          mono
        />
      </detail-section>

      <detail-section
        v-if="detail.lifecycle?.hasActiveSubscription"
        :title="t('vpn.accountRecords.lifecycleSectionTitle')"
        variant="bordered"
        :columns="1"
      >
        <field-value
          :label="t('vpn.accountRecords.localServiceExpiryLabel')"
          :value="dateText(detail.lifecycle.localServiceExpiresAt || undefined)"
          mono
        />
        <field-value
          :label="t('vpn.accountRecords.currentCycleExpiryLabel')"
          :value="dateText(detail.lifecycle.currentCycleExpiresAt || undefined)"
          mono
        />
        <field-value
          :label="t('vpn.accountRecords.pendingRenewalsLabel')"
          :value="
            t('vpn.accountRecords.pendingRenewalsValue', {
              count: detail.lifecycle.pendingRenewalCount,
            })
          "
          mono
        />
        <field-value :label="t('vpn.accountRecords.scheduledDowngradeLabel')">
          <status-tag
            :tone="detail.lifecycle.hasScheduledDowngrade ? 'info' : 'neutral'"
            :label="
              detail.lifecycle.hasScheduledDowngrade
                ? t('vpn.accountRecords.scheduledDowngradeYes')
                : t('vpn.accountRecords.scheduledDowngradeNo')
            "
          />
        </field-value>
      </detail-section>

      <inline-hint
        v-if="detail.lifecycle?.expiryDrifted"
        tone="warning"
        :text="t('vpn.accountRecords.expiryDriftedHint')"
      />
      <inline-hint
        v-if="detail.lifecycle?.hasInFlightBlock"
        tone="info"
        :text="t('vpn.accountRecords.inFlightBlockHint')"
      />

      <div class="account-usage-section" :aria-busy="usage.loading.value">
        <detail-section
          :title="t('vpn.accountRecords.usageSectionTitle')"
          :description="t('vpn.accountRecords.usageSectionDesc')"
          variant="bordered"
          :columns="1"
        >
          <template v-if="!usage.loading.value && !usage.failed.value">
            <field-value
              :label="t('vpn.accountRecords.usageTotalLabel')"
              :value="formatBytes(usage.data.value)"
              mono
            />
          </template>
        </detail-section>
        <div v-if="usage.loading.value" class="account-usage-feedback" role="status">
          {{ t('vpn.accountRecords.usageLoading') }}
        </div>
        <div v-else-if="usage.failed.value" class="account-usage-feedback">
          <span role="status">{{ t('vpn.accountRecords.usageUnavailable') }}</span>
          <el-button size="small" link type="primary" @click="retryUsage">
            {{ t('vpn.accountRecords.retryUsage') }}
          </el-button>
        </div>
      </div>
      <inline-hint
        v-if="detail.subscription"
        tone="info"
        :text="t('vpn.accountRecords.subscriptionRuleNote')"
      />
    </div>
    <template #failed="{ retry }">
      <el-result icon="error" :title="detailError">
        <template #extra>
          <el-button type="primary" @click="retry">{{ t('common.reload') }}</el-button>
        </template>
      </el-result>
    </template>
    <template #footer="{ close }">
      <div class="account-detail-actions">
        <el-button @click="close">
          {{ panelId ? t('vpn.accountRecords.backToList') : t('common.close') }}
        </el-button>
        <slot v-if="detail" name="detail-actions" :account="detail" />
      </div>
    </template>
  </detail-drawer>
</template>

<script setup lang="ts">
import { computed, onScopeDispose, ref, watch } from 'vue';
import { Refresh, Search } from '@element-plus/icons-vue';
import { useI18n } from 'vue-i18n';
import { BladeBusinessError } from '@/axios';
import {
  getAccount,
  getAccountUsage,
  listAccounts,
  type AccountListQuery,
  type AccountStatusCounts,
  type VpnAccount,
} from '@/api/vpn/accounts';
import DetailDrawer from '@/components/detail-drawer/main.vue';
import DetailSection from '@/components/detail-section/main.vue';
import FieldValue from '@/components/field-value/main.vue';
import InlineHint from '@/components/inline-hint/main.vue';
import ListPagination from '@/components/list-pagination/main.vue';
import ListPanel from '@/components/list-panel/main.vue';
import MetricStrip from '@/components/metric-strip/main.vue';
import RowActions, { type RowActionItem } from '@/components/row-actions/main.vue';
import StatusTag from '@/components/status-tag/main.vue';
import { usePagedList } from '@/composables/usePagedList';
import { useRemoteDetail } from '@/composables/useRemoteDetail';
import { useUserStore } from '@/store/user';
import type { MetricStripItem, StatusTone } from '@/types/primitives';
import {
  dateText,
  expiryCountdown,
  formatBytes,
  formatQuota,
  matchesVpnBackendMessage,
  statusText,
  statusTone,
} from '../accountPresentation';
import VpnTrafficMeter from './vpn-traffic-meter.vue';

type AccountFilterKey = 'all' | 'active' | 'warn' | 'abnormal' | 'frozen';

const props = defineProps<{
  panelId?: string;
  panelName?: string;
  panelKey?: string;
  extraRowActions?: (row: VpnAccount) => RowActionItem[];
}>();
const emit = defineEmits<{
  'row-action': [key: string, account: VpnAccount];
}>();
defineSlots<{
  actions?: () => void;
  'detail-actions'?: (props: { account: VpnAccount }) => void;
}>();

const { t } = useI18n();
const user = useUserStore();
const canView = computed(
  () =>
    user.permission['vpn:account:view'] === true &&
    (!props.panelId || user.permission['vpn:panel:view'] === true)
);
const planText = (row: VpnAccount, empty = '—') =>
  row.subscription ? `${row.subscription.planName} · V${row.subscription.versionNo}` : empty;

const buildRowActions = (row: VpnAccount): RowActionItem[] => [
  { key: 'detail', label: t('vpn.accountRecords.detail') },
  ...(props.extraRowActions?.(row) ?? []),
];

const handleRowAction = (key: string, row: VpnAccount) => {
  if (key === 'detail') {
    showDetail(row);
    return;
  }
  emit('row-action', key, row);
};

const expiryBadge = (
  expiresAt?: number | null
): { label: string; tone: StatusTone } | undefined => {
  const info = expiryCountdown(expiresAt);
  if (!info) return undefined;
  if (info.state === 'unlimited') return { label: t('vpn.accountRecords.permanent'), tone: 'neutral' };
  if (info.state === 'expired') {
    return {
      label: t('vpn.accountRecords.expiredDays', { days: info.days ?? 0 }),
      tone: 'danger',
    };
  }
  if (info.state === 'soon') {
    return {
      label: t('vpn.accountRecords.remainingDays', { days: info.days ?? 0 }),
      tone: 'warning',
    };
  }
  return {
    label: t('vpn.accountRecords.remainingDays', { days: info.days ?? 0 }),
    tone: 'neutral',
  };
};

const failed = ref(false);
const statusCounts = ref<AccountStatusCounts>();
const serverPanelKeys = ref<string[]>([]);
let listRequest: AbortController | undefined;
const records = usePagedList({
  createInitialQuery: (): AccountListQuery => ({ keyword: '', status: 'all', panelKey: '' }),
  fetcher: async (current, size, query) => {
    listRequest?.abort();
    const request = new AbortController();
    listRequest = request;
    failed.value = false;
    try {
      const result = await listAccounts(
        current,
        size,
        request.signal,
        props.panelId
          ? { panelId: props.panelId }
          : { ...query, includeSummary: true }
      );
      request.signal.throwIfAborted();
      return result;
    } catch (error) {
      if (!request.signal.aborted) failed.value = true;
      throw error;
    }
  },
  resolveResponse: response => {
    const data = response.data.data;
    statusCounts.value = data.statusCounts;
    if (data.panelKeys) serverPanelKeys.value = data.panelKeys;
    return data;
  },
});
const { data: rows, page, loading } = records;
const reloadList = () => {
  if (canView.value) void records.refresh();
};

const statusFilter = ref<AccountFilterKey>('all');
const panelFilter = ref('');
const keyword = ref('');
let keywordTimer: ReturnType<typeof setTimeout> | undefined;
let suppressKeywordWatch = false;
const hasFilters = computed(
  () => statusFilter.value !== 'all' || panelFilter.value !== '' || keyword.value !== ''
);
const searchFilters = () => {
  clearTimeout(keywordTimer);
  if (canView.value) {
    return records.search({
      keyword: keyword.value,
      status: statusFilter.value,
      panelKey: panelFilter.value,
    });
  }
};
const resetFilterRefs = () => {
  clearTimeout(keywordTimer);
  suppressKeywordWatch = keyword.value !== '';
  statusFilter.value = 'all';
  panelFilter.value = '';
  keyword.value = '';
};
const clearFilters = () => {
  resetFilterRefs();
  if (canView.value) return records.reset();
};
const handleStatusFilterChange = () => {
  void searchFilters();
};
const handlePanelFilterChange = () => {
  void searchFilters();
};
const triggerKeywordSearch = () => {
  void searchFilters();
};
const toggleStatusFilter = (key: string) => {
  statusFilter.value =
    key === 'all' || statusFilter.value === key ? 'all' : (key as AccountFilterKey);
  void searchFilters();
};
watch(keyword, (next, prev) => {
  if (suppressKeywordWatch) {
    suppressKeywordWatch = false;
    return;
  }
  if (next === prev) return;
  clearTimeout(keywordTimer);
  keywordTimer = setTimeout(() => {
    void searchFilters();
  }, 300);
});

const panelOptions = computed(() => serverPanelKeys.value);

const metricItems = computed<MetricStripItem[]>(() => {
  const total = statusCounts.value?.all ?? page.value.total;
  return [
    {
      key: 'all',
      label: t('vpn.accountRecords.kpiTotal'),
      value: total,
      hint: t('vpn.accountRecords.kpiTotalHint', { total }),
      tone: 'primary',
    },
    {
      key: 'active',
      label: t('vpn.accountRecords.kpiActive'),
      value: statusCounts.value?.active ?? 0,
      hint: t('vpn.accountRecords.kpiActiveHint'),
      tone: 'success',
    },
    {
      key: 'warn',
      label: t('vpn.accountRecords.kpiWarn'),
      value: statusCounts.value?.warn ?? 0,
      hint: t('vpn.accountRecords.kpiWarnHint'),
      tone: 'warning',
    },
    {
      key: 'abnormal',
      label: t('vpn.accountRecords.kpiAbnormal'),
      value: statusCounts.value?.abnormal ?? 0,
      hint: t('vpn.accountRecords.kpiAbnormalHint'),
      tone: 'danger',
    },
  ];
});

const statusTabs = computed(() => [
  { value: 'all' as const, label: t('vpn.common.all') },
  { value: 'active' as const, label: t('vpn.accountRecords.kpiActive') },
  { value: 'warn' as const, label: t('vpn.accountRecords.kpiWarn') },
  { value: 'abnormal' as const, label: t('vpn.accountRecords.kpiAbnormal') },
  { value: 'frozen' as const, label: t('vpn.accountRecords.filterFrozen') },
]);

const selected = ref<VpnAccount>();
const detailError = ref('');
let detailRequest: AbortController | undefined;
let usageRequest: AbortController | undefined;

const account = useRemoteDetail(async (row: VpnAccount) => {
  detailRequest?.abort();
  const request = new AbortController();
  detailRequest = request;
  try {
    const { data } = await getAccount(row.id, request.signal);
    request.signal.throwIfAborted();
    if (
      data.data.id !== row.id ||
      (row.panelKey && data.data.panelKey !== row.panelKey) ||
      (props.panelId && data.data.panelId && data.data.panelId !== props.panelId)
    ) {
      throw new Error(t('vpn.accountRecords.errors.wrongPanel'));
    }
    return data.data;
  } catch (error) {
    if (request.signal.aborted) throw error;
    // 仅在后端已确认本地归属、远端账户缺失时展示列表中的本地信息。
    if (
      error instanceof BladeBusinessError &&
      error.code === 404 &&
      matchesVpnBackendMessage(error.message, 'panelAccountMissing')
    ) {
      const current = rows.value.find(item => item.id === row.id) ?? row;
      return { ...current, remoteState: 'missing' as const, snapshot: undefined };
    }
    detailError.value = t('vpn.accountRecords.errors.detailUnavailable');
    throw error;
  }
});
const { data: detail, loading: detailLoading, failed: detailFailed } = account;
const usage = useRemoteDetail(async (id: string) => {
  usageRequest?.abort();
  const request = new AbortController();
  usageRequest = request;
  const { data } = await getAccountUsage(id, request.signal);
  return data.data.usedBytes;
});

const detailSubtitle = computed(() => {
  if (detailFailed.value) return undefined;
  const panel = props.panelName || detail.value?.panelKey || selected.value?.panelKey;
  return panel
    ? t('vpn.accountRecords.detailSubtitleWithPanel', { panel })
    : t('vpn.accountRecords.detailTitle');
});
const retryUsage = () => {
  if (canView.value && selected.value) void usage.load(selected.value.id);
};
const showDetail = (row: VpnAccount) => {
  if (!canView.value || (props.panelKey && row.panelKey !== props.panelKey)) return;
  selected.value = row;
  detailError.value = '';
  void account.load(row);
  retryUsage();
};
const retryDetail = () => {
  if (selected.value) showDetail(selected.value);
};
const closeDetail = (open: boolean) => {
  if (open) return;
  detailRequest?.abort();
  usageRequest?.abort();
  selected.value = undefined;
  detailError.value = '';
  account.clear();
  usage.clear();
};
const closeDetailIfMatches = (accountId: string) => {
  if (selected.value?.id === accountId) closeDetail(false);
};
const refresh = () => {
  reloadList();
  if (selected.value) retryDetail();
};
defineExpose({ refresh, closeDetailIfMatches });

watch(
  [
    canView,
    () => props.panelId,
    () => user.userInfo?.tenantId,
    () => user.userInfo?.userId,
    () => user.userInfo?.roleId,
  ],
  ([allowed]) => {
    listRequest?.abort();
    closeDetail(false);
    resetFilterRefs();
    statusCounts.value = undefined;
    serverPanelKeys.value = [];
    rows.value = [];
    page.value.total = 0;
    failed.value = false;
    if (allowed) void records.reset();
  },
  { immediate: true, flush: 'sync' }
);

onScopeDispose(() => {
  clearTimeout(keywordTimer);
  listRequest?.abort();
  detailRequest?.abort();
  usageRequest?.abort();
});
</script>

<style scoped>
.account-filter-bar {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: var(--saber-space-3);
  margin-bottom: var(--saber-space-4);
  padding: var(--saber-space-3) var(--saber-space-4);
  border: 1px solid var(--saber-border);
  border-radius: var(--saber-radius-control);
  background: var(--saber-surface-muted);
}

.account-filter-controls {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--saber-space-2);
}

.account-filter-controls .el-button + .el-button {
  margin-left: 0;
}

.account-panel-select {
  width: 10rem;
}

.account-search-input {
  width: min(16rem, 100%);
}

.account-name,
.account-meta {
  display: block;
  overflow-wrap: anywhere;
}

.account-name {
  color: var(--saber-text-primary);
  font-weight: 600;
}

.account-meta {
  color: var(--saber-text-secondary);
  font-size: var(--saber-font-size-xs);
  line-height: var(--saber-line-height-normal);
}

.account-expiry-cell {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: var(--saber-space-1);
}

.account-status-cell {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--saber-space-1);
}

.account-list-error,
.account-detail-actions {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--saber-space-2);
}

.account-list-error {
  justify-content: center;
}

.account-detail-actions {
  justify-content: flex-end;
}

.account-detail-actions :deep(.el-button) {
  margin-left: 0;
}

.account-detail-overview {
  display: grid;
  gap: var(--saber-space-4);
}

.account-summary-card {
  display: grid;
  gap: var(--saber-space-3);
  padding: var(--saber-space-4);
  border: 1px solid var(--saber-border);
  border-radius: var(--saber-radius-surface);
  background: var(--saber-surface-muted);
}

.account-summary-card__head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--saber-space-2);
}

.account-summary-card__title {
  color: var(--saber-text-secondary);
  font-size: var(--saber-font-size-xs);
  font-weight: 600;
}

.account-usage-section {
  display: grid;
  gap: var(--saber-space-2);
}

.account-panel-tag {
  height: auto;
  max-inline-size: 100%;
  line-height: var(--saber-line-height-normal);
  white-space: normal;
}

.account-usage-feedback {
  display: flex;
  min-block-size: var(--saber-control-height);
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: var(--saber-space-2);
  color: var(--saber-text-secondary);
  font-size: var(--saber-font-size-sm);
}
</style>
