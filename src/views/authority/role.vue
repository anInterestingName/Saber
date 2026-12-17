<template>
  <page-container
    class="role-management-page"
    layout="workspace"
    :title="t('authority.role.title')"
    :description="t('authority.role.description')"
    :show-breadcrumb="false"
  >
    <template v-if="canList && canAdd" #actions>
      <el-button type="primary" :icon="Plus" :disabled="deleting" @click="openAdd">
        {{ t('common.add') }}
      </el-button>
    </template>
    <el-result
      v-if="!canList"
      icon="warning"
      :title="t('authority.role.noPermissionTitle')"
      :sub-title="t('authority.role.noPermissionSubTitle')"
    />
    <template v-else>
      <search-panel
        :model="searchForm"
        :loading="loading"
        @search="handleSearch"
        @reset="handleReset"
      >
        <el-col :xs="24" :sm="12" :md="8">
          <el-form-item :label="t('authority.role.roleName')">
            <el-input
              v-model="searchForm.roleName"
              clearable
              :placeholder="t('authority.role.roleNamePlaceholder')"
            />
          </el-form-item>
        </el-col>
        <el-col :xs="24" :sm="12" :md="8">
          <el-form-item :label="t('authority.role.roleAlias')">
            <el-input
              v-model="searchForm.roleAlias"
              clearable
              :placeholder="t('authority.role.roleAliasPlaceholder')"
            />
          </el-form-item>
        </el-col>
      </search-panel>

      <list-panel
        :selected-count="selectedRows.length"
        :failed="listFailed"
        :loading="loading"
        @clear-selection="clearTableSelection"
        @retry="refreshAll"
      >
        <template #actions>
          <el-button
            v-if="canDelete"
            type="danger"
            plain
            :icon="Delete"
            :loading="deleting"
            :disabled="deleting || selectedRows.length === 0"
            @click="handleBatchDelete"
          >
            {{ t('common.delete') }}
          </el-button>
          <el-button
            v-if="canGrant"
            :icon="Key"
            :disabled="deleting || selectedRows.length !== 1"
            @click="openGrantFromSelection"
          >
            {{ t('authority.role.permissionSetting') }}
          </el-button>
        </template>
        <template #tools>
          <el-tooltip :content="t('common.refresh')" placement="top">
            <el-button
              circle
              :icon="Refresh"
              :loading="loading"
              :aria-label="t('common.refresh')"
              @click="refreshAll"
            />
          </el-tooltip>
        </template>

        <el-table
          ref="tableRef"
          v-loading="loading"
          :data="data"
          row-key="id"
          @selection-change="handleSelectionChange"
        >
          <el-table-column type="selection" fixed="left" width="48" />
          <el-table-column type="index" label="#" width="60" align="center" />
          <el-table-column
            prop="roleName"
            :label="t('authority.role.roleName')"
            min-width="180"
            show-overflow-tooltip
          >
            <template #default="{ row }">
              <button
                v-if="canView"
                type="button"
                class="saber-table-link"
                @click="openDetail(row as RoleEntity, 'view')"
              >
                {{ (row as RoleEntity).roleName }}
              </button>
              <span v-else>{{ (row as RoleEntity).roleName }}</span>
            </template>
          </el-table-column>
          <el-table-column
            prop="roleAlias"
            :label="t('authority.role.roleAlias')"
            min-width="160"
            show-overflow-tooltip
          >
            <template #default="{ row }">
              <copy-chip
                :value="(row as RoleEntity).roleAlias"
                :label="t('authority.role.roleAlias')"
                plain
              />
            </template>
          </el-table-column>
          <el-table-column
            :label="t('authority.role.parentRole')"
            min-width="160"
            show-overflow-tooltip
          >
            <template #default="{ row }">
              {{ getParentRoleName((row as RoleEntity).parentId) }}
            </template>
          </el-table-column>
          <el-table-column
            v-if="website.tenantMode"
            prop="tenantId"
            :label="t('authority.role.tenant')"
            min-width="140"
            show-overflow-tooltip
          >
            <template #default="{ row }">
              <span class="saber-mono">{{ (row as RoleEntity).tenantId || '—' }}</span>
            </template>
          </el-table-column>
          <el-table-column :label="t('authority.role.dataScope')" min-width="160">
            <template #default="{ row }">
              <status-tag
                :tone="getDataScopeTone((row as RoleEntity).dataScopeType)"
                :label="getDataScopeLabel(row as RoleEntity)"
              />
            </template>
          </el-table-column>
          <el-table-column prop="sort" :label="t('authority.role.sort')" min-width="110">
            <template #default="{ row }">
              <span class="saber-mono">{{ (row as RoleEntity).sort ?? '—' }}</span>
            </template>
          </el-table-column>
          <el-table-column
            v-if="canView || canEdit || canDelete || canGrant"
            :label="t('common.actions')"
            fixed="right"
            width="88"
            align="center"
          >
            <template #default="{ row }">
              <row-actions
                :show-view="canView"
                :show-edit="canEdit"
                :show-delete="canDelete"
                :actions="grantRowActions"
                :disabled="deleting"
                @view="openDetail(row as RoleEntity, 'view')"
                @edit="openDetail(row as RoleEntity, 'edit')"
                @delete="handleRowDelete(row as RoleEntity)"
                @action="key => handleRowAction(key, row as RoleEntity)"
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
        v-model="dialogVisible"
        :mode="mode"
        :entity-name="t('authority.role.entityName')"
        size="sm"
        :subtitle="
          mode === 'view' ? t('authority.role.viewSubtitle') : t('authority.role.editSubtitle')
        "
        :submitting="submitting"
        :loading="formLoading"
        :failed="formFailed"
        :dirty="dirty"
        :can-edit="canEdit"
        destroy-on-close
        @edit="handleViewEdit"
        @confirm="handleSubmit"
        @cancel="handleDialogCancel"
        @retry="retryFormLoad"
      >
        <detail-section
          v-if="mode === 'view'"
          :title="t('authority.role.basicInfo')"
          variant="bordered"
          :columns="1"
        >
          <field-value :label="t('authority.role.roleName')" :value="form.roleName" />
          <field-value
            :label="t('authority.role.roleAlias')"
            :value="form.roleAlias"
            mono
            copyable
          />
          <field-value
            :label="t('authority.role.parentRole')"
            :value="getParentRoleName(form.parentId)"
          />
          <field-value
            v-if="website.tenantMode"
            :label="t('authority.role.tenant')"
            :value="form.tenantId"
            mono
          />
          <field-value
            :label="t('authority.role.dataScope')"
            :value="getDataScopeLabel(form)"
          >
            <status-tag
              :tone="getDataScopeTone(form.dataScopeType)"
              :label="getDataScopeLabel(form)"
            />
          </field-value>
          <field-value :label="t('authority.role.sort')" :value="form.sort" mono />
        </detail-section>
        <el-form
          v-else
          ref="formRef"
          :model="form"
          :rules="formRules"
          :disabled="formLoading || formFailed"
          label-width="auto"
        >
          <form-section :title="t('authority.role.basicInfo')" :columns="1">
            <el-form-item :label="t('authority.role.roleName')" prop="roleName">
              <el-input
                v-model="form.roleName"
                maxlength="100"
                :placeholder="t('authority.role.roleNamePlaceholder')"
              />
            </el-form-item>
            <el-form-item :label="t('authority.role.roleAlias')" prop="roleAlias">
              <el-input
                v-model="form.roleAlias"
                maxlength="100"
                :placeholder="t('authority.role.roleAliasPlaceholder')"
              />
            </el-form-item>
            <el-form-item :label="t('authority.role.parentRole')" prop="parentId">
              <el-tree-select
                v-model="form.parentId"
                :data="parentOptions"
                :props="parentTreeProps"
                node-key="id"
                check-strictly
                clearable
                filterable
                :placeholder="t('authority.role.parentRolePlaceholder')"
              />
            </el-form-item>
            <el-form-item :label="t('authority.role.sort')" prop="sort">
              <el-input-number v-model="form.sort" :min="0" controls-position="right" />
            </el-form-item>
          </form-section>
        </el-form>
      </form-dialog>

      <app-dialog
        v-model="grantVisible"
        class="role-grant-modal"
        :title="grantDialogTitle"
        :subtitle="t('authority.role.grantSubtitle')"
        size="md"
        :submitting="grantSubmitting"
        :dirty="grantDirty"
        destroy-on-close
        @cancel="closeGrant"
      >
        <div class="role-grant-dialog">
          <el-tabs v-model="activeGrantTab" @tab-change="handleGrantTabChange">
            <el-tab-pane name="menu">
              <template #label>
                <span class="role-grant-tab__label">
                  <span>{{ t('authority.role.menuTab') }}</span>
                  <span v-if="menuDirty" class="role-grant-tab__dot" aria-hidden="true" />
                </span>
              </template>
              <div v-loading="menuGrantLoading" class="role-grant-pane">
                <el-result
                  v-if="menuGrantFailed"
                  icon="error"
                  :title="t('authority.role.menuGrantLoadFailed')"
                  :sub-title="t('authority.role.menuGrantLoadFailedHint')"
                >
                  <template #extra>
                    <el-button
                      type="primary"
                      :disabled="menuGrantLoading"
                      @click="retryCurrentGrantTab"
                    >
                      {{ t('common.reload') }}
                    </el-button>
                  </template>
                </el-result>
                <tree-check-panel
                  v-else
                  v-model="menuKeys"
                  v-model:linked="menuLinked"
                  :data="menuTree"
                  :loading="menuGrantLoading"
                  :disabled="grantSubmitting"
                  :empty-text="t('authority.role.emptyMenuTree')"
                />
              </div>
            </el-tab-pane>

            <el-tab-pane name="dataScope">
              <template #label>
                <span class="role-grant-tab__label">
                  <span>{{ t('authority.role.dataScopeTab') }}</span>
                  <span v-if="dataScopeDirty" class="role-grant-tab__dot" aria-hidden="true" />
                </span>
              </template>
              <div v-loading="dataScopeLoading" class="role-grant-pane">
                <div v-if="!isAdmin" class="role-grant-pane__status">
                  <span class="role-grant-pane__status-title">
                    {{ t('authority.role.dataScopeTab') }}
                  </span>
                  <el-tooltip :content="t('authority.role.adminOnlyDataScope')" placement="top">
                    <status-tag tone="neutral" :label="t('common.readOnly')" />
                  </el-tooltip>
                </div>
                <el-result
                  v-if="dataScopeFailed"
                  icon="error"
                  :title="t('authority.role.dataScopeLoadFailed')"
                  :sub-title="t('authority.role.dataScopeLoadFailedHint')"
                >
                  <template #extra>
                    <el-button
                      type="primary"
                      :disabled="dataScopeLoading"
                      @click="retryCurrentGrantTab"
                    >
                      {{ t('common.reload') }}
                    </el-button>
                  </template>
                </el-result>
                <el-form v-else label-width="auto" :disabled="!isAdmin || grantSubmitting">
                  <el-form-item :label="t('authority.role.scopeTypeLabel')" required>
                    <el-select
                      v-model="dataScopeType"
                      :placeholder="t('authority.role.scopeTypePlaceholder')"
                      @change="handleDataScopeTypeChange"
                    >
                      <el-option
                        v-for="item in DATA_SCOPE_TYPES"
                        :key="item.value"
                        :label="item.label"
                        :value="item.value"
                      />
                    </el-select>
                  </el-form-item>
                  <div class="role-grant-pane__hint">
                    <inline-hint tone="info" :text="currentDataScopeDescription" />
                  </div>
                  <el-form-item
                    v-if="dataScopeType === 2"
                    :label="t('authority.role.customDeptLabel')"
                    required
                  >
                    <div class="role-grant-pane__tree">
                      <tree-check-panel
                        v-model="dataScopeDeptKeys"
                        v-model:linked="dataScopeDeptLinked"
                        :data="deptTree"
                        :loading="deptTreeLoading"
                        :disabled="!isAdmin || grantSubmitting"
                        :empty-text="t('authority.role.emptyDeptTree')"
                      />
                    </div>
                  </el-form-item>
                </el-form>
              </div>
            </el-tab-pane>
          </el-tabs>
        </div>
        <template #footer="{ close }">
          <el-button :disabled="grantSubmitting" @click="close">{{ t('common.cancel') }}</el-button>
          <el-button
            type="primary"
            :loading="grantSubmitting"
            :disabled="grantConfirmDisabled"
            @click="submitGrant"
          >
            {{ t('common.confirm') }}
          </el-button>
        </template>
      </app-dialog>
    </template>
  </page-container>
</template>

<script setup lang="ts">
import { computed, nextTick, onMounted, ref, watch } from 'vue';
import { useI18n } from 'vue-i18n';
import { Delete, Key, Plus, Refresh } from '@element-plus/icons-vue';
import {
  ElForm,
  type FormRules,
  type TableInstance,
  type TabPaneName,
} from 'element-plus';
import { storeToRefs } from 'pinia';
import PageContainer from '@/components/page-container/main.vue';
import SearchPanel from '@/components/search-panel/main.vue';
import ListPanel from '@/components/list-panel/main.vue';
import ListPagination from '@/components/list-pagination/main.vue';
import RowActions from '@/components/row-actions/main.vue';
import FormDialog from '@/components/form-dialog/main.vue';
import FormSection from '@/components/form-section/main.vue';
import DetailSection from '@/components/detail-section/main.vue';
import FieldValue from '@/components/field-value/main.vue';
import AppDialog from '@/components/app-dialog/main.vue';
import InlineHint from '@/components/inline-hint/main.vue';
import StatusTag from '@/components/status-tag/main.vue';
import {
  confirmAction,
  showErrorMessage,
  showSuccessMessage,
  showWarningMessage,
} from '@/utils/feedback';
import CopyChip from '@/components/copy-chip/main.vue';
import TreeCheckPanel from '@/components/tree-check-panel/main.vue';
import { useUserStore } from '@/store/user';
import { useCrudPermission } from '@/composables/useCrudPermission';
import { useFormDirty } from '@/composables/useFormDirty';
import { usePagedList } from '@/composables/usePagedList';
import { useRemoteDetail } from '@/composables/useRemoteDetail';
import { useRemoteOptions } from '@/composables/useRemoteOptions';
import { useTableSelection } from '@/composables/useTableSelection';
import { hasActionPermission } from '@/utils/permission';
import { getDeptTree } from '@/api/system/dept';
import {
  DATA_SCOPE_TYPES,
  add,
  buildRoleTree,
  expandMenuKeysWithAncestors,
  fetchAllRoles,
  getDataScopeTypeOption,
  getDetail,
  getFreshRole,
  getList,
  getMenuGrantTree,
  getRoleMenuKeys,
  grantRoleDataScope,
  grantRoleMenus,
  remove,
  splitDeptIds,
  update,
  type RoleQuery,
  type RoleRecord,
} from '@/api/system/role';
import website from '@/config/website';
import type { CrudMode } from '@/types/crud';
import type { StatusTone } from '@/types/primitives';
import type { TreeKey, TreeNode } from '@/types/tree';

type RoleEntity = RoleRecord;
type RoleForm = Partial<Omit<RoleEntity, 'children'>>;
type RoleListResponse = Awaited<ReturnType<typeof getList>>;
type GrantTabName = 'menu' | 'dataScope';

const createInitialQuery = (): RoleQuery => ({});
const createInitialForm = (): RoleForm => ({
  roleName: '',
  roleAlias: '',
  parentId: undefined,
  sort: 1,
  dataScopeType: 1,
  dataScopeDeptIds: '',
});

const { t } = useI18n();
const { permission, isAdmin } = storeToRefs(useUserStore());
const {
  list: canList,
  add: canAdd,
  view: canView,
  edit: canEdit,
  delete: canDelete,
} = useCrudPermission('role', {
  list: 'role:list',
  view: 'role:list',
  add: 'role:add',
  edit: 'role:add',
  delete: 'role:delete',
});
const canGrant = computed(() =>
  hasActionPermission(permission.value, 'role:grant', isAdmin.value)
);
const grantRowActions = computed(() =>
  canGrant.value
    ? [{ key: 'grant', label: t('authority.role.permissionSetting'), icon: Key }]
    : []
);

const searchForm = ref<RoleQuery>(createInitialQuery());
const form = ref<RoleForm>(createInitialForm());
const mode = ref<CrudMode>('add');
const dialogVisible = ref(false);
const submitting = ref(false);
const deleting = ref(false);
const initialFormSnapshot = ref('');
const detailRow = ref<RoleEntity>();
const formRef = ref<InstanceType<typeof ElForm>>();
const tableRef = ref<TableInstance>();
const allRoles = ref<RoleRecord[]>([]);

const formRules = computed<FormRules>(() => ({
  roleName: [
    { required: true, message: t('authority.role.roleNamePlaceholder'), trigger: 'blur' },
  ],
  roleAlias: [
    { required: true, message: t('authority.role.roleAliasPlaceholder'), trigger: 'blur' },
  ],
  sort: [{ required: true, message: t('authority.role.sortPlaceholder'), trigger: 'change' }],
}));

const {
  data,
  page,
  loading,
  failed: listFailed,
  load,
  search,
  reset,
  refresh,
  handlePageChange: onListPageChange,
} = usePagedList<RoleEntity, RoleQuery, RoleListResponse>({
  fetcher: (current, size, query) => getList(current, size, query),
  resolveResponse: response => ({
    records: response.data.data.records,
    total: response.data.data.total,
  }),
  createInitialQuery,
});

const { selectedRows, ids, handleSelectionChange, clearSelection } =
  useTableSelection<RoleEntity>(undefined, tableRef);

const detail = useRemoteDetail<RoleRecord, string>(async id => {
  const response = await getDetail(id);
  return response.data.data;
});
const parentState = useRemoteOptions<RoleRecord>(async () => {
  const records = await fetchAllRoles();
  allRoles.value = records;
  return buildRoleTree(records);
});

const { options: parentOptions, loading: parentLoading, failed: parentOptionsFailed } = parentState;
const { loading: detailLoading, failed: detailFailed } = detail;
const formLoading = computed(() => detailLoading.value || parentLoading.value);
const formFailed = computed(
  () => parentOptionsFailed.value || (mode.value !== 'add' && detailFailed.value)
);

const roleNameMap = computed(() => {
  const map = new Map<string, string>();
  allRoles.value.forEach(item => {
    map.set(item.id, item.roleName);
  });
  data.value.forEach(item => {
    map.set(item.id, item.roleName);
  });
  return map;
});

const getParentRoleName = (parentId?: string) => {
  if (!parentId || parentId === '0') return t('authority.role.topRole');
  return roleNameMap.value.get(parentId) ?? parentId;
};

const getDataScopeTone = (type?: number): StatusTone => {
  const tagType = getDataScopeTypeOption(type).tagType;
  return tagType === 'info' ? 'neutral' : tagType;
};

const getDataScopeLabel = (role?: Partial<RoleRecord>) => {
  const option = getDataScopeTypeOption(role?.dataScopeType);
  if (option.value === 2) {
    const count = splitDeptIds(role?.dataScopeDeptIds).length;
    return count > 0
      ? t('authority.role.deptCountSuffix', { label: option.label, count })
      : option.label;
  }
  return option.label;
};

const currentAndDescendantIds = computed(() => {
  const keys = new Set<string>();
  const targetId = form.value.id;
  if (!targetId) return keys;
  const collect = (rows?: RoleRecord[]) =>
    rows?.forEach(row => {
      keys.add(String(row.id));
      collect(row.children);
    });
  const find = (rows: RoleRecord[]): RoleRecord | undefined => {
    for (const row of rows) {
      if (String(row.id) === String(targetId)) return row;
      const child = find(row.children ?? []);
      if (child) return child;
    }
    return undefined;
  };
  keys.add(String(targetId));
  collect(find(parentOptions.value)?.children);
  return keys;
});

const parentTreeProps = computed(() => ({
  children: 'children',
  label: 'title',
  disabled: (node: TreeNode) => currentAndDescendantIds.value.has(String(node.id)),
}));

const clearTableSelection = () => {
  clearSelection();
};
watch(data, clearTableSelection, { flush: 'post' });

const serializeForm = (value: RoleForm) =>
  JSON.stringify({
    id: value.id ?? '',
    parentId: value.parentId && value.parentId !== '0' ? String(value.parentId) : '0',
    roleName: value.roleName ?? '',
    roleAlias: value.roleAlias ?? '',
    sort: Number(value.sort ?? 0),
  });

const { dirty, markClean: markFormClean } = useFormDirty(form, {
  enabled: () => dialogVisible.value && mode.value !== 'view',
  serialize: serializeForm,
});

const loadAllRolesForLookup = async () => {
  if (!canList.value) return;
  try {
    allRoles.value = await fetchAllRoles();
  } catch {
    // 列表主请求已处理错误提示，上级角色映射失败时降级展示编号。
  }
};

const refreshAll = async () => {
  if (!canList.value) return;
  await Promise.all([refresh(), loadAllRolesForLookup()]);
};

const handleSearch = () => {
  if (!canList.value) return;
  void search({ ...searchForm.value });
};

const handleReset = () => {
  if (!canList.value) return;
  searchForm.value = createInitialQuery();
  void reset();
};

const handlePageChange = (nextPage: Parameters<typeof onListPageChange>[0]) => {
  if (!canList.value) return;
  void onListPageChange(nextPage);
};

const normalizeFormFromRecord = (record: RoleRecord): RoleForm => ({
  id: record.id,
  tenantId: record.tenantId,
  parentId: record.parentId && record.parentId !== '0' ? record.parentId : undefined,
  roleName: record.roleName,
  roleAlias: record.roleAlias,
  sort: record.sort,
  dataScopeType: record.dataScopeType,
  dataScopeDeptIds: record.dataScopeDeptIds,
});

const resetDialogState = () => {
  detail.clear();
  parentState.clear();
  detailRow.value = undefined;
  initialFormSnapshot.value = '';
  markFormClean();
  formRef.value?.clearValidate();
};

const loadFormContext = async (row?: RoleEntity) => {
  if (!row) {
    await parentState.load();
    return;
  }
  const [, entity] = await Promise.all([parentState.load(), detail.load(row.id)]);
  if (!entity || !dialogVisible.value) return;
  form.value = normalizeFormFromRecord(entity);
  initialFormSnapshot.value = serializeForm(form.value);
  markFormClean();
  await nextTick();
  formRef.value?.clearValidate();
};

const retryFormLoad = () => {
  void loadFormContext(detailRow.value);
};

const openAdd = () => {
  if (!canAdd.value || deleting.value) return;
  resetDialogState();
  mode.value = 'add';
  form.value = createInitialForm();
  initialFormSnapshot.value = serializeForm(form.value);
  markFormClean();
  dialogVisible.value = true;
  nextTick(() => formRef.value?.clearValidate());
  void loadFormContext();
};

const openDetail = (row: RoleEntity, dialogMode: 'edit' | 'view') => {
  if (dialogMode === 'view' ? !canView.value : !canEdit.value || deleting.value) return;
  resetDialogState();
  detailRow.value = row;
  mode.value = dialogMode;
  form.value = createInitialForm();
  initialFormSnapshot.value = serializeForm(form.value);
  markFormClean();
  dialogVisible.value = true;
  nextTick(() => formRef.value?.clearValidate());
  void loadFormContext(row);
};

const handleViewEdit = async () => {
  if (!canEdit.value || !detailRow.value) return;
  await loadFormContext(detailRow.value);
  if (formFailed.value || !dialogVisible.value) return;
  mode.value = 'edit';
  initialFormSnapshot.value = serializeForm(form.value);
  markFormClean();
  nextTick(() => formRef.value?.clearValidate());
};

const handleDialogCancel = () => {
  resetDialogState();
};

const handleSubmit = async () => {
  if (
    !formRef.value ||
    submitting.value ||
    deleting.value ||
    formLoading.value ||
    formFailed.value ||
    mode.value === 'view'
  ) {
    return;
  }
  if (mode.value === 'add' ? !canAdd.value : !canEdit.value) return;
  if (form.value.parentId && currentAndDescendantIds.value.has(String(form.value.parentId))) {
    showWarningMessage(t('authority.role.parentSelfOrChild'));
    return;
  }
  const valid = await formRef.value.validate().catch(() => false);
  if (!valid) return;

  submitting.value = true;
  try {
    if (mode.value === 'edit' && detailRow.value) {
      const current = await getFreshRole(detailRow.value.id);
      if (!current) {
        showErrorMessage(t('authority.role.roleNotFound'));
        return;
      }
      if (serializeForm(normalizeFormFromRecord(current)) !== initialFormSnapshot.value) {
        showWarningMessage(t('authority.role.roleChanged'));
        return;
      }
    }
    const submitFn = mode.value === 'add' ? add : update;
    await submitFn({ ...form.value });
    markFormClean();
    dialogVisible.value = false;
    resetDialogState();
    clearTableSelection();
    await refreshAll();
    showSuccessMessage(t('authority.role.operationSuccess'));
  } catch {
    // Axios 已处理错误提示，保留当前输入供用户修正后重试。
  } finally {
    submitting.value = false;
  }
};

const confirmDelete = async (deleteIds: string) => {
  if (!canDelete.value || deleting.value || submitting.value || !deleteIds) return;
  const confirmed = await confirmAction({
    title: t('authority.role.confirmDeleteTitle'),
    message: t('authority.role.confirmDelete'),
    type: 'warning',
    confirmText: t('common.delete'),
    cancelText: t('common.cancel'),
    danger: true,
  });
  if (!confirmed || !canDelete.value) return;
  deleting.value = true;
  try {
    await remove(deleteIds);
    clearTableSelection();
    await refreshAll();
    showSuccessMessage(t('authority.role.operationSuccess'));
  } catch {
    // 接口拒绝时保持当前列表状态。
  } finally {
    deleting.value = false;
  }
};

const handleRowDelete = (row: RoleEntity) => {
  void confirmDelete(row.id);
};

const handleBatchDelete = () => {
  if (selectedRows.value.length === 0) {
    showWarningMessage(t('authority.role.selectAtLeastOne'));
    return;
  }
  void confirmDelete(ids.value);
};

const grantVisible = ref(false);
const grantSubmitting = ref(false);
const activeGrantTab = ref<GrantTabName>('menu');
const grantTargetRole = ref<RoleEntity>();
const menuTree = ref<TreeNode[]>([]);
const menuKeys = ref<TreeKey[]>([]);
const menuLinked = ref(false);
const menuGrantLoading = ref(false);
const menuGrantFailed = ref(false);
const menuGrantLoaded = ref(false);
const initialMenuSnapshot = ref('');

const dataScopeType = ref<number>(1);
const dataScopeDeptKeys = ref<TreeKey[]>([]);
const dataScopeDeptLinked = ref(false);
const deptTree = ref<TreeNode[]>([]);
const deptTreeLoading = ref(false);
const deptTreeLoaded = ref(false);
const dataScopeLoading = ref(false);
const dataScopeFailed = ref(false);
const dataScopeLoaded = ref(false);
const initialDataScopeSnapshot = ref('');
let grantRequestVersion = 0;

const serializeMenuKeys = (keys: TreeKey[]) =>
  JSON.stringify([...new Set(keys.map(String))].sort());

const serializeDataScope = (type: number, keys: TreeKey[]) =>
  JSON.stringify({
    type,
    deptIds: type === 2 ? splitDeptIds(keys).sort() : [],
  });

const menuDirty = computed(
  () => menuGrantLoaded.value && serializeMenuKeys(menuKeys.value) !== initialMenuSnapshot.value
);
const dataScopeDirty = computed(
  () =>
    isAdmin.value &&
    dataScopeLoaded.value &&
    serializeDataScope(dataScopeType.value, dataScopeDeptKeys.value) !==
      initialDataScopeSnapshot.value
);
const grantDirty = computed(() => menuDirty.value || dataScopeDirty.value);

const grantDialogTitle = computed(() =>
  grantTargetRole.value
    ? t('authority.role.grantDialogTitleWithRole', { name: grantTargetRole.value.roleName })
    : t('authority.role.grantDialogTitle')
);

const currentDataScopeDescription = computed(
  () => getDataScopeTypeOption(dataScopeType.value).description
);

const collectTreeKeySet = (nodes: TreeNode[], target = new Set<string>()) => {
  nodes.forEach(node => {
    target.add(String(node.id));
    if (node.children?.length) collectTreeKeySet(node.children, target);
  });
  return target;
};

const menuGrantReady = computed(
  () => !menuGrantLoading.value && !menuGrantFailed.value && menuGrantLoaded.value
);
const dataScopeGrantReady = computed(
  () =>
    isAdmin.value &&
    !dataScopeLoading.value &&
    !deptTreeLoading.value &&
    !dataScopeFailed.value &&
    dataScopeLoaded.value &&
    (dataScopeType.value !== 2 || deptTreeLoaded.value)
);

const grantConfirmDisabled = computed(() => {
  if (grantSubmitting.value) return true;
  if (menuDirty.value && !menuGrantReady.value) return true;
  if (dataScopeDirty.value && !dataScopeGrantReady.value) return true;
  if (!menuDirty.value && !dataScopeDirty.value) {
    return activeGrantTab.value === 'menu' ? !menuGrantReady.value : !dataScopeGrantReady.value;
  }
  return false;
});

const clearGrant = () => {
  grantRequestVersion += 1;
  grantTargetRole.value = undefined;
  activeGrantTab.value = 'menu';
  menuTree.value = [];
  menuKeys.value = [];
  menuLinked.value = false;
  menuGrantLoading.value = false;
  menuGrantFailed.value = false;
  menuGrantLoaded.value = false;
  initialMenuSnapshot.value = '';

  dataScopeType.value = 1;
  dataScopeDeptKeys.value = [];
  dataScopeDeptLinked.value = false;
  deptTree.value = [];
  deptTreeLoading.value = false;
  deptTreeLoaded.value = false;
  dataScopeLoading.value = false;
  dataScopeFailed.value = false;
  dataScopeLoaded.value = false;
  initialDataScopeSnapshot.value = '';
};

const loadMenuGrant = async (roleId: string) => {
  const version = grantRequestVersion;
  menuGrantLoading.value = true;
  menuGrantFailed.value = false;
  menuGrantLoaded.value = false;
  try {
    const [tree, keys] = await Promise.all([getMenuGrantTree(), getRoleMenuKeys(roleId)]);
    if (version !== grantRequestVersion || !grantVisible.value) return;
    menuTree.value = tree;
    menuKeys.value = keys;
    initialMenuSnapshot.value = serializeMenuKeys(keys);
    menuGrantLoaded.value = true;
  } catch {
    if (version === grantRequestVersion) {
      menuTree.value = [];
      menuKeys.value = [];
      initialMenuSnapshot.value = '';
      menuGrantFailed.value = true;
    }
  } finally {
    if (version === grantRequestVersion) {
      menuGrantLoading.value = false;
    }
  }
};

const loadDeptTreeOptions = async (version: number) => {
  deptTreeLoading.value = true;
  try {
    const response = await getDeptTree();
    if (version !== grantRequestVersion || !grantVisible.value) return false;
    const rows = response.data?.data;
    if (!Array.isArray(rows)) throw new Error(t('authority.role.invalidDeptTree'));
    deptTree.value = rows;
    deptTreeLoaded.value = true;
    return true;
  } catch {
    if (version === grantRequestVersion) {
      deptTree.value = [];
      deptTreeLoaded.value = false;
      dataScopeFailed.value = true;
    }
    return false;
  } finally {
    if (version === grantRequestVersion) {
      deptTreeLoading.value = false;
    }
  }
};

const loadDataScopeGrant = async (roleId: string) => {
  const version = grantRequestVersion;
  dataScopeLoading.value = true;
  dataScopeFailed.value = false;
  dataScopeLoaded.value = false;
  try {
    const freshRole = await getFreshRole(roleId);
    if (version !== grantRequestVersion || !grantVisible.value) return;
    if (!freshRole) throw new Error(t('authority.role.roleNotFoundSimple'));
    const initialDeptIds = splitDeptIds(freshRole.dataScopeDeptIds);
    dataScopeType.value = freshRole.dataScopeType;
    dataScopeDeptKeys.value = initialDeptIds;
    initialDataScopeSnapshot.value = serializeDataScope(freshRole.dataScopeType, initialDeptIds);
    dataScopeLoaded.value = true;
    if (freshRole.dataScopeType === 2 || activeGrantTab.value === 'dataScope') {
      await loadDeptTreeOptions(version);
    }
  } catch {
    if (version === grantRequestVersion) {
      dataScopeFailed.value = true;
      dataScopeLoaded.value = false;
      dataScopeDeptKeys.value = [];
      initialDataScopeSnapshot.value = '';
    }
  } finally {
    if (version === grantRequestVersion) {
      dataScopeLoading.value = false;
    }
  }
};

const openGrantDialog = (role: RoleEntity) => {
  if (!canGrant.value || deleting.value) return;
  clearGrant();
  grantTargetRole.value = role;
  grantVisible.value = true;
  void loadMenuGrant(role.id);
  void loadDataScopeGrant(role.id);
};

const openGrantFromSelection = () => {
  if (selectedRows.value.length !== 1) {
    showWarningMessage(t('authority.role.selectOneToGrant'));
    return;
  }
  openGrantDialog(selectedRows.value[0]);
};

const handleRowAction = (actionKey: string, row: RoleEntity) => {
  if (actionKey === 'grant') {
    openGrantDialog(row);
  }
};

const handleGrantTabChange = (tabName: TabPaneName) => {
  if (tabName === 'dataScope' && grantTargetRole.value && !deptTreeLoaded.value) {
    void loadDeptTreeOptions(grantRequestVersion);
  }
};

const handleDataScopeTypeChange = (nextType: number) => {
  if (nextType === 2 && !deptTreeLoaded.value && !deptTreeLoading.value) {
    void loadDeptTreeOptions(grantRequestVersion);
  }
};

const retryCurrentGrantTab = () => {
  const role = grantTargetRole.value;
  if (!role) return;
  if (activeGrantTab.value === 'menu') {
    void loadMenuGrant(role.id);
  } else {
    void loadDataScopeGrant(role.id);
  }
};

const closeGrant = () => {
  if (grantSubmitting.value) return;
  grantVisible.value = false;
  clearGrant();
};

const submitGrant = async () => {
  const role = grantTargetRole.value;
  if (!role || grantConfirmDisabled.value) return;

  const saveMenu = menuDirty.value || (!dataScopeDirty.value && activeGrantTab.value === 'menu');
  const saveDataScope =
    dataScopeDirty.value || (!menuDirty.value && activeGrantTab.value === 'dataScope');

  let selectedDeptIds: string[] = [];
  if (saveDataScope) {
    if (!isAdmin.value) {
      showWarningMessage(t('authority.role.adminOnlySubmit'));
      return;
    }
    const validTreeIds = collectTreeKeySet(deptTree.value);
    selectedDeptIds =
      dataScopeType.value === 2
        ? splitDeptIds(dataScopeDeptKeys.value).filter(id => validTreeIds.has(id))
        : [];
    if (dataScopeType.value === 2 && selectedDeptIds.length === 0) {
      activeGrantTab.value = 'dataScope';
      showWarningMessage(t('authority.role.customDeptRequired'));
      return;
    }
  }

  grantSubmitting.value = true;
  try {
    if (saveMenu) {
      const fullMenuIds = expandMenuKeysWithAncestors(menuTree.value, menuKeys.value);
      await grantRoleMenus([role.id], fullMenuIds);
      initialMenuSnapshot.value = serializeMenuKeys(menuKeys.value);
    }
    if (saveDataScope) {
      await grantRoleDataScope(role.id, dataScopeType.value, selectedDeptIds);
      initialDataScopeSnapshot.value = serializeDataScope(dataScopeType.value, selectedDeptIds);
    }
    grantVisible.value = false;
    clearGrant();
    await refreshAll();
    if (saveMenu && saveDataScope) {
      showSuccessMessage(t('authority.role.operationSuccess'));
    } else if (saveMenu) {
      showSuccessMessage(t('authority.role.menuGrantSaved'));
    } else {
      showSuccessMessage(t('authority.role.dataScopeSaved'));
    }
  } catch {
    if (saveMenu && saveDataScope && !menuDirty.value) {
      activeGrantTab.value = 'dataScope';
      void refreshAll();
    }
    // Axios 已处理错误提示，保留未成功页签的当前配置供重试。
  } finally {
    grantSubmitting.value = false;
  }
};

onMounted(() => {
  if (canList.value) {
    void load();
    void loadAllRolesForLookup();
  }
});

watch(canList, allowed => {
  if (allowed) {
    void load();
    void loadAllRolesForLookup();
  } else {
    resetDialogState();
    clearGrant();
    data.value = [];
    allRoles.value = [];
    dialogVisible.value = false;
    grantVisible.value = false;
    clearTableSelection();
  }
});
</script>

<style scoped lang="scss">
.role-management-page {
  min-width: 0;
}

.role-grant-dialog {
  min-height: 320px;
}

.role-grant-tab__label {
  display: inline-flex;
  align-items: center;
  gap: var(--saber-space-2);
}

.role-grant-tab__dot {
  width: 6px;
  height: 6px;
  border-radius: var(--saber-radius-round);
  background: var(--saber-status-warning-dot);
}

.role-grant-pane {
  min-height: 260px;
}

.role-grant-pane__status {
  display: flex;
  align-items: center;
  gap: var(--saber-space-2);
  margin-bottom: var(--saber-space-4);
}

.role-grant-pane__status-title {
  color: var(--saber-text-primary);
  font-size: var(--saber-font-size-sm);
  font-weight: 600;
}

.role-grant-pane__hint {
  margin-bottom: var(--saber-space-4);
}

.role-grant-pane__tree {
  width: 100%;
}

:deep(.el-select),
:deep(.el-input-number),
:deep(.el-tree-select) {
  width: 100%;
}
</style>
