<template>
  <page-container
    layout="workspace"
    :title="t('resource.oss.title')"
    :description="t('resource.oss.description')"
    :show-breadcrumb="false"
  >
    <el-alert class="oss-alert" :title="t('resource.oss.alert')" type="info" :closable="false" />
    <search-panel
      :model="filters"
      :loading="loading"
      @search="search(filters)"
      @reset="resetSearch"
    >
      <el-col :xs="24" :sm="12"
        ><el-form-item :label="t('resource.oss.code')"
          ><el-input v-model="filters.oss_code" clearable /></el-form-item
      ></el-col>
      <el-col :xs="24" :sm="12"
        ><el-form-item :label="t('resource.oss.driver')"
          ><el-select v-model="filters.category" clearable
            ><el-option
              v-for="driver in drivers"
              :key="driver"
              :label="driver"
              :value="driver" /></el-select></el-form-item
      ></el-col>
    </search-panel>
    <list-panel :title="t('resource.oss.listTitle')">
      <template #actions
        ><el-button v-if="canSave" type="primary" @click="open()">{{
          t('common.add')
        }}</el-button></template
      >
      <template #tools
        ><el-button :disabled="loading || busy" @click="refresh">{{
          t('common.refresh')
        }}</el-button></template
      >
      <el-table v-loading="loading" :data="data" row-key="id">
        <el-table-column
          prop="id"
          :label="t('resource.oss.configId')"
          min-width="190"
          show-overflow-tooltip
        />
        <el-table-column
          prop="oss_code"
          :label="t('resource.oss.code')"
          min-width="160"
          show-overflow-tooltip
        />
        <el-table-column prop="category" :label="t('resource.oss.driverShort')" min-width="100" />
        <el-table-column
          prop="bucket_name"
          :label="t('resource.oss.bucket')"
          min-width="140"
          show-overflow-tooltip
        />
        <el-table-column
          prop="endpoint"
          :label="t('resource.oss.endpoint')"
          min-width="200"
          show-overflow-tooltip
        />
        <el-table-column :label="t('common.status')" min-width="100"
          ><template #default="{ row }"
            ><el-tag :type="row.status === 2 ? 'success' : 'info'">{{
              row.status === 2 ? t('resource.oss.statusActive') : t('resource.oss.statusPending')
            }}</el-tag></template
          ></el-table-column
        >
        <el-table-column :label="t('common.actions')" width="200" fixed="right" align="center"
          ><template #default="{ row }">
            <row-actions
              :actions="getRowActions(row as OssConfig)"
              :disabled="busy"
              :max-inline="3"
              @action="key => handleRowAction(key, row as OssConfig)"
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
      v-model="visible"
      :mode="form.id ? 'edit' : 'add'"
      :entity-name="t('resource.oss.entityName')"
      :submitting="busy"
      size="md"
      destroy-on-close
      @confirm="save"
      @cancel="close"
    >
      <el-form ref="formRef" :model="form" :rules="rules" label-width="auto" :disabled="busy">
        <el-form-item :label="t('resource.oss.code')" prop="oss_code"
          ><el-input v-model="form.oss_code" maxlength="64"
        /></el-form-item>
        <el-form-item :label="t('resource.oss.driverShort')" prop="category"
          ><el-select v-model="form.category"
            ><el-option
              v-for="driver in drivers"
              :key="driver"
              :label="driver"
              :value="driver" /></el-select
        ></el-form-item>
        <template v-if="remote">
          <el-form-item :label="t('resource.oss.endpoint')" prop="endpoint"
            ><el-input v-model="form.endpoint" placeholder="https://storage.example.com"
          /></el-form-item>
          <el-form-item :label="t('resource.oss.bucket')" prop="bucket_name"
            ><el-input v-model="form.bucket_name"
          /></el-form-item>
          <el-form-item :label="t('resource.oss.region')"
            ><el-input v-model="form.region"
          /></el-form-item>
          <el-form-item :label="t('resource.oss.accessKey')" prop="access_key"
            ><el-input v-model="form.access_key" autocomplete="off"
          /></el-form-item>
        </template>
        <el-form-item
          v-if="form.category === 'local'"
          :label="t('resource.oss.baseDir')"
          prop="base_dir"
          ><el-input v-model="form.base_dir"
        /></el-form-item>
        <el-form-item :label="t('resource.oss.secretKey')" prop="secret_key"
          ><el-input
            v-model="form.secret_key"
            type="password"
            autocomplete="new-password"
            :placeholder="
              form.id
                ? t('resource.oss.secretEditPlaceholder')
                : t('resource.oss.secretAddPlaceholder')
            "
        /></el-form-item>
        <el-form-item :label="t('resource.oss.remark')"
          ><el-input v-model="form.remark" type="textarea" maxlength="500"
        /></el-form-item>
      </el-form>
    </form-dialog>
  </page-container>
</template>

<script setup lang="ts">
import { computed, onMounted, ref } from 'vue';
import { useI18n } from 'vue-i18n';
import { ElMessage, ElMessageBox, type FormInstance, type FormRules } from 'element-plus';
import PageContainer from '@/components/page-container/main.vue';
import SearchPanel from '@/components/search-panel/main.vue';
import ListPanel from '@/components/list-panel/main.vue';
import ListPagination from '@/components/list-pagination/main.vue';
import FormDialog from '@/components/form-dialog/main.vue';
import RowActions from '@/components/row-actions/main.vue';
import { usePagedList } from '@/composables/usePagedList';
import { useCrudPermission } from '@/composables/useCrudPermission';
import {
  enableOss,
  getOssList,
  removeOss,
  saveOss,
  type OssConfig,
} from '@/api/resource/management';
import type { PaginationChange } from '@/types/list';

const { t } = useI18n();
const drivers = ['local', 's3', 'minio', 'memory'];
const initial = (): OssConfig => ({
  category: 'local',
  oss_code: '',
  endpoint: '',
  access_key: '',
  secret_key: '',
  bucket_name: 'blade',
  region: 'us-east-1',
  base_dir: '',
  remark: '',
});
const filters = ref({ oss_code: '', category: '' });
const { data, page, loading, load, search, reset, refresh } = usePagedList({
  fetcher: getOssList,
  resolveResponse: res => res.data.data,
  createInitialQuery: () => ({ oss_code: '', category: '' }),
});
const { add: canSave, delete: canDelete } = useCrudPermission('oss', {
  add: 'oss:add',
  delete: 'oss:delete',
});
const visible = ref(false);
const busy = ref(false);
const form = ref<OssConfig>(initial());
const formRef = ref<FormInstance>();
const remote = computed(() => ['s3', 'minio'].includes(form.value.category));
const required = (message: string) => [{ required: true, message, trigger: 'blur' }];
const rules = computed<FormRules>(() => ({
  oss_code: required(t('resource.oss.codeRequired')),
  category: required(t('resource.oss.driverRequired')),
  endpoint: remote.value ? required(t('resource.oss.endpointRequired')) : [],
  bucket_name: remote.value ? required(t('resource.oss.bucketRequired')) : [],
  access_key: remote.value ? required(t('resource.oss.accessKeyRequired')) : [],
  base_dir: form.value.category === 'local' ? required(t('resource.oss.baseDirRequired')) : [],
  secret_key:
    !form.value.id && form.value.category !== 'memory'
      ? required(t('resource.oss.secretRequired'))
      : [],
}));
const open = (row?: OssConfig) => {
  if (busy.value) return;
  form.value = row
    ? {
        ...row,
        secret_key: '',
        category:
          { '1': 'minio', '2': 's3', '3': 'local', '4': 'memory' }[row.category] || row.category,
      }
    : initial();
  visible.value = true;
};
const close = () => {
  if (busy.value) return;
  visible.value = false;
  form.value = initial();
};
const save = async () => {
  if (busy.value) return;
  busy.value = true;
  try {
    if (!(await formRef.value?.validate().catch(() => false))) return;
    await saveOss(form.value);
    visible.value = false;
    form.value = initial();
    ElMessage.success(t('resource.oss.saveSuccess'));
    await refresh();
  } catch {
    /* 统一错误提示，保留输入 */
  } finally {
    busy.value = false;
  }
};
const enable = async (row: OssConfig) => {
  if (busy.value) return;
  busy.value = true;
  try {
    await ElMessageBox.confirm(
      t('resource.oss.enableConfirmMessage', { code: row.oss_code }),
      t('resource.oss.enableConfirmTitle'),
      { type: 'warning' }
    );
    await enableOss(row.id);
    ElMessage.success(t('resource.oss.enableSuccess'));
    await refresh();
  } catch {
    /* 保留列表和重试入口 */
  } finally {
    busy.value = false;
  }
};
const remove = async (row: OssConfig) => {
  if (busy.value) return;
  busy.value = true;
  try {
    await ElMessageBox.confirm(
      t('resource.oss.deleteConfirmMessage', { code: row.oss_code }),
      t('resource.oss.deleteConfirmTitle'),
      { type: 'warning' }
    );
    await removeOss([row.id]);
    ElMessage.success(t('resource.oss.deleteSuccess'));
    await refresh();
  } catch {
    /* 失败保留记录 */
  } finally {
    busy.value = false;
  }
};
const resetSearch = () => {
  filters.value = { oss_code: '', category: '' };
  void reset();
};
const changePage = (next: PaginationChange) => {
  page.value.currentPage = next.currentPage;
  page.value.pageSize = next.pageSize;
  void load();
};
const getRowActions = (row: OssConfig) => {
  const actions = [];
  if (canSave.value) {
    actions.push({ key: 'edit', label: t('common.edit') });
    actions.push({
      key: 'enable',
      label: t('resource.oss.actionEnable'),
      disabled: row.status === 2,
    });
  }
  if (canDelete.value) {
    actions.push({
      key: 'delete',
      label: t('common.delete'),
      danger: true,
      disabled: row.status === 2,
    });
  }
  return actions;
};
const handleRowAction = (key: string, row: OssConfig) => {
  if (key === 'edit') open(row);
  else if (key === 'enable') void enable(row);
  else if (key === 'delete') void remove(row);
};
onMounted(load);
</script>

<style scoped>
.oss-alert {
  margin-bottom: var(--saber-space-4);
}
</style>
