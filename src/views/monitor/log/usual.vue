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
          <el-form-item :label="t('monitor.serviceId')">
            <el-input
              v-model="searchForm.serviceId"
              clearable
              :placeholder="t('monitor.serviceIdPlaceholder')"
            />
          </el-form-item>
        </el-col>
        <el-col :xs="24" :sm="12" :md="6">
          <el-form-item :label="t('monitor.serverHost')">
            <el-input
              v-model="searchForm.serverHost"
              clearable
              :placeholder="t('monitor.serverHostPlaceholder')"
            />
          </el-form-item>
        </el-col>
        <el-col :xs="24" :sm="12" :md="6">
          <el-form-item :label="t('monitor.logLevel')">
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
          <el-form-item :label="t('monitor.requestUri')">
            <el-input
              v-model="searchForm.requestUri"
              clearable
              :placeholder="t('monitor.requestUriPlaceholder')"
            />
          </el-form-item>
        </el-col>
      </search-panel>

      <list-panel :title="t('monitor.usualListTitle')">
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
          />
          <el-table-column
            prop="env"
            :label="t('monitor.env')"
            min-width="90"
            show-overflow-tooltip
          />
          <el-table-column
            prop="logLevel"
            :label="t('monitor.logLevel')"
            min-width="100"
            show-overflow-tooltip
          />
          <el-table-column
            prop="logId"
            :label="t('monitor.logId')"
            min-width="180"
            show-overflow-tooltip
          />
          <el-table-column
            prop="requestUri"
            :label="t('monitor.requestUri')"
            min-width="220"
            show-overflow-tooltip
          />
          <el-table-column
            prop="createTime"
            :label="t('monitor.logTime')"
            min-width="170"
            show-overflow-tooltip
          />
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
        <detail-section v-if="detailData" :title="t('monitor.logInfo')">
          <field-value :label="t('monitor.logPrimaryKey')" :value="detailData.id" copyable />
          <field-value :label="t('monitor.tenantId')" :value="detailData.tenantId" />
          <field-value :label="t('monitor.serviceId')" :value="detailData.serviceId" />
          <field-value :label="t('monitor.serverHost')" :value="detailData.serverHost" />
          <field-value :label="t('monitor.serverIp')" :value="detailData.serverIp" />
          <field-value :label="t('monitor.softwareEnv')" :value="detailData.env" />
          <field-value :label="t('monitor.logLevel')" :value="detailData.logLevel" />
          <field-value :label="t('monitor.operatorAccount')" :value="detailData.account || '-'" />
          <field-value :label="t('monitor.logId')" :value="detailData.logId" copyable span="full" />
          <field-value :label="t('monitor.requestUri')" :value="detailData.requestUri" span="full" />
          <field-value :label="t('monitor.createTime')" :value="detailData.createTime" span="full" />
          <field-value
            :label="t('monitor.logSummary')"
            :value="detailData.logData"
            multiline
            span="full"
          />
          <field-value
            :label="t('monitor.userAgent')"
            :value="detailData.userAgent"
            multiline
            span="full"
          />
          <field-value
            :label="t('monitor.detailDataMasked')"
            :value="detailData.params"
            multiline
            span="full"
          />
        </detail-section>
      </detail-drawer>
    </template>
  </page-container>
</template>

<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue';
import { useI18n } from 'vue-i18n';
import { Refresh } from '@element-plus/icons-vue';
import SearchPanel from '@/components/search-panel/main.vue';
import ListPanel from '@/components/list-panel/main.vue';
import ListPagination from '@/components/list-pagination/main.vue';
import RowActions from '@/components/row-actions/main.vue';
import DetailDrawer from '@/components/detail-drawer/main.vue';
import PageContainer from '@/components/page-container/main.vue';
import DetailSection from '@/components/detail-section/main.vue';
import FieldValue from '@/components/field-value/main.vue';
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
import type { PaginationChange } from '@/types/list';

type UsualLogListResponse = Awaited<ReturnType<typeof getUsualLogList>>;

const { t } = useI18n();
const userStore = useUserStore();
const canRead = computed(() =>
  hasActionPermission(userStore.permission, 'log:usual:list', userStore.isAdmin)
);

const createInitialQuery = (): UsualLogQuery => ({});
const searchForm = ref<UsualLogQuery>(createInitialQuery());
const drawerVisible = ref(false);
const detailId = ref<string>();

const { data, page, loading, load, search, reset, refresh } = usePagedList<
  UsualLogRecord,
  UsualLogQuery,
  UsualLogListResponse
>({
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

const handleSearch = () => {
  void search({ ...searchForm.value });
};

const handleReset = () => {
  searchForm.value = createInitialQuery();
  void reset();
};

const handlePageChange = (nextPage: PaginationChange) => {
  page.value = { ...page.value, ...nextPage };
  void load();
};

const openDetail = (row: UsualLogRecord) => {
  if (!canRead.value) return;
  clearDetail();
  detailId.value = row.id;
  drawerVisible.value = true;
  void loadDetail(row.id);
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
</style>
