<template>
  <page-container
    layout="workspace"
    :title="t('authority.apiScope.title')"
    :description="t('authority.apiScope.description')"
    :show-breadcrumb="false"
  >
    <div class="scope-page">
      <scope-menu-browser :can-configure="canConfigure" @configure="openDrawer" />

      <detail-drawer
        v-model="drawerVisible"
        :title="
          t('authority.apiScope.drawerTitle', {
            name: activeMenu?.name || t('authority.apiScope.defaultMenuName'),
          })
        "
        size="xl"
        :submitting="drawerLocked"
        @close="invalidateDrawerContext"
      >
        <div class="scope-drawer__body">
          <search-panel
            :model="searchForm"
            :loading="loading"
            @search="handleSearch"
            @reset="handleReset"
          >
            <el-col :xs="24" :sm="12" :md="8">
              <el-form-item :label="t('authority.apiScope.scopeName')">
                <el-input
                  v-model="searchForm.scopeName"
                  clearable
                  :placeholder="t('authority.apiScope.scopeNamePlaceholder')"
                />
              </el-form-item>
            </el-col>
            <el-col :xs="24" :sm="12" :md="8">
              <el-form-item :label="t('authority.apiScope.resourceCode')">
                <el-input
                  v-model="searchForm.resourceCode"
                  clearable
                  :placeholder="t('authority.apiScope.resourceCodePlaceholder')"
                />
              </el-form-item>
            </el-col>
          </search-panel>

          <list-panel
            :title="t('authority.apiScope.listTitle')"
            compact
            :selected-count="selectedRows.length"
            :failed="listFailed"
            :loading="loading"
            @clear-selection="clearTableSelection"
            @retry="refreshList"
          >
            <template #actions>
              <el-button
                v-if="canConfigure"
                type="primary"
                :icon="Plus"
                :disabled="loading || deleting"
                @click="openAdd"
              >
                {{ t('common.add') }}
              </el-button>
              <el-button
                v-if="canConfigure"
                type="danger"
                plain
                :icon="Delete"
                :loading="deleting"
                :disabled="loading || deleting || selectedRows.length === 0"
                @click="handleBatchDelete"
              >
                {{ t('common.delete') }}
              </el-button>
            </template>
            <template #tools>
              <el-tooltip :content="t('common.refresh')" placement="top">
                <el-button
                  circle
                  :icon="Refresh"
                  :loading="loading"
                  :disabled="deleting"
                  :aria-label="t('common.refresh')"
                  @click="refreshList"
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
              <el-table-column type="selection" width="48" />
              <el-table-column type="index" label="#" width="60" align="center" />
              <el-table-column
                prop="scopeName"
                :label="t('authority.apiScope.scopeName')"
                min-width="180"
                show-overflow-tooltip
              >
                <template #default="{ row }">
                  <button
                    v-if="canConfigure"
                    type="button"
                    class="saber-table-link"
                    @click="openDetail(row as ApiScopeEntity, 'view')"
                  >
                    {{ row.scopeName }}
                  </button>
                  <span v-else>{{ row.scopeName }}</span>
                </template>
              </el-table-column>
              <el-table-column
                prop="resourceCode"
                :label="t('authority.apiScope.resourceCode')"
                min-width="170"
              >
                <template #default="{ row }">
                  <copy-chip
                    :value="row.resourceCode"
                    :label="t('authority.apiScope.resourceCode')"
                  />
                </template>
              </el-table-column>
              <el-table-column
                prop="scopePath"
                :label="t('authority.apiScope.scopePath')"
                min-width="220"
                show-overflow-tooltip
              >
                <template #default="{ row }">
                  <span class="saber-mono">{{ row.scopePath || '—' }}</span>
                </template>
              </el-table-column>
              <el-table-column :label="t('authority.apiScope.scopeType')" min-width="130">
                <template #default="{ row }">
                  <dict-tag code="api_scope_type" :value="row.scopeType" value-type="number" />
                </template>
              </el-table-column>
              <el-table-column
                :label="t('common.actions')"
                fixed="right"
                width="88"
                align="center"
              >
                <template #default="{ row }">
                  <row-actions
                    :show-view="canConfigure"
                    :show-edit="canConfigure"
                    :show-delete="canConfigure"
                    :disabled="deleting || loading"
                    @view="openDetail(row as ApiScopeEntity, 'view')"
                    @edit="openDetail(row as ApiScopeEntity, 'edit')"
                    @delete="handleRowDelete(row as ApiScopeEntity)"
                  />
                </template>
              </el-table-column>
            </el-table>

            <template #footer>
              <list-pagination
                :current-page="page.currentPage"
                :page-size="page.pageSize"
                :total="page.total"
                :disabled="loading || deleting"
                @change="handlePageChange"
              />
            </template>
          </list-panel>
        </div>

        <template #footer="{ close }">
          <el-button :disabled="drawerLocked" @click="close">{{ t('common.close') }}</el-button>
        </template>
      </detail-drawer>

      <form-dialog
        v-model="dialogVisible"
        :mode="mode"
        :entity-name="t('authority.apiScope.entityName')"
        :submitting="submitting"
        :loading="detailLoading"
        :failed="detailFailed"
        :dirty="formDirty"
        :can-edit="canConfigure"
        :confirm-disabled="formUnavailable"
        size="md"
        destroy-on-close
        @edit="switchToEdit"
        @retry="retryLoadDetail"
        @confirm="handleSubmit"
        @cancel="handleDialogCancel"
      >
        <detail-section
          v-if="mode === 'view'"
          :title="t('authority.apiScope.basicInfo')"
          variant="bordered"
          :columns="2"
          :divided="false"
        >
          <field-value :label="t('authority.apiScope.scopeName')" :value="form.scopeName" />
          <field-value
            :label="t('authority.apiScope.resourceCode')"
            :value="form.resourceCode"
            mono
            copyable
          />
          <field-value
            :label="t('authority.apiScope.scopePath')"
            :value="form.scopePath"
            mono
            copyable
            span="full"
          />
          <field-value :label="t('authority.apiScope.scopeType')" :value="form.scopeType">
            <dict-tag code="api_scope_type" :value="form.scopeType" value-type="number" />
          </field-value>
          <field-value
            :label="t('authority.apiScope.remark')"
            :value="form.remark"
            multiline
            span="full"
          />
        </detail-section>

        <template v-else>
          <el-form ref="formRef" :model="form" :rules="formRules" label-width="auto">
            <form-section :columns="2" :divided="false">
              <el-form-item :label="t('authority.apiScope.scopeName')" prop="scopeName">
                <el-input v-model="form.scopeName" maxlength="255" show-word-limit />
              </el-form-item>
              <el-form-item :label="t('authority.apiScope.resourceCode')" prop="resourceCode">
                <el-input
                  v-model="form.resourceCode"
                  class="saber-mono"
                  maxlength="255"
                  show-word-limit
                />
              </el-form-item>
              <el-form-item
                class="scope-form-span-full"
                :label="t('authority.apiScope.scopePath')"
                prop="scopePath"
              >
                <el-input
                  v-model="form.scopePath"
                  class="saber-mono"
                  maxlength="255"
                  show-word-limit
                />
              </el-form-item>
              <el-form-item :label="t('authority.apiScope.scopeType')" prop="scopeType">
                <dict-select
                  ref="dictSelectRef"
                  :model-value="form.scopeType"
                  code="api_scope_type"
                  value-type="number"
                  :placeholder="t('authority.apiScope.scopeTypePlaceholder')"
                  @update:model-value="handleScopeTypeChange"
                  @load-error="dictionaryFailed = true"
                  @load-success="dictionaryFailed = false"
                />
                <inline-hint
                  v-if="dictionaryFailed"
                  tone="danger"
                  :text="t('authority.apiScope.dictLoadFailed')"
                  :action-text="t('common.reload')"
                  @action="retryDictionary"
                />
              </el-form-item>
              <el-form-item
                class="scope-form-span-full"
                :label="t('authority.apiScope.remark')"
                prop="remark"
              >
                <el-input
                  v-model="form.remark"
                  type="textarea"
                  :rows="4"
                  maxlength="255"
                  show-word-limit
                />
              </el-form-item>
            </form-section>
          </el-form>
        </template>
      </form-dialog>
    </div>
  </page-container>
</template>

<script setup lang="ts">
import { computed, nextTick, ref, watch } from 'vue';
import { useI18n } from 'vue-i18n';
import { Delete, Plus, Refresh } from '@element-plus/icons-vue';
import { ElForm, type FormRules, type TableInstance } from 'element-plus';
import { storeToRefs } from 'pinia';
import ScopeMenuBrowser from '@/views/authority/components/scope-menu-browser.vue';
import SearchPanel from '@/components/search-panel/main.vue';
import ListPanel from '@/components/list-panel/main.vue';
import ListPagination from '@/components/list-pagination/main.vue';
import RowActions from '@/components/row-actions/main.vue';
import FormDialog from '@/components/form-dialog/main.vue';
import FormSection from '@/components/form-section/main.vue';
import DetailDrawer from '@/components/detail-drawer/main.vue';
import DetailSection from '@/components/detail-section/main.vue';
import FieldValue from '@/components/field-value/main.vue';
import CopyChip from '@/components/copy-chip/main.vue';
import { useUserStore } from '@/store/user';
import DictSelect from '@/components/dict-select/main.vue';
import DictTag from '@/components/dict-tag/main.vue';
import InlineHint from '@/components/inline-hint/main.vue';
import { confirmAction, showSuccessMessage, showWarningMessage } from '@/utils/feedback';
import { useFormDirty } from '@/composables/useFormDirty';
import { usePagedList } from '@/composables/usePagedList';
import { useRemoteDetail } from '@/composables/useRemoteDetail';
import { useTableSelection } from '@/composables/useTableSelection';
import {
  addApiScope,
  getApiScopeDetail,
  getApiScopeList,
  removeApiScope,
  updateApiScope,
} from '@/api/system/scope';
import { hasActionPermission } from '@/utils/permission';
import type { CrudMode } from '@/types/crud';
import type { DictionaryValue } from '@/types/option';

interface ScopeMenuEntity {
  id: string;
  name?: string;
}

interface ApiScopeEntity {
  id: string;
  menuId?: string;
  resourceCode?: string;
  scopeName?: string;
  scopePath?: string;
  scopeType?: number;
  scopeTypeName?: string;
  remark?: string;
}

interface ScopeQuery {
  scopeName?: string;
  resourceCode?: string;
}

type ApiScopeForm = Partial<ApiScopeEntity>;
type ApiScopeListResponse = Awaited<ReturnType<typeof getApiScopeList<ApiScopeEntity>>>;

const createInitialQuery = (): ScopeQuery => ({ scopeName: '', resourceCode: '' });
const createInitialForm = (menu?: ScopeMenuEntity): ApiScopeForm => ({
  menuId: menu?.id,
  resourceCode: '',
  scopeName: '',
  scopePath: '',
  scopeType: undefined,
  remark: '',
});

const { t } = useI18n();
const { permission, isAdmin } = storeToRefs(useUserStore());
const canConfigure = computed(() =>
  hasActionPermission(permission.value, 'api_scope_setting', isAdmin.value)
);
const activeMenu = ref<ScopeMenuEntity>();
const drawerVisible = ref(false);
const searchForm = ref<ScopeQuery>(createInitialQuery());
const mode = ref<CrudMode>('add');
const form = ref<ApiScopeForm>(createInitialForm());
const editingScopeId = ref('');
const dialogVisible = ref(false);
const submitting = ref(false);
const deleting = ref(false);
const dictionaryFailed = ref(false);
const dictSelectRef = ref<InstanceType<typeof DictSelect>>();
const formRef = ref<InstanceType<typeof ElForm>>();
const tableRef = ref<TableInstance>();
let menuContextVersion = 0;

const { dirty: formDirty, markClean } = useFormDirty(form, {
  enabled: () => dialogVisible.value && mode.value !== 'view',
});

const formRules = computed<FormRules>(() => ({
  scopeName: [
    { required: true, message: t('authority.apiScope.scopeNamePlaceholder'), trigger: 'blur' },
  ],
  resourceCode: [
    { required: true, message: t('authority.apiScope.resourceCodePlaceholder'), trigger: 'blur' },
  ],
  scopePath: [
    { required: true, message: t('authority.apiScope.scopePathPlaceholder'), trigger: 'blur' },
  ],
  scopeType: [
    { required: true, message: t('authority.apiScope.scopeTypePlaceholder'), trigger: 'change' },
  ],
}));

const listState = usePagedList<ApiScopeEntity, ScopeQuery, ApiScopeListResponse>({
  fetcher: async (current, size, query) => {
    const contextVersion = menuContextVersion;
    const menuId = activeMenu.value?.id;
    if (!menuId) throw new Error(t('authority.apiScope.contextLost'));
    const response = await getApiScopeList<ApiScopeEntity>(current, size, {
      menuId,
      scopeName: query.scopeName?.trim() || undefined,
      resourceCode: query.resourceCode?.trim() || undefined,
    });
    if (contextVersion !== menuContextVersion || menuId !== activeMenu.value?.id) {
      throw new Error(t('authority.apiScope.contextChanged'));
    }
    return response;
  },
  resolveResponse: response => response.data.data,
  createInitialQuery,
});
const {
  data,
  query,
  page,
  loading,
  failed: listFailed,
  load,
  search,
  reset,
  refresh,
  handlePageChange,
} = listState;
const selection = useTableSelection<ApiScopeEntity>(undefined, tableRef);
const { selectedRows, ids, handleSelectionChange, clearSelection } = selection;
const detail = useRemoteDetail<ApiScopeEntity, string>(async id => {
  const response = await getApiScopeDetail<ApiScopeEntity>(id);
  return response.data.data;
});
const { loading: detailLoading, failed: detailFailed } = detail;
const drawerLocked = computed(() => submitting.value || deleting.value);
const formUnavailable = computed(
  () => detailLoading.value || detailFailed.value || dictionaryFailed.value || !activeMenu.value?.id
);

const clearTableSelection = () => {
  clearSelection();
};
watch(data, clearTableSelection, { flush: 'post' });

const resetListState = () => {
  data.value = [];
  query.value = createInitialQuery();
  page.value.currentPage = 1;
  page.value.total = 0;
  listFailed.value = false;
  searchForm.value = createInitialQuery();
  clearTableSelection();
};

const resetDialogState = () => {
  detail.clear();
  editingScopeId.value = '';
  dictionaryFailed.value = false;
  form.value = createInitialForm();
  markClean();
  formRef.value?.clearValidate();
};

const invalidateDrawerContext = () => {
  menuContextVersion += 1;
  resetDialogState();
  dialogVisible.value = false;
  resetListState();
  activeMenu.value = undefined;
};

const openDrawer = (menu: ScopeMenuEntity) => {
  if (!canConfigure.value || drawerLocked.value || !menu.id) return;
  menuContextVersion += 1;
  activeMenu.value = { id: menu.id, name: menu.name };
  resetDialogState();
  resetListState();
  drawerVisible.value = true;
  void load();
};

const handleSearch = () => void search({ ...searchForm.value });
const handleReset = () => {
  searchForm.value = createInitialQuery();
  void reset();
};
const refreshList = () => void refresh();

const openAdd = () => {
  if (!canConfigure.value || !activeMenu.value || drawerLocked.value) return;
  resetDialogState();
  mode.value = 'add';
  form.value = createInitialForm(activeMenu.value);
  markClean();
  dialogVisible.value = true;
  void nextTick(() => formRef.value?.clearValidate());
};

const loadDetailById = async (id: string) => {
  if (!activeMenu.value) return;
  const contextVersion = menuContextVersion;
  const menuId = activeMenu.value.id;
  const entity = await detail.load(id);
  if (!entity || contextVersion !== menuContextVersion || menuId !== activeMenu.value?.id) return;
  if (entity.menuId && String(entity.menuId) !== menuId) {
    detail.data.value = null;
    detail.failed.value = true;
    return;
  }
  form.value = {
    ...entity,
    scopeType: entity.scopeType === undefined ? undefined : Number(entity.scopeType),
  };
  markClean();
  await nextTick();
  formRef.value?.clearValidate();
};

const openDetail = async (row: ApiScopeEntity, dialogMode: 'edit' | 'view') => {
  if (!canConfigure.value || !activeMenu.value || drawerLocked.value) return;
  resetDialogState();
  editingScopeId.value = row.id;
  mode.value = dialogMode;
  dialogVisible.value = true;
  await loadDetailById(row.id);
};

const retryLoadDetail = () => {
  if (editingScopeId.value) void loadDetailById(editingScopeId.value);
};

const switchToEdit = () => {
  if (!canConfigure.value || detailFailed.value) return;
  mode.value = 'edit';
  markClean();
  void nextTick(() => formRef.value?.clearValidate());
};

const handleDialogCancel = () => resetDialogState();

const retryDictionary = () => {
  void dictSelectRef.value?.retry();
};

const handleScopeTypeChange = (value: DictionaryValue | DictionaryValue[] | null | undefined) => {
  if (Array.isArray(value) || value === null || value === undefined || value === '') {
    form.value.scopeType = undefined;
    return;
  }
  form.value.scopeType = Number(value);
  dictionaryFailed.value = false;
};

const handleSubmit = async () => {
  if (
    !formRef.value ||
    mode.value === 'view' ||
    submitting.value ||
    formUnavailable.value ||
    !canConfigure.value ||
    !activeMenu.value
  ) {
    return;
  }
  const valid = await formRef.value.validate().catch(() => false);
  if (!valid) return;

  const contextVersion = menuContextVersion;
  const menuId = activeMenu.value.id;
  const payload: ApiScopeForm = { ...form.value, menuId };
  delete payload.scopeTypeName;

  submitting.value = true;
  try {
    const submitScope = mode.value === 'add' ? addApiScope : updateApiScope;
    await submitScope(payload);
    if (contextVersion !== menuContextVersion || menuId !== activeMenu.value?.id) return;
    markClean();
    dialogVisible.value = false;
    resetDialogState();
    clearTableSelection();
    await refresh();
    showSuccessMessage(t('authority.apiScope.operationSuccess'));
  } catch {
    // Axios 已处理接口错误，保留表单和菜单上下文供重试。
  } finally {
    submitting.value = false;
  }
};

const confirmDelete = async (deleteIds: string) => {
  if (!canConfigure.value || !activeMenu.value || deleting.value) return;
  const contextVersion = menuContextVersion;
  const menuId = activeMenu.value.id;
  const confirmed = await confirmAction({
    title: t('authority.apiScope.confirmDeleteTitle'),
    message: t('authority.apiScope.confirmDelete'),
    type: 'warning',
    confirmText: t('common.delete'),
    cancelText: t('common.cancel'),
    danger: true,
  });
  if (
    !confirmed ||
    !canConfigure.value ||
    contextVersion !== menuContextVersion ||
    menuId !== activeMenu.value?.id
  ) {
    return;
  }
  deleting.value = true;
  try {
    await removeApiScope(deleteIds);
    if (contextVersion !== menuContextVersion || menuId !== activeMenu.value?.id) return;
    clearTableSelection();
    await refresh();
    showSuccessMessage(t('authority.apiScope.operationSuccess'));
  } catch {
    // 接口失败时保留列表、查询和选择状态。
  } finally {
    deleting.value = false;
  }
};

const handleRowDelete = (row: ApiScopeEntity) => void confirmDelete(row.id);
const handleBatchDelete = () => {
  if (selectedRows.value.length === 0) {
    showWarningMessage(t('authority.apiScope.selectAtLeastOne'));
    return;
  }
  void confirmDelete(ids.value);
};
</script>

<style scoped lang="scss">
.scope-page,
.scope-drawer__body {
  min-width: 0;
}

.scope-form-span-full {
  grid-column: 1 / -1;
}

:deep(.el-select) {
  width: 100%;
}
</style>
