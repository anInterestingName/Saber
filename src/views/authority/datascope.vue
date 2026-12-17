<template>
  <page-container
    class="data-scope-page"
    layout="workspace"
    :title="t('authority.dataScopePage.title')"
    :description="t('authority.dataScopePage.description')"
    :show-breadcrumb="false"
  >
    <el-result
      v-if="!canList"
      icon="warning"
      :title="t('authority.dataScopePage.noPermissionTitle')"
      :sub-title="t('authority.dataScopePage.noPermissionSubTitle')"
    />
    <template v-else>
      <search-panel
        :model="searchForm"
        :loading="loading"
        @search="handleSearch"
        @reset="handleReset"
      >
        <el-col :xs="24" :sm="12" :md="8">
          <el-form-item :label="t('authority.dataScopePage.roleName')">
            <el-input
              v-model="searchForm.roleName"
              clearable
              :placeholder="t('authority.dataScopePage.roleNamePlaceholder')"
            />
          </el-form-item>
        </el-col>
        <el-col :xs="24" :sm="12" :md="8">
          <el-form-item :label="t('authority.dataScopePage.roleAlias')">
            <el-input
              v-model="searchForm.roleAlias"
              clearable
              :placeholder="t('authority.dataScopePage.roleAliasPlaceholder')"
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
            prop="roleName"
            :label="t('authority.dataScopePage.roleName')"
            min-width="180"
            show-overflow-tooltip
          >
            <template #default="{ row }">
              <button
                type="button"
                class="saber-table-link"
                @click="openScopeDialog(row as RoleEntity, 'view')"
              >
                {{ (row as RoleEntity).roleName }}
              </button>
            </template>
          </el-table-column>
          <el-table-column
            prop="roleAlias"
            :label="t('authority.dataScopePage.roleAlias')"
            min-width="160"
            show-overflow-tooltip
          >
            <template #default="{ row }">
              <copy-chip
                :value="(row as RoleEntity).roleAlias"
                :label="t('authority.dataScopePage.roleAlias')"
                plain
              />
            </template>
          </el-table-column>
          <el-table-column
            v-if="website.tenantMode"
            prop="tenantId"
            :label="t('authority.dataScopePage.tenant')"
            min-width="140"
            show-overflow-tooltip
          >
            <template #default="{ row }">
              <span class="saber-mono">{{ (row as RoleEntity).tenantId || '—' }}</span>
            </template>
          </el-table-column>
          <el-table-column :label="t('authority.dataScopePage.currentScope')" min-width="220">
            <template #default="{ row }">
              <div class="data-scope-page__scope-cell">
                <status-tag
                  :tone="getScopeTone((row as RoleEntity).dataScopeType)"
                  :label="getScopeLabel((row as RoleEntity).dataScopeType)"
                />
                <span
                  v-if="(row as RoleEntity).dataScopeType === 2"
                  class="data-scope-page__dept-count saber-mono"
                >
                  {{
                    t('authority.dataScopePage.selectedDeptCount', {
                      count: splitDeptIds((row as RoleEntity).dataScopeDeptIds).length,
                    })
                  }}
                </span>
              </div>
            </template>
          </el-table-column>
          <el-table-column prop="sort" :label="t('authority.dataScopePage.sort')" min-width="110">
            <template #default="{ row }">
              <span class="saber-mono">{{ (row as RoleEntity).sort ?? '—' }}</span>
            </template>
          </el-table-column>
          <el-table-column :label="t('common.actions')" fixed="right" width="96" align="center">
            <template #default="{ row }">
              <row-actions
                show-view
                :actions="
                  canConfigureDataScope
                    ? [
                        {
                          key: 'configure',
                          label: t('authority.dataScopePage.configureAction'),
                          icon: Setting,
                        },
                      ]
                    : []
                "
                @view="openScopeDialog(row as RoleEntity, 'view')"
                @action="openScopeDialog(row as RoleEntity, 'edit')"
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

      <app-dialog
        v-model="dialogVisible"
        :title="dialogTitle"
        :subtitle="
          dialogMode === 'view'
            ? t('authority.dataScopePage.viewSubtitle')
            : t('authority.dataScopePage.editSubtitle')
        "
        size="md"
        :loading="dialogLoading"
        :failed="dialogFailed"
        :dirty="scopeDirty"
        :submitting="submitting"
        destroy-on-close
        @retry="retryLoadScopeDialog"
        @cancel="closeScopeDialog"
      >
        <template v-if="dialogMode === 'edit' && !canConfigureDataScope" #status>
          <el-tooltip :content="t('authority.dataScopePage.readOnlyAlert')" placement="top">
            <status-tag tone="neutral" :label="t('common.readOnly')" />
          </el-tooltip>
        </template>

        <div class="data-scope-dialog__body">
          <detail-section
            :title="t('authority.dataScopePage.roleInfoSection')"
            variant="bordered"
            :columns="2"
            :divided="false"
          >
            <field-value
              :label="t('authority.dataScopePage.roleName')"
              :value="activeRole?.roleName"
            />
            <field-value
              :label="t('authority.dataScopePage.roleAlias')"
              :value="activeRole?.roleAlias"
              mono
              copyable
            />
          </detail-section>

          <template v-if="dialogMode === 'view'">
            <detail-section
              :title="t('authority.dataScopePage.scopeConfigSection')"
              variant="bordered"
              :columns="1"
            >
              <field-value
                :label="t('authority.dataScopePage.scopeTypeLabel')"
                :value="getScopeLabel(scopeType)"
              >
                <status-tag :tone="getScopeTone(scopeType)" :label="getScopeLabel(scopeType)" />
              </field-value>
            </detail-section>
            <div class="data-scope-dialog__scope-hint">
              <inline-hint tone="info" :text="currentScopeDescription" />
            </div>
            <div v-if="scopeType === 2" class="data-scope-dialog__tree">
              <tree-check-panel
                v-model="deptKeys"
                v-model:linked="deptLinked"
                :data="deptTree"
                :loading="deptTreeLoading"
                disabled
                :empty-text="t('authority.dataScopePage.emptyDeptTree')"
              />
            </div>
          </template>

          <el-form
            v-else
            class="data-scope-dialog__form"
            label-width="auto"
            :disabled="!canConfigureDataScope || submitting"
          >
            <el-form-item :label="t('authority.dataScopePage.scopeTypeLabel')" required>
              <el-select
                v-model="scopeType"
                :placeholder="t('authority.dataScopePage.scopeTypePlaceholder')"
                @change="handleScopeTypeChange"
              >
                <el-option
                  v-for="item in DATA_SCOPE_TYPES"
                  :key="item.value"
                  :label="item.label"
                  :value="item.value"
                />
              </el-select>
            </el-form-item>

            <div class="data-scope-dialog__scope-hint">
              <inline-hint tone="info" :text="currentScopeDescription" />
            </div>

            <el-form-item
              v-if="scopeType === 2"
              :label="t('authority.dataScopePage.customDeptLabel')"
              required
            >
              <div class="data-scope-dialog__tree">
                <tree-check-panel
                  v-model="deptKeys"
                  v-model:linked="deptLinked"
                  :data="deptTree"
                  :loading="deptTreeLoading"
                  :disabled="!canConfigureDataScope || submitting"
                  :empty-text="t('authority.dataScopePage.emptyDeptTree')"
                />
              </div>
            </el-form-item>
          </el-form>
        </div>

        <template #footer="{ close }">
          <el-button :disabled="submitting" @click="close">
            {{ dialogMode === 'view' ? t('common.close') : t('common.cancel') }}
          </el-button>
          <el-button
            v-if="dialogMode === 'view' && canConfigureDataScope"
            type="primary"
            :disabled="dialogLoading || dialogFailed"
            @click="switchToEditMode"
          >
            {{ t('authority.dataScopePage.configureAction') }}
          </el-button>
          <el-button
            v-else-if="dialogMode === 'edit' && canConfigureDataScope"
            type="primary"
            :loading="submitting"
            :disabled="confirmDisabled"
            @click="handleSubmit"
          >
            {{ t('common.save') }}
          </el-button>
        </template>
      </app-dialog>
    </template>
  </page-container>
</template>

<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue';
import { useI18n } from 'vue-i18n';
import { Refresh, Setting } from '@element-plus/icons-vue';
import { storeToRefs } from 'pinia';
import PageContainer from '@/components/page-container/main.vue';
import SearchPanel from '@/components/search-panel/main.vue';
import ListPanel from '@/components/list-panel/main.vue';
import ListPagination from '@/components/list-pagination/main.vue';
import RowActions from '@/components/row-actions/main.vue';
import AppDialog from '@/components/app-dialog/main.vue';
import DetailSection from '@/components/detail-section/main.vue';
import FieldValue from '@/components/field-value/main.vue';
import InlineHint from '@/components/inline-hint/main.vue';
import StatusTag from '@/components/status-tag/main.vue';
import CopyChip from '@/components/copy-chip/main.vue';
import TreeCheckPanel from '@/components/tree-check-panel/main.vue';
import { showErrorMessage, showSuccessMessage, showWarningMessage } from '@/utils/feedback';
import { useUserStore } from '@/store/user';
import { useCrudPermission } from '@/composables/useCrudPermission';
import { useFormDirty } from '@/composables/useFormDirty';
import { usePagedList } from '@/composables/usePagedList';
import { useDictionary } from '@/composables/useDictionary';
import { hasActionPermission } from '@/utils/permission';
import { getDeptTree } from '@/api/system/dept';
import {
  DATA_SCOPE_TYPES,
  getDataScopeTypeOption,
  getFreshRole,
  getList,
  grantRoleDataScope,
  splitDeptIds,
  type RoleQuery,
  type RoleRecord,
} from '@/api/system/role';
import website from '@/config/website';
import type { StatusTone } from '@/types/primitives';
import type { TreeKey, TreeNode } from '@/types/tree';

type RoleEntity = RoleRecord;
type RoleListResponse = Awaited<ReturnType<typeof getList>>;
type ScopeDialogMode = 'view' | 'edit';

const createInitialQuery = (): RoleQuery => ({});
const searchForm = ref<RoleQuery>(createInitialQuery());

const { t } = useI18n();
const scopeDictionary = 'data_scope_type';
const { display: scopeDisplay } = useDictionary(scopeDictionary, 'number');
const { permission, isAdmin } = storeToRefs(useUserStore());
const { list: canList } = useCrudPermission('role', {
  list: 'role:list',
  view: 'role:list',
  add: 'role:add',
  edit: 'role:add',
  delete: 'role:delete',
});
const canGrant = computed(() =>
  hasActionPermission(permission.value, 'role:grant', isAdmin.value)
);
const canConfigureDataScope = computed(() => isAdmin.value && canGrant.value);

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
} = usePagedList<RoleEntity, RoleQuery, RoleListResponse>({
  fetcher: (current, size, query) => getList(current, size, query),
  resolveResponse: response => ({
    records: response.data.data.records,
    total: response.data.data.total,
  }),
  createInitialQuery,
});

const getScopeTone = (type?: number): StatusTone => {
  const tagType = getDataScopeTypeOption(type).tagType;
  if (tagType === 'info') return 'neutral';
  return tagType;
};

const getScopeLabel = (type?: number) => {
  const idx = scopeDisplay.value.index;
  if (type !== undefined) {
    const label = idx?.get(String(type));
    if (label) return label;
  }
  return getDataScopeTypeOption(type).label;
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

const dialogVisible = ref(false);
const dialogMode = ref<ScopeDialogMode>('edit');
const dialogLoading = ref(false);
const dialogFailed = ref(false);
const submitting = ref(false);
const activeRole = ref<RoleRecord>();
const targetRoleId = ref('');
const scopeType = ref<number>(1);
const deptKeys = ref<TreeKey[]>([]);
const deptLinked = ref(false);
const deptTree = ref<TreeNode[]>([]);
const deptTreeLoading = ref(false);
const deptTreeLoaded = ref(false);
let dialogRequestVersion = 0;

const scopeSnapshot = computed(() => ({
  scopeType: scopeType.value,
  deptIds: scopeType.value === 2 ? splitDeptIds(deptKeys.value).sort() : [],
}));

const { dirty: scopeDirty, markClean: markScopeClean } = useFormDirty(scopeSnapshot, {
  enabled: () =>
    dialogVisible.value &&
    dialogMode.value === 'edit' &&
    canConfigureDataScope.value &&
    !dialogLoading.value &&
    !dialogFailed.value &&
    Boolean(activeRole.value),
});

const dialogTitle = computed(() => {
  const prefix =
    dialogMode.value === 'view'
      ? t('authority.dataScopePage.viewDialogTitle')
      : t('authority.dataScopePage.editDialogTitle');
  return activeRole.value?.roleName ? `${prefix} - ${activeRole.value.roleName}` : prefix;
});

const currentScopeDescription = computed(
  () => getDataScopeTypeOption(scopeType.value).description
);

const collectTreeKeySet = (nodes: TreeNode[], target = new Set<string>()) => {
  nodes.forEach(node => {
    target.add(String(node.id));
    if (node.children?.length) collectTreeKeySet(node.children, target);
  });
  return target;
};

const confirmDisabled = computed(
  () =>
    submitting.value ||
    dialogLoading.value ||
    deptTreeLoading.value ||
    dialogFailed.value ||
    !activeRole.value ||
    (scopeType.value === 2 && !deptTreeLoaded.value)
);

const resetScopeDialog = () => {
  dialogRequestVersion += 1;
  activeRole.value = undefined;
  targetRoleId.value = '';
  scopeType.value = 1;
  deptKeys.value = [];
  deptLinked.value = false;
  deptTree.value = [];
  deptTreeLoading.value = false;
  deptTreeLoaded.value = false;
  dialogLoading.value = false;
  dialogFailed.value = false;
  markScopeClean();
};

const loadDeptTreeIfNeeded = async (version: number) => {
  deptTreeLoading.value = true;
  try {
    const response = await getDeptTree();
    if (version !== dialogRequestVersion || !dialogVisible.value) return false;
    const rows = response.data?.data;
    if (!Array.isArray(rows)) throw new Error(t('authority.dataScopePage.invalidDeptTree'));
    deptTree.value = rows;
    deptTreeLoaded.value = true;
    return true;
  } catch {
    if (version === dialogRequestVersion) {
      deptTree.value = [];
      deptTreeLoaded.value = false;
      dialogFailed.value = true;
    }
    return false;
  } finally {
    if (version === dialogRequestVersion) {
      deptTreeLoading.value = false;
    }
  }
};

const loadScopeDialogData = async (roleId: string) => {
  const version = dialogRequestVersion;
  dialogLoading.value = true;
  dialogFailed.value = false;
  try {
    const [freshRole] = await Promise.all([
      getFreshRole(roleId),
      loadDeptTreeIfNeeded(version),
    ]);
    if (version !== dialogRequestVersion || !dialogVisible.value) return;
    if (!freshRole || dialogFailed.value) {
      throw new Error(t('authority.dataScopePage.roleOrDeptLoadFailed'));
    }
    activeRole.value = freshRole;
    scopeType.value = freshRole.dataScopeType;
    deptKeys.value = splitDeptIds(freshRole.dataScopeDeptIds);
    markScopeClean();
  } catch {
    if (version === dialogRequestVersion) {
      activeRole.value = undefined;
      deptKeys.value = [];
      dialogFailed.value = true;
    }
  } finally {
    if (version === dialogRequestVersion) {
      dialogLoading.value = false;
    }
  }
};

const openScopeDialog = (row: RoleEntity, mode: ScopeDialogMode) => {
  if (mode === 'edit' && !canConfigureDataScope.value) return;
  resetScopeDialog();
  dialogMode.value = mode;
  targetRoleId.value = row.id;
  dialogVisible.value = true;
  void loadScopeDialogData(row.id);
};

const switchToEditMode = () => {
  if (!canConfigureDataScope.value || !targetRoleId.value) return;
  dialogMode.value = 'edit';
  markScopeClean();
  if (!deptTreeLoaded.value) {
    void loadDeptTreeIfNeeded(dialogRequestVersion);
  }
};

const handleScopeTypeChange = (value: string | number | boolean | undefined) => {
  const nextType = Number(value ?? 1);
  scopeType.value = nextType;
  if (nextType === 2 && !deptTreeLoaded.value && !deptTreeLoading.value) {
    void loadDeptTreeIfNeeded(dialogRequestVersion);
  }
};

const retryLoadScopeDialog = () => {
  if (targetRoleId.value) {
    void loadScopeDialogData(targetRoleId.value);
  }
};

const closeScopeDialog = () => {
  if (submitting.value) return;
  dialogVisible.value = false;
  resetScopeDialog();
};

const handleSubmit = async () => {
  if (
    dialogMode.value !== 'edit' ||
    !canConfigureDataScope.value ||
    confirmDisabled.value ||
    !activeRole.value
  ) {
    return;
  }

  const validDeptSet = collectTreeKeySet(deptTree.value);
  const rawDeptIds = scopeType.value === 2 ? splitDeptIds(deptKeys.value) : [];
  if (scopeType.value === 2) {
    if (rawDeptIds.length === 0) {
      showWarningMessage(t('authority.dataScopePage.customDeptRequired'));
      return;
    }
    const hasOutOfTreeDept = rawDeptIds.some(id => !validDeptSet.has(id));
    if (hasOutOfTreeDept) {
      showErrorMessage(t('authority.dataScopePage.outOfTreeDept'));
      return;
    }
  }

  submitting.value = true;
  try {
    await grantRoleDataScope(activeRole.value.id, scopeType.value, rawDeptIds);
    markScopeClean();
    dialogVisible.value = false;
    resetScopeDialog();
    await refresh();
    showSuccessMessage(t('authority.dataScopePage.saveSuccess'));
  } catch {
    // Axios 已处理接口错误，保留当前选择供用户修正重试。
  } finally {
    submitting.value = false;
  }
};

onMounted(() => {
  if (canList.value) void load();
});

watch(canList, allowed => {
  if (allowed) void load();
  else {
    resetScopeDialog();
    dialogVisible.value = false;
    data.value = [];
  }
});
</script>

<style scoped lang="scss">
.data-scope-page {
  min-width: 0;
}

.data-scope-page__scope-cell {
  display: inline-flex;
  align-items: center;
  justify-content: flex-start;
  flex-wrap: wrap;
  gap: var(--saber-space-1);
}

.data-scope-page__dept-count {
  color: var(--saber-text-secondary);
  font-size: var(--saber-font-size-xs);
}

.data-scope-dialog__body {
  min-width: 0;
}

.data-scope-dialog__form {
  margin-top: var(--saber-space-5);
}

.data-scope-dialog__scope-hint {
  margin-top: var(--saber-space-3);
  margin-bottom: var(--saber-space-4);
}

.data-scope-dialog__tree {
  width: 100%;
}

:deep(.el-select) {
  width: 100%;
}
</style>
