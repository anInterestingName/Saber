<template>
  <el-result v-if="!canRead" icon="warning" :title="t('monitor.noLogPermission')" />
  <template v-else>
    <search-panel
      :model="searchForm"
      :loading="loading"
      @search="search({ ...searchForm })"
      @reset="resetQuery"
    >
      <el-col :xs="24" :sm="12" :md="8"
        ><el-form-item :label="t('monitor.account')"
          ><el-input v-model="searchForm.account" clearable /></el-form-item
      ></el-col>
      <el-col :xs="24" :sm="12" :md="8"
        ><el-form-item :label="t('monitor.requestPath')"
          ><el-input v-model="searchForm.path" clearable /></el-form-item
      ></el-col>
      <el-col :xs="24" :sm="12" :md="8"
        ><el-form-item :label="t('monitor.traceId')"
          ><el-input v-model="searchForm.traceId" clearable /></el-form-item
      ></el-col>
      <el-col :xs="24" :sm="12" :md="8"
        ><el-form-item :label="t('monitor.statusCode')"
          ><el-input-number
            v-model="searchForm.statusCode"
            :min="100"
            :max="599" /></el-form-item
      ></el-col>
    </search-panel>
    <list-panel :title="kind === 'api' ? t('monitor.apiLogTitle') : t('monitor.errorLogTitle')">
      <template #tools
        ><el-button :loading="loading" @click="refresh">{{
          t('monitor.refresh')
        }}</el-button></template
      >
      <el-table v-loading="loading" :data="data" row-key="id">
        <el-table-column prop="serviceName" :label="t('monitor.service')" min-width="160" />
        <el-table-column prop="account" :label="t('monitor.account')" min-width="120" />
        <el-table-column prop="method" :label="t('monitor.method')" min-width="90" />
        <el-table-column
          prop="path"
          :label="t('monitor.requestPath')"
          min-width="240"
          show-overflow-tooltip
        />
        <el-table-column prop="statusCode" :label="t('monitor.statusCode')" min-width="110" />
        <el-table-column
          v-if="kind === 'api'"
          prop="durationMs"
          :label="t('monitor.durationMs')"
          min-width="120"
        />
        <el-table-column v-else prop="errorType" :label="t('monitor.errorType')" min-width="160" />
        <el-table-column
          prop="traceId"
          :label="t('monitor.traceId')"
          min-width="220"
          show-overflow-tooltip
        />
        <el-table-column prop="createdAt" :label="t('monitor.time')" min-width="180" />
        <el-table-column :label="t('monitor.actions')" width="90" fixed="right" align="center"
          ><template #default="{ row }"
            ><el-button link type="primary" @click="openDetail(row as SystemLogRecord)">{{
              t('monitor.detail')
            }}</el-button></template
          ></el-table-column
        >
      </el-table>
      <template #footer
        ><list-pagination
          v-model:current-page="page.currentPage"
          v-model:page-size="page.pageSize"
          :total="page.total"
          :disabled="loading"
          @change="changePage"
      /></template>
    </list-panel>
    <detail-drawer
      v-model="visible"
      :title="t('monitor.detailTitle')"
      :subtitle="t('monitor.detailSubtitle')"
      size="lg"
    >
      <el-alert type="info" :closable="false" :title="t('monitor.detailAlert')" />
      <template v-if="snapshot">
        <detail-section :title="t('monitor.basicInfo')" :columns="2">
          <field-value :label="t('monitor.logId')" :value="snapshot.id" mono copyable />
          <field-value :label="t('monitor.tenantId')" :value="snapshot.tenantId" mono />
          <field-value :label="t('monitor.service')" :value="snapshot.serviceName" />
          <field-value :label="t('monitor.userId')" :value="snapshot.userId" mono />
          <field-value :label="t('monitor.operatorAccount')" :value="snapshot.account" />
          <field-value :label="t('monitor.requestMethod')" :value="snapshot.method" mono />
          <field-value :label="t('monitor.statusCode')" :value="snapshot.statusCode" mono />
          <field-value :label="t('monitor.durationLabel')" :value="snapshot.durationMs" mono />
          <field-value :label="t('monitor.clientIp')" :value="snapshot.clientIp" mono />
          <field-value :label="t('monitor.createdAt')" :value="snapshot.createdAt" mono />
          <field-value
            :label="t('monitor.traceId')"
            :value="snapshot.traceId"
            mono
            copyable
            span="full"
          />
          <field-value :label="t('monitor.requestPath')" :value="snapshot.path" mono span="full" />
        </detail-section>
        <detail-section :title="t('monitor.requestAndErrorDetail')" :columns="1">
          <field-value
            :label="t('monitor.queryParamsMasked')"
            :value="snapshot.queryParams"
            mono
            multiline
          />
          <field-value
            :label="t('monitor.requestBodyMasked')"
            :value="snapshot.requestBody"
            mono
            multiline
          />
          <field-value :label="t('monitor.errorType')" :value="snapshot.errorType" />
          <field-value :label="t('monitor.errorMsg')" :value="snapshot.errorMsg" multiline />
          <field-value
            :label="t('monitor.stackTrace')"
            :value="snapshot.stackTrace"
            mono
            multiline
          />
        </detail-section>
      </template>
    </detail-drawer>
  </template>
</template>
<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue';
import { useI18n } from 'vue-i18n';
import SearchPanel from '@/components/search-panel/main.vue';
import ListPanel from '@/components/list-panel/main.vue';
import ListPagination from '@/components/list-pagination/main.vue';
import DetailDrawer from '@/components/detail-drawer/main.vue';
import DetailSection from '@/components/detail-section/main.vue';
import FieldValue from '@/components/field-value/main.vue';
import { usePagedList } from '@/composables/usePagedList';
import {
  getSystemLogs,
  type SystemLogKind,
  type SystemLogRecord,
  type LogQuery,
} from '@/api/system/systemLogs';
import { useUserStore } from '@/store/user';
import { hasActionPermission } from '@/utils/permission';
import type { PaginationChange } from '@/types/list';
const props = defineProps<{ kind: SystemLogKind }>();
const { t } = useI18n();
const user = useUserStore();
const canRead = computed(() =>
  hasActionPermission(user.permission, `log:${props.kind}:list`, user.isAdmin)
);
const searchForm = ref<LogQuery>({});
const { data, page, loading, load, search, reset, refresh } = usePagedList<
  SystemLogRecord,
  LogQuery,
  Awaited<ReturnType<typeof getSystemLogs>>
>({
  fetcher: (current, size, query) => getSystemLogs(props.kind, current, size, query),
  resolveResponse: res => res.data.data,
  createInitialQuery: () => ({}),
});
const resetQuery = () => {
  searchForm.value = {};
  void reset();
};
const changePage = (value: PaginationChange) => {
  page.value = { ...page.value, ...value };
  void load();
};
const snapshot = ref<SystemLogRecord>(),
  visible = ref(false);
const openDetail = (row: SystemLogRecord) => {
  if (canRead.value) {
    snapshot.value = { ...row };
    visible.value = true;
  }
};
watch(canRead, allowed => {
  if (!allowed) {
    visible.value = false;
    snapshot.value = undefined;
    data.value = [];
  }
});
onMounted(() => {
  if (canRead.value) void load();
});
</script>
<style scoped>
:deep(.el-input-number) {
  width: 100%;
}
</style>
