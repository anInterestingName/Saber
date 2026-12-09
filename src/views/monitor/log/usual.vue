<template>
  <page-container
    class="log-page"
    layout="workspace"
    :title="t('monitor.usualLogTitle')"
    :description="t('monitor.usualLogDesc')"
    :show-breadcrumb="false"
  >
    <el-result v-if="!canRead" icon="warning" :title="t('monitor.noUsualLogPermission')" />
    <template v-else>
      <search-panel
        :model="searchForm"
        :loading="loading"
        @search="handleSearch"
        @reset="handleReset"
      >
        <el-col :xs="24" :sm="12" :md="6">
          <el-form-item :label="t('monitor.serviceId')" prop="serviceId">
            <el-input
              v-model="searchForm.serviceId"
              clearable
              :placeholder="t('monitor.serviceIdPlaceholder')"
            />
          </el-form-item>
        </el-col>
        <el-col :xs="24" :sm="12" :md="6">
          <el-form-item :label="t('monitor.serverHost')" prop="serverHost">
            <el-input
              v-model="searchForm.serverHost"
              clearable
              :placeholder="t('monitor.serverHostPlaceholder')"
            />
          </el-form-item>
        </el-col>
        <el-col :xs="24" :sm="12" :md="6">
          <el-form-item :label="t('monitor.logLevel')" prop="logLevel">
            <el-select
              v-model="searchForm.logLevel"
              clearable
              :placeholder="t('monitor.allLevels')"
            >
              <el-option label="INFO" value="INFO" />
              <el-option label="WARN" value="WARN" />
              <el-option label="ERROR" value="ERROR" />
            </el-select>
          </el-form-item>
        </el-col>
        <el-col :xs="24" :sm="12" :md="6">
          <el-form-item :label="t('monitor.logId')" prop="logId">
            <el-input
              v-model="searchForm.logId"
              clearable
              :placeholder="t('monitor.logIdPlaceholder')"
            />
          </el-form-item>
        </el-col>
        <el-col :xs="24" :sm="12" :md="6">
          <el-form-item :label="t('monitor.requestUri')" prop="requestUri">
            <el-input
              v-model="searchForm.requestUri"
              clearable
              :placeholder="t('monitor.requestUriPlaceholder')"
            />
          </el-form-item>
        </el-col>
        <el-col :xs="24" :sm="24" :md="12" :lg="8">
          <el-form-item :label="t('monitor.timeRange')" prop="dateRange">
            <el-date-picker
              v-model="searchForm.dateRange"
              class="usual-log-date-range"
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
          <el-table-column type="index" label="#" fixed="left" width="60" align="center" />
          <el-table-column
            prop="serviceId"
            :label="t('monitor.serviceId')"
            min-width="130"
            show-overflow-tooltip
          />
          <el-table-column
            prop="serverHost"
            :label="t('monitor.serverHost')"
            min-width="150"
            show-overflow-tooltip
          />
          <el-table-column
            prop="serverIp"
            :label="t('monitor.serverIp')"
            min-width="140"
            show-overflow-tooltip
          >
            <template #default="{ row }">
              <span class="saber-mono">{{ row.serverIp || '—' }}</span>
            </template>
          </el-table-column>
          <el-table-column
            prop="env"
            :label="t('monitor.env')"
            min-width="90"
            show-overflow-tooltip
          >
            <template #default="{ row }">{{ row.env || '—' }}</template>
          </el-table-column>
          <el-table-column prop="logLevel" :label="t('monitor.logLevel')" min-width="104">
            <template #default="{ row }">
              <status-tag
                :tone="getLogLevelTone(row.logLevel)"
                :label="row.logLevel || 'INFO'"
              />
            </template>
          </el-table-column>
          <el-table-column prop="logId" :label="t('monitor.logId')" min-width="210">
            <template #default="{ row }">
              <div v-if="row.logId" class="usual-log-id">
                <copy-chip :value="row.logId" :label="t('monitor.logId')" max-width="150px" />
                <el-tooltip :content="t('monitor.filterByLogId')" placement="top">
                  <el-button
                    link
                    type="primary"
                    :icon="Filter"
                    :aria-label="t('monitor.filterByLogId')"
                    @click="filterByLogId(row.logId)"
                  />
                </el-tooltip>
              </div>
              <span v-else>—</span>
            </template>
          </el-table-column>
          <el-table-column
            prop="requestUri"
            :label="t('monitor.requestUri')"
            min-width="220"
            show-overflow-tooltip
          >
            <template #default="{ row }">
              <span class="saber-mono">{{ row.requestUri || '—' }}</span>
            </template>
          </el-table-column>
          <el-table-column
            prop="createTime"
            :label="t('monitor.logTime')"
            min-width="176"
            show-overflow-tooltip
          >
            <template #default="{ row }">
              <span class="saber-mono">{{ formatLogTime(row.createTime) }}</span>
            </template>
          </el-table-column>
          <el-table-column :label="t('monitor.actions')" fixed="right" width="96" align="center">
            <template #default="{ row }">
              <row-actions
                show-view
                :disabled="loading"
                @view="openDetail(row as UsualLogRecord)"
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
        v-model="drawerVisible"
        :title="t('monitor.usualDetailTitle')"
        :subtitle="t('monitor.usualDetailSubtitle')"
        size="lg"
        :loading="detailLoading"
        :failed="detailFailed"
        @retry="retryDetail"
        @close="handleDrawerClose"
      >
        <detail-section
          v-if="detailData"
          :title="t('monitor.logInfo')"
          :columns="2"
          variant="bordered"
        >
          <field-value :label="t('monitor.logPrimaryKey')" :value="detailData.id" mono copyable />
          <field-value :label="t('monitor.tenantId')" :value="detailData.tenantId" mono />
          <field-value :label="t('monitor.serviceId')" :value="detailData.serviceId" />
          <field-value :label="t('monitor.serverHost')" :value="detailData.serverHost" />
          <field-value :label="t('monitor.serverIp')" :value="detailData.serverIp" mono />
          <field-value :label="t('monitor.softwareEnv')" :value="detailData.env" />
          <field-value :label="t('monitor.logLevel')" :value="detailData.logLevel">
            <status-tag
              :tone="getLogLevelTone(detailData.logLevel)"
              :label="detailData.logLevel || 'INFO'"
            />
          </field-value>
          <field-value :label="t('monitor.operatorAccount')" :value="detailData.account" />
          <field-value
            :label="t('monitor.logId')"
            :value="detailData.logId"
            mono
            copyable
            span="full"
          />
          <field-value
            :label="t('monitor.requestUri')"
            :value="detailData.requestUri"
            mono
            copyable
            span="full"
          />
          <field-value
            :label="t('monitor.createTime')"
            :value="formatLogTime(detailData.createTime)"
            mono
            span="full"
          />
          <field-value
            :label="t('monitor.logSummary')"
            :value="formattedLogData"
            mono
            multiline
            copyable
            span="full"
          />
          <field-value
            :label="t('monitor.userAgent')"
            :value="detailData.userAgent"
            multiline
            span="full"
          />
        </detail-section>

        <section v-if="formattedParams" class="usual-log-params">
          <header class="usual-log-params__header">
            <h4>{{ t('monitor.detailDataMasked') }}</h4>
            <div class="usual-log-params__tools">
              <el-checkbox v-model="wrapParams">{{ t('monitor.wrapLines') }}</el-checkbox>
              <el-button
                text
                size="small"
                :icon="CopyDocument"
                @click="copyWithToast(formattedParams)"
              >
                {{ t('monitor.copyContent') }}
              </el-button>
            </div>
          </header>
          <pre
            class="usual-log-params__code saber-mono"
            :class="{ 'usual-log-params__code--nowrap': !wrapParams }"
            >{{ formattedParams }}</pre
          >
        </section>

        <template v-if="activeIndex >= 0" #footer-extra>
          <div class="usual-log-nav">
            <el-button :disabled="!hasPrev" :icon="ArrowLeft" @click="navigateRecord(-1)">
              {{ t('monitor.prevRecord') }}
            </el-button>
            <span class="usual-log-nav__pos saber-mono">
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
  </page-container>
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
import PageContainer from '@/components/page-container/main.vue';
import DetailSection from '@/components/detail-section/main.vue';
import FieldValue from '@/components/field-value/main.vue';
import StatusTag from '@/components/status-tag/main.vue';
import CopyChip from '@/components/copy-chip/main.vue';
import { usePagedList } from '@/composables/usePagedList';
import { useRemoteDetail } from '@/composables/useRemoteDetail';
import {
  getUsualLogDetail,
  getUsualLogList,
  type UsualLogQuery,
  type UsualLogRecord,
} from '@/api/system/systemLogs';
import { useUserStore } from '@/store/user';
import { hasActionPermission } from '@/utils/permission';
import { copyWithToast } from '@/utils/clipboard';
import {
  formatJsonPretty,
  formatLogTime,
  getLogLevelTone,
  toLogQueryTime,
} from '@/components/system-log/format';

type UsualLogListResponse = Awaited<ReturnType<typeof getUsualLogList>>;
interface UsualLogSearchForm extends UsualLogQuery {
  dateRange: [Date, Date] | null;
}

const { t } = useI18n();
const userStore = useUserStore();
const canRead = computed(() =>
  hasActionPermission(userStore.permission, 'log:usual:list', userStore.isAdmin)
);

const defaultDateRangeTime: [Date, Date] = [
  new Date(2000, 0, 1, 0, 0, 0),
  new Date(2000, 0, 1, 23, 59, 59),
];
const createInitialQuery = (): UsualLogQuery => ({});
const createInitialSearchForm = (): UsualLogSearchForm => ({
  dateRange: null,
});
const searchForm = ref<UsualLogSearchForm>(createInitialSearchForm());
const drawerVisible = ref(false);
const detailId = ref<string>();
const wrapParams = ref(true);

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
} = usePagedList<UsualLogRecord, UsualLogQuery, UsualLogListResponse>({
  fetcher: (current, size, query) => getUsualLogList(current, size, query),
  resolveResponse: response => ({
    records: response.data.data.records,
    total: response.data.data.total,
  }),
  createInitialQuery,
});

const {
  data: detailData,
  loading: detailLoading,
  failed: detailFailed,
  load: loadDetail,
  clear: clearDetail,
} = useRemoteDetail<UsualLogRecord, string>(async id => {
  const response = await getUsualLogDetail(id);
  return response.data.data;
});

const formattedLogData = computed(() => formatJsonPretty(detailData.value?.logData));
const formattedParams = computed(() => formatJsonPretty(detailData.value?.params));
const activeIndex = computed(() =>
  detailId.value ? data.value.findIndex(item => item.id === detailId.value) : -1
);
const hasPrev = computed(() => activeIndex.value > 0);
const hasNext = computed(
  () => activeIndex.value >= 0 && activeIndex.value < data.value.length - 1
);

const handleSearch = () => {
  const [rangeStart, rangeEnd] = Array.isArray(searchForm.value.dateRange)
    ? searchForm.value.dateRange
    : [];
  void search({
    serviceId: searchForm.value.serviceId?.trim() || undefined,
    serverHost: searchForm.value.serverHost?.trim() || undefined,
    logLevel: searchForm.value.logLevel || undefined,
    logId: searchForm.value.logId?.trim() || undefined,
    requestUri: searchForm.value.requestUri?.trim() || undefined,
    startTime: toLogQueryTime(rangeStart),
    endTime: toLogQueryTime(rangeEnd),
  });
};

const handleReset = () => {
  searchForm.value = createInitialSearchForm();
  void reset();
};

const filterByLogId = (logId: string) => {
  searchForm.value.logId = logId;
  handleSearch();
};

const openDetail = (row: UsualLogRecord) => {
  if (!canRead.value) return;
  clearDetail();
  detailId.value = row.id;
  drawerVisible.value = true;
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
    drawerVisible.value = false;
    clearDetail();
    data.value = [];
  }
});

onMounted(() => {
  if (canRead.value) void load();
});
</script>

<style scoped lang="scss">
.log-page {
  min-width: 0;
}

:deep(.el-select) {
  width: 100%;
}

.usual-log-date-range {
  width: 100%;
}

.usual-log-id {
  display: inline-flex;
  max-width: 100%;
  align-items: center;
  gap: var(--saber-space-1);
}

.usual-log-params {
  margin-top: var(--saber-space-5);
  border: 1px solid var(--saber-border);
  border-radius: var(--saber-radius-control);
  background: var(--saber-surface-muted);
  overflow: hidden;
}

.usual-log-params__header {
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

.usual-log-params__tools {
  display: flex;
  align-items: center;
  gap: var(--saber-space-3);
}

.usual-log-params__code {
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

.usual-log-params__code--nowrap {
  white-space: pre;
  overflow-wrap: normal;
}

.usual-log-nav {
  display: flex;
  align-items: center;
  gap: var(--saber-space-2);
}

.usual-log-nav__pos {
  color: var(--saber-text-secondary);
  font-size: var(--saber-font-size-xs);
}
</style>
