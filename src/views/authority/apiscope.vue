<template>
  <page-container layout="workspace">
    <div class="scope-page">
      <scope-menu-browser
        :title="t('authority.apiScope.title')"
        :can-configure="canConfigure"
        @configure="openDrawer"
      />

      <detail-drawer
        v-model="drawerVisible"
        class="scope-drawer"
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

          <list-panel :title="t('authority.apiScope.listTitle')" compact>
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
                :disabled="loading"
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
              />
              <el-table-column
                prop="resourceCode"
                :label="t('authority.apiScope.resourceCode')"
                min-width="150"
                show-overflow-tooltip
              />
              <el-table-column
                prop="scopePath"
                :label="t('authority.apiScope.scopePath')"
                min-width="220"
                show-overflow-tooltip
              />
              <el-table-column :label="t('authority.apiScope.scopeType')" min-width="130">
                <template #default="{ row }">
                  <dict-tag code="api_scope_type" :value="row.scopeType" value-type="number" />
                </template>
              </el-table-column>
              <el-table-column
                :label="t('common.actions')"
                fixed="right"
                width="170"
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
                @change="handlePaginationChange"
              />
            </template>
          </list-panel>
        </div>
      </detail-drawer>

      <form-dialog
        v-model="dialogVisible"
        :mode="mode"
        :entity-name="t('authority.apiScope.entityName')"
        :submitting="submitting"
        :loading="detailLoading"
        :confirm-disabled="formUnavailable"
        size="md"
        destroy-on-close
        @confirm="handleSubmit"
        @cancel="handleDialogCancel"
      >
        <el-alert
          v-if="detailFailed || dictionaryFailed"
          class="scope-form__alert"
          type="error"
          :closable="false"
          show-icon
        >
          <template #title>
            {{
              detailFailed
                ? t('authority.apiScope.detailLoadFailed')
                : t('authority.apiScope.dictLoadFailed')
            }}
          </template>
        </el-alert>
        <el-form
          ref="formRef"
          :model="form"
          :rules="formRules"
          :disabled="mode === 'view' || detailLoading || detailFailed"
          label-width="auto"
        >
          <el-row :gutter="24">
            <el-col :xs="24" :sm="12">
              <el-form-item :label="t('authority.apiScope.scopeName')" prop="scopeName">
                <el-input v-model="form.scopeName" maxlength="255" show-word-limit />
              </el-form-item>
            </el-col>
            <el-col :xs="24" :sm="12">
              <el-form-item :label="t('authority.apiScope.resourceCode')" prop="resourceCode">
                <el-input v-model="form.resourceCode" maxlength="255" show-word-limit />
              </el-form-item>
            </el-col>
            <el-col :span="24">
              <el-form-item :label="t('authority.apiScope.scopePath')" prop="scopePath">
                <el-input v-model="form.scopePath" maxlength="255" show-word-limit />
              </el-form-item>
            </el-col>
            <el-col :xs="24" :sm="12">
              <el-form-item :label="t('authority.apiScope.scopeType')" prop="scopeType">
                <dict-select
                  :model-value="form.scopeType"
                  code="api_scope_type"
                  value-type="number"
                  :placeholder="t('authority.apiScope.scopeTypePlaceholder')"
                  @update:model-value="handleScopeTypeChange"
                  @load-error="dictionaryFailed = true"
                  @load-success="dictionaryFailed = false"
                />
              </el-form-item>
            </el-col>
            <el-col :span="24">
              <el-form-item :label="t('authority.apiScope.remark')" prop="remark">
                <el-input
                  v-model="form.remark"
                  type="textarea"
                  :rows="4"
                  maxlength="255"
                  show-word-limit
                />
              </el-form-item>
            </el-col>
          </el-row>
        </el-form>
      </form-dialog>
    </div>
  </page-container>
</template>

<script setup lang="ts">
import { computed, nextTick, ref, watch } from 'vue';
import { useI18n } from 'vue-i18n';
import { Delete, Plus, Refresh } from '@element-plus/icons-vue';
import { ElForm, ElMessage, ElMessageBox, type FormRules, type TableInstance } from 'element-plus';
import { storeToRefs } from 'pinia';
import ScopeMenuBrowser from '@/views/authority/components/scope-menu-browser.vue';
import SearchPanel from '@/components/search-panel/main.vue';
import ListPanel from '@/components/list-panel/main.vue';
import ListPagination from '@/components/list-pagination/main.vue';
import RowActions from '@/components/row-actions/main.vue';
import FormDialog from '@/components/form-dialog/main.vue';
import DetailDrawer from '@/components/detail-drawer/main.vue';
import { useUserStore } from '@/store/user';
import DictSelect from '@/components/dict-select/main.vue';
import DictTag from '@/components/dict-tag/main.vue';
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
import { validData } from '@/utils/util';
import type { CrudMode } from '@/types/crud';
import type { PaginationChange } from '@/types/list';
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
const { permission } = storeToRefs(useUserStore());
const canConfigure = computed(() => validData(permission.value.api_scope_setting, false));
const activeMenu = ref<ScopeMenuEntity>();
const drawerVisible = ref(false);
const searchForm = ref<ScopeQuery>(createInitialQuery());
const mode = ref<CrudMode>('add');
const form = ref<ApiScopeForm>(createInitialForm());
const dialogVisible = ref(false);
const submitting = ref(false);
const deleting = ref(false);
const dictionaryFailed = ref(false);
const formRef = ref<InstanceType<typeof ElForm>>();
const tableRef = ref<TableInstance>();
let menuContextVersion = 0;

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
const { data, query, page, loading, load, search, reset, refresh, changePage, changeSize } =
  listState;
const selection = useTableSelection<ApiScopeEntity>();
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
  tableRef.value?.clearSelection();
};
watch(data, clearTableSelection, { flush: 'post' });

const resetListState = () => {
  data.value = [];
  query.value = createInitialQuery();
  page.value.currentPage = 1;
  page.value.total = 0;
  searchForm.value = createInitialQuery();
  clearTableSelection();
};

const resetDialogState = () => {
  detail.clear();
  dictionaryFailed.value = false;
  form.value = createInitialForm();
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
const handlePaginationChange = ({ currentPage, pageSize }: PaginationChange) => {
  if (pageSize !== page.value.pageSize) void changeSize(pageSize);
  else void changePage(currentPage);
};

const openAdd = () => {
  if (!canConfigure.value || !activeMenu.value || drawerLocked.value) return;
  resetDialogState();
  mode.value = 'add';
  form.value = createInitialForm(activeMenu.value);
  dialogVisible.value = true;
  nextTick(() => formRef.value?.clearValidate());
};

const openDetail = async (row: ApiScopeEntity, dialogMode: 'edit' | 'view') => {
  if (!canConfigure.value || !activeMenu.value || drawerLocked.value) return;
  resetDialogState();
  mode.value = dialogMode;
  dialogVisible.value = true;
  const contextVersion = menuContextVersion;
  const menuId = activeMenu.value.id;
  const entity = await detail.load(row.id);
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
  await nextTick();
  formRef.value?.clearValidate();
};

const handleDialogCancel = () => resetDialogState();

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
    dialogVisible.value = false;
    resetDialogState();
    clearTableSelection();
    await refresh();
    ElMessage.success(t('authority.apiScope.operationSuccess'));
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
  try {
    await ElMessageBox.confirm(t('authority.apiScope.confirmDelete'), {
      confirmButtonText: t('common.confirm'),
      cancelButtonText: t('common.cancel'),
      type: 'warning',
    });
    if (
      !canConfigure.value ||
      contextVersion !== menuContextVersion ||
      menuId !== activeMenu.value?.id
    ) {
      return;
    }
    deleting.value = true;
    await removeApiScope(deleteIds);
    if (contextVersion !== menuContextVersion || menuId !== activeMenu.value?.id) return;
    clearTableSelection();
    await refresh();
    ElMessage.success(t('authority.apiScope.operationSuccess'));
  } catch {
    // 用户取消或接口失败时保留列表、查询和选择状态。
  } finally {
    deleting.value = false;
  }
};

const handleRowDelete = (row: ApiScopeEntity) => void confirmDelete(row.id);
const handleBatchDelete = () => {
  if (selectedRows.value.length === 0) {
    ElMessage.warning(t('authority.apiScope.selectAtLeastOne'));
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

.scope-form__alert {
  margin-bottom: var(--saber-space-4);
}

:deep(.el-select) {
  width: 100%;
}
</style>
