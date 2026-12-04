<template>
  <page-container
    layout="workspace"
    :title="t('resource.attach.title')"
    :description="t('resource.attach.description')"
    :show-breadcrumb="false"
  >
    <search-panel
      :model="filters"
      :loading="loading"
      @search="search(filters)"
      @reset="resetSearch"
    >
      <el-col :xs="24" :sm="12"
        ><el-form-item :label="t('resource.attach.fileName')"
          ><el-input v-model="filters.original_name" clearable /></el-form-item
      ></el-col>
      <el-col :xs="24" :sm="12"
        ><el-form-item :label="t('resource.attach.extension')"
          ><el-input
            v-model="filters.extension"
            :placeholder="t('resource.attach.extensionPlaceholder')"
            clearable /></el-form-item
      ></el-col>
    </search-panel>
    <el-alert
      v-if="failures.length"
      class="attach-alert"
      :title="t('resource.attach.partialDeleteWarning')"
      type="warning"
      :closable="false"
    >
      <p v-for="item in failures" :key="item.id">{{ item.id }}: {{ item.message }}</p>
    </el-alert>
    <list-panel :title="t('resource.attach.title')">
      <template #actions
        ><el-button
          v-if="canDelete"
          type="danger"
          :disabled="busy || !selectedIds.length"
          @click="remove(selectedIds.map(String))"
          >{{ t('resource.attach.deleteSelected') }}</el-button
        ></template
      >
      <template #tools
        ><el-button :disabled="loading || busy" @click="refresh">{{
          t('common.refresh')
        }}</el-button></template
      >
      <el-table
        ref="tableRef"
        v-loading="loading"
        :data="data"
        row-key="id"
        @selection-change="handleSelectionChange"
      >
        <el-table-column v-if="canDelete" type="selection" width="48" />
        <el-table-column
          prop="original_name"
          :label="t('resource.attach.fileName')"
          min-width="200"
          show-overflow-tooltip
        />
        <el-table-column prop="extension" :label="t('resource.attach.extension')" min-width="100" />
        <el-table-column :label="t('resource.attach.byteSize')" min-width="110"
          ><template #default="{ row }">{{
            row.attach_size.toLocaleString()
          }}</template></el-table-column
        >
        <el-table-column
          prop="create_time"
          :label="t('resource.attach.uploadTime')"
          min-width="170"
        />
        <el-table-column :label="t('resource.attach.storageOwner')" min-width="180"
          ><template #default="{ row }">{{
            row.storage_state === 'config'
              ? row.storage_config_id
              : row.storage_state === 'default'
              ? t('resource.attach.systemDefault')
              : t('resource.attach.unboundStorage')
          }}</template></el-table-column
        >
        <el-table-column :label="t('common.actions')" fixed="right" width="230" align="center"
          ><template #default="{ row }">
            <row-actions
              :actions="getRowActions(row as Attachment)"
              :disabled="busy"
              :max-inline="3"
              @action="key => handleRowAction(key, row as Attachment)"
            /> </template
        ></el-table-column>
      </el-table>
      <template #footer
        ><list-pagination
          v-model:current-page="page.currentPage"
          v-model:page-size="page.pageSize"
          :total="page.total"
          :disabled="loading"
          @change="changePage"
      /></template>
    </list-panel>
    <form-dialog
      v-model="bindingVisible"
      mode="edit"
      :entity-name="t('resource.attach.bindingEntity')"
      :submitting="busy"
      @confirm="bind"
      @cancel="bindingVisible = false"
    >
      <el-alert :title="t('resource.attach.bindingAlert')" type="warning" :closable="false" />
      <el-form ref="bindingFormRef" :model="binding" :rules="bindingRules" label-width="auto">
        <el-form-item :label="t('resource.attach.attachmentLabel')">{{ bindingName }}</el-form-item>
        <el-form-item :label="t('resource.attach.storageId')" prop="storageId"
          ><el-input
            v-model="binding.storageId"
            :placeholder="t('resource.attach.storageIdPlaceholder')"
        /></el-form-item>
      </el-form>
    </form-dialog>
  </page-container>
</template>

<script setup lang="ts">
import { computed, onMounted, ref } from 'vue';
import { useI18n } from 'vue-i18n';
import {
  ElMessage,
  ElMessageBox,
  type FormInstance,
  type FormRules,
  type TableInstance,
} from 'element-plus';
import PageContainer from '@/components/page-container/main.vue';
import FormDialog from '@/components/form-dialog/main.vue';
import SearchPanel from '@/components/search-panel/main.vue';
import ListPanel from '@/components/list-panel/main.vue';
import ListPagination from '@/components/list-pagination/main.vue';
import RowActions from '@/components/row-actions/main.vue';
import { usePagedList } from '@/composables/usePagedList';
import { useTableSelection } from '@/composables/useTableSelection';
import { useCrudPermission } from '@/composables/useCrudPermission';
import {
  getAttachList,
  removeAttaches,
  bindAttachmentStorage,
  type Attachment,
  type DeleteResult,
} from '@/api/resource/management';
import { resolveResourceLink, resourceLink } from '@/api/resource/file';
import request from '@/axios';
import { getAuthSession, isSessionCurrent } from '@/utils/session';
import type { PaginationChange } from '@/types/list';

const { t } = useI18n();
const filters = ref({ original_name: '', extension: '' });
const { data, page, loading, load, search, reset, refresh } = usePagedList({
  fetcher: getAttachList,
  resolveResponse: res => res.data.data,
  createInitialQuery: () => ({ original_name: '', extension: '' }),
});
const { selectedIds, clearSelection, handleSelectionChange } = useTableSelection<Attachment>();
const { delete: canDelete } = useCrudPermission('attach', { delete: 'attach:delete' });
const { add: canConfigure } = useCrudPermission('oss', { add: 'oss:add' });
const canBind = computed(() => canDelete.value && canConfigure.value);
const bindingVisible = ref(false);
const binding = ref({ id: '', storageId: '' });
const bindingName = ref('');
const bindingFormRef = ref<FormInstance>();
const bindingRules = computed<FormRules>(() => ({
  storageId: [
    {
      required: true,
      pattern: /^(0|[1-9][0-9]*)$/,
      message: t('resource.attach.storageIdRequired'),
      trigger: 'blur',
    },
  ],
}));
const openBinding = (row: Attachment) => {
  binding.value = { id: row.id, storageId: '' };
  bindingName.value = row.original_name;
  bindingVisible.value = true;
};
const bind = async () => {
  if (busy.value) return;
  busy.value = true;
  try {
    if (!(await bindingFormRef.value?.validate().catch(() => false))) return;
    await ElMessageBox.confirm(
      t('resource.attach.bindConfirmMessage'),
      t('resource.attach.bindConfirmTitle'),
      { type: 'warning' }
    );
    await bindAttachmentStorage(binding.value.id, binding.value.storageId);
    bindingVisible.value = false;
    ElMessage.success(t('resource.attach.bindSuccess'));
    await refresh();
  } catch {
    /* 保留人工核对输入 */
  } finally {
    busy.value = false;
  }
};
const tableRef = ref<TableInstance>();
const busy = ref(false);
const failures = ref<DeleteResult['results']>([]);
const remove = async (ids: string[]) => {
  if (busy.value || !ids.length) return;
  busy.value = true;
  try {
    await ElMessageBox.confirm(
      t('resource.attach.deleteConfirmMessage', { count: ids.length }),
      t('resource.attach.deleteConfirmTitle'),
      { type: 'warning' }
    );
    const res = await removeAttaches(ids);
    failures.value = res.data.data.results.filter(
      item => !['deleted', 'already_deleted'].includes(item.state)
    );
    if (failures.value.length)
      ElMessage.warning(
        t('resource.attach.partialDeleteResult', {
          affected: res.data.data.affected,
          failed: failures.value.length,
        })
      );
    else ElMessage.success(t('resource.attach.deleteDone'));
    // 整批失败时保留选择和页码；部分成功后刷新并留下失败明细供重试。
    if (res.data.data.affected || !failures.value.length) {
      clearSelection();
      tableRef.value?.clearSelection();
      await refresh();
    }
  } catch {
    /* 统一错误提示，保留选择 */
  } finally {
    busy.value = false;
  }
};
const download = async (row: Attachment) => {
  if (busy.value) return;
  busy.value = true;
  const generation = getAuthSession()?.generation;
  try {
    const link = await resolveResourceLink(resourceLink(row.name));
    const res = await request<Blob>({
      url: link,
      responseType: 'blob',
      withCredentials: false,
      sessionGeneration: generation,
      meta: { isToken: false, skipRefresh: true },
    });
    if (!generation || !isSessionCurrent(generation)) return;
    const url = URL.createObjectURL(res.data);
    const a = document.createElement('a');
    a.href = url;
    a.download = row.original_name;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  } catch {
    /* 失败不打开过期或无权链接 */
  } finally {
    busy.value = false;
  }
};
const resetSearch = () => {
  filters.value = { original_name: '', extension: '' };
  clearSelection();
  tableRef.value?.clearSelection();
  void reset();
};
const changePage = (next: PaginationChange) => {
  page.value.currentPage = next.currentPage;
  page.value.pageSize = next.pageSize;
  void load();
};
const getRowActions = (row: Attachment) => {
  const actions = [];
  if (canBind.value && row.storage_state === 'unbound') {
    actions.push({ key: 'bind', label: t('resource.attach.actionBind') });
  }
  actions.push({
    key: 'download',
    label: t('resource.attach.actionDownload'),
    disabled: row.storage_state === 'unbound',
  });
  if (canDelete.value) {
    actions.push({ key: 'delete', label: t('common.delete'), danger: true });
  }
  return actions;
};
const handleRowAction = (key: string, row: Attachment) => {
  if (key === 'bind') openBinding(row);
  else if (key === 'download') void download(row);
  else if (key === 'delete') void remove([row.id]);
};
onMounted(load);
</script>

<style scoped>
.attach-alert {
  margin-bottom: var(--saber-space-4);
}
</style>
