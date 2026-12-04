<template>
  <page-container layout="content">
    <div class="prompt-management-page">
      <search-panel
        :model="searchForm"
        :loading="loading"
        label-width="auto"
        @search="handleSearch"
        @reset="handleReset"
      >
        <el-col :xs="24" :sm="12" :md="6">
          <el-form-item :label="t('asset.prompt.name')">
            <el-input
              v-model="searchForm.name"
              clearable
              :placeholder="t('asset.prompt.namePlaceholder')"
            />
          </el-form-item>
        </el-col>
        <el-col :xs="24" :sm="12" :md="6">
          <el-form-item :label="t('asset.prompt.code')">
            <el-input
              v-model="searchForm.code"
              clearable
              :placeholder="t('asset.prompt.codePlaceholder')"
            />
          </el-form-item>
        </el-col>
        <el-col :xs="24" :sm="12" :md="6">
          <el-form-item :label="t('asset.prompt.status')">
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
          <el-form-item :label="t('asset.prompt.type')">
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
          <el-form-item :label="t('asset.prompt.publishMode')">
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

      <list-panel :title="t('asset.prompt.listTitle')">
        <template #actions>
          <el-button
            v-if="canAdd"
            type="primary"
            :icon="Plus"
            :disabled="operationRunning"
            @click="openAdd"
          >
            {{ t('common.add') }}
          </el-button>
        </template>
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
            min-width="160"
            show-overflow-tooltip
          />
          <el-table-column
            prop="promptCode"
            :label="t('asset.prompt.code')"
            min-width="160"
            show-overflow-tooltip
          >
            <template #default="{ row }"
              ><code>{{ row.promptCode }}</code></template
            >
          </el-table-column>
          <el-table-column :label="t('asset.prompt.type')" min-width="100">
            <template #default="{ row }">
              {{ getPromptTypeLabel(row as PromptListItem) }}
            </template>
          </el-table-column>
          <el-table-column :label="t('asset.prompt.publishMode')" min-width="120">
            <template #default="{ row }">
              <el-tag :type="row.publishMode === 2 ? 'success' : 'info'" effect="plain">
                {{ getPublishModeLabel(row as PromptListItem) }}
              </el-tag>
            </template>
          </el-table-column>
          <el-table-column :label="t('asset.prompt.status')" min-width="100">
            <template #default="{ row }">
              <el-tag :type="getStatusType(row.status)">
                {{ getStatusLabel(row as PromptListItem) }}
              </el-tag>
            </template>
          </el-table-column>
          <el-table-column :label="t('asset.prompt.currentVersion')" min-width="110">
            <template #default="{ row }">
              {{ row.currentVersionNo ? `V${row.currentVersionNo}` : '-' }}
            </template>
          </el-table-column>
          <el-table-column :label="t('asset.prompt.draftStatus')" min-width="140">
            <template #default="{ row }">
              <el-tag v-if="row.draftDirty" type="warning">
                {{ t('asset.prompt.draftDirtyTag') }}
              </el-tag>
              <span v-else>-</span>
            </template>
          </el-table-column>
          <el-table-column
            prop="updateTime"
            :label="t('asset.prompt.updateTime')"
            min-width="180"
            show-overflow-tooltip
          >
            <template #default="{ row }">{{ formatTime(row.updateTime) }}</template>
          </el-table-column>
          <el-table-column
            v-if="hasAnyRowAction"
            :label="t('common.actions')"
            fixed="right"
            width="180"
            align="center"
          >
            <template #default="{ row }">
              <row-actions
                :show-view="canView"
                :show-edit="canEdit && row.actions.editable"
                :actions="getVisibleCustomActions(row as PromptListItem)"
                :disabled="isRowBusy(row.id)"
                @view="openView(row.id)"
                @edit="openEdit(row.id)"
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
        v-model="editorVisible"
        :mode="editorMode"
        :prompt-id="editorPromptId"
        :can-preview="canPreview"
        :can-publish="canPublish"
        :can-create="canAdd"
        :can-edit="canEdit"
        @saved="handleEditorSaved"
      />

      <prompt-preview-drawer v-model="previewVisible" :snapshot="previewSnapshot" />

      <prompt-version-drawer
        v-model="versionVisible"
        :prompt-id="versionPromptId"
        :can-rollback="canRollback"
        :refresh-key="versionRefreshKey"
        @rollback-request="openRollback"
      />

      <prompt-action-dialog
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
import { computed, onMounted, ref, watch, type Component } from 'vue';
import { useI18n } from 'vue-i18n';
import { storeToRefs } from 'pinia';
import {
  CircleClose,
  Clock,
  CopyDocument,
  Delete,
  Plus,
  Promotion,
  Refresh,
  View,
} from '@element-plus/icons-vue';
import { ElForm, ElMessage, ElMessageBox, type FormRules } from 'element-plus';
import dayjs from 'dayjs';
import SearchPanel from '@/components/search-panel/main.vue';
import ListPanel from '@/components/list-panel/main.vue';
import ListPagination from '@/components/list-pagination/main.vue';
import RowActions from '@/components/row-actions/main.vue';
import FormDialog from '@/components/form-dialog/main.vue';
import PromptEditorDialog from './components/prompt-editor-dialog.vue';
import PromptPreviewDrawer from './components/prompt-preview-drawer.vue';
import PromptVersionDrawer from './components/prompt-version-drawer.vue';
import PromptActionDialog, { type PromptAction } from './components/prompt-action-dialog.vue';
import { useCrudPermission } from '@/composables/useCrudPermission';
import { usePagedList } from '@/composables/usePagedList';
import { useUserStore } from '@/store/user';
import { hasActionPermission } from '@/utils/permission';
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
import type { PaginationChange } from '@/types/list';
import { normalizePromptVariable } from './promptVariable';

type PromptListResponse = Awaited<ReturnType<typeof getPromptList>>;
type MoreAction = 'copy' | 'preview' | 'versions' | 'publish' | 'disable' | 'delete';

interface PromptRowAction {
  key: MoreAction;
  label: string;
  icon: Component;
  danger?: boolean;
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

const { data, page, loading, load, search, reset, refresh } = usePagedList<
  PromptListItem,
  PromptQuery,
  PromptListResponse
>({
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

const getStatusType = (status: number) => {
  if (status === 1) return 'success';
  if (status === 2) return 'danger';
  return 'info';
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
const formatTime = (value?: string) => (value ? dayjs(value).format('YYYY-MM-DD HH:mm:ss') : '-');
const isRowBusy = (_id: string) => operationRunning.value;
const getVisibleCustomActions = (row: PromptListItem): PromptRowAction[] => {
  const actions: PromptRowAction[] = [];
  if (canCopy.value) actions.push({ key: 'copy', label: t('common.copy'), icon: CopyDocument });
  if (canPreview.value)
    actions.push({ key: 'preview', label: t('asset.editorDialog.preview'), icon: View });
  if (canView.value)
    actions.push({ key: 'versions', label: t('asset.prompt.actionVersionHistory'), icon: Clock });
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
  if (canDelete.value && row.actions.removable) {
    actions.push({ key: 'delete', label: t('common.delete'), icon: Delete, danger: true });
  }
  return actions;
};
const handleRowAction = (action: string, row: PromptListItem) =>
  handleMoreAction(action as MoreAction, row);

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

const handlePageChange = (nextPage: PaginationChange) => {
  page.value = { ...page.value, ...nextPage };
  void load();
};

const openEditor = (mode: CrudMode, promptId?: string) => {
  editorMode.value = mode;
  editorPromptId.value = promptId;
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
  previewVisible.value = true;
};

const openVersions = (promptId: string) => {
  versionPromptId.value = promptId;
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
    ElMessage.warning(t('asset.prompt.actionNotAllowed'));
    if (action === 'rollback') versionRefreshKey.value += 1;
    return;
  }
  if (action === 'rollback' && targetVersion?.id === detail.currentVersionId) {
    ElMessage.warning(t('asset.prompt.rollbackNotNeeded'));
    return;
  }
  actionType.value = action;
  actionDetail.value = detail;
  actionTargetVersion.value = targetVersion;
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
  copyVisible.value = true;
};

const normalizeCopyCode = () => {
  copyForm.value.promptCode = copyForm.value.promptCode.trim().toLowerCase();
};

const resetCopy = () => {
  copyForm.value = createCopyForm();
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
    copyVisible.value = false;
    resetCopy();
    ElMessage.success(t('asset.prompt.copySuccess'));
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
      ElMessage.warning(t('asset.prompt.deleteHasHistory'));
      return;
    }
    await ElMessageBox.confirm(
      t('asset.prompt.deleteConfirmMessage', {
        name: detail.promptName,
        code: detail.promptCode,
      }),
      t('asset.prompt.deleteConfirmTitle'),
      {
        confirmButtonText: t('common.delete'),
        cancelButtonText: t('common.cancel'),
        type: 'warning',
      }
    );
    await removePrompt({ id: detail.id, lockVersion: detail.lockVersion });
    ElMessage.success(t('asset.prompt.deleteSuccess'));
    await refresh();
  } catch {
    // 删除失败时保留当前查询和列表，用户可重新发起操作。
  } finally {
    deletingPromptId.value = '';
  }
};

const handleMoreAction = (command: MoreAction, row: PromptListItem) => {
  if (command === 'copy') openCopy(row);
  else if (command === 'preview') void openPreview(row.id);
  else if (command === 'versions') openVersions(row.id);
  else if (command === 'publish') void openAction('publish', row.id);
  else if (command === 'disable') void openAction('disable', row.id);
  else if (command === 'delete') void deletePrompt(row.id);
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
