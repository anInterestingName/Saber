<template>
  <page-container
    layout="content"
    :title="t('resource.oss.title')"
    :description="t('resource.oss.description')"
    :show-breadcrumb="false"
  >
    <template #status>
      <div class="oss-page-status">
        <el-tag type="info" effect="plain" class="saber-mono">
          {{ t('settings.common.tenantBadge', { tenant: tenantLabel }) }}
        </el-tag>
        <status-tag
          :tone="activeConfigCount > 0 ? 'success' : 'neutral'"
          :label="
            activeConfigCount > 0
              ? t('resource.oss.activeStatusBadge', { count: activeConfigCount })
              : t('resource.oss.inactiveStatusBadge')
          "
        />
      </div>
    </template>

    <template #actions>
      <el-button v-if="canSave" type="primary" :icon="Plus" @click="open('add')">
        {{ t('common.add') }}
      </el-button>
      <el-button :icon="Refresh" :loading="loading" :disabled="busy" @click="refresh">
        {{ t('common.refresh') }}
      </el-button>
    </template>

    <search-panel
      :model="filters"
      :loading="loading"
      @search="handleSearch"
      @reset="resetSearch"
    >
      <el-col :xs="24" :sm="12" :md="8">
        <el-form-item :label="t('resource.oss.code')">
          <el-input v-model="filters.oss_code" clearable />
        </el-form-item>
      </el-col>
      <el-col :xs="24" :sm="12" :md="8">
        <el-form-item :label="t('resource.oss.driver')">
          <el-select v-model="filters.category" clearable>
            <el-option v-for="driver in drivers" :key="driver" :label="driver" :value="driver" />
          </el-select>
        </el-form-item>
      </el-col>
    </search-panel>

    <list-panel
      :title="t('resource.oss.listTitle')"
      :failed="listFailed"
      :loading="loading"
      @retry="refresh"
    >

      <el-table v-loading="loading" :data="data" row-key="id">
        <el-table-column :label="t('resource.oss.configId')" min-width="200">
          <template #default="{ row }">
            <copy-chip :value="row.id" :label="t('resource.oss.configId')" />
          </template>
        </el-table-column>
        <el-table-column
          prop="oss_code"
          :label="t('resource.oss.code')"
          min-width="160"
          show-overflow-tooltip
        >
          <template #default="{ row }">
            <span class="saber-mono">{{ row.oss_code || '—' }}</span>
          </template>
        </el-table-column>
        <el-table-column prop="category" :label="t('resource.oss.driverShort')" min-width="108">
          <template #default="{ row }">
            <status-tag tone="info" :dot="false" :label="normalizeDriver(row.category)" />
          </template>
        </el-table-column>
        <el-table-column
          prop="bucket_name"
          :label="t('resource.oss.bucket')"
          min-width="140"
          show-overflow-tooltip
        >
          <template #default="{ row }">{{ row.bucket_name || '—' }}</template>
        </el-table-column>
        <el-table-column
          prop="endpoint"
          :label="t('resource.oss.endpoint')"
          min-width="200"
          show-overflow-tooltip
        >
          <template #default="{ row }">
            <span class="saber-mono">{{ row.endpoint || '—' }}</span>
          </template>
        </el-table-column>
        <el-table-column :label="t('common.status')" min-width="112">
          <template #default="{ row }">
            <status-tag
              :tone="row.status === 2 ? 'success' : 'neutral'"
              :label="row.status === 2 ? t('resource.oss.statusActive') : t('resource.oss.statusPending')"
            />
          </template>
        </el-table-column>
        <el-table-column :label="t('common.actions')" width="236" fixed="right" align="center">
          <template #default="{ row }">
            <row-actions
              show-view
              :show-edit="canSave"
              :show-delete="canDelete"
              :delete-disabled="row.status === 2"
              :actions="getRowActions(row as OssConfig)"
              :disabled="busy"
              :max-inline="3"
              @view="open('view', row as OssConfig)"
              @edit="open('edit', row as OssConfig)"
              @delete="remove(row as OssConfig)"
              @action="key => handleRowAction(key, row as OssConfig)"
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
      v-model="visible"
      :mode="mode"
      :entity-name="t('resource.oss.entityName')"
      :subtitle="mode === 'view' ? t('resource.oss.viewSubtitle') : t('resource.oss.editSubtitle')"
      :submitting="busy"
      :dirty="formDirty"
      :can-edit="canSave"
      size="md"
      destroy-on-close
      @edit="switchToEdit"
      @confirm="save"
      @cancel="close"
    >
      <detail-section
        v-if="mode === 'view'"
        :title="t('resource.oss.basicInfo')"
        variant="bordered"
        :columns="2"
        :divided="false"
      >
        <field-value :label="t('resource.oss.configId')" :value="form.id" mono copyable />
        <field-value :label="t('resource.oss.code')" :value="form.oss_code" mono copyable />
        <field-value :label="t('resource.oss.driverShort')" :value="form.category">
          <status-tag tone="info" :dot="false" :label="form.category" />
        </field-value>
        <field-value :label="t('common.status')" :value="form.status">
          <status-tag
            :tone="form.status === 2 ? 'success' : 'neutral'"
            :label="
              form.status === 2 ? t('resource.oss.statusActive') : t('resource.oss.statusPending')
            "
          />
        </field-value>
        <template v-if="remote">
          <field-value
            :label="t('resource.oss.endpoint')"
            :value="form.endpoint"
            mono
            copyable
            span="full"
          />
          <field-value :label="t('resource.oss.bucket')" :value="form.bucket_name" mono />
          <field-value :label="t('resource.oss.region')" :value="form.region" mono />
          <field-value
            :label="t('resource.oss.accessKey')"
            :value="form.access_key"
            mono
            masked
            copyable
            span="full"
          />
        </template>
        <field-value
          v-if="form.category === 'local'"
          :label="t('resource.oss.baseDir')"
          :value="form.base_dir"
          mono
          copyable
          span="full"
        />
        <field-value :label="t('resource.oss.remark')" :value="form.remark" multiline span="full" />
      </detail-section>

      <el-form v-else ref="formRef" :model="form" :rules="rules" label-width="auto" :disabled="busy">
        <form-section :columns="2" :divided="false">
          <el-form-item :label="t('resource.oss.code')" prop="oss_code">
            <el-input v-model="form.oss_code" class="saber-mono" maxlength="64" />
          </el-form-item>
          <el-form-item :label="t('resource.oss.driverShort')" prop="category">
            <el-select v-model="form.category">
              <el-option v-for="driver in drivers" :key="driver" :label="driver" :value="driver" />
            </el-select>
          </el-form-item>
          <template v-if="remote">
            <el-form-item
              class="oss-form-span-full"
              :label="t('resource.oss.endpoint')"
              prop="endpoint"
            >
              <el-input
                v-model="form.endpoint"
                class="saber-mono"
                placeholder="https://storage.example.com"
              />
            </el-form-item>
            <el-form-item :label="t('resource.oss.bucket')" prop="bucket_name">
              <el-input v-model="form.bucket_name" class="saber-mono" />
            </el-form-item>
            <el-form-item :label="t('resource.oss.region')">
              <el-input v-model="form.region" class="saber-mono" />
            </el-form-item>
            <el-form-item
              class="oss-form-span-full"
              :label="t('resource.oss.accessKey')"
              prop="access_key"
            >
              <el-input v-model="form.access_key" class="saber-mono" autocomplete="off" />
            </el-form-item>
          </template>
          <el-form-item
            v-if="form.category === 'local'"
            class="oss-form-span-full"
            :label="t('resource.oss.baseDir')"
            prop="base_dir"
          >
            <el-input v-model="form.base_dir" class="saber-mono" />
          </el-form-item>
          <el-form-item
            v-if="form.category !== 'memory'"
            class="oss-form-span-full"
            :label="t('resource.oss.secretKey')"
            prop="secret_key"
          >
            <el-input
              v-model="form.secret_key"
              type="password"
              show-password
              autocomplete="new-password"
              :placeholder="
                form.id ? t('resource.oss.secretEditPlaceholder') : t('resource.oss.secretAddPlaceholder')
              "
            />
          </el-form-item>
          <el-form-item class="oss-form-span-full" :label="t('resource.oss.remark')">
            <el-input v-model="form.remark" type="textarea" :rows="3" maxlength="500" show-word-limit />
          </el-form-item>
        </form-section>
      </el-form>
    </form-dialog>
  </page-container>
</template>

<script setup lang="ts">
import { computed, nextTick, onMounted, ref } from 'vue';
import { useI18n } from 'vue-i18n';
import { Check, Plus, Refresh } from '@element-plus/icons-vue';
import { type FormInstance, type FormRules } from 'element-plus';
import PageContainer from '@/components/page-container/main.vue';
import SearchPanel from '@/components/search-panel/main.vue';
import ListPanel from '@/components/list-panel/main.vue';
import ListPagination from '@/components/list-pagination/main.vue';
import FormDialog from '@/components/form-dialog/main.vue';
import FormSection from '@/components/form-section/main.vue';
import DetailSection from '@/components/detail-section/main.vue';
import FieldValue from '@/components/field-value/main.vue';
import StatusTag from '@/components/status-tag/main.vue';
import { confirmAction, showSuccessMessage } from '@/utils/feedback';
import CopyChip from '@/components/copy-chip/main.vue';
import RowActions, { type RowActionItem } from '@/components/row-actions/main.vue';
import { useFormDirty } from '@/composables/useFormDirty';
import { usePagedList } from '@/composables/usePagedList';
import { useCrudPermission } from '@/composables/useCrudPermission';
import { useUserStore } from '@/store/user';
import type { CrudMode } from '@/types/crud';
import {
  enableOss,
  getOssList,
  removeOss,
  saveOss,
  type OssConfig,
} from '@/api/resource/management';

const { t } = useI18n();
const userStore = useUserStore();
const tenantLabel = computed(() => userStore.tenantId || userStore.userInfo?.tenantId || '—');
const drivers = ['local', 's3', 'minio', 'memory'];
const driverMap: Record<string, string> = { '1': 'minio', '2': 's3', '3': 'local', '4': 'memory' };
const normalizeDriver = (value?: string) => (value ? driverMap[value] || value : 'local');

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
} = usePagedList({
  fetcher: (current, size, params, signal) => getOssList(current, size, params, { signal }),
  resolveResponse: res => res.data.data,
  createInitialQuery: () => ({ oss_code: '', category: '' }),
});

const activeConfigCount = computed(() => data.value.filter(item => item.status === 2).length);

const { add: canSave, delete: canDelete } = useCrudPermission('oss', {
  add: 'oss:add',
  delete: 'oss:delete',
});

const visible = ref(false);
const mode = ref<CrudMode>('add');
const busy = ref(false);
const form = ref<OssConfig>(initial());
const formRef = ref<FormInstance>();

const { dirty: formDirty, markClean } = useFormDirty(form, {
  enabled: () => visible.value && mode.value !== 'view',
});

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

const open = (dialogMode: CrudMode, row?: OssConfig) => {
  if (busy.value) return;
  mode.value = dialogMode;
  form.value = row
    ? {
        ...row,
        secret_key: '',
        category: normalizeDriver(row.category),
      }
    : initial();
  markClean();
  visible.value = true;
  void nextTick(() => formRef.value?.clearValidate());
};

const switchToEdit = () => {
  if (!canSave.value) return;
  mode.value = 'edit';
  markClean();
  void nextTick(() => formRef.value?.clearValidate());
};

const close = () => {
  if (busy.value) return;
  visible.value = false;
  form.value = initial();
  markClean();
};

const save = async () => {
  if (busy.value || mode.value === 'view') return;
  if (!(await formRef.value?.validate().catch(() => false))) return;
  busy.value = true;
  try {
    const payload: OssConfig =
      form.value.category === 'memory' ? { ...form.value, secret_key: '' } : form.value;
    await saveOss(payload);
    markClean();
    visible.value = false;
    form.value = initial();
    showSuccessMessage(t('resource.oss.saveSuccess'));
    await refresh();
  } catch {
    /* 统一错误提示，保留输入 */
  } finally {
    busy.value = false;
  }
};

const enable = async (row: OssConfig) => {
  if (busy.value || !row.id) return;
  const confirmed = await confirmAction({
    title: t('resource.oss.enableConfirmTitle'),
    message: t('resource.oss.enableConfirmMessage', { code: row.oss_code }),
    type: 'warning',
    confirmText: t('resource.oss.actionEnable'),
    cancelText: t('common.cancel'),
  });
  if (!confirmed) return;
  busy.value = true;
  try {
    await enableOss(row.id);
    showSuccessMessage(t('resource.oss.enableSuccess'));
    await refresh();
  } catch {
    /* 保留列表和重试入口 */
  } finally {
    busy.value = false;
  }
};

const remove = async (row: OssConfig) => {
  if (busy.value || !row.id) return;
  const confirmed = await confirmAction({
    title: t('resource.oss.deleteConfirmTitle'),
    message: t('resource.oss.deleteConfirmMessage', { code: row.oss_code }),
    type: 'warning',
    confirmText: t('common.delete'),
    cancelText: t('common.cancel'),
    danger: true,
  });
  if (!confirmed) return;
  busy.value = true;
  try {
    await removeOss([row.id]);
    showSuccessMessage(t('resource.oss.deleteSuccess'));
    await refresh();
  } catch {
    /* 失败保留记录 */
  } finally {
    busy.value = false;
  }
};

const handleSearch = () => {
  void search({
    oss_code: filters.value.oss_code.trim(),
    category: filters.value.category,
  });
};

const resetSearch = () => {
  filters.value = { oss_code: '', category: '' };
  void reset();
};

const getRowActions = (row: OssConfig): RowActionItem[] => {
  const actions: RowActionItem[] = [];
  if (canSave.value) {
    actions.push({
      key: 'enable',
      label: t('resource.oss.actionEnable'),
      icon: Check,
      disabled: row.status === 2,
    });
  }
  return actions;
};

const handleRowAction = (key: string, row: OssConfig) => {
  if (key === 'enable') void enable(row);
};

onMounted(load);
</script>

<style scoped lang="scss">
.oss-page-status {
  display: inline-flex;
  align-items: center;
  flex-wrap: wrap;
  gap: var(--saber-space-2);
}

.oss-form-span-full {
  grid-column: 1 / -1;
}

:deep(.el-select) {
  width: 100%;
}
</style>
