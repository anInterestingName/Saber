<template>
  <page-container
    layout="workspace"
    :title="t('report.title')"
    :description="t('report.description')"
    :show-breadcrumb="false"
  >
    <template #actions>
      <el-button v-if="permission.add.value" type="primary" :icon="Plus" @click="create">
        {{ t('report.createReport') }}
      </el-button>
    </template>

    <search-panel
      :model="queryForm"
      :loading="loading"
      @search="handleSearch"
      @reset="resetQuery"
    >
      <el-col :xs="24" :sm="12" :md="8">
        <el-form-item :label="t('report.reportName')">
          <el-input
            v-model="queryForm.name"
            clearable
            :placeholder="t('report.reportNamePlaceholder')"
          />
        </el-form-item>
      </el-col>
    </search-panel>

    <list-panel :failed="listFailed" :loading="loading" @retry="refresh">
      <template #tools>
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

      <el-table v-loading="loading" :data="data" row-key="id">
        <el-table-column type="index" label="#" fixed="left" width="60" align="center" />
        <el-table-column
          prop="name"
          :label="t('report.name')"
          min-width="200"
          show-overflow-tooltip
        />
        <el-table-column prop="revision" :label="t('report.revision')" min-width="100">
          <template #default="{ row }">
            <span class="saber-mono">v{{ row.revision ?? 0 }}</span>
          </template>
        </el-table-column>
        <el-table-column prop="state" :label="t('report.operationState')" min-width="140">
          <template #default="{ row }">
            <status-tag :tone="getStateTone(row.state)" :label="getStateLabel(row.state)" />
          </template>
        </el-table-column>
        <el-table-column :label="t('common.actions')" width="240" fixed="right" align="center">
          <template #default="{ row }">
            <row-actions
              :actions="getRowActions(row as ReportRecord)"
              :max-inline="3"
              :disabled="busy"
              @action="key => handleRowAction(key, row as ReportRecord)"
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

    <form-dialog
      v-model="designVisible"
      :mode="form.id ? 'edit' : 'add'"
      :entity-name="t('report.designEntity')"
      :submitting="busy"
      :loading="detailLoading"
      :failed="detailFailed"
      :dirty="designDirty"
      :confirm-disabled="sessionExpired || Boolean(pending)"
      size="lg"
      destroy-on-close
      @retry="retryEdit"
      @confirm="save"
      @cancel="closeDesign"
    >
      <template v-if="expiresAt" #status>
        <el-tooltip
          :content="
            sessionExpired
              ? t('report.sessionExpired')
              : t('report.sessionRemaining', { time: expiresAt, countdown: remainingLabel })
          "
          placement="top"
        >
          <status-tag
            :tone="sessionExpired ? 'danger' : 'warning'"
            :label="
              sessionExpired
                ? t('report.sessionExpiredTag')
                : t('report.sessionRemainingTag', { countdown: remainingLabel })
            "
          />
        </el-tooltip>
      </template>

      <template #footer-extra>
        <el-button
          v-if="!detailFailed"
          :icon="View"
          :disabled="detailLoading"
          @click="openDraftPreview"
        >
          {{ t('report.previewDraft') }}
        </el-button>
      </template>

      <el-alert
        v-if="sessionExpired"
        :title="t('report.sessionExpired')"
        type="error"
        :closable="false"
        show-icon
      />
      <div v-else-if="pending" class="report-pending-hint">
        <inline-hint tone="warning" :text="t('report.pendingSaveHint')" />
      </div>
      <el-form
        ref="formRef"
        :model="form"
        label-position="top"
        :disabled="busy || detailLoading || detailFailed || !!pending"
        @submit.prevent
      >
        <el-form-item :label="t('report.name')" prop="name" :rules="nameRules">
          <el-input
            v-model="form.name"
            maxlength="100"
            :placeholder="t('report.reportNamePlaceholder')"
          />
        </el-form-item>
        <el-form-item :label="t('report.htmlTemplate')" prop="content" :rules="contentRules">
          <el-input
            v-model="form.content"
            class="saber-mono"
            type="textarea"
            :rows="16"
            maxlength="65536"
            show-word-limit
          />
          <inline-hint tone="info" :text="t('report.htmlRuleHint')" />
        </el-form-item>
      </el-form>
    </form-dialog>

    <app-dialog
      v-model="previewVisible"
      :title="previewMode === 'draft' ? t('report.draftPreviewTitle') : t('report.previewDialogTitle')"
      :subtitle="previewMode === 'draft' ? t('report.draftPreviewHint') : t('report.previewScopeHint')"
      size="lg"
      @close="clearPreview"
    >
      <el-form v-if="previewMode === 'server'" inline @submit.prevent>
        <el-form-item :label="t('report.month')">
          <el-date-picker
            v-model="month"
            type="month"
            value-format="YYYY-MM"
            :clearable="false"
            @change="renderPreview"
          />
        </el-form-item>
        <el-button :loading="previewLoading" :icon="Refresh" @click="renderPreview">
          {{ t('report.refreshPreview') }}
        </el-button>
      </el-form>
      <div v-loading="previewLoading">
        <iframe
          v-if="previewHTML"
          :title="t('report.previewFrameTitle')"
          sandbox=""
          referrerpolicy="no-referrer"
          :srcdoc="previewHTML"
          class="report-frame"
        />
        <el-empty v-else :description="t('report.selectMonthHint')" />
      </div>

      <template #footer="{ close }">
        <el-button @click="close">{{ t('common.close') }}</el-button>
      </template>
    </app-dialog>
  </page-container>
</template>

<script setup lang="ts">
import { computed, onActivated, onBeforeUnmount, onDeactivated, onMounted, ref, watch } from 'vue';
import { useI18n } from 'vue-i18n';
import { Delete, Edit, Plus, Refresh, View } from '@element-plus/icons-vue';
import { ElForm } from 'element-plus';
import dayjs from 'dayjs';
import PageContainer from '@/components/page-container/main.vue';
import AppDialog from '@/components/app-dialog/main.vue';
import SearchPanel from '@/components/search-panel/main.vue';
import ListPanel from '@/components/list-panel/main.vue';
import ListPagination from '@/components/list-pagination/main.vue';
import RowActions, { type RowActionItem } from '@/components/row-actions/main.vue';
import InlineHint from '@/components/inline-hint/main.vue';
import StatusTag from '@/components/status-tag/main.vue';
import FormDialog from '@/components/form-dialog/main.vue';
import { confirmAction, showSuccessMessage } from '@/utils/feedback';
import { usePagedList } from '@/composables/usePagedList';
import { useCrudPermission } from '@/composables/useCrudPermission';
import { useFormDirty } from '@/composables/useFormDirty';
import { hasActionPermission } from '@/utils/permission';
import { useUserStore } from '@/store/user';
import type { StatusTone } from '@/types/primitives';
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

const {
  data,
  page,
  loading,
  failed: listFailed,
  search,
  reset,
  load,
  refresh,
  handlePageChange,
} = usePagedList({
  fetcher: getList,
  resolveResponse: r => r.data.data,
  createInitialQuery: () => ({ name: '' }),
});

const handleSearch = () => void search({ ...queryForm.value });
const resetQuery = () => {
  queryForm.value = { name: '' };
  void reset();
};

const getStateTone = (state?: string): StatusTone => {
  if (state === 'ready') return 'success';
  if (state?.startsWith('delete_')) return 'danger';
  if (state === 'sync_pending') return 'warning';
  return 'neutral';
};

const getStateLabel = (state?: string) => {
  if (state === 'ready') return t('report.stateReady');
  if (state === 'sync_pending') return t('report.stateSyncPending');
  if (state?.startsWith('delete_')) return t('report.stateDeletePending');
  return state || '—';
};

const getRowActions = (row: ReportRecord): RowActionItem[] => {
  const actions: RowActionItem[] = [];
  if (canPreview.value) {
    actions.push({
      key: 'preview',
      label: t('report.preview'),
      icon: View,
      disabled: busy.value || row.state !== 'ready',
    });
  }
  if (permission.edit.value) {
    actions.push({
      key: 'design',
      label: row.state === 'ready' ? t('report.design') : t('report.recoverSave'),
      icon: Edit,
      disabled: busy.value || row.state.startsWith('delete_'),
    });
  }
  if (permission.delete.value) {
    actions.push({
      key: 'delete',
      label: row.state.startsWith('delete_') ? t('report.retryDelete') : t('common.delete'),
      icon: Delete,
      danger: true,
      disabled: busy.value || row.state === 'sync_pending',
    });
  }
  return actions;
};

const handleRowAction = (key: string, row: ReportRecord) => {
  if (key === 'preview') void openPreview(row);
  else if (key === 'design') void edit(row);
  else if (key === 'delete') void deleteRow(row);
};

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

const form = ref<ReportSave>(initialForm());
const formRef = ref<InstanceType<typeof ElForm>>();
const designVisible = ref(false);
const busy = ref(false);
const detailLoading = ref(false);
const detailFailed = ref(false);
const expiresAt = ref('');
const remainingSeconds = ref<number | null>(null);
const editingRow = ref<ReportRecord>();
let designSequence = 0;
let countdownTimer: ReturnType<typeof setInterval> | undefined;
const pending = ref<ReportSave>();

const { dirty: designDirty, markClean: markDesignClean } = useFormDirty(
  () => ({ name: form.value.name, content: form.value.content }),
  { enabled: () => designVisible.value && !detailLoading.value && !detailFailed.value && !pending.value }
);

const stopCountdown = () => {
  if (countdownTimer) {
    clearInterval(countdownTimer);
    countdownTimer = undefined;
  }
  remainingSeconds.value = null;
};

const updateCountdown = () => {
  if (!expiresAt.value) {
    remainingSeconds.value = null;
    return;
  }
  const diff = dayjs(expiresAt.value).diff(dayjs(), 'second');
  remainingSeconds.value = Number.isNaN(diff) ? null : Math.max(diff, 0);
};

const startCountdown = () => {
  stopCountdown();
  updateCountdown();
  if (expiresAt.value) {
    countdownTimer = setInterval(updateCountdown, 1000);
  }
};

const sessionExpired = computed(
  () => Boolean(expiresAt.value) && remainingSeconds.value !== null && remainingSeconds.value <= 0
);

const remainingLabel = computed(() => {
  if (remainingSeconds.value === null) return '—';
  const mins = Math.floor(remainingSeconds.value / 60);
  const secs = remainingSeconds.value % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
});

const closeDesign = () => {
  ++designSequence;
  stopCountdown();
  editingRow.value = undefined;
  form.value = initialForm();
  markDesignClean();
  expiresAt.value = '';
  pending.value = undefined;
};

const create = () => {
  if (busy.value || !permission.add.value) return;
  closeDesign();
  detailLoading.value = false;
  detailFailed.value = false;
  markDesignClean();
  designVisible.value = true;
};

const loadDesignRow = async (row: ReportRecord) => {
  const n = ++designSequence;
  const tenant = user.tenantId;
  detailLoading.value = true;
  detailFailed.value = false;
  try {
    const opened = await openDesign(row.id);
    const r = await readDesign(opened.data.data.session);
    if (n !== designSequence || tenant !== user.tenantId) return;
    const d = r.data.data;
    expiresAt.value = d.expiresAt;
    startCountdown();
    form.value = {
      id: row.id,
      name: d.pendingName || d.report.name,
      content: d.pendingContent || d.content,
      revision: d.report.revision,
      operationKey: d.report.state === 'ready' ? crypto.randomUUID() : d.report.operationKey,
      session: d.session,
    };
    markDesignClean();
    if (d.report.state !== 'ready') pending.value = { ...form.value };
  } catch {
    if (n === designSequence) detailFailed.value = true;
  } finally {
    if (n === designSequence) detailLoading.value = false;
  }
};

const edit = async (row: ReportRecord) => {
  if (busy.value || !permission.edit.value) return;
  closeDesign();
  editingRow.value = row;
  designVisible.value = true;
  await loadDesignRow(row);
};

const retryEdit = () => {
  if (editingRow.value) void loadDesignRow(editingRow.value);
};

const save = async () => {
  if (
    busy.value ||
    detailFailed.value ||
    sessionExpired.value ||
    !(form.value.id ? permission.edit.value : permission.add.value)
  ) {
    return;
  }
  if (!(await formRef.value?.validate().catch(() => false))) return;
  busy.value = true;
  const tenant = user.tenantId;
  if (!pending.value) pending.value = { ...form.value };
  try {
    await saveReport(pending.value);
    if (tenant !== user.tenantId) return;
    markDesignClean();
    designVisible.value = false;
    closeDesign();
    showSuccessMessage(t('report.saveSuccess'));
    await refresh();
  } catch {
    await refresh();
  } finally {
    busy.value = false;
  }
};

const deleteRow = async (row: ReportRecord) => {
  if (busy.value || !permission.delete.value) return;
  const confirmed = await confirmAction({
    title: t('report.deleteConfirmTitle'),
    message: t('report.deleteConfirm'),
    type: 'warning',
    confirmText: t('common.delete'),
    cancelText: t('common.cancel'),
    danger: true,
  });
  if (!confirmed) return;
  busy.value = true;
  try {
    await remove(row);
    showSuccessMessage(t('report.deleteSuccess'));
    await refresh();
  } catch {
    await refresh();
  } finally {
    busy.value = false;
  }
};

const previewVisible = ref(false);
const previewMode = ref<'server' | 'draft'>('server');
const previewLoading = ref(false);
const previewHTML = ref('');
const month = ref(dayjs().format('YYYY-MM'));
let previewID = '';
let previewSequence = 0;

const CSP_HEADER =
  "<meta http-equiv=\"Content-Security-Policy\" content=\"default-src 'none'; style-src 'none'; form-action 'none'; base-uri 'none'\">";

const escapeHtml = (value: string) =>
  value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');

const renderLocalDraftHtml = (template: string, reportName: string, targetMonth: string) => {
  const sampleRows = [
    { deptName: 'R&D', totalUsers: 42, newUsers: 5, activeUsers: 39 },
    { deptName: 'Operations', totalUsers: 28, newUsers: 2, activeUsers: 26 },
  ];
  const withRows = template.replace(
    /\{\{#each rows\}\}([\s\S]*?)\{\{\/each\}\}/g,
    (_match, rowTpl: string) =>
      sampleRows
        .map(item =>
          rowTpl
            .replace(/\{\{deptName\}\}/g, escapeHtml(item.deptName))
            .replace(/\{\{totalUsers\}\}/g, String(item.totalUsers))
            .replace(/\{\{newUsers\}\}/g, String(item.newUsers))
            .replace(/\{\{activeUsers\}\}/g, String(item.activeUsers))
        )
        .join('')
  );
  return (
    CSP_HEADER +
    withRows
      .replace(/\{\{title\}\}/g, escapeHtml(reportName || t('report.defaultName')))
      .replace(/\{\{month\}\}/g, escapeHtml(targetMonth))
  );
};

const clearPreview = () => {
  ++previewSequence;
  previewHTML.value = '';
  previewID = '';
};

const openDraftPreview = () => {
  clearPreview();
  previewMode.value = 'draft';
  previewHTML.value = renderLocalDraftHtml(
    form.value.content || '',
    form.value.name || '',
    month.value
  );
  previewVisible.value = true;
};

const openPreview = async (row: ReportRecord) => {
  if (!canPreview.value) return;
  clearPreview();
  previewMode.value = 'server';
  previewID = row.id;
  previewVisible.value = true;
  await renderPreview();
};

const renderPreview = async () => {
  if (!previewID || !canPreview.value || previewMode.value !== 'server') return;
  const n = ++previewSequence;
  const tenant = user.tenantId;
  previewLoading.value = true;
  previewHTML.value = '';
  try {
    const r = await previewReport(previewID, month.value);
    if (n !== previewSequence || tenant !== user.tenantId) return;
    previewHTML.value = CSP_HEADER + r.data.data.html;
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

onActivated(() => {
  if (designVisible.value && expiresAt.value) {
    startCountdown();
  }
});

onDeactivated(stopCountdown);

onBeforeUnmount(() => {
  closeDesign();
  clearPreview();
});
</script>

<style scoped lang="scss">
.report-pending-hint {
  margin-bottom: var(--saber-space-4);
}

.report-frame {
  width: 100%;
  height: 60vh;
  min-height: 300px;
  border: 1px solid var(--saber-border);
  border-radius: var(--saber-radius-control);
  color-scheme: light;
  background: Canvas;
}
</style>
