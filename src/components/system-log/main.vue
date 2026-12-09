<template>
  <el-result v-if="!canRead" icon="warning" :title="t('monitor.noLogPermission')" />
  <template v-else>
    <search-panel
      :model="searchPanelModel"
      :loading="loading"
      @search="handleSearch"
      @reset="resetQuery"
    >
      <el-col :xs="24" :sm="12" :md="8" :lg="6">
        <el-form-item :label="t('monitor.service')" prop="serviceName">
          <el-input
            v-model="searchForm.serviceName"
            clearable
            :placeholder="t('monitor.serviceNamePlaceholder')"
          />
        </el-form-item>
      </el-col>
      <el-col :xs="24" :sm="12" :md="8" :lg="6">
        <el-form-item :label="t('monitor.account')" prop="account">
          <el-input v-model="searchForm.account" clearable />
        </el-form-item>
      </el-col>
      <el-col :xs="24" :sm="12" :md="8" :lg="6">
        <el-form-item :label="t('monitor.method')" prop="method">
          <el-select
            v-model="searchForm.method"
            clearable
            :placeholder="t('monitor.methodPlaceholder')"
          >
            <el-option v-for="m in httpMethodOptions" :key="m" :label="m" :value="m" />
          </el-select>
        </el-form-item>
      </el-col>
      <el-col :xs="24" :sm="12" :md="8" :lg="6">
        <el-form-item :label="t('monitor.requestPath')" prop="path">
          <el-input v-model="searchForm.path" clearable />
        </el-form-item>
      </el-col>
      <el-col :xs="24" :sm="12" :md="8" :lg="6">
        <el-form-item :label="t('monitor.statusCode')" prop="statusCode">
          <el-select
            v-model="statusCodeInput"
            clearable
            filterable
            allow-create
            default-first-option
            :placeholder="t('monitor.statusCodePlaceholder')"
          >
            <el-option
              v-for="code in statusCodePresets"
              :key="code"
              :label="String(code)"
              :value="String(code)"
            />
          </el-select>
        </el-form-item>
      </el-col>
      <el-col :xs="24" :sm="12" :md="8" :lg="6">
        <el-form-item :label="t('monitor.traceId')" prop="traceId">
          <el-input v-model="searchForm.traceId" clearable />
        </el-form-item>
      </el-col>
      <el-col v-if="kind === 'error'" :xs="24" :sm="12" :md="8" :lg="6">
        <el-form-item :label="t('monitor.errorType')" prop="errorType">
          <el-input
            v-model="searchForm.errorType"
            clearable
            :placeholder="t('monitor.errorTypePlaceholder')"
          />
        </el-form-item>
      </el-col>
      <el-col :xs="24" :sm="24" :md="12" :lg="8">
        <el-form-item :label="t('monitor.timeRange')" prop="dateRange">
          <el-date-picker
            v-model="searchForm.dateRange"
            class="system-log-date-range"
            type="datetimerange"
            unlink-panels
            clearable
            :default-time="defaultDateRangeTime"
            :start-placeholder="t('monitor.startTimePlaceholder')"
            :end-placeholder="t('monitor.endTimePlaceholder')"
          />
        </el-form-item>
      </el-col>
    </search-panel>

    <list-panel :failed="listFailed" :loading="loading" @retry="refresh">
      <template #tools>
        <el-tooltip :content="t('monitor.refresh')" placement="top">
          <el-button
            circle
            :icon="Refresh"
            :loading="loading"
            :aria-label="t('monitor.refresh')"
            @click="refresh"
          />
        </el-tooltip>
      </template>

      <el-table v-loading="loading" :data="data" row-key="id">
        <el-table-column
          prop="serviceName"
          :label="t('monitor.service')"
          min-width="150"
          show-overflow-tooltip
        />
        <el-table-column
          prop="account"
          :label="t('monitor.account')"
          min-width="110"
          show-overflow-tooltip
        >
          <template #default="{ row }">{{ row.account || '—' }}</template>
        </el-table-column>
        <el-table-column prop="method" :label="t('monitor.method')" min-width="96">
          <template #default="{ row }">
            <status-tag
              v-if="row.method"
              :tone="getHttpMethodTone(row.method)"
              :dot="false"
              :label="row.method"
            />
            <span v-else>—</span>
          </template>
        </el-table-column>
        <el-table-column
          prop="path"
          :label="t('monitor.requestPath')"
          min-width="220"
          show-overflow-tooltip
        >
          <template #default="{ row }">
            <span class="saber-mono">{{ row.path || '—' }}</span>
          </template>
        </el-table-column>
        <el-table-column prop="statusCode" :label="t('monitor.statusCode')" min-width="104">
          <template #default="{ row }">
            <status-tag
              :tone="getStatusCodeTone(row.statusCode)"
              :label="String(row.statusCode)"
            />
          </template>
        </el-table-column>
        <el-table-column
          v-if="kind === 'api'"
          prop="durationMs"
          :label="t('monitor.durationMs')"
          min-width="116"
        >
          <template #default="{ row }">
            <status-tag
              v-if="typeof row.durationMs === 'number'"
              :tone="getDurationTone(row.durationMs)"
              :dot="row.durationMs >= 300"
              :label="`${row.durationMs} ms`"
            />
            <span v-else>—</span>
          </template>
        </el-table-column>
        <el-table-column
          v-else
          prop="errorType"
          :label="t('monitor.errorType')"
          min-width="160"
          show-overflow-tooltip
        >
          <template #default="{ row }">
            <span class="saber-mono">{{ row.errorType || '—' }}</span>
          </template>
        </el-table-column>
        <el-table-column prop="traceId" :label="t('monitor.traceId')" min-width="220">
          <template #default="{ row }">
            <div v-if="row.traceId" class="system-log-trace">
              <copy-chip
                :value="row.traceId"
                :label="t('monitor.traceId')"
                max-width="160px"
              />
              <el-tooltip :content="t('monitor.filterByTraceId')" placement="top">
                <el-button
                  link
                  type="primary"
                  :icon="Filter"
                  :aria-label="t('monitor.filterByTraceId')"
                  @click="filterByTraceId(row.traceId)"
                />
              </el-tooltip>
            </div>
            <span v-else>—</span>
          </template>
        </el-table-column>
        <el-table-column
          prop="createdAt"
          :label="t('monitor.time')"
          min-width="176"
          show-overflow-tooltip
        >
          <template #default="{ row }">
            <span class="saber-mono">{{ formatLogTime(row.createdAt) }}</span>
          </template>
        </el-table-column>
        <el-table-column :label="t('monitor.actions')" width="96" fixed="right" align="center">
          <template #default="{ row }">
            <row-actions
              show-view
              :disabled="loading"
              @view="openDetail(row as SystemLogRecord)"
            />
          </template>
        </el-table-column>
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

    <detail-drawer
      v-model="visible"
      :title="t('monitor.detailTitle')"
      :subtitle="t('monitor.detailSubtitle')"
      size="lg"
      :loading="detailLoading"
      :failed="detailFailed"
      @retry="retryDetail"
      @close="handleDrawerClose"
    >
      <template v-if="detailData">
        <detail-section :title="t('monitor.basicInfo')" :columns="2" variant="bordered">
          <field-value :label="t('monitor.logId')" :value="detailData.id" mono copyable />
          <field-value :label="t('monitor.tenantId')" :value="detailData.tenantId" mono />
          <field-value :label="t('monitor.service')" :value="detailData.serviceName" />
          <field-value :label="t('monitor.userId')" :value="detailData.userId" mono />
          <field-value :label="t('monitor.operatorAccount')" :value="detailData.account" />
          <field-value :label="t('monitor.requestMethod')" :value="detailData.method">
            <status-tag
              v-if="detailData.method"
              :tone="getHttpMethodTone(detailData.method)"
              :dot="false"
              :label="detailData.method"
            />
          </field-value>
          <field-value :label="t('monitor.statusCode')" :value="detailData.statusCode">
            <status-tag
              :tone="getStatusCodeTone(detailData.statusCode)"
              :label="String(detailData.statusCode)"
            />
          </field-value>
          <field-value
            :label="t('monitor.durationLabel')"
            :value="
              typeof detailData.durationMs === 'number' ? `${detailData.durationMs} ms` : undefined
            "
            mono
          />
          <field-value :label="t('monitor.clientIp')" :value="detailData.clientIp" mono copyable />
          <field-value
            :label="t('monitor.createdAt')"
            :value="formatLogTime(detailData.createdAt)"
            mono
          />
          <field-value
            :label="t('monitor.traceId')"
            :value="detailData.traceId"
            mono
            copyable
            span="full"
          />
          <field-value
            :label="t('monitor.requestPath')"
            :value="detailData.path"
            mono
            copyable
            span="full"
          />
        </detail-section>

        <detail-section :title="t('monitor.requestAndErrorDetail')" :columns="1">
          <field-value
            :label="t('monitor.queryParamsMasked')"
            :value="formattedQueryParams"
            mono
            multiline
            copyable
          />
          <field-value
            :label="t('monitor.requestBodyMasked')"
            :value="formattedRequestBody"
            mono
            multiline
            copyable
          />
          <field-value :label="t('monitor.errorType')" :value="detailData.errorType" mono copyable />
          <field-value :label="t('monitor.errorMsg')" :value="detailData.errorMsg" multiline />
        </detail-section>

        <section v-if="detailData.stackTrace" class="system-log-stack">
          <header class="system-log-stack__header">
            <h4>{{ t('monitor.stackTrace') }}</h4>
            <div class="system-log-stack__tools">
              <el-checkbox v-model="wrapStack">{{ t('monitor.wrapLines') }}</el-checkbox>
              <el-button
                text
                size="small"
                :icon="CopyDocument"
                @click="copyWithToast(detailData.stackTrace)"
              >
                {{ t('monitor.copyContent') }}
              </el-button>
            </div>
          </header>
          <pre
            class="system-log-stack__code saber-mono"
            :class="{ 'system-log-stack__code--nowrap': !wrapStack }"
            >{{ detailData.stackTrace }}</pre
          >
        </section>
      </template>

      <template v-if="activeIndex >= 0" #footer-extra>
        <div class="system-log-nav">
          <el-button :disabled="!hasPrev" :icon="ArrowLeft" @click="navigateRecord(-1)">
            {{ t('monitor.prevRecord') }}
          </el-button>
          <span class="system-log-nav__pos saber-mono">
            {{ t('monitor.recordPosition', { index: activeIndex + 1, total: data.length }) }}
          </span>
          <el-button :disabled="!hasNext" @click="navigateRecord(1)">
            {{ t('monitor.nextRecord') }}
            <el-icon class="el-icon--right"><ArrowRight /></el-icon>
          </el-button>
        </div>
      </template>

      <template #footer="{ close }">
        <el-button @click="close">{{ t('common.close') }}</el-button>
      </template>
    </detail-drawer>
  </template>
</template>

<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue';
import { useI18n } from 'vue-i18n';
import { ArrowLeft, ArrowRight, CopyDocument, Filter, Refresh } from '@element-plus/icons-vue';
import SearchPanel from '@/components/search-panel/main.vue';
import ListPanel from '@/components/list-panel/main.vue';
import ListPagination from '@/components/list-pagination/main.vue';
import RowActions from '@/components/row-actions/main.vue';
import DetailDrawer from '@/components/detail-drawer/main.vue';
import DetailSection from '@/components/detail-section/main.vue';
import FieldValue from '@/components/field-value/main.vue';
import StatusTag from '@/components/status-tag/main.vue';
import CopyChip from '@/components/copy-chip/main.vue';
import { usePagedList } from '@/composables/usePagedList';
import { useRemoteDetail } from '@/composables/useRemoteDetail';
import {
  getSystemLogDetail,
  getSystemLogs,
  type SystemLogKind,
  type SystemLogRecord,
  type LogQuery,
} from '@/api/system/systemLogs';
import { useUserStore } from '@/store/user';
import { hasActionPermission } from '@/utils/permission';
import { copyWithToast } from '@/utils/clipboard';
import {
  formatJsonPretty,
  formatLogTime,
  getDurationTone,
  getHttpMethodTone,
  getStatusCodeTone,
  toLogQueryTime,
} from './format';

interface SystemLogSearchForm extends LogQuery {
  dateRange: [Date, Date] | null;
}

const props = defineProps<{ kind: SystemLogKind }>();
const { t } = useI18n();
const user = useUserStore();
const canRead = computed(() =>
  hasActionPermission(user.permission, `log:${props.kind}:list`, user.isAdmin)
);

const httpMethodOptions = ['GET', 'POST', 'PUT', 'DELETE', 'PATCH', 'OPTIONS', 'HEAD'];
const statusCodePresets = [200, 400, 401, 403, 404, 500, 502, 503];
const defaultDateRangeTime: [Date, Date] = [
  new Date(2000, 0, 1, 0, 0, 0),
  new Date(2000, 0, 1, 23, 59, 59),
];

const createInitialQuery = (): LogQuery => ({});
const createInitialSearchForm = (): SystemLogSearchForm => ({
  dateRange: null,
});
const searchForm = ref<SystemLogSearchForm>(createInitialSearchForm());
const statusCodeInput = ref<string>();
const searchPanelModel = computed(() => ({
  ...searchForm.value,
  statusCode: statusCodeInput.value,
}));
const wrapStack = ref(true);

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
} = usePagedList<SystemLogRecord, LogQuery, Awaited<ReturnType<typeof getSystemLogs>>>({
  fetcher: (current, size, query) => getSystemLogs(props.kind, current, size, query),
  resolveResponse: res => res.data.data,
  createInitialQuery,
});

const {
  data: detailData,
  loading: detailLoading,
  failed: detailFailed,
  load: loadDetail,
  clear: clearDetail,
} = useRemoteDetail<SystemLogRecord, string>(async id => {
  const response = await getSystemLogDetail(props.kind, id);
  return response.data.data;
});

const resolveStatusCode = (): number | undefined => {
  const raw = statusCodeInput.value?.trim();
  if (!raw) return undefined;
  const parsed = Number(raw);
  return Number.isInteger(parsed) && parsed >= 100 && parsed <= 599 ? parsed : undefined;
};

const handleSearch = () => {
  const statusCode = resolveStatusCode();
  if (statusCode === undefined && statusCodeInput.value) {
    statusCodeInput.value = undefined;
  }
  const [rangeStart, rangeEnd] = Array.isArray(searchForm.value.dateRange)
    ? searchForm.value.dateRange
    : [];
  void search({
    serviceName: searchForm.value.serviceName?.trim() || undefined,
    account: searchForm.value.account?.trim() || undefined,
    method: searchForm.value.method || undefined,
    path: searchForm.value.path?.trim() || undefined,
    traceId: searchForm.value.traceId?.trim() || undefined,
    statusCode,
    errorType: props.kind === 'error' ? searchForm.value.errorType?.trim() || undefined : undefined,
    startTime: toLogQueryTime(rangeStart),
    endTime: toLogQueryTime(rangeEnd),
  });
};

const resetQuery = () => {
  searchForm.value = createInitialSearchForm();
  statusCodeInput.value = undefined;
  void reset();
};

const filterByTraceId = (traceId: string) => {
  searchForm.value.traceId = traceId;
  handleSearch();
};

const detailId = ref<string>();
const visible = ref(false);

const formattedQueryParams = computed(() => formatJsonPretty(detailData.value?.queryParams));
const formattedRequestBody = computed(() => formatJsonPretty(detailData.value?.requestBody));
const activeIndex = computed(() =>
  detailId.value ? data.value.findIndex(item => item.id === detailId.value) : -1
);
const hasPrev = computed(() => activeIndex.value > 0);
const hasNext = computed(
  () => activeIndex.value >= 0 && activeIndex.value < data.value.length - 1
);

const openDetail = (row: SystemLogRecord) => {
  if (!canRead.value) return;
  clearDetail();
  detailId.value = row.id;
  visible.value = true;
  void loadDetail(row.id);
};

const navigateRecord = (offset: -1 | 1) => {
  const next = data.value[activeIndex.value + offset];
  if (next) openDetail(next);
};

const retryDetail = () => {
  if (detailId.value) void loadDetail(detailId.value);
};

const handleDrawerClose = () => {
  clearDetail();
  detailId.value = undefined;
};

watch(canRead, allowed => {
  if (!allowed) {
    visible.value = false;
    clearDetail();
    detailId.value = undefined;
    data.value = [];
  }
});

watch(
  () => props.kind,
  () => {
    visible.value = false;
    clearDetail();
    detailId.value = undefined;
  }
);

onMounted(() => {
  if (canRead.value) void load();
});
</script>

<style scoped lang="scss">
:deep(.el-select) {
  width: 100%;
}

.system-log-date-range {
  width: 100%;
}

.system-log-trace {
  display: inline-flex;
  max-width: 100%;
  align-items: center;
  gap: var(--saber-space-1);
}

.system-log-stack {
  margin-top: var(--saber-space-5);
  border: 1px solid var(--saber-border);
  border-radius: var(--saber-radius-control);
  background: var(--saber-surface-muted);
  overflow: hidden;
}

.system-log-stack__header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  flex-wrap: wrap;
  gap: var(--saber-space-2);
  padding: var(--saber-space-2) var(--saber-space-3);
  border-bottom: 1px solid var(--saber-border);
  background: var(--saber-surface);

  h4 {
    margin: 0;
    color: var(--saber-text-primary);
    font-size: var(--saber-font-size-sm);
    font-weight: 600;
  }
}

.system-log-stack__tools {
  display: flex;
  align-items: center;
  gap: var(--saber-space-3);
}

.system-log-stack__code {
  margin: 0;
  padding: var(--saber-space-3) var(--saber-space-4);
  max-height: 360px;
  overflow: auto;
  color: var(--saber-text-primary);
  font-size: var(--saber-font-size-xs);
  line-height: var(--saber-line-height-relaxed);
  white-space: pre-wrap;
  overflow-wrap: anywhere;
}

.system-log-stack__code--nowrap {
  white-space: pre;
  overflow-wrap: normal;
}

.system-log-nav {
  display: flex;
  align-items: center;
  gap: var(--saber-space-2);
}

.system-log-nav__pos {
  color: var(--saber-text-secondary);
  font-size: var(--saber-font-size-xs);
}
</style>
