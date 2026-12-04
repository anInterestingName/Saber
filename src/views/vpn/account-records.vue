<template>
  <el-result
    v-if="panelId && !canView"
    icon="warning"
    :title="t('vpn.accountRecords.viewDenied')"
  />
  <template v-else>
    <vpn-metric-strip
      v-if="!panelId && canView"
      :items="metricItems"
      :active-key="statusFilter"
      @select="toggleStatusFilter"
    />

    <list-panel :title="panelId ? '' : t('vpn.accountRecords.listTitle')" :compact="!!panelId">
      <template v-if="$slots.actions" #actions>
        <slot name="actions" />
      </template>
      <template v-if="canView" #tools>
        <el-button :icon="Refresh" :loading="loading" @click="refresh">
          {{ t('common.refresh') }}
        </el-button>
      </template>

      <div v-if="canView && !panelId" class="account-filter-bar">
        <div class="account-filter-pills" role="group">
          <el-button
            v-for="tab in statusTabs"
            :key="tab.key"
            size="small"
            round
            :type="statusFilter === tab.key ? 'primary' : 'default'"
            :plain="statusFilter !== tab.key"
            @click="statusFilter = tab.key"
          >
            {{ tab.label }}
          </el-button>
        </div>
        <div class="account-filter-controls">
          <el-select
            v-if="panelOptions.length > 0"
            v-model="panelFilter"
            clearable
            :placeholder="t('vpn.accountRecords.filterAllPanels')"
            class="account-panel-select"
          >
            <el-option v-for="pk in panelOptions" :key="pk" :label="pk" :value="pk" />
          </el-select>
          <el-input
            v-model.trim="keyword"
            :prefix-icon="Search"
            :placeholder="t('vpn.accountRecords.searchPlaceholder')"
            clearable
            class="account-search-input"
          />
          <el-button v-if="hasFilters" @click="clearFilters">
            {{ t('vpn.common.clearFilters') }}
          </el-button>
        </div>
      </div>

      <div v-if="canView" ref="container">
        <el-table v-loading="loading" :data="failed ? [] : filteredRows" row-key="id">
          <template #empty>
            <span v-if="loading" role="status">{{ t('vpn.accountRecords.loading') }}</span>
            <div v-else-if="failed" class="account-list-error" role="status">
              <span>{{ t('vpn.accountRecords.listUnavailable') }}</span>
              <el-button link type="primary" @click="reloadList">{{ t('common.reload') }}</el-button>
            </div>
            <div v-else-if="hasFilters && rows.length > 0" class="account-list-error">
              <span>{{ t('vpn.common.filterEmpty') }}</span>
              <el-button link type="primary" @click="clearFilters">
                {{ t('vpn.common.clearFilters') }}
              </el-button>
            </div>
            <span v-else>{{ t('vpn.accountRecords.empty') }}</span>
          </template>
          <el-table-column
            :label="t('vpn.accountRecords.accountCol')"
            :min-width="compact ? 115 : 175"
            show-overflow-tooltip
          >
            <template #default="{ row }">
              <strong class="account-name">{{ row.username }}</strong>
              <span v-if="row.ownerUserId" class="account-meta saber-mono">
                ID: {{ row.ownerUserId }}
              </span>
              <span v-if="compact && !panelId" class="account-meta">{{ row.panelKey || '—' }}</span>
              <span v-if="!wide && row.subscription" class="account-meta">
                {{ planText(row as VpnAccount) }}
              </span>
            </template>
          </el-table-column>
          <el-table-column
            v-if="!panelId && !compact"
            key="panel"
            :label="t('vpn.accountRecords.panelCol')"
            min-width="125"
            show-overflow-tooltip
          >
            <template #default="{ row }">
              <el-tag v-if="row.panelKey" size="small" type="info" effect="plain" class="saber-mono">
                {{ row.panelKey }}
              </el-tag>
              <span v-else>—</span>
            </template>
          </el-table-column>
          <el-table-column
            :label="t('vpn.accountRecords.statusCol')"
            :min-width="compact ? 118 : 130"
          >
            <template #default="{ row }">
              <vpn-status-tag
                :type="statusTone(row.remoteState, row.snapshot)"
                :label="statusText(row.remoteState, row.snapshot)"
              />
            </template>
          </el-table-column>
          <el-table-column
            v-if="wide"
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
          <el-table-column
            v-if="!compact"
            key="traffic"
            :label="t('vpn.accountRecords.trafficCol')"
            min-width="205"
          >
            <template #default="{ row }">
              <vpn-traffic-meter
                :used-bytes="row.snapshot?.usedBytes"
                :quota-bytes="row.snapshot?.quotaBytes"
                :unavailable="row.remoteState !== 'available'"
                compact
              />
            </template>
          </el-table-column>
          <el-table-column
            v-if="showExpiry"
            key="expiry"
            :label="t('vpn.accountRecords.expiryCol')"
            min-width="175"
          >
            <template #default="{ row }">
              <div class="account-expiry-cell">
                <span class="saber-mono">{{ dateText(row.snapshot?.expiresAt) }}</span>
                <el-tag
                  v-if="expiryBadge(row.snapshot?.expiresAt)"
                  size="small"
                  :type="expiryBadge(row.snapshot?.expiresAt)?.type"
                  effect="light"
                >
                  {{ expiryBadge(row.snapshot?.expiresAt)?.label }}
                </el-tag>
              </div>
            </template>
          </el-table-column>
          <el-table-column
            :label="t('common.actions')"
            fixed="right"
            align="center"
            :width="compact ? 76 : 92"
          >
            <template #default="{ row }">
              <el-button
                link
                type="primary"
                :aria-label="t('vpn.accountRecords.detailAria', { username: row.username })"
                @click="showDetail(row as VpnAccount)"
              >
                {{ t('vpn.accountRecords.detail') }}
              </el-button>
            </template>
          </el-table-column>
        </el-table>
      </div>

      <template v-if="canView" #footer>
        <list-pagination
          v-model:current-page="page.currentPage"
          v-model:page-size="page.pageSize"
          :page-sizes="[10, 20]"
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
      <vpn-status-tag
        :type="statusTone(detail.remoteState, detail.snapshot)"
        :label="statusText(detail.remoteState, detail.snapshot)"
      />
    </template>

    <div v-if="detail" class="account-detail-overview">
      <section class="account-summary-card">
        <div class="account-summary-card__head">
          <span class="account-summary-card__title">{{ t('vpn.accountRecords.trafficCardTitle') }}</span>
          <el-tag
            v-if="expiryBadge(detail.snapshot?.expiresAt)"
            size="small"
            :type="expiryBadge(detail.snapshot?.expiresAt)?.type"
          >
            {{ expiryBadge(detail.snapshot?.expiresAt)?.label }}
          </el-tag>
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
      </detail-section>

      <detail-section
        :title="t('vpn.accountRecords.snapshotSectionTitle')"
        variant="bordered"
        :columns="1"
      >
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
      <el-alert
        v-if="detail.subscription"
        type="info"
        :title="t('vpn.accountRecords.subscriptionRuleNote')"
        :closable="false"
        show-icon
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
        <el-button size="small" @click="close">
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
import type { TagProps } from 'element-plus';
import { useI18n } from 'vue-i18n';
import { BladeBusinessError } from '@/axios';
import { getAccount, getAccountUsage, listAccounts, type VpnAccount } from '@/api/vpn/accounts';
import DetailDrawer from '@/components/detail-drawer/main.vue';
import DetailSection from '@/components/detail-section/main.vue';
import FieldValue from '@/components/field-value/main.vue';
import ListPagination from '@/components/list-pagination/main.vue';
import ListPanel from '@/components/list-panel/main.vue';
import { usePagedList } from '@/composables/usePagedList';
import { useRemoteDetail } from '@/composables/useRemoteDetail';
import { useUserStore } from '@/store/user';
import {
  dateText,
  expiryCountdown,
  formatBytes,
  formatQuota,
  matchesVpnBackendMessage,
  statusText,
  statusTone,
  usagePercent,
} from './accountPresentation';
import VpnMetricStrip, { type VpnMetricItem } from './components/vpn-metric-strip.vue';
import VpnStatusTag from './components/vpn-status-tag.vue';
import VpnTrafficMeter from './components/vpn-traffic-meter.vue';
import { useVpnListWidth } from './useVpnListWidth';

type AccountFilterKey = 'all' | 'active' | 'warn' | 'abnormal';

const props = defineProps<{ panelId?: string; panelName?: string; panelKey?: string }>();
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
const { container, width } = useVpnListWidth();
const compact = computed(() => width.value > 0 && width.value < (props.panelId ? 505 : 605));
const showExpiry = computed(() => width.value === 0 || width.value >= (props.panelId ? 650 : 750));
const wide = computed(() => width.value === 0 || width.value >= (props.panelId ? 800 : 900));
const planText = (row: VpnAccount, empty = '—') =>
  row.subscription ? `${row.subscription.planName} · V${row.subscription.versionNo}` : empty;

const expiryBadge = (
  expiresAt?: number | null
): { label: string; type: TagProps['type'] } | undefined => {
  const info = expiryCountdown(expiresAt);
  if (!info) return undefined;
  if (info.state === 'unlimited') return { label: t('vpn.accountRecords.permanent'), type: 'info' };
  if (info.state === 'expired') {
    return {
      label: t('vpn.accountRecords.expiredDays', { days: info.days ?? 0 }),
      type: 'danger',
    };
  }
  if (info.state === 'soon') {
    return {
      label: t('vpn.accountRecords.remainingDays', { days: info.days ?? 0 }),
      type: 'warning',
    };
  }
  return {
    label: t('vpn.accountRecords.remainingDays', { days: info.days ?? 0 }),
    type: 'info',
  };
};

const failed = ref(false);
let listRequest: AbortController | undefined;
const records = usePagedList({
  createInitialQuery: () => ({}),
  fetcher: async (current, size) => {
    listRequest?.abort();
    const request = new AbortController();
    listRequest = request;
    failed.value = false;
    try {
      const result = await listAccounts(current, size, request.signal, props.panelId);
      request.signal.throwIfAborted();
      return result;
    } catch (error) {
      if (!request.signal.aborted) failed.value = true;
      throw error;
    }
  },
  resolveResponse: response => response.data.data,
});
const { data: rows, page, loading } = records;
const reloadList = () => {
  if (canView.value) void records.refresh();
};

const statusFilter = ref<AccountFilterKey>('all');
const panelFilter = ref('');
const keyword = ref('');
const hasFilters = computed(
  () => statusFilter.value !== 'all' || panelFilter.value !== '' || keyword.value !== ''
);
const clearFilters = () => {
  statusFilter.value = 'all';
  panelFilter.value = '';
  keyword.value = '';
};
const toggleStatusFilter = (key: string) => {
  statusFilter.value =
    key === 'all' || statusFilter.value === key ? 'all' : (key as AccountFilterKey);
};

const panelOptions = computed(() => {
  const set = new Set<string>();
  for (const row of rows.value) {
    if (row.panelKey) set.add(row.panelKey);
  }
  return [...set];
});

const isActiveAccount = (row: VpnAccount) =>
  row.remoteState === 'available' && row.snapshot?.status === 'active';
const isWarnAccount = (row: VpnAccount) => {
  if (row.remoteState !== 'available') return false;
  const pct = usagePercent(row.snapshot?.usedBytes, row.snapshot?.quotaBytes);
  return row.snapshot?.status === 'limited' || (pct !== undefined && pct >= 75);
};
const isAbnormalAccount = (row: VpnAccount) =>
  row.remoteState !== 'available' ||
  row.snapshot?.status === 'disabled' ||
  row.snapshot?.status === 'expired';

const metricItems = computed<VpnMetricItem[]>(() => [
  {
    key: 'all',
    label: t('vpn.accountRecords.kpiTotal'),
    value: rows.value.length,
    hint: t('vpn.accountRecords.kpiTotalHint', { total: page.value.total || rows.value.length }),
    tone: 'primary',
  },
  {
    key: 'active',
    label: t('vpn.accountRecords.kpiActive'),
    value: rows.value.filter(isActiveAccount).length,
    hint: t('vpn.accountRecords.kpiActiveHint'),
    tone: 'success',
  },
  {
    key: 'warn',
    label: t('vpn.accountRecords.kpiWarn'),
    value: rows.value.filter(isWarnAccount).length,
    hint: t('vpn.accountRecords.kpiWarnHint'),
    tone: 'warning',
  },
  {
    key: 'abnormal',
    label: t('vpn.accountRecords.kpiAbnormal'),
    value: rows.value.filter(isAbnormalAccount).length,
    hint: t('vpn.accountRecords.kpiAbnormalHint'),
    tone: 'danger',
  },
]);

const statusTabs = computed(() => [
  { key: 'all' as const, label: t('vpn.common.all') },
  { key: 'active' as const, label: t('vpn.accountRecords.kpiActive') },
  { key: 'warn' as const, label: t('vpn.accountRecords.kpiWarn') },
  { key: 'abnormal' as const, label: t('vpn.accountRecords.kpiAbnormal') },
]);

const filteredRows = computed(() => {
  if (props.panelId) return rows.value;
  const term = keyword.value.toLowerCase();
  return rows.value.filter(row => {
    if (panelFilter.value && row.panelKey !== panelFilter.value) return false;
    if (statusFilter.value === 'active' && !isActiveAccount(row)) return false;
    if (statusFilter.value === 'warn' && !isWarnAccount(row)) return false;
    if (statusFilter.value === 'abnormal' && !isAbnormalAccount(row)) return false;
    if (!term) return true;
    return `${row.username} ${row.ownerUserId} ${row.panelKey || ''}`.toLowerCase().includes(term);
  });
});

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
const refresh = () => {
  reloadList();
  if (detail.value) retryDetail();
};
defineExpose({ refresh });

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
    clearFilters();
    rows.value = [];
    page.value.total = 0;
    failed.value = false;
    if (allowed) void records.reset();
  },
  { immediate: true, flush: 'sync' }
);

onScopeDispose(() => {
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

.account-filter-pills,
.account-filter-controls {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--saber-space-2);
}

.account-filter-pills .el-button + .el-button,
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
  min-block-size: 36px;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: var(--saber-space-2);
  color: var(--saber-text-secondary);
  font-size: var(--saber-font-size-sm);
}
</style>
