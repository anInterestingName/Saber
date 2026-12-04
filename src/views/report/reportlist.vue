<template>
  <page-container layout="workspace" :title="t('report.title')" :show-breadcrumb="false">
    <search-panel
      :model="queryForm"
      :loading="loading"
      @search="search(queryForm)"
      @reset="resetQuery"
      ><el-col :xs="24" :sm="12"
        ><el-form-item :label="t('report.reportName')"
          ><el-input v-model="queryForm.name" clearable /></el-form-item></el-col
    ></search-panel>
    <list-panel :title="t('report.title')">
      <template #actions
        ><el-button v-if="permission.add.value" type="primary" @click="create">
          {{ t('report.createReport') }}
        </el-button></template
      >
      <template #tools
        ><el-button :loading="loading" @click="refresh">{{
          t('common.refresh')
        }}</el-button></template
      >
      <el-table v-loading="loading" :data="data" row-key="id">
        <el-table-column prop="name" :label="t('report.name')" min-width="180" /><el-table-column
          prop="revision"
          :label="t('report.revision')"
          min-width="90"
        /><el-table-column prop="state" :label="t('report.operationState')" min-width="130" />
        <el-table-column :label="t('common.actions')" width="280" fixed="right" align="center"
          ><template #default="{ row }">
            <el-button
              v-if="canPreview"
              link
              :disabled="busy || row.state !== 'ready'"
              @click="openPreview(row as ReportRecord)"
              >{{ t('report.preview') }}</el-button
            >
            <el-button
              v-if="permission.edit.value"
              link
              :disabled="busy || row.state.startsWith('delete_')"
              @click="edit(row as ReportRecord)"
              >{{
                row.state === 'ready' ? t('report.design') : t('report.recoverSave')
              }}</el-button
            >
            <el-button
              v-if="permission.delete.value"
              link
              type="danger"
              :disabled="busy || row.state === 'sync_pending'"
              @click="deleteRow(row as ReportRecord)"
              >{{
                row.state.startsWith('delete_') ? t('report.retryDelete') : t('common.delete')
              }}</el-button
            >
          </template></el-table-column
        >
      </el-table>
      <list-pagination
        :current-page="page.currentPage"
        :page-size="page.pageSize"
        :total="page.total"
        @change="changePagination"
      />
    </list-panel>
    <form-dialog
      v-model="designVisible"
      :mode="form.id ? 'edit' : 'add'"
      :entity-name="t('report.designEntity')"
      :submitting="busy"
      :loading="detailLoading"
      :failed="detailFailed"
      @confirm="save"
      @cancel="closeDesign"
    >
      <el-alert :title="t('report.htmlRuleHint')" type="info" :closable="false" />
      <el-alert
        v-if="expiresAt"
        :title="t('report.sessionValidUntil', { time: expiresAt })"
        type="warning"
        :closable="false"
      />
      <el-alert
        v-if="pending"
        :title="t('report.pendingSaveHint')"
        type="warning"
        :closable="false"
      />
      <el-form
        ref="formRef"
        :model="form"
        label-position="top"
        :disabled="busy || detailLoading || detailFailed || !!pending"
        @submit.prevent
      >
        <el-form-item :label="t('report.name')" prop="name" :rules="nameRules"
          ><el-input v-model="form.name" maxlength="100"
        /></el-form-item>
        <el-form-item :label="t('report.htmlTemplate')" prop="content" :rules="contentRules"
          ><el-input v-model="form.content" type="textarea" :rows="16" maxlength="65536"
        /></el-form-item>
      </el-form>
    </form-dialog>
    <app-dialog
      v-model="previewVisible"
      :title="t('report.previewDialogTitle')"
      size="lg"
      @close="clearPreview"
    >
      <el-form inline @submit.prevent
        ><el-form-item :label="t('report.month')"
          ><el-date-picker
            v-model="month"
            type="month"
            value-format="YYYY-MM"
            :clearable="false" /></el-form-item
        ><el-button :loading="previewLoading" @click="renderPreview">
          {{ t('report.refreshPreview') }}
        </el-button></el-form
      >
      <el-alert
        class="report-preview-alert"
        :title="t('report.previewScopeHint')"
        type="info"
        :closable="false"
      />
      <div v-loading="previewLoading">
        <iframe
          v-if="previewHTML"
          :title="t('report.previewFrameTitle')"
          sandbox=""
          referrerpolicy="no-referrer"
          :srcdoc="previewHTML"
          class="report-frame"
        /><el-empty v-else :description="t('report.selectMonthHint')" />
      </div>
    </app-dialog>
  </page-container>
</template>
<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue';
import { useI18n } from 'vue-i18n';
import { ElForm, ElMessage, ElMessageBox } from 'element-plus';
import dayjs from 'dayjs';
import PageContainer from '@/components/page-container/main.vue';
import AppDialog from '@/components/app-dialog/main.vue';
import SearchPanel from '@/components/search-panel/main.vue';
import ListPanel from '@/components/list-panel/main.vue';
import ListPagination from '@/components/list-pagination/main.vue';
import FormDialog from '@/components/form-dialog/main.vue';
import { usePagedList } from '@/composables/usePagedList';
import { useCrudPermission } from '@/composables/useCrudPermission';
import { hasActionPermission } from '@/utils/permission';
import { useUserStore } from '@/store/user';
import {
  getList,
  saveReport,
  remove,
  openDesign,
  readDesign,
  previewReport,
  type ReportRecord,
  type ReportSave,
} from '@/api/report/report';
import type { PaginationChange } from '@/types/list';
const { t } = useI18n();
const user = useUserStore();
const permission = useCrudPermission('report', {
  list: 'report:view',
  view: 'report:view',
  add: 'report:create',
  edit: 'report:design',
  delete: 'report:delete',
});
const canPreview = computed(() =>
  hasActionPermission(user.permission, 'report:preview', user.isAdmin)
);
const nameRules = computed(() => [{ required: true, message: t('report.nameRequired') }]);
const contentRules = computed(() => [{ required: true, message: t('report.contentRequired') }]);
const queryForm = ref({ name: '' });
const { data, page, loading, search, reset, load, refresh, changePage, changeSize } = usePagedList({
  fetcher: getList,
  resolveResponse: r => r.data.data,
  createInitialQuery: () => ({ name: '' }),
});
const resetQuery = () => {
  queryForm.value = { name: '' };
  void reset();
};
const changePagination = (p: PaginationChange) =>
  p.pageSize !== page.value.pageSize ? changeSize(p.pageSize) : changePage(p.currentPage);
const getSample = () =>
  `<h1>{{title}}</h1><p>{{month}}</p><table><thead><tr><th>${t('report.sample.dept')}</th><th>${t(
    'report.sample.totalUsers'
  )}</th><th>${t('report.sample.newUsers')}</th><th>${t(
    'report.sample.activeUsers'
  )}</th></tr></thead><tbody>{{#each rows}}<tr><td>{{deptName}}</td><td>{{totalUsers}}</td><td>{{newUsers}}</td><td>{{activeUsers}}</td></tr>{{/each}}</tbody></table>`;
const initialForm = (): ReportSave => ({
  name: t('report.defaultName'),
  content: getSample(),
  revision: 0,
  operationKey: crypto.randomUUID(),
});
const form = ref<ReportSave>(initialForm()),
  formRef = ref<InstanceType<typeof ElForm>>();
const designVisible = ref(false),
  busy = ref(false),
  detailLoading = ref(false),
  detailFailed = ref(false),
  expiresAt = ref('');
let designSequence = 0;
const pending = ref<ReportSave>();
const closeDesign = () => {
  ++designSequence;
  form.value = initialForm();
  expiresAt.value = '';
  pending.value = undefined;
};
const create = () => {
  if (busy.value || !permission.add.value) return;
  closeDesign();
  detailLoading.value = false;
  detailFailed.value = false;
  designVisible.value = true;
};
const edit = async (row: ReportRecord) => {
  if (busy.value || !permission.edit.value) return;
  closeDesign();
  const n = ++designSequence,
    tenant = user.tenantId;
  designVisible.value = true;
  detailLoading.value = true;
  detailFailed.value = false;
  try {
    const opened = await openDesign(row.id);
    const r = await readDesign(opened.data.data.session);
    if (n !== designSequence || tenant !== user.tenantId) return;
    const d = r.data.data;
    expiresAt.value = d.expiresAt;
    form.value = {
      id: row.id,
      name: d.pendingName || d.report.name,
      content: d.pendingContent || d.content,
      revision: d.report.revision,
      operationKey: d.report.state === 'ready' ? crypto.randomUUID() : d.report.operationKey,
      session: d.session,
    };
    if (d.report.state !== 'ready') pending.value = { ...form.value };
  } catch {
    if (n === designSequence) detailFailed.value = true;
  } finally {
    if (n === designSequence) detailLoading.value = false;
  }
};
const save = async () => {
  if (
    busy.value ||
    detailFailed.value ||
    !(form.value.id ? permission.edit.value : permission.add.value)
  )
    return;
  if (!(await formRef.value?.validate().catch(() => false))) return;
  busy.value = true;
  const tenant = user.tenantId;
  if (!pending.value) pending.value = { ...form.value };
  try {
    await saveReport(pending.value);
    if (tenant !== user.tenantId) return;
    designVisible.value = false;
    closeDesign();
    ElMessage.success(t('report.saveSuccess'));
    await refresh();
  } catch {
    await refresh();
  } finally {
    busy.value = false;
  }
};
const deleteRow = async (row: ReportRecord) => {
  if (busy.value || !permission.delete.value) return;
  try {
    await ElMessageBox.confirm(t('report.deleteConfirm'), t('report.deleteConfirmTitle'), {
      type: 'warning',
    });
  } catch {
    return;
  }
  busy.value = true;
  try {
    await remove(row);
    ElMessage.success(t('report.deleteSuccess'));
    await refresh();
  } catch {
    await refresh();
  } finally {
    busy.value = false;
  }
};
const previewVisible = ref(false),
  previewLoading = ref(false),
  previewHTML = ref(''),
  month = ref(dayjs().format('YYYY-MM'));
let previewID = '';
let previewSequence = 0;
const clearPreview = () => {
  ++previewSequence;
  previewHTML.value = '';
  previewID = '';
};
const openPreview = async (row: ReportRecord) => {
  if (!canPreview.value) return;
  clearPreview();
  previewID = row.id;
  previewVisible.value = true;
  await renderPreview();
};
const renderPreview = async () => {
  if (!previewID || !canPreview.value) return;
  const n = ++previewSequence,
    tenant = user.tenantId;
  previewLoading.value = true;
  previewHTML.value = '';
  try {
    const r = await previewReport(previewID, month.value);
    if (n !== previewSequence || tenant !== user.tenantId) return;
    previewHTML.value =
      "<meta http-equiv=\"Content-Security-Policy\" content=\"default-src 'none'; style-src 'none'; form-action 'none'; base-uri 'none'\">" +
      r.data.data.html;
  } catch {
    /* 统一提示，清空旧结果 */
  } finally {
    if (n === previewSequence) previewLoading.value = false;
  }
};
watch(
  () => user.tenantId,
  () => {
    designVisible.value = false;
    previewVisible.value = false;
    closeDesign();
    clearPreview();
    void reset();
  }
);
onMounted(() => void load());
onBeforeUnmount(() => {
  closeDesign();
  clearPreview();
});
</script>
<style scoped>
.report-preview-alert {
  margin: var(--saber-space-3) 0 var(--saber-space-4);
}
.report-frame {
  width: 100%;
  height: 60vh;
  min-height: 300px;
  border: 1px solid var(--el-border-color);
  color-scheme: light;
  background: Canvas;
}
</style>
