<template>
  <page-container
    layout="workspace"
    :title="t('route.user')"
    :description="t('system.user.pageDescription')"
    :show-breadcrumb="false"
  >
    <template v-if="canAdd || canImport || canExport" #actions>
      <el-dropdown
        v-if="canImport || canExport"
        trigger="click"
        :disabled="busy || exporting"
        @command="handleTransferCommand"
      >
        <el-button :loading="exporting" :disabled="busy">
          {{ t('system.user.importExport') }}
          <el-icon class="user-workbench__dropdown-icon"><ArrowDown /></el-icon>
        </el-button>
        <template #dropdown>
          <el-dropdown-menu>
            <el-dropdown-item v-if="canImport" command="import" :icon="Upload">
              {{ t('system.user.importCsv') }}
            </el-dropdown-item>
            <el-dropdown-item v-if="canExport" command="export" :icon="Download">
              {{ t('system.user.exportCsv') }}
            </el-dropdown-item>
          </el-dropdown-menu>
        </template>
      </el-dropdown>

      <el-button v-if="canAdd" type="primary" :icon="Plus" :disabled="busy" @click="openForm()">
        {{ t('common.add') }}
      </el-button>
    </template>

    <div
      class="user-workbench"
      :class="{ 'user-workbench--dept-collapsed': deptCollapsed }"
    >
      <user-dept-tree
        ref="deptTreeRef"
        v-model="selectedDeptId"
        v-model:collapsed="deptCollapsed"
        @select="handleDeptSelect"
        @loaded="loadedDeptTree = $event"
      />

      <div class="user-workbench__main">
        <search-panel
          :model="searchForm"
          :loading="loading"
          @search="handleSearch"
          @reset="handleReset"
        >
          <el-col :xs="24" :sm="12">
            <el-form-item :label="t('system.user.account')">
              <el-input v-model="searchForm.account" clearable />
            </el-form-item>
          </el-col>
          <el-col :xs="24" :sm="12">
            <el-form-item :label="t('system.user.realName')">
              <el-input v-model="searchForm.realName" clearable />
            </el-form-item>
          </el-col>
        </search-panel>

        <list-panel
          :selected-count="selectedRows.length"
          :failed="listFailed"
          :loading="loading"
          @clear-selection="clearTableSelection"
          @retry="refresh"
        >
          <template v-if="selectedDeptName" #actions>
            <el-tag
              closable
              type="info"
              :aria-label="t('system.user.clearDeptFilter')"
              @close="handleDeptSelect(undefined)"
            >
              {{ t('system.user.currentDeptFilter', { name: selectedDeptName }) }}
            </el-tag>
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

          <template v-if="bulkActions.length" #selection>
            <div class="user-workbench__selection-bar">
              <div class="user-workbench__selection-meta">
                <template v-if="selectedRows.length > 0">
                  <span class="user-workbench__selection-count saber-mono">
                    {{ t('system.user.selectedUsersCount', { count: selectedRows.length }) }}
                  </span>
                  <el-button type="primary" link @click="clearTableSelection">
                    {{ t('common.listPanel.clearSelection') }}
                  </el-button>
                </template>
                <span v-else class="user-workbench__selection-hint">
                  {{ t('system.user.noSelectionHint') }}
                </span>
              </div>

              <div class="user-workbench__bulk-actions">
                <template v-for="action in bulkActions" :key="action.key">
                  <el-tooltip
                    v-if="action.disabled && action.disabledReason"
                    :content="action.disabledReason"
                    placement="top"
                  >
                    <span class="user-workbench__tooltip-wrap">
                      <el-button
                        size="small"
                        :type="action.danger ? 'danger' : 'default'"
                        :plain="action.danger"
                        :icon="action.icon"
                        :loading="action.loading"
                        disabled
                      >
                        {{ action.label }}
                      </el-button>
                    </span>
                  </el-tooltip>
                  <el-button
                    v-else
                    size="small"
                    :type="action.danger ? 'danger' : 'default'"
                    :plain="action.danger"
                    :icon="action.icon"
                    :loading="action.loading"
                    :disabled="action.disabled"
                    @click="action.handler()"
                  >
                    {{ action.label }}
                  </el-button>
                </template>
              </div>
            </div>
          </template>

          <el-table
            ref="tableRef"
            v-loading="loading"
            :data="data"
            row-key="id"
            @selection-change="handleSelectionChange"
          >
            <el-table-column type="selection" width="48" />
            <el-table-column :label="t('system.user.account')" min-width="150">
              <template #default="{ row }">
                <copy-chip :value="row.account" :label="t('system.user.account')" plain mono />
              </template>
            </el-table-column>
            <el-table-column
              prop="name"
              :label="t('system.user.nickname')"
              min-width="120"
              show-overflow-tooltip
            >
              <template #default="{ row }">
                <button
                  v-if="canView"
                  type="button"
                  class="saber-table-link"
                  @click="openForm(row.id, 'view')"
                >
                  {{ row.name }}
                </button>
                <span v-else>{{ row.name }}</span>
              </template>
            </el-table-column>
            <el-table-column
              prop="realName"
              :label="t('system.user.realName')"
              min-width="120"
              show-overflow-tooltip
            />
            <el-table-column :label="t('system.user.dept')" min-width="170" show-overflow-tooltip>
              <template #default="{ row }">
                <display-label
                  :value="departmentReference(row.deptId)"
                  :items="row.translations?.dept_id?.items"
                />
              </template>
            </el-table-column>
            <el-table-column :label="t('system.user.role')" min-width="170" show-overflow-tooltip>
              <template #default="{ row }">
                <display-label
                  :value="splitUserIds(row.roleId)"
                  :items="row.translations?.role_id?.items"
                />
              </template>
            </el-table-column>
            <el-table-column :label="t('system.user.email')" min-width="180">
              <template #default="{ row }">
                <copy-chip :value="row.email" :label="t('system.user.email')" plain mono />
              </template>
            </el-table-column>
            <el-table-column :label="t('system.user.phone')" min-width="140">
              <template #default="{ row }">
                <copy-chip :value="row.phone" :label="t('system.user.phone')" plain mono />
              </template>
            </el-table-column>
            <el-table-column :label="t('common.status')" min-width="96">
              <template #default="{ row }">
                <status-tag
                  :tone="row.status === 1 ? 'success' : 'danger'"
                  :label="userStatusLabel(row.status)"
                />
              </template>
            </el-table-column>
            <el-table-column :label="t('common.actions')" fixed="right" width="88" align="center">
              <template #default="{ row }">
                <row-actions
                  :show-view="canView"
                  :show-edit="canEdit"
                  :show-delete="canDelete"
                  :actions="getRowCustomActions()"
                  :disabled="busy"
                  @view="openForm(row.id, 'view')"
                  @edit="openForm(row.id, 'edit')"
                  @delete="deleteUsers(row.id)"
                  @action="key => handleRowAction(key, row.id)"
                />
              </template>
            </el-table-column>
          </el-table>

          <template #footer>
            <list-pagination
              v-model:current-page="page.currentPage"
              v-model:page-size="page.pageSize"
              :total="page.total"
              :disabled="loading || busy"
              @change="changePage"
            />
          </template>
        </list-panel>
      </div>
    </div>

    <email-recovery-dialog v-model="emailRecoveryVisible" :user-id="emailRecoveryUser" />

    <user-form-dialog
      v-model="dialogVisible"
      :mode="dialogMode"
      :user-id="activeUserId"
      :default-dept-id="selectedDeptId"
      :dept-tree="loadedDeptTree"
      :can-add="canAdd"
      :can-edit="canEdit"
      :can-select-roles="canSelectRoles"
      @switch-mode="dialogMode = $event"
      @saved="refresh"
    />

    <user-grant-dialog
      v-model="grantVisible"
      :user-ids="grantTargetIds"
      :can-grant="canGrant"
      :can-select-roles="canSelectRoles"
      @saved="refresh"
    />

    <user-import-dialog
      v-model="importVisible"
      :can-import="canImport"
      @imported="refresh"
    />
  </page-container>
</template>

<script setup lang="ts">
import { computed, onMounted, ref, watch, type Component } from 'vue';
import { useI18n } from 'vue-i18n';
import {
  ArrowDown,
  Delete,
  Download,
  Key,
  Message,
  Plus,
  Refresh,
  RefreshRight,
  Unlock,
  Upload,
} from '@element-plus/icons-vue';
import type { TableInstance } from 'element-plus';
import SearchPanel from '@/components/search-panel/main.vue';
import ListPanel from '@/components/list-panel/main.vue';
import ListPagination from '@/components/list-pagination/main.vue';
import DisplayLabel from '@/components/display-label/main.vue';
import StatusTag from '@/components/status-tag/main.vue';
import CopyChip from '@/components/copy-chip/main.vue';
import RowActions, { type RowActionItem } from '@/components/row-actions/main.vue';
import EmailRecoveryDialog from '@/components/email-recovery-dialog/main.vue';
import UserDeptTree from './components/user-dept-tree.vue';
import UserFormDialog from './components/user-form-dialog.vue';
import UserGrantDialog from './components/user-grant-dialog.vue';
import UserImportDialog from './components/user-import-dialog.vue';
import { useEmailLoginConfig } from '@/composables/useEmailLoginConfig';
import { useCrudPermission } from '@/composables/useCrudPermission';
import { usePagedList } from '@/composables/usePagedList';
import { useTableSelection } from '@/composables/useTableSelection';
import {
  exportUsers,
  getList,
  remove,
  resetPassword,
  splitUserIds,
  unlock,
  type UserQuery,
  type UserRecord,
} from '@/api/system/user';
import type { DeptRecord } from '@/api/system/dept';
import { useUserStore } from '@/store/user';
import { hasActionPermission } from '@/utils/permission';
import { downloadBlob } from '@/utils/download';
import {
  confirmAction,
  showInfoMessage,
  showSuccessMessage,
  showWarningMessage,
} from '@/utils/feedback';
import type { CrudMode } from '@/types/crud';
import type { PaginationChange } from '@/types/list';

interface BulkActionItem {
  key: string;
  label: string;
  icon: Component;
  danger?: boolean;
  loading?: boolean;
  disabled: boolean;
  disabledReason?: string;
  handler: () => void;
}

const { t } = useI18n();
const userStore = useUserStore();
const { enabled: emailSenderReady } = useEmailLoginConfig();

const crudPerm = useCrudPermission('user', {
  list: 'user:list',
  add: 'user:add',
  view: 'user:list',
  edit: 'user:edit',
  delete: 'user:delete',
});
const hasPerm = (action: string) =>
  hasActionPermission(userStore.permission, action, userStore.isAdmin);

const canAdd = crudPerm.add;
const canEdit = crudPerm.edit;
const canView = computed(() => crudPerm.view.value || canEdit.value);
const canDelete = crudPerm.delete;
const canImport = canAdd;
const canReset = computed(() => hasPerm('user:reset'));
const canUnlock = computed(() => canEdit.value || canReset.value);
const canExport = computed(() => hasPerm('user:export'));
const canGrant = computed(() => canEdit.value && hasPerm('role:grant'));
const canSelectRoles = computed(() => hasPerm('role:grant') && hasPerm('role:list'));

const deptTreeRef = ref<InstanceType<typeof UserDeptTree>>();
const deptCollapsed = ref(false);
const selectedDeptId = ref<string | undefined>();
const selectedDeptName = computed(() => deptTreeRef.value?.selectedDeptName);

const searchForm = ref<UserQuery>({});
const { data, query, page, loading, failed: listFailed, load, search, reset, refresh } =
  usePagedList<UserRecord, UserQuery, Awaited<ReturnType<typeof getList>>>({
    fetcher: getList,
    resolveResponse: res => res.data.data,
    createInitialQuery: () => ({}),
  });

const { ids, selectedRows, handleSelectionChange, clearSelection } =
  useTableSelection<UserRecord>();
const tableRef = ref<TableInstance>();
const clearTableSelection = () => clearSelection(tableRef.value);

watch(data, () => {
  clearTableSelection();
});

const handleSearch = () => {
  void search({ ...searchForm.value, deptId: selectedDeptId.value });
};

const handleReset = () => {
  searchForm.value = {};
  selectedDeptId.value = undefined;
  void reset();
};

const handleDeptSelect = (deptId: string | undefined) => {
  selectedDeptId.value = deptId || undefined;
  searchForm.value.deptId = selectedDeptId.value;
  void search({ ...searchForm.value, deptId: selectedDeptId.value });
};

const changePage = (value: PaginationChange) => {
  page.value = { ...page.value, ...value };
  void load();
};

const deleting = ref(false);
const resetting = ref(false);
const unlocking = ref(false);
const exporting = ref(false);
const busy = computed(() => deleting.value || resetting.value || unlocking.value || exporting.value);

const dialogVisible = ref(false);
const dialogMode = ref<CrudMode>('add');
const activeUserId = ref<string | undefined>();
const loadedDeptTree = ref<DeptRecord[]>([]);

const openForm = (id?: string, nextMode: CrudMode = 'add') => {
  if (
    busy.value ||
    (nextMode === 'add' ? !canAdd.value : nextMode === 'edit' ? !canEdit.value : !id || !canView.value)
  ) {
    return;
  }
  activeUserId.value = id;
  dialogMode.value = nextMode;
  dialogVisible.value = true;
};

const grantVisible = ref(false);
const grantTargetIds = ref<string[]>([]);

const openGrant = (targetIds: string[]) => {
  if (!canGrant.value || !canSelectRoles.value || busy.value || !targetIds.length) return;
  grantTargetIds.value = [...targetIds];
  grantVisible.value = true;
};

const importVisible = ref(false);
const openImport = () => {
  if (!canImport.value || busy.value) return;
  importVisible.value = true;
};

const emailRecoveryVisible = ref(false);
const emailRecoveryUser = ref('');
const openEmailRecovery = () => {
  if (!userStore.isAdmin || !emailSenderReady.value || selectedRows.value.length !== 1) return;
  emailRecoveryUser.value = String(selectedRows.value[0].id);
  emailRecoveryVisible.value = true;
};

const deleteUsers = async (targetIds: string) => {
  if (!canDelete.value || busy.value || !targetIds) return;
  deleting.value = true;
  try {
    const confirmed = await confirmAction({
      title: t('system.user.deleteConfirmTitle'),
      message: t('system.user.confirmDeleteMsg'),
      type: 'warning',
      danger: true,
      confirmText: t('common.delete'),
    });
    if (!confirmed || !canDelete.value) return;
    await remove(targetIds);
    await refresh();
    showSuccessMessage(t('common.deleteSuccess'));
  } catch {
    /* 取消或失败保留当前选择以便重试。 */
  } finally {
    deleting.value = false;
  }
};

const resetUserPasswords = async (targetIds: string) => {
  if (!canReset.value || busy.value || !targetIds) return;
  resetting.value = true;
  try {
    const confirmed = await confirmAction({
      title: t('system.user.resetPwdConfirmTitle'),
      message: t('system.user.confirmResetPwdMsg'),
      type: 'warning',
      danger: true,
      confirmText: t('system.user.resetPassword'),
    });
    if (!confirmed || !canReset.value) return;
    const result = await resetPassword(targetIds);
    showSuccessMessage(
      t('system.user.resetPwdSuccess', { affected: result.data.data.affected })
    );
  } catch {
    /* 保留当前选择以便重试。 */
  } finally {
    resetting.value = false;
  }
};

const unlockUsers = async (targetIds: string) => {
  if (!canUnlock.value || busy.value) return;
  if (!targetIds) {
    showWarningMessage(t('system.user.selectUnlockUser'));
    return;
  }
  unlocking.value = true;
  try {
    const confirmed = await confirmAction({
      title: t('system.user.unlockConfirmTitle'),
      message: t('system.user.confirmUnlockMsg'),
      type: 'warning',
      confirmText: t('system.user.unlockAccount'),
    });
    if (!confirmed || !canUnlock.value) return;
    const result = await unlock(targetIds);
    const { affected, unlocked, frozenIds } = result.data.data;
    const frozenNote = frozenIds.length
      ? t('system.user.unlockFrozenNote', { count: frozenIds.length })
      : '';
    if (unlocked > 0) {
      showSuccessMessage(t('system.user.unlockSuccessMsg', { affected, unlocked, frozenNote }));
    } else {
      showInfoMessage(t('system.user.unlockNoneMsg', { affected, frozenNote }));
    }
  } catch {
    /* 取消或失败时保留当前选择供重试。 */
  } finally {
    unlocking.value = false;
  }
};

const exportSelected = async () => {
  if (!canExport.value || busy.value) return;
  exporting.value = true;
  try {
    const confirmed = await confirmAction({
      title: t('system.user.exportConfirmTitle'),
      message: t('system.user.confirmExportMsg'),
      type: 'info',
      confirmText: t('system.user.exportCsv'),
    });
    if (!confirmed || !canExport.value) return;
    await downloadBlob(await exportUsers(query.value), t('system.user.exportFileName'));
  } catch {
    /* 取消或由全局错误提示处理。 */
  } finally {
    exporting.value = false;
  }
};

const handleTransferCommand = (command: string | number | object) => {
  if (command === 'import') openImport();
  else if (command === 'export') void exportSelected();
};

const bulkActions = computed<BulkActionItem[]>(() => {
  const count = selectedRows.value.length;
  const noSelectionReason = count === 0 ? t('system.user.selectAtLeastOne') : undefined;
  const items: BulkActionItem[] = [];

  if (canGrant.value) {
    items.push({
      key: 'grant',
      label: t('system.user.roleConfig'),
      icon: Key,
      disabled: busy.value || !canSelectRoles.value || count === 0,
      disabledReason: !canSelectRoles.value
        ? t('system.user.noRoleSelectPermission')
        : noSelectionReason,
      handler: () => openGrant(selectedRows.value.map(row => row.id)),
    });
  }
  if (canReset.value) {
    items.push({
      key: 'reset',
      label: t('system.user.resetPassword'),
      icon: RefreshRight,
      loading: resetting.value,
      disabled: busy.value || count === 0,
      disabledReason: noSelectionReason,
      handler: () => void resetUserPasswords(ids.value),
    });
  }
  if (canUnlock.value) {
    items.push({
      key: 'unlock',
      label: t('system.user.unlockAccount'),
      icon: Unlock,
      loading: unlocking.value,
      disabled: busy.value || count === 0,
      disabledReason: noSelectionReason,
      handler: () => void unlockUsers(ids.value),
    });
  }
  if (userStore.isAdmin && emailSenderReady.value) {
    items.push({
      key: 'recover-email',
      label: t('system.user.recoverEmail'),
      icon: Message,
      disabled: busy.value || count !== 1,
      disabledReason:
        count === 0
          ? t('system.user.selectExactlyOne')
          : count > 1
            ? t('system.user.singleSelectionOnly')
            : undefined,
      handler: openEmailRecovery,
    });
  }
  if (canDelete.value) {
    items.push({
      key: 'delete',
      label: t('system.user.batchDelete'),
      icon: Delete,
      danger: true,
      loading: deleting.value,
      disabled: busy.value || count === 0,
      disabledReason: noSelectionReason,
      handler: () => void deleteUsers(ids.value),
    });
  }
  return items;
});

const getRowCustomActions = (): RowActionItem[] => {
  const actions: RowActionItem[] = [];
  if (canGrant.value) {
    actions.push({
      key: 'grant',
      label: t('system.user.roleConfig'),
      icon: Key,
      disabled: !canSelectRoles.value,
      disabledReason: !canSelectRoles.value ? t('system.user.noRoleSelectPermission') : undefined,
    });
  }
  if (canReset.value) {
    actions.push({
      key: 'reset',
      label: t('system.user.resetPassword'),
      icon: RefreshRight,
    });
  }
  if (canUnlock.value) {
    actions.push({
      key: 'unlock',
      label: t('system.user.unlockAccount'),
      icon: Unlock,
    });
  }
  return actions;
};

const handleRowAction = (key: string, userId: string) => {
  if (key === 'grant') openGrant([userId]);
  else if (key === 'reset') void resetUserPasswords(userId);
  else if (key === 'unlock') void unlockUsers(userId);
};

const departmentReference = (id: string) => (id === '0' ? undefined : id);
const userStatusLabel = (status: number) => t(status === 1 ? 'common.normal' : 'common.frozen');

onMounted(() => void load());
</script>

<style scoped lang="scss">
.user-workbench {
  display: grid;
  grid-template-columns: 260px minmax(0, 1fr);
  align-items: start;
  gap: var(--saber-space-4);
  min-width: 0;
}

.user-workbench--dept-collapsed {
  grid-template-columns: auto minmax(0, 1fr);
}

.user-workbench__main {
  min-width: 0;
}

.user-workbench__dropdown-icon {
  margin-left: var(--saber-space-1);
}

.user-workbench__selection-bar {
  display: flex;
  flex: 1 1 auto;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: var(--saber-space-3);
  width: 100%;
}

.user-workbench__selection-meta {
  display: inline-flex;
  align-items: center;
  flex-wrap: wrap;
  gap: var(--saber-space-2);
}

.user-workbench__selection-count {
  color: var(--saber-text-primary);
  font-size: var(--saber-font-size-sm);
  font-weight: 600;
}

.user-workbench__selection-hint {
  color: var(--saber-text-secondary);
  font-size: var(--saber-font-size-sm);
}

.user-workbench__bulk-actions {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--saber-space-2);
}

.user-workbench__tooltip-wrap {
  display: inline-flex;
}

@media (max-width: 1023px) {
  .user-workbench,
  .user-workbench--dept-collapsed {
    grid-template-columns: minmax(0, 1fr);
  }
}
</style>
