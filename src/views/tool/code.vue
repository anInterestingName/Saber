<template>
  <page-container
    layout="workspace"
    :title="t('tool.code.title')"
    :description="t('tool.code.description')"
    :show-breadcrumb="false"
  >
    <template #actions>
      <el-button
        v-if="canAdd"
        type="primary"
        :icon="Plus"
        :disabled="generating || deleting"
        @click="openAdd"
      >
        {{ t('common.add') }}
      </el-button>
      <el-button
        v-if="isAdmin"
        type="primary"
        plain
        :icon="Cpu"
        :loading="generating"
        :disabled="deleting || selectedRows.length === 0"
        @click="handleBuild"
      >
        {{
          selectedRows.length > 0
            ? t('tool.code.generateSelected', { count: selectedRows.length })
            : t('tool.code.generate')
        }}
      </el-button>
    </template>

    <div class="code-management-page">
      <search-panel
        :model="searchForm"
        :loading="loading"
        label-width="auto"
        @search="handleSearch"
        @reset="handleReset"
      >
        <el-col :xs="24" :sm="12" :md="6">
          <el-form-item :label="t('tool.code.datasource')" prop="datasourceId">
            <el-select
              v-model="searchForm.datasourceId"
              clearable
              filterable
              :loading="datasourceLoading"
              :placeholder="t('tool.code.datasourcePlaceholder')"
            >
              <el-option
                v-for="source in datasourceOptions"
                :key="source.id"
                :label="source.name"
                :value="source.id"
              />
            </el-select>
          </el-form-item>
        </el-col>
        <el-col :xs="24" :sm="12" :md="6">
          <el-form-item :label="t('tool.code.codeName')" prop="codeName">
            <el-input
              v-model="searchForm.codeName"
              clearable
              :placeholder="t('tool.code.codeNamePlaceholder')"
            />
          </el-form-item>
        </el-col>
        <el-col :xs="24" :sm="12" :md="6">
          <el-form-item :label="t('tool.code.serviceName')" prop="serviceName">
            <el-input
              v-model="searchForm.serviceName"
              clearable
              :placeholder="t('tool.code.serviceNamePlaceholder')"
            />
          </el-form-item>
        </el-col>
      </search-panel>

      <list-panel
        :selected-count="selectedRows.length"
        :loading="loading"
        :failed="listFailed"
        @clear-selection="clearTableSelection"
        @retry="refresh"
      >
        <template #actions>
          <el-button
            v-if="canDelete"
            type="danger"
            plain
            :icon="Delete"
            :loading="deleting"
            :disabled="loading || generating || selectedRows.length === 0"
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
              :disabled="generating || deleting"
              :aria-label="t('common.refresh')"
              @click="refresh"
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
          <el-table-column type="index" label="#" fixed="left" width="60" align="center" />
          <el-table-column
            prop="datasourceId"
            :label="t('tool.code.datasource')"
            min-width="160"
            show-overflow-tooltip
          >
            <template #default="{ row }">{{ getDatasourceName(row.datasourceId) }}</template>
          </el-table-column>
          <el-table-column
            prop="codeName"
            :label="t('tool.code.codeName')"
            min-width="150"
            show-overflow-tooltip
          >
            <template #default="{ row }">
              <button
                v-if="canView"
                type="button"
                class="saber-table-link"
                @click="openDetail(row as CodeEntity, 'view')"
              >
                {{ row.codeName }}
              </button>
              <span v-else>{{ row.codeName }}</span>
            </template>
          </el-table-column>
          <el-table-column
            prop="serviceName"
            :label="t('tool.code.serviceName')"
            min-width="160"
            show-overflow-tooltip
          />
          <el-table-column
            prop="tableName"
            :label="t('tool.code.tableName')"
            min-width="180"
            show-overflow-tooltip
          >
            <template #default="{ row }">
              <span class="saber-mono">{{ row.tableName || '—' }}</span>
            </template>
          </el-table-column>
          <el-table-column
            prop="packageName"
            :label="t('tool.code.packageName')"
            min-width="220"
            show-overflow-tooltip
          >
            <template #default="{ row }">
              <span class="saber-mono">{{ row.packageName || '—' }}</span>
            </template>
          </el-table-column>
          <el-table-column prop="baseMode" :label="t('tool.code.baseMode')" min-width="110">
            <template #default="{ row }">
              <dict-tag code="yes_no" :value="row.baseMode" value-type="number" />
            </template>
          </el-table-column>
          <el-table-column prop="wrapMode" :label="t('tool.code.wrapMode')" min-width="100">
            <template #default="{ row }">
              <dict-tag code="yes_no" :value="row.wrapMode" value-type="number" />
            </template>
          </el-table-column>
          <el-table-column :label="t('common.actions')" fixed="right" width="88" align="center">
            <template #default="{ row }">
              <row-actions
                :show-view="canView"
                :show-edit="canEdit"
                :show-delete="canDelete"
                :actions="
                  canEdit
                    ? [
                        {
                          key: 'copy',
                          label: t('common.copy'),
                          icon: CopyDocument,
                          disabled: generating || deleting || (copyingId !== '' && copyingId !== row.id),
                        },
                      ]
                    : []
                "
                :disabled="generating || deleting || copyingId !== ''"
                @view="openDetail(row as CodeEntity, 'view')"
                @edit="openDetail(row as CodeEntity, 'edit')"
                @delete="handleRowDelete(row as CodeEntity)"
                @action="handleCopy(row as CodeEntity)"
              />
            </template>
          </el-table-column>
        </el-table>

        <template #footer>
          <list-pagination
            v-model:current-page="page.currentPage"
            v-model:page-size="page.pageSize"
            :total="page.total"
            :disabled="loading || generating || deleting"
            @change="handlePageChange"
          />
        </template>
      </list-panel>

      <form-dialog
        v-model="dialogVisible"
        :mode="mode"
        :entity-name="t('tool.code.entityName')"
        :submitting="submitting"
        :loading="detailLoading || datasourceLoading"
        :failed="detailFailed"
        :dirty="formDirty"
        :can-edit="canEdit"
        size="lg"
        destroy-on-close
        @confirm="handleSubmit"
        @edit="switchToEdit"
        @retry="retryDetail"
        @cancel="handleDialogCancel"
      >
        <template v-if="mode === 'view'">
          <detail-section
            :title="t('tool.code.basicSection')"
            variant="bordered"
            :columns="2"
            :divided="false"
          >
            <field-value
              :label="t('tool.code.datasource')"
              :value="getDatasourceName(form.datasourceId)"
            />
            <field-value :label="t('tool.code.codeName')" :value="form.codeName" />
            <field-value :label="t('tool.code.serviceName')" :value="form.serviceName" />
            <field-value :label="t('tool.code.tableName')" :value="form.tableName" mono copyable />
            <field-value :label="t('tool.code.tablePrefix')" :value="form.tablePrefix" mono />
            <field-value :label="t('tool.code.pkName')" :value="form.pkName" mono />
            <field-value
              :label="t('tool.code.packageName')"
              :value="form.packageName"
              span="full"
              mono
              copyable
            />
          </detail-section>
          <detail-section
            :title="t('tool.code.pathSection')"
            variant="bordered"
            :columns="2"
          >
            <field-value :label="t('tool.code.baseMode')">
              <dict-tag code="yes_no" :value="form.baseMode" value-type="number" />
            </field-value>
            <field-value :label="t('tool.code.wrapMode')">
              <dict-tag code="yes_no" :value="form.wrapMode" value-type="number" />
            </field-value>
            <field-value
              :label="t('tool.code.apiPath')"
              :value="form.apiPath"
              span="full"
              mono
              multiline
              copyable
            />
            <field-value
              :label="t('tool.code.webPath')"
              :value="form.webPath"
              span="full"
              mono
              multiline
              copyable
            />
          </detail-section>
        </template>
        <el-form
          v-else
          ref="formRef"
          :model="form"
          :rules="formRules"
          :disabled="detailLoading || datasourceLoading || datasourceFailed"
          label-width="auto"
        >
          <form-section :title="t('tool.code.basicSection')" :columns="2" :divided="false">
            <el-form-item :label="t('tool.code.datasource')" prop="datasourceId">
              <el-select v-model="form.datasourceId" filterable :loading="datasourceLoading">
                <el-option
                  v-for="source in datasourceOptions"
                  :key="source.id"
                  :label="source.name"
                  :value="source.id"
                />
              </el-select>
              <inline-hint
                v-if="datasourceFailed"
                tone="danger"
                :text="t('tool.code.datasourceLoadFailed')"
                :action-text="t('tool.code.retry')"
                @action="loadDatasourceOptions"
              />
            </el-form-item>
            <el-form-item :label="t('tool.code.codeName')" prop="codeName">
              <el-input v-model="form.codeName" maxlength="100" />
            </el-form-item>
            <el-form-item :label="t('tool.code.serviceName')" prop="serviceName">
              <el-input v-model="form.serviceName" maxlength="100" />
            </el-form-item>
            <el-form-item :label="t('tool.code.tableName')" prop="tableName">
              <el-input v-model="form.tableName" maxlength="100" />
            </el-form-item>
            <el-form-item :label="t('tool.code.tablePrefix')" prop="tablePrefix">
              <el-input v-model="form.tablePrefix" maxlength="100" />
            </el-form-item>
            <el-form-item :label="t('tool.code.pkName')" prop="pkName">
              <el-input v-model="form.pkName" maxlength="100" />
            </el-form-item>
            <el-form-item
              :label="t('tool.code.packageName')"
              prop="packageName"
              class="form-section-span-full"
            >
              <el-input v-model="form.packageName" maxlength="200" />
            </el-form-item>
          </form-section>
          <form-section :title="t('tool.code.pathSection')" :columns="2">
            <el-form-item :label="t('tool.code.baseMode')" prop="baseMode">
              <dict-select v-model="form.baseMode" code="yes_no" value-type="number" />
            </el-form-item>
            <el-form-item :label="t('tool.code.wrapMode')" prop="wrapMode">
              <dict-select v-model="form.wrapMode" code="yes_no" value-type="number" />
            </el-form-item>
            <el-form-item
              :label="t('tool.code.apiPath')"
              prop="apiPath"
              class="form-section-span-full"
            >
              <el-input v-model="form.apiPath" type="textarea" :rows="2" />
            </el-form-item>
            <el-form-item
              :label="t('tool.code.webPath')"
              prop="webPath"
              class="form-section-span-full"
            >
              <el-input v-model="form.webPath" type="textarea" :rows="2" />
            </el-form-item>
          </form-section>
        </el-form>
      </form-dialog>
    </div>
  </page-container>
</template>

<script setup lang="ts">
import { computed, nextTick, onMounted, ref, watch } from 'vue';
import { useI18n } from 'vue-i18n';
import { CopyDocument, Cpu, Delete, Plus, Refresh } from '@element-plus/icons-vue';
import { ElForm, type FormRules, type TableInstance } from 'element-plus';
import { storeToRefs } from 'pinia';
import SearchPanel from '@/components/search-panel/main.vue';
import ListPanel from '@/components/list-panel/main.vue';
import ListPagination from '@/components/list-pagination/main.vue';
import RowActions from '@/components/row-actions/main.vue';
import FormDialog from '@/components/form-dialog/main.vue';
import FormSection from '@/components/form-section/main.vue';
import DetailSection from '@/components/detail-section/main.vue';
import FieldValue from '@/components/field-value/main.vue';
import InlineHint from '@/components/inline-hint/main.vue';
import { confirmAction, showSuccessMessage, showWarningMessage } from '@/utils/feedback';
import { useUserStore } from '@/store/user';
import DictSelect from '@/components/dict-select/main.vue';
import DictTag from '@/components/dict-tag/main.vue';
import { useCrudPermission } from '@/composables/useCrudPermission';
import { useFormDirty } from '@/composables/useFormDirty';
import { usePagedList } from '@/composables/usePagedList';
import { useRemoteDetail } from '@/composables/useRemoteDetail';
import { useRemoteOptions } from '@/composables/useRemoteOptions';
import { useTableSelection } from '@/composables/useTableSelection';
import { add, build, copy, getCode, getList, remove, update } from '@/api/tool/code';
import { getDatasourceSelect, type DatasourceOption } from '@/api/tool/datasource';
import type { CrudMode } from '@/types/crud';

interface CodeEntity {
  id: string;
  datasourceId?: string;
  codeName?: string;
  serviceName?: string;
  tableName?: string;
  tablePrefix?: string;
  pkName?: string;
  packageName?: string;
  baseMode?: number;
  wrapMode?: number;
  apiPath?: string;
  webPath?: string;
}

interface CodeQuery {
  datasourceId?: string;
  codeName?: string;
  serviceName?: string;
}

type CodeForm = Partial<CodeEntity>;
type CodeListResponse = Awaited<ReturnType<typeof getList<CodeEntity>>>;

const createInitialQuery = (): CodeQuery => ({});
const createInitialForm = (): CodeForm => ({
  datasourceId: undefined,
  codeName: '',
  serviceName: '',
  tableName: '',
  tablePrefix: '',
  pkName: '',
  packageName: '',
  baseMode: undefined,
  wrapMode: undefined,
  apiPath: '',
  webPath: '',
});

const { t } = useI18n();
const { isAdmin } = storeToRefs(useUserStore());
const searchForm = ref<CodeQuery>(createInitialQuery());
const form = ref<CodeForm>(createInitialForm());
const mode = ref<CrudMode>('add');
const dialogVisible = ref(false);
const submitting = ref(false);
const generating = ref(false);
const deleting = ref(false);
const copyingId = ref('');
const detailId = ref<string>();
const formRef = ref<InstanceType<typeof ElForm>>();
const tableRef = ref<TableInstance>();
const { dirty: formDirty, markClean } = useFormDirty(form, {
  enabled: () => dialogVisible.value && mode.value !== 'view',
});

const formRules = computed<FormRules>(() => ({
  datasourceId: [
    { required: true, message: t('tool.code.datasourcePlaceholder'), trigger: 'change' },
  ],
  codeName: [{ required: true, message: t('tool.code.codeNamePlaceholder'), trigger: 'blur' }],
  serviceName: [
    { required: true, message: t('tool.code.serviceNamePlaceholder'), trigger: 'blur' },
  ],
  tableName: [{ required: true, message: t('tool.code.tableNamePlaceholder'), trigger: 'blur' }],
  tablePrefix: [
    { required: true, message: t('tool.code.tablePrefixPlaceholder'), trigger: 'blur' },
  ],
  pkName: [{ required: true, message: t('tool.code.pkNamePlaceholder'), trigger: 'blur' }],
  packageName: [
    { required: true, message: t('tool.code.packageNamePlaceholder'), trigger: 'blur' },
  ],
  baseMode: [{ required: true, message: t('tool.code.baseModePlaceholder'), trigger: 'change' }],
  wrapMode: [{ required: true, message: t('tool.code.wrapModePlaceholder'), trigger: 'change' }],
  apiPath: [{ required: true, message: t('tool.code.apiPathPlaceholder'), trigger: 'blur' }],
  webPath: [{ required: true, message: t('tool.code.webPathPlaceholder'), trigger: 'blur' }],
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
  handlePageChange,
} = usePagedList<CodeEntity, CodeQuery, CodeListResponse>({
  fetcher: (current, size, query) => getList<CodeEntity>(current, size, query),
  resolveResponse: response => ({
    records: response.data.data.records,
    total: response.data.data.total,
  }),
  createInitialQuery,
});
const selection = useTableSelection<CodeEntity>(undefined, tableRef);
const { selectedRows, ids, handleSelectionChange, clearSelection } = selection;
const { add: canAdd, view: canView, edit: canEdit, delete: canDelete } = useCrudPermission('code');
const detail = useRemoteDetail<CodeEntity, string>(async id => {
  const response = await getCode<CodeEntity>(id);
  return response.data.data;
});
const datasourceState = useRemoteOptions<DatasourceOption>(async () => {
  const response = await getDatasourceSelect({ silentError: true });
  return response.data.data;
});
const {
  options: datasourceOptions,
  loading: datasourceLoading,
  failed: datasourceFailed,
  load: loadDatasourceOptions,
} = datasourceState;
const { data: detailData, loading: detailLoading, failed: detailFailed } = detail;

const clearTableSelection = () => {
  clearSelection(tableRef.value);
};
watch(data, clearTableSelection, { flush: 'post' });

const getDatasourceName = (id?: string) =>
  datasourceOptions.value.find(item => item.id === id)?.name ?? (id || '—');
const handleSearch = () => void search({ ...searchForm.value });
const handleReset = () => {
  searchForm.value = createInitialQuery();
  void reset();
};

const resetDialogState = () => {
  detail.clear();
  detailId.value = undefined;
  form.value = createInitialForm();
  formRef.value?.clearValidate();
  markClean();
};
const openAdd = () => {
  resetDialogState();
  mode.value = 'add';
  form.value = createInitialForm();
  dialogVisible.value = true;
  if (datasourceOptions.value.length === 0) void loadDatasourceOptions();
  nextTick(() => {
    formRef.value?.clearValidate();
    markClean();
  });
};
const requestDetail = async () => {
  if (!detailId.value) return;
  form.value = createInitialForm();
  const entity = await detail.load(detailId.value);
  if (entity) form.value = { ...entity };
  await nextTick();
  formRef.value?.clearValidate();
  markClean();
};
const openDetail = (row: CodeEntity, dialogMode: 'edit' | 'view') => {
  resetDialogState();
  detailId.value = row.id;
  mode.value = dialogMode;
  form.value = createInitialForm();
  dialogVisible.value = true;
  if (datasourceOptions.value.length === 0) void loadDatasourceOptions();
  void requestDetail();
};
const switchToEdit = async () => {
  mode.value = 'edit';
  await nextTick();
  formRef.value?.clearValidate();
  markClean();
};
const retryDetail = () => void requestDetail();
const handleDialogCancel = () => resetDialogState();
const handleSubmit = async () => {
  if (
    !formRef.value ||
    submitting.value ||
    detailLoading.value ||
    detailFailed.value ||
    datasourceLoading.value ||
    datasourceFailed.value ||
    (mode.value !== 'add' && !detailData.value)
  ) {
    return;
  }
  const valid = await formRef.value.validate().catch(() => false);
  if (!valid) return;

  submitting.value = true;
  try {
    const submit = mode.value === 'add' ? add : update;
    await submit({ ...form.value });
    markClean();
    dialogVisible.value = false;
    resetDialogState();
    clearTableSelection();
    await refresh();
    showSuccessMessage(t('tool.code.operationSuccess'));
  } catch {
    // Axios 已处理接口错误，保留路径和生成参数供重试。
  } finally {
    submitting.value = false;
  }
};

const confirmDelete = async (deleteIds: string) => {
  if (generating.value || deleting.value) return;
  const confirmed = await confirmAction({
    title: t('tool.code.confirmDeleteTitle'),
    message: t('tool.code.confirmDelete'),
    type: 'warning',
    confirmText: t('common.delete'),
    cancelText: t('common.cancel'),
    danger: true,
  });
  if (!confirmed) return;
  deleting.value = true;
  try {
    await remove(deleteIds);
    clearTableSelection();
    await refresh();
    showSuccessMessage(t('tool.code.operationSuccess'));
  } catch {
    // 接口失败时保留当前列表和选择。
  } finally {
    deleting.value = false;
  }
};
const handleRowDelete = (row: CodeEntity) => void confirmDelete(row.id);
const handleBatchDelete = () => {
  if (selectedRows.value.length === 0) {
    showWarningMessage(t('tool.code.selectAtLeastOne'));
    return;
  }
  void confirmDelete(ids.value);
};

const handleCopy = async (row: CodeEntity) => {
  if (copyingId.value || generating.value || deleting.value) return;
  copyingId.value = row.id;
  try {
    await copy(row.id);
    await refresh();
    showSuccessMessage(t('tool.code.copySuccess'));
  } catch {
    // Axios 已处理接口错误。
  } finally {
    copyingId.value = '';
  }
};
const handleBuild = async () => {
  if (selectedRows.value.length === 0) {
    showWarningMessage(t('tool.code.selectAtLeastOne'));
    return;
  }
  const confirmed = await confirmAction({
    title: t('tool.code.buildConfirmTitle'),
    message: t('tool.code.buildConfirmMessage', { count: selectedRows.value.length }),
    type: 'warning',
    confirmText: t('tool.code.buildConfirmButton'),
    cancelText: t('common.cancel'),
  });
  if (!confirmed) return;
  generating.value = true;
  try {
    await build(ids.value);
    clearTableSelection();
    await refresh();
    showSuccessMessage(t('tool.code.buildSuccess'));
  } catch {
    if (generating.value) showWarningMessage(t('tool.code.buildFailed'));
  } finally {
    generating.value = false;
  }
};

onMounted(() => {
  void load();
  void loadDatasourceOptions();
});
</script>

<style scoped lang="scss">
.code-management-page {
  min-width: 0;
}

:deep(.el-select) {
  width: 100%;
}
</style>
