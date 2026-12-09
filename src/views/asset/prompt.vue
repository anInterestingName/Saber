<template>
  <page-container
    layout="content"
    :title="t('asset.prompt.pageTitle')"
    :description="t('asset.prompt.pageDescription')"
    :show-breadcrumb="false"
  >
    <template #actions>
      <el-button
        v-if="canAdd"
        type="primary"
        :icon="Plus"
        :disabled="operationRunning"
        @click="openAdd"
      >
        {{ t('asset.prompt.addPrompt') }}
      </el-button>
    </template>

    <div class="prompt-management-page">
      <search-panel
        :model="searchForm"
        :loading="loading"
        label-width="auto"
        @search="handleSearch"
        @reset="handleReset"
      >
        <el-col :xs="24" :sm="12" :md="6">
          <el-form-item :label="t('asset.prompt.name')" prop="name">
            <el-input
              v-model="searchForm.name"
              clearable
              :placeholder="t('asset.prompt.namePlaceholder')"
            />
          </el-form-item>
        </el-col>
        <el-col :xs="24" :sm="12" :md="6">
          <el-form-item :label="t('asset.prompt.code')" prop="code">
            <el-input
              v-model="searchForm.code"
              clearable
              :placeholder="t('asset.prompt.codePlaceholder')"
            />
          </el-form-item>
        </el-col>
        <el-col :xs="24" :sm="12" :md="6">
          <el-form-item :label="t('asset.prompt.status')" prop="status">
            <el-select
              v-model="searchForm.status"
              clearable
              :placeholder="t('asset.prompt.allStatuses')"
            >
              <el-option :label="t('asset.promptStatus.draft')" :value="0" />
              <el-option :label="t('asset.promptStatus.published')" :value="1" />
              <el-option :label="t('asset.promptStatus.disabled')" :value="2" />
            </el-select>
          </el-form-item>
        </el-col>
        <el-col :xs="24" :sm="12" :md="6">
          <el-form-item :label="t('asset.prompt.type')" prop="promptType">
            <el-select
              v-model="searchForm.promptType"
              clearable
              :placeholder="t('asset.prompt.allTypes')"
            >
              <el-option
                v-for="option in promptTypeOptions"
                :key="option.value"
                :label="option.label"
                :value="option.value"
              />
            </el-select>
          </el-form-item>
        </el-col>
        <el-col :xs="24" :sm="12" :md="6">
          <el-form-item :label="t('asset.prompt.publishMode')" prop="publishMode">
            <el-select
              v-model="searchForm.publishMode"
              clearable
              :placeholder="t('asset.prompt.allPublishModes')"
            >
              <el-option
                v-for="option in promptPublishModeOptions"
                :key="option.value"
                :label="option.label"
                :value="option.value"
              />
            </el-select>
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
          <el-table-column
            prop="promptName"
            :label="t('asset.prompt.name')"
            min-width="180"
            show-overflow-tooltip
          >
            <template #default="{ row }">
              <el-button
                v-if="canPreview || canView"
                type="primary"
                link
                class="prompt-name-link"
                :disabled="operationRunning"
                @click="canPreview ? openPreview(row.id) : openView(row.id)"
              >
                {{ row.promptName }}
              </el-button>
              <span v-else>{{ row.promptName }}</span>
            </template>
          </el-table-column>
          <el-table-column
            prop="promptCode"
            :label="t('asset.prompt.code')"
            min-width="180"
          >
            <template #default="{ row }">
              <copy-chip :value="row.promptCode" :label="t('asset.prompt.code')" />
            </template>
          </el-table-column>
          <el-table-column :label="t('asset.prompt.type')" min-width="100">
            <template #default="{ row }">
              {{ getPromptTypeLabel(row as PromptListItem) }}
            </template>
          </el-table-column>
          <el-table-column :label="t('asset.prompt.publishMode')" min-width="120">
            <template #default="{ row }">
              <status-tag
                :tone="row.publishMode === 2 ? 'primary' : 'neutral'"
                :dot="false"
                effect="plain"
                :label="getPublishModeLabel(row as PromptListItem)"
              />
            </template>
          </el-table-column>
          <el-table-column :label="t('asset.prompt.status')" min-width="108">
            <template #default="{ row }">
              <status-tag
                :tone="getStatusTone(row.status)"
                :label="getStatusLabel(row as PromptListItem)"
              />
            </template>
          </el-table-column>
          <el-table-column :label="t('asset.prompt.currentVersion')" min-width="108">
            <template #default="{ row }">
              <span class="saber-mono">{{
                row.currentVersionNo ? `V${row.currentVersionNo}` : '—'
              }}</span>
            </template>
          </el-table-column>
          <el-table-column :label="t('asset.prompt.draftStatus')" min-width="136">
            <template #default="{ row }">
              <status-tag
                v-if="row.draftDirty"
                tone="warning"
                :label="t('asset.prompt.draftDirtyTag')"
              />
              <span v-else>—</span>
            </template>
          </el-table-column>
          <el-table-column
            prop="updateTime"
            :label="t('asset.prompt.updateTime')"
            min-width="176"
            show-overflow-tooltip
          >
            <template #default="{ row }">
              <span class="saber-mono">{{ formatTime(row.updateTime) }}</span>
            </template>
          </el-table-column>
          <el-table-column
            v-if="hasAnyRowAction"
            :label="t('common.actions')"
            fixed="right"
            width="248"
            align="center"
          >
            <template #default="{ row }">
              <row-actions
                :actions="getVisibleCustomActions(row as PromptListItem)"
                :show-delete="canDelete && row.actions.removable"
                :max-inline="3"
                :disabled="isRowBusy(row.id)"
                @delete="deletePrompt(row.id)"
                @action="action => handleRowAction(action, row as PromptListItem)"
              />
            </template>
          </el-table-column>

          <template #empty>
            <div class="prompt-empty">
              <el-empty :description="t('asset.prompt.empty')" :image-size="88" />
              <el-button v-if="canAdd" type="primary" :icon="Plus" @click="openAdd">
                {{ t('asset.prompt.addPrompt') }}
              </el-button>
            </div>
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

      <prompt-editor-dialog
        v-if="editorMounted"
        v-model="editorVisible"
        :mode="editorMode"
        :prompt-id="editorPromptId"
        :can-preview="canPreview"
        :can-publish="canPublish"
        :can-create="canAdd"
        :can-edit="canEdit"
        @saved="handleEditorSaved"
      />

      <prompt-preview-drawer v-if="previewMounted" v-model="previewVisible" :snapshot="previewSnapshot" />

      <prompt-version-drawer
        v-if="versionMounted"
        v-model="versionVisible"
        :prompt-id="versionPromptId"
        :can-rollback="canRollback"
        :refresh-key="versionRefreshKey"
        @rollback-request="openRollback"
      />

      <prompt-action-dialog
        v-if="actionMounted"
        v-model="actionVisible"
        :action="actionType"
        :detail="actionDetail"
        :target-version="actionTargetVersion"
        @completed="handleActionCompleted"
        @reload="reloadActionContext"
      />

      <form-dialog
        v-model="copyVisible"
        mode="add"
        :entity-name="t('asset.prompt.copyEntity')"
        :submitting="copying"
        :dirty="copyDirty"
        size="sm"
        destroy-on-close
        @confirm="submitCopy"
        @cancel="resetCopy"
      >
        <el-form ref="copyFormRef" :model="copyForm" :rules="copyRules" label-width="auto">
          <el-form-item :label="t('asset.prompt.copySource')">
            <span>{{ copySourceName }}</span>
          </el-form-item>
          <el-form-item :label="t('asset.prompt.copyNewName')" prop="promptName">
            <el-input
              v-model="copyForm.promptName"
              maxlength="100"
              :placeholder="t('asset.prompt.copyNewNamePlaceholder')"
            />
          </el-form-item>
          <el-form-item :label="t('asset.prompt.copyNewCode')" prop="promptCode">
            <el-input
              v-model="copyForm.promptCode"
              maxlength="64"
              :placeholder="t('asset.prompt.copyNewCodePlaceholder')"
              @blur="normalizeCopyCode"
            />
          </el-form-item>
        </el-form>
      </form-dialog>
    </div>
  </page-container>
</template>

<script setup lang="ts">
import { computed, defineAsyncComponent, onMounted, ref, watch, type Component } from 'vue';
import { useI18n } from 'vue-i18n';
import { storeToRefs } from 'pinia';
import {
  CircleClose,
  Clock,
  CopyDocument,
  Edit,
  Plus,
  Promotion,
  Refresh,
  View,
} from '@element-plus/icons-vue';
import { ElForm, type FormRules } from 'element-plus';
import dayjs from 'dayjs';
import SearchPanel from '@/components/search-panel/main.vue';
import ListPanel from '@/components/list-panel/main.vue';
import ListPagination from '@/components/list-pagination/main.vue';
import RowActions from '@/components/row-actions/main.vue';
import FormDialog from '@/components/form-dialog/main.vue';
import StatusTag from '@/components/status-tag/main.vue';
import CopyChip from '@/components/copy-chip/main.vue';
import type { PromptAction } from './components/prompt-action-dialog.vue';

const PromptEditorDialog = defineAsyncComponent(
  () => import('./components/prompt-editor-dialog.vue')
);
const PromptPreviewDrawer = defineAsyncComponent(
  () => import('./components/prompt-preview-drawer.vue')
);
const PromptVersionDrawer = defineAsyncComponent(
  () => import('./components/prompt-version-drawer.vue')
);
const PromptActionDialog = defineAsyncComponent(
  () => import('./components/prompt-action-dialog.vue')
);
import { useCrudPermission } from '@/composables/useCrudPermission';
import { useFormDirty } from '@/composables/useFormDirty';
import { usePagedList } from '@/composables/usePagedList';
import { useUserStore } from '@/store/user';
import { confirmAction, showSuccessMessage, showWarningMessage } from '@/utils/feedback';
import { hasActionPermission } from '@/utils/permission';
import type { StatusTone } from '@/types/primitives';
import {
  copyPrompt,
  getPromptDetail,
  getPromptList,
  promptPublishModeOptions,
  promptTypeOptions,
  removePrompt,
  type PromptDetail,
  type PromptDraftPayload,
  type PromptListItem,
  type PromptMutation,
  type PromptQuery,
  type PromptVersion,
} from '@/api/ai/prompt';
import type { CrudMode } from '@/types/crud';
import { normalizePromptVariable } from './promptVariable';

type PromptListResponse = Awaited<ReturnType<typeof getPromptList>>;
type RowCustomAction = 'preview' | 'versions' | 'edit' | 'publish' | 'disable' | 'view' | 'copy';

interface PromptRowAction {
  key: RowCustomAction;
  label: string;
  icon: Component;
  overflow?: boolean;
}

interface CopyForm {
  promptName: string;
  promptCode: string;
}

const createInitialQuery = (): PromptQuery => ({});
const createCopyForm = (): CopyForm => ({ promptName: '', promptCode: '' });

const { t } = useI18n();
const searchForm = ref<PromptQuery>(createInitialQuery());
const editorVisible = ref(false);
const editorMode = ref<CrudMode>('add');
const editorPromptId = ref<string>();
const previewVisible = ref(false);
const previewSnapshot = ref<PromptDraftPayload | null>(null);
const versionVisible = ref(false);
const versionPromptId = ref<string>();
const versionRefreshKey = ref(0);
const actionVisible = ref(false);
const actionType = ref<PromptAction>('publish');
const actionDetail = ref<PromptDetail | null>(null);
const actionTargetVersion = ref<PromptVersion | null>(null);
const copyVisible = ref(false);
const copySourceId = ref('');
const copySourceName = ref('');
const copyForm = ref<CopyForm>(createCopyForm());
const copyFormRef = ref<InstanceType<typeof ElForm>>();
const copying = ref(false);
const contextLoadingPromptId = ref('');
const deletingPromptId = ref('');
let latestContextRequest = 0;

const { dirty: copyDirty, markClean: markCopyClean } = useFormDirty(copyForm);

const { permission, isAdmin } = storeToRefs(useUserStore());
const {
  add: canAdd,
  view: canView,
  edit: canEdit,
  delete: canDelete,
} = useCrudPermission('prompt', {
  add: 'ai:prompt:create',
  view: 'ai:prompt:view',
  edit: 'ai:prompt:edit',
  delete: 'ai:prompt:delete',
});
const hasPromptAction = (action: string) =>
  hasActionPermission(permission.value, `ai:prompt:${action}`, isAdmin.value);
const canCopy = computed(() => hasPromptAction('copy'));
const canPreview = computed(() => hasPromptAction('preview'));
const canPublish = computed(() => hasPromptAction('publish'));
const canDisable = computed(() => hasPromptAction('disable'));
const canRollback = computed(() => hasPromptAction('rollback'));
const hasAnyRowAction = computed(
  () =>
    canView.value ||
    canEdit.value ||
    canDelete.value ||
    canCopy.value ||
    canPreview.value ||
    canPublish.value ||
    canDisable.value
);
const operationRunning = computed(() =>
  Boolean(contextLoadingPromptId.value || deletingPromptId.value || copying.value)
);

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
} = usePagedList<PromptListItem, PromptQuery, PromptListResponse>({
  fetcher: (current, size, query) => getPromptList(current, size, query),
  resolveResponse: response => ({
    records: response.data.data.records,
    total: response.data.data.total,
  }),
  createInitialQuery,
});

const copyRules = computed<FormRules>(() => ({
  promptName: [
    { required: true, message: t('asset.prompt.copyNewNamePlaceholder'), trigger: 'blur' },
    { max: 100, message: t('asset.prompt.copyNewNameMax'), trigger: 'blur' },
  ],
  promptCode: [
    { required: true, message: t('asset.prompt.copyNewCodePlaceholder'), trigger: 'blur' },
    { max: 64, message: t('asset.prompt.copyNewCodeMax'), trigger: 'blur' },
  ],
}));

const getStatusTone = (status: number): StatusTone => {
  if (status === 1) return 'success';
  if (status === 2) return 'danger';
  return 'neutral';
};
const getStatusLabel = (row: PromptListItem) => {
  if (row.statusName) return row.statusName;
  if (row.status === 0) return t('asset.promptStatus.draft');
  if (row.status === 1) return t('asset.promptStatus.published');
  if (row.status === 2) return t('asset.promptStatus.disabled');
  return t('asset.promptStatus.unknown', { status: row.status });
};
const getPromptTypeLabel = (row: PromptListItem) =>
  row.promptTypeName ||
  promptTypeOptions.find(option => option.value === row.promptType)?.label ||
  row.promptType;
const getPublishModeLabel = (row: PromptListItem) =>
  row.publishModeName ||
  promptPublishModeOptions.find(option => option.value === row.publishMode)?.label ||
  t('asset.prompt.unknownMode', { mode: row.publishMode });
const formatTime = (value?: string) => (value ? dayjs(value).format('YYYY-MM-DD HH:mm:ss') : '—');
const isRowBusy = (_id: string) => operationRunning.value;

const getVisibleCustomActions = (row: PromptListItem): PromptRowAction[] => {
  const actions: PromptRowAction[] = [];
  if (canPreview.value) {
    actions.push({ key: 'preview', label: t('asset.editorDialog.preview'), icon: View });
  }
  if (canView.value) {
    actions.push({
      key: 'versions',
      label: t('asset.prompt.actionVersionHistory'),
      icon: Clock,
    });
  }
  if (canEdit.value && row.actions.editable) {
    actions.push({ key: 'edit', label: t('common.edit'), icon: Edit });
  }
  if (canPublish.value && row.actions.publishable) {
    actions.push({
      key: 'publish',
      label:
        row.status === 2 ? t('asset.prompt.actionRepublish') : t('asset.prompt.actionPublish'),
      icon: Promotion,
    });
  }
  if (canDisable.value && row.actions.disableable) {
    actions.push({
      key: 'disable',
      label: t('asset.prompt.actionDisable'),
      icon: CircleClose,
    });
  }
  if (canView.value) {
    actions.push({
      key: 'view',
      label: t('common.view'),
      icon: View,
      overflow: canPreview.value || (canEdit.value && row.actions.editable),
    });
  }
  if (canCopy.value) {
    actions.push({
      key: 'copy',
      label: t('asset.prompt.actionCopyTemplate'),
      icon: CopyDocument,
      overflow: true,
    });
  }
  return actions;
};

const handleRowAction = (action: string, row: PromptListItem) =>
  handleMoreAction(action as RowCustomAction, row);

const handleSearch = () => {
  void search({
    name: searchForm.value.name?.trim() || undefined,
    code: searchForm.value.code?.trim().toLowerCase() || undefined,
    status: searchForm.value.status,
    promptType: searchForm.value.promptType,
    publishMode: searchForm.value.publishMode,
  });
};

const handleReset = () => {
  searchForm.value = createInitialQuery();
  void reset();
};

const editorMounted = ref(false);
const previewMounted = ref(false);
const versionMounted = ref(false);
const actionMounted = ref(false);

const openEditor = (mode: CrudMode, promptId?: string) => {
  editorMode.value = mode;
  editorPromptId.value = promptId;
  editorMounted.value = true;
  editorVisible.value = true;
};
const openAdd = () => openEditor('add');
const openView = (promptId: string) => openEditor('view', promptId);
const openEdit = (promptId: string) => openEditor('edit', promptId);

const loadLatestDetail = async (promptId: string) => {
  const request = ++latestContextRequest;
  contextLoadingPromptId.value = promptId;
  try {
    const response = await getPromptDetail(promptId);
    return request === latestContextRequest ? response.data.data : null;
  } catch {
    return null;
  } finally {
    if (request === latestContextRequest) contextLoadingPromptId.value = '';
  }
};

const openPreview = async (promptId: string) => {
  const detail = await loadLatestDetail(promptId);
  if (!detail) return;
  previewSnapshot.value = {
    promptName: detail.promptName,
    promptCode: detail.promptCode,
    promptType: detail.promptType,
    publishMode: detail.publishMode,
    fixedInstruction: detail.fixedInstruction ?? '',
    userTemplate: detail.userTemplate ?? '',
    variables: detail.variables.map(normalizePromptVariable),
  };
  previewMounted.value = true;
  previewVisible.value = true;
};

const openVersions = (promptId: string) => {
  versionPromptId.value = promptId;
  versionMounted.value = true;
  versionVisible.value = true;
};

const isActionAllowed = (detail: PromptDetail, action: PromptAction) => {
  if (action === 'publish') return detail.actions.publishable;
  if (action === 'disable') return detail.actions.disableable;
  return detail.actions.rollbackable;
};

const openAction = async (
  action: PromptAction,
  promptId: string,
  targetVersion: PromptVersion | null = null
) => {
  const detail = await loadLatestDetail(promptId);
  if (!detail) return;
  if (!isActionAllowed(detail, action)) {
    showWarningMessage(t('asset.prompt.actionNotAllowed'));
    if (action === 'rollback') versionRefreshKey.value += 1;
    return;
  }
  if (action === 'rollback' && targetVersion?.id === detail.currentVersionId) {
    showWarningMessage(t('asset.prompt.rollbackNotNeeded'));
    return;
  }
  actionType.value = action;
  actionDetail.value = detail;
  actionTargetVersion.value = targetVersion;
  actionMounted.value = true;
  actionVisible.value = true;
};

const openRollback = (version: PromptVersion) => {
  if (versionPromptId.value) void openAction('rollback', versionPromptId.value, version);
};

const reloadActionContext = async () => {
  if (!actionDetail.value) return;
  const detail = await loadLatestDetail(actionDetail.value.id);
  if (detail && actionVisible.value) actionDetail.value = detail;
};

const openCopy = (row: PromptListItem) => {
  copySourceId.value = row.id;
  copySourceName.value = `${row.promptName} (${row.promptCode})`;
  copyForm.value = {
    promptName: t('asset.prompt.copyNameSuffix', { name: row.promptName }),
    promptCode: `${row.promptCode}_copy`,
  };
  markCopyClean();
  copyVisible.value = true;
};

const normalizeCopyCode = () => {
  copyForm.value.promptCode = copyForm.value.promptCode.trim().toLowerCase();
};

const resetCopy = () => {
  copyForm.value = createCopyForm();
  markCopyClean();
  copySourceId.value = '';
  copySourceName.value = '';
  copyFormRef.value?.clearValidate();
};

const submitCopy = async () => {
  if (!copyFormRef.value || !copySourceId.value || copying.value) return;
  copyForm.value.promptName = copyForm.value.promptName.trim();
  normalizeCopyCode();
  const valid = await copyFormRef.value.validate().catch(() => false);
  if (!valid || copying.value) return;
  copying.value = true;
  try {
    const response = await copyPrompt({
      sourcePromptId: copySourceId.value,
      promptName: copyForm.value.promptName.trim(),
      promptCode: copyForm.value.promptCode,
    });
    const copiedPromptId = response.data.data.id;
    markCopyClean();
    copyVisible.value = false;
    resetCopy();
    showSuccessMessage(t('asset.prompt.copySuccess'));
    await refresh();
    openEdit(copiedPromptId);
  } catch {
    // Axios 已处理错误提示，保留输入供用户修正。
  } finally {
    copying.value = false;
  }
};

const deletePrompt = async (promptId: string) => {
  if (operationRunning.value) return;
  deletingPromptId.value = promptId;
  try {
    const detail = await loadLatestDetail(promptId);
    if (!detail) return;
    if (!detail.actions.removable) {
      showWarningMessage(t('asset.prompt.deleteHasHistory'));
      return;
    }
    const confirmed = await confirmAction({
      title: t('asset.prompt.deleteConfirmTitle'),
      message: t('asset.prompt.deleteConfirmMessage', {
        name: detail.promptName,
        code: detail.promptCode,
      }),
      type: 'warning',
      confirmText: t('common.delete'),
      cancelText: t('common.cancel'),
      danger: true,
    });
    if (!confirmed) return;
    await removePrompt({ id: detail.id, lockVersion: detail.lockVersion });
    showSuccessMessage(t('asset.prompt.deleteSuccess'));
    await refresh();
  } catch {
    // 删除失败时保留当前查询和列表，用户可重新发起操作。
  } finally {
    deletingPromptId.value = '';
  }
};

const handleMoreAction = (command: RowCustomAction, row: PromptListItem) => {
  if (command === 'preview') void openPreview(row.id);
  else if (command === 'versions') openVersions(row.id);
  else if (command === 'edit') openEdit(row.id);
  else if (command === 'view') openView(row.id);
  else if (command === 'copy') openCopy(row);
  else if (command === 'publish') void openAction('publish', row.id);
  else if (command === 'disable') void openAction('disable', row.id);
};

const handleEditorSaved = async (_mutation: PromptMutation) => {
  await refresh();
};

const handleActionCompleted = async (_mutation: PromptMutation) => {
  versionRefreshKey.value += 1;
  await refresh();
};

watch(previewVisible, value => {
  if (!value) previewSnapshot.value = null;
});

watch(actionVisible, value => {
  if (!value) {
    actionDetail.value = null;
    actionTargetVersion.value = null;
  }
});

watch(versionVisible, value => {
  if (!value) versionPromptId.value = undefined;
});

watch(copyVisible, value => {
  if (!value && !copying.value) resetCopy();
});

onMounted(() => {
  void load();
});
</script>

<style scoped lang="scss">
.prompt-management-page {
  min-width: 0;
}

.prompt-name-link {
  max-width: 100%;
  justify-content: flex-start;
  padding-inline: 0;
}

.prompt-empty {
  display: flex;
  padding-bottom: var(--saber-space-5);
  align-items: center;
  flex-direction: column;
}

@media (max-width: 767px) {
  :deep(.el-table) {
    min-width: 920px;
  }
}
</style>
