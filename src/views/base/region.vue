<template>
  <page-container layout="workspace">
    <basic-container class="region-page">
      <div class="region-toolbar">
        <el-button
          v-if="canAdd"
          type="primary"
          :icon="Plus"
          :disabled="operationLocked"
          @click="openAddChild"
        >
          {{ t('base.region.addChild') }}
        </el-button>
        <el-button
          v-if="canDelete"
          type="danger"
          plain
          :icon="Delete"
          :loading="deleting"
          :disabled="submitting"
          @click="handleDelete"
        >
          {{ t('common.delete') }}
        </el-button>
        <el-button v-if="canDebug" :icon="VideoPlay" :disabled="operationLocked" @click="openDebug">
          {{ t('base.region.debug') }}
        </el-button>
        <el-tooltip :content="t('base.region.reloadTree')" placement="top">
          <el-button
            circle
            :icon="Refresh"
            :loading="rootLoading"
            :disabled="operationLocked"
            :aria-label="t('base.region.reloadTree')"
            @click="rebuildTree"
          />
        </el-tooltip>
      </div>

      <div class="region-layout">
        <section class="region-tree-panel" :aria-label="t('base.region.treeAriaLabel')">
          <h2 class="region-section-title">{{ t('base.region.treeTitle') }}</h2>
          <el-alert
            v-if="rootFailed"
            class="region-tree-alert"
            :title="t('base.region.treeLoadFailed')"
            type="error"
            :closable="false"
            show-icon
          >
            <template #default>
              <el-button type="primary" link :icon="Refresh" @click="rebuildTree">
                {{ t('common.reload') }}
              </el-button>
            </template>
          </el-alert>
          <div v-loading="rootLoading" class="region-tree-scroll">
            <el-tree
              v-if="!rootFailed"
              :key="treeVersion"
              ref="treeRef"
              node-key="id"
              lazy
              highlight-current
              :load="loadTreeNode"
              :props="treeProps"
              @node-click="handleNodeClick"
            >
              <template #default="{ data }">
                <span class="region-tree-node">
                  <span class="region-tree-node__label">{{ data.title || data.name }}</span>
                  <el-tooltip
                    v-if="failedNodeCodes.has(String(data.id))"
                    :content="t('base.region.reloadChildren')"
                  >
                    <el-button
                      class="region-tree-node__retry"
                      type="danger"
                      link
                      :icon="Refresh"
                      :loading="retryingNodeCodes.has(String(data.id))"
                      :aria-label="t('base.region.reloadChildren')"
                      @click.stop="retryChildren(data as RegionTreeNode)"
                    />
                  </el-tooltip>
                </span>
              </template>
            </el-tree>
          </div>
        </section>

        <section class="region-form-panel" :aria-label="t('base.region.formAriaLabel')">
          <div class="region-form-header">
            <h2 class="region-section-title">{{ t('base.region.formTitle') }}</h2>
            <el-tag :type="modeTagType" effect="plain">{{ modeLabel }}</el-tag>
          </div>

          <el-alert
            v-if="mode === 'idle'"
            class="region-form-alert"
            :title="t('base.region.selectPrompt')"
            type="info"
            :closable="false"
            show-icon
          />
          <el-alert
            v-else-if="mode === 'error'"
            class="region-form-alert"
            :title="t('base.region.detailLoadFailed')"
            type="error"
            :closable="false"
            show-icon
          >
            <template #default>
              <el-button type="primary" link :icon="Refresh" @click="retryDetail">
                {{ t('common.reload') }}
              </el-button>
            </template>
          </el-alert>
          <el-alert
            v-if="dictionaryFailed"
            class="region-form-alert"
            :title="t('base.region.levelLoadFailed')"
            type="error"
            :closable="false"
            show-icon
          />

          <el-form
            ref="formRef"
            v-loading="formLoading"
            :model="form"
            :rules="formRules"
            :disabled="formDisabled"
            label-width="auto"
          >
            <el-form-item :label="t('base.region.parentCode')">
              <el-input :model-value="form.parentCode" readonly />
            </el-form-item>
            <el-form-item :label="t('base.region.parentName')">
              <el-input :model-value="form.parentName" readonly />
            </el-form-item>
            <el-form-item
              v-if="mode === 'add-child'"
              :label="t('base.region.subCode')"
              prop="subCode"
            >
              <el-input v-model="form.subCode" maxlength="12">
                <template v-if="codePrefix" #prepend>{{ codePrefix }}</template>
              </el-input>
            </el-form-item>
            <el-form-item :label="t('base.region.fullCode')">
              <el-input :model-value="mode === 'add-child' ? codePreview : form.code" readonly />
            </el-form-item>
            <el-form-item v-if="mode === 'edit'" :label="t('base.region.subCode')">
              <el-input :model-value="form.subCode" readonly />
            </el-form-item>
            <el-form-item :label="t('base.region.name')" prop="name">
              <el-input v-model="form.name" maxlength="32" show-word-limit />
            </el-form-item>
            <el-form-item :label="t('base.region.level')" prop="level">
              <dict-select
                :model-value="form.level"
                code="region"
                value-type="number"
                :placeholder="t('base.region.levelPlaceholder')"
                @update:model-value="handleLevelChange"
                @load-error="dictionaryFailed = true"
                @load-success="dictionaryFailed = false"
              />
            </el-form-item>
            <el-form-item :label="t('base.region.sort')" prop="sort">
              <el-input-number v-model="form.sort" :min="0" controls-position="right" />
            </el-form-item>
            <el-form-item :label="t('base.region.remark')" prop="remark">
              <el-input
                v-model="form.remark"
                type="textarea"
                :rows="5"
                maxlength="255"
                show-word-limit
              />
            </el-form-item>
          </el-form>

          <div v-if="mode === 'edit' || mode === 'add-child'" class="region-form-actions">
            <el-button :disabled="operationLocked" @click="handleCancel">{{
              t('common.cancel')
            }}</el-button>
            <el-button
              type="primary"
              :loading="submitting"
              :disabled="deleting || dictionaryFailed"
              @click="handleSubmit"
            >
              {{ t('common.save') }}
            </el-button>
          </div>
        </section>
      </div>

      <app-dialog
        v-model="debugVisible"
        class="region-debug-dialog"
        :title="t('base.region.debugTitle')"
        size="sm"
        destroy-on-close
        @close="clearDebugState"
      >
        <el-form :model="debugForm" label-width="auto">
          <el-form-item :label="t('base.region.province')">
            <el-select
              v-model="debugForm.province"
              clearable
              filterable
              :loading="provinceState.loading.value"
              :placeholder="t('base.region.provincePlaceholder')"
              @change="handleProvinceChange"
            >
              <el-option
                v-for="item in provinceState.options.value"
                :key="item.code"
                :label="item.name"
                :value="item.code"
              />
              <template #empty>
                <el-button
                  v-if="provinceState.failed.value"
                  type="primary"
                  link
                  :icon="Refresh"
                  @click="provinceState.load('00')"
                >
                  {{ t('common.reload') }}
                </el-button>
                <span v-else>{{ t('common.noData') }}</span>
              </template>
            </el-select>
          </el-form-item>
          <el-form-item :label="t('base.region.city')">
            <el-select
              v-model="debugForm.city"
              clearable
              filterable
              :disabled="!debugForm.province"
              :loading="cityState.loading.value"
              :placeholder="t('base.region.cityPlaceholder')"
              @change="handleCityChange"
            >
              <el-option
                v-for="item in cityState.options.value"
                :key="item.code"
                :label="item.name"
                :value="item.code"
              />
              <template #empty>
                <el-button
                  v-if="cityState.failed.value && debugForm.province"
                  type="primary"
                  link
                  :icon="Refresh"
                  @click="cityState.load(debugForm.province)"
                >
                  {{ t('common.reload') }}
                </el-button>
                <span v-else>{{ t('common.noData') }}</span>
              </template>
            </el-select>
          </el-form-item>
          <el-form-item :label="t('base.region.district')">
            <el-select
              v-model="debugForm.district"
              clearable
              filterable
              :disabled="!debugForm.city"
              :loading="districtState.loading.value"
              :placeholder="t('base.region.districtPlaceholder')"
            >
              <el-option
                v-for="item in districtState.options.value"
                :key="item.code"
                :label="item.name"
                :value="item.code"
              />
              <template #empty>
                <el-button
                  v-if="districtState.failed.value && debugForm.city"
                  type="primary"
                  link
                  :icon="Refresh"
                  @click="districtState.load(debugForm.city)"
                >
                  {{ t('common.reload') }}
                </el-button>
                <span v-else>{{ t('common.noData') }}</span>
              </template>
            </el-select>
          </el-form-item>
        </el-form>
        <template #footer="{ cancel }">
          <el-button @click="cancel">{{ t('common.close') }}</el-button>
        </template>
      </app-dialog>
    </basic-container>
  </page-container>
</template>

<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, ref } from 'vue';
import { useI18n } from 'vue-i18n';
import { Delete, Plus, Refresh, VideoPlay } from '@element-plus/icons-vue';
import {
  ElForm,
  ElMessage,
  ElMessageBox,
  ElTree,
  type FormItemRule,
  type FormRules,
  type LoadFunction,
} from 'element-plus';
import { storeToRefs } from 'pinia';
import DictSelect from '@/components/dict-select/main.vue';
import AppDialog from '@/components/app-dialog/main.vue';
import { useRemoteDetail } from '@/composables/useRemoteDetail';
import { useRemoteOptions } from '@/composables/useRemoteOptions';
import { getDetail, getLazyTree, getRegionOptions, remove, submit } from '@/api/base/region';
import { hasActionPermission } from '@/utils/permission';
import { useUserStore } from '@/store/user';
import type { DictionaryValue } from '@/types/option';
import type { TreeNode } from '@/types/tree';

interface RegionTreeNode extends TreeNode {
  id: string;
  parentId?: string;
  title?: string;
  name?: string;
  hasChildren?: boolean;
  isLeaf?: boolean;
  children?: RegionTreeNode[];
}

interface RegionEntity {
  code: string;
  parentCode: string;
  parentName?: string;
  name: string;
  level: number;
  sort: number;
  remark?: string;
}

interface RegionOption {
  code: string;
  name: string;
}

interface RegionForm extends Partial<RegionEntity> {
  subCode?: string;
}

interface ParentContext {
  code: string;
  name: string;
  level: number;
}

interface DebugForm {
  province?: string;
  city?: string;
  district?: string;
}

type RegionMode = 'idle' | 'loading' | 'edit' | 'add-child' | 'error';

const ROOT_CODE = '00';
const MAX_CODE_LENGTH = 12;
const createInitialForm = (): RegionForm => ({
  code: '',
  parentCode: '',
  parentName: '',
  subCode: '',
  name: '',
  level: undefined,
  sort: undefined,
  remark: '',
});
const createInitialDebugForm = (): DebugForm => ({
  province: undefined,
  city: undefined,
  district: undefined,
});

const { t } = useI18n();
const { permission, isAdmin } = storeToRefs(useUserStore());
const canAdd = computed(() => hasActionPermission(permission.value, 'region:add', isAdmin.value));
const canDelete = computed(() =>
  hasActionPermission(permission.value, 'region:delete', isAdmin.value)
);
const canDebug = computed(() => true);
const treeRef = ref<InstanceType<typeof ElTree>>();
const formRef = ref<InstanceType<typeof ElForm>>();
const treeVersion = ref(0);
const rootLoading = ref(false);
const rootFailed = ref(false);
const failedNodeCodes = ref(new Set<string>());
const retryingNodeCodes = ref(new Set<string>());
const selectedCode = ref('');
const parentContext = ref<ParentContext>();
const mode = ref<RegionMode>('idle');
const form = ref<RegionForm>(createInitialForm());
const submitting = ref(false);
const deleting = ref(false);
const dictionaryFailed = ref(false);

const treeProps = {
  label: 'title',
  children: 'children',
  isLeaf: 'isLeaf',
};

const detail = useRemoteDetail<RegionEntity, string>(async code => {
  const response = await getDetail<RegionEntity>(code);
  return response.data.data;
});
const { loading: detailLoading } = detail;
const operationLocked = computed(() => submitting.value || deleting.value);
const formLoading = computed(() => mode.value === 'loading' || detailLoading.value);
const formDisabled = computed(
  () =>
    mode.value === 'idle' ||
    mode.value === 'loading' ||
    mode.value === 'error' ||
    operationLocked.value
);
const codePrefix = computed(() =>
  form.value.parentCode === ROOT_CODE ? '' : form.value.parentCode ?? ''
);
const codePreview = computed(() => `${codePrefix.value}${form.value.subCode ?? ''}`);
const modeLabel = computed(() => {
  const labels: { [key in RegionMode]: string } = {
    idle: t('base.region.mode.idle'),
    loading: t('base.region.mode.loading'),
    edit: t('base.region.mode.edit'),
    'add-child': t('base.region.mode.addChild'),
    error: t('base.region.mode.error'),
  };
  return labels[mode.value];
});
const modeTagType = computed(() => {
  if (mode.value === 'error') return 'danger';
  if (mode.value === 'edit' || mode.value === 'add-child') return 'primary';
  return 'info';
});

const validateSubCode: FormItemRule['validator'] = (_rule, value, callback) => {
  if (mode.value !== 'add-child') {
    callback();
    return;
  }
  const subCode = String(value ?? '');
  if (!subCode) {
    callback(new Error(t('base.region.subCodeRequired')));
    return;
  }
  if (`${codePrefix.value}${subCode}`.length > MAX_CODE_LENGTH) {
    callback(new Error(t('base.region.fullCodeMaxLength', { max: MAX_CODE_LENGTH })));
    return;
  }
  callback();
};

const formRules = computed<FormRules>(() => ({
  subCode: [{ validator: validateSubCode, trigger: 'blur' }],
  name: [{ required: true, message: t('base.region.nameRequired'), trigger: 'blur' }],
  level: [{ required: true, message: t('base.region.levelRequired'), trigger: 'change' }],
  sort: [{ required: true, message: t('base.region.sortRequired'), trigger: 'change' }],
}));

const replaceSetValue = (target: typeof failedNodeCodes, value: string, add: boolean) => {
  const next = new Set(target.value);
  if (add) next.add(value);
  else next.delete(value);
  target.value = next;
};

const normalizeTreeRows = (rows: RegionTreeNode[]) =>
  rows.map(row => ({
    ...row,
    id: String(row.id),
    isLeaf: !row.hasChildren,
  }));

const loadTreeNode: LoadFunction = async (node, resolve) => {
  const currentTreeVersion = treeVersion.value;
  const isRoot = node.level === 0;
  const parentCode = isRoot ? ROOT_CODE : String((node.data as RegionTreeNode).id);
  if (isRoot) {
    rootLoading.value = true;
    rootFailed.value = false;
  }
  try {
    const response = await getLazyTree<RegionTreeNode>(parentCode);
    if (currentTreeVersion !== treeVersion.value) {
      resolve([]);
      return;
    }
    replaceSetValue(failedNodeCodes, parentCode, false);
    resolve(normalizeTreeRows(response.data.data));
  } catch {
    if (currentTreeVersion === treeVersion.value) {
      if (isRoot) rootFailed.value = true;
      else replaceSetValue(failedNodeCodes, parentCode, true);
    }
    resolve([]);
  } finally {
    if (isRoot && currentTreeVersion === treeVersion.value) rootLoading.value = false;
  }
};

const retryChildren = async (row: RegionTreeNode) => {
  const code = String(row.id);
  if (retryingNodeCodes.value.has(code)) return;
  const currentTreeVersion = treeVersion.value;
  replaceSetValue(retryingNodeCodes, code, true);
  try {
    const response = await getLazyTree<RegionTreeNode>(code);
    if (currentTreeVersion !== treeVersion.value) return;
    treeRef.value?.updateKeyChildren(code, normalizeTreeRows(response.data.data));
    replaceSetValue(failedNodeCodes, code, false);
  } catch {
    if (currentTreeVersion === treeVersion.value) {
      replaceSetValue(failedNodeCodes, code, true);
    }
  } finally {
    replaceSetValue(retryingNodeCodes, code, false);
  }
};

const resolveSubCode = (entity: RegionEntity) => {
  if (entity.parentCode === ROOT_CODE) return entity.code;
  return entity.code.startsWith(entity.parentCode)
    ? entity.code.slice(entity.parentCode.length)
    : entity.code;
};

const toEditForm = (entity: RegionEntity): RegionForm => ({
  ...entity,
  subCode: resolveSubCode(entity),
});

const loadRegionDetail = async (code: string) => {
  selectedCode.value = code;
  parentContext.value = undefined;
  form.value = createInitialForm();
  dictionaryFailed.value = false;
  mode.value = 'loading';
  const entity = await detail.load(code);
  if (selectedCode.value !== code) return;
  if (!entity) {
    mode.value = 'error';
    return;
  }
  form.value = toEditForm(entity);
  mode.value = 'edit';
  await nextTick();
  formRef.value?.clearValidate();
};

const handleNodeClick = (row: RegionTreeNode) => {
  if (operationLocked.value) return;
  void loadRegionDetail(String(row.id));
};

const retryDetail = () => {
  if (selectedCode.value) void loadRegionDetail(selectedCode.value);
};

const openAddChild = () => {
  if (!canAdd.value) return;
  const current = detail.data.value;
  if (mode.value !== 'edit' || !current || current.code !== selectedCode.value) {
    ElMessage.warning(t('base.region.selectFirst'));
    return;
  }
  parentContext.value = {
    code: current.code,
    name: current.name,
    level: current.level,
  };
  form.value = {
    ...createInitialForm(),
    parentCode: current.code,
    parentName: current.name,
    level: Math.min(current.level + 1, 5),
  };
  mode.value = 'add-child';
  dictionaryFailed.value = false;
  nextTick(() => formRef.value?.clearValidate());
};

const handleCancel = () => {
  if (operationLocked.value) return;
  if (mode.value === 'add-child' && parentContext.value) {
    const parentCode = parentContext.value.code;
    void loadRegionDetail(parentCode);
    return;
  }
  if (mode.value === 'edit' && detail.data.value) {
    form.value = toEditForm(detail.data.value);
    dictionaryFailed.value = false;
    nextTick(() => formRef.value?.clearValidate());
  }
};

const handleLevelChange = (value: DictionaryValue | DictionaryValue[] | null | undefined) => {
  if (Array.isArray(value) || value === null || value === undefined || value === '') {
    form.value.level = undefined;
    return;
  }
  form.value.level = Number(value);
  dictionaryFailed.value = false;
};

const clearSelectionAndForm = () => {
  detail.clear();
  selectedCode.value = '';
  parentContext.value = undefined;
  form.value = createInitialForm();
  dictionaryFailed.value = false;
  mode.value = 'idle';
  formRef.value?.clearValidate();
};

const rebuildTree = () => {
  if (operationLocked.value) return;
  treeVersion.value += 1;
  rootFailed.value = false;
  failedNodeCodes.value = new Set();
  retryingNodeCodes.value = new Set();
  clearSelectionAndForm();
};

const handleSubmit = async () => {
  if (!formRef.value || submitting.value || deleting.value || dictionaryFailed.value) return;
  if (mode.value !== 'edit' && mode.value !== 'add-child') return;
  if (mode.value === 'add-child' && !canAdd.value) return;
  const valid = await formRef.value.validate().catch(() => false);
  if (!valid) return;

  let code = '';
  let parentCode = '';
  if (mode.value === 'add-child') {
    if (!parentContext.value || parentContext.value.code !== selectedCode.value) return;
    code = codePreview.value;
    parentCode = parentContext.value.code;
  } else {
    const current = detail.data.value;
    if (!current || current.code !== selectedCode.value) return;
    code = current.code;
    parentCode = current.parentCode;
  }
  if (!code || code.length > MAX_CODE_LENGTH || form.value.level === undefined) return;

  const payload = {
    ...(mode.value === 'edit' ? detail.data.value : {}),
    code,
    parentCode,
    name: form.value.name ?? '',
    level: form.value.level,
    sort: form.value.sort ?? 0,
    remark: form.value.remark ?? '',
  };
  submitting.value = true;
  try {
    await submit(payload);
    ElMessage.success(t('common.operationSuccess'));
    submitting.value = false;
    rebuildTree();
  } catch {
    // Axios 已处理接口错误，保留当前树和表单供重试。
  } finally {
    submitting.value = false;
  }
};

const handleDelete = async () => {
  if (!canDelete.value) return;
  const current = detail.data.value;
  if (mode.value !== 'edit' || !current || current.code !== selectedCode.value) {
    ElMessage.warning(t('base.region.selectFirst'));
    return;
  }
  const code = current.code;
  try {
    await ElMessageBox.confirm(t('base.region.deleteConfirm', { name: current.name }), {
      confirmButtonText: t('common.confirm'),
      cancelButtonText: t('common.cancel'),
      type: 'warning',
    });
    if (
      !canDelete.value ||
      mode.value !== 'edit' ||
      selectedCode.value !== code ||
      detail.data.value?.code !== code
    ) {
      return;
    }
    deleting.value = true;
    await remove(code);
    ElMessage.success(t('common.operationSuccess'));
    deleting.value = false;
    rebuildTree();
  } catch {
    // 用户取消或接口失败时保留当前选择和表单。
  } finally {
    deleting.value = false;
  }
};

const debugVisible = ref(false);
const debugForm = ref<DebugForm>(createInitialDebugForm());
const provinceState = useRemoteOptions<RegionOption, [string]>(async code => {
  const response = await getRegionOptions<RegionOption>(code);
  return response.data.data;
});
const cityState = useRemoteOptions<RegionOption, [string]>(async code => {
  const response = await getRegionOptions<RegionOption>(code);
  return response.data.data;
});
const districtState = useRemoteOptions<RegionOption, [string]>(async code => {
  const response = await getRegionOptions<RegionOption>(code);
  return response.data.data;
});

const clearDebugState = () => {
  provinceState.clear();
  cityState.clear();
  districtState.clear();
  debugForm.value = createInitialDebugForm();
};

const openDebug = () => {
  if (!canDebug.value || operationLocked.value) return;
  clearDebugState();
  debugVisible.value = true;
  void provinceState.load(ROOT_CODE);
};

const handleProvinceChange = (code?: string) => {
  cityState.clear();
  districtState.clear();
  debugForm.value.city = undefined;
  debugForm.value.district = undefined;
  if (code) void cityState.load(code);
};

const handleCityChange = (code?: string) => {
  districtState.clear();
  debugForm.value.district = undefined;
  if (code) void districtState.load(code);
};

onBeforeUnmount(() => {
  treeVersion.value += 1;
  detail.clear();
  clearDebugState();
});
</script>

<style scoped lang="scss">
.region-page {
  min-width: 0;

  :deep(.basic-container__card) {
    border: 0;
    border-radius: var(--saber-radius-control);
    box-shadow: none;
    background: var(--saber-surface);
  }
}

.region-toolbar {
  display: flex;
  min-height: 32px;
  margin-bottom: var(--saber-space-4);
  align-items: center;
  flex-wrap: wrap;
  gap: var(--saber-space-2);

  :deep(.el-button + .el-button) {
    margin-left: 0;
  }
}

.region-layout {
  display: grid;
  min-width: 0;
  border-top: 1px solid var(--saber-border);
  grid-template-columns: minmax(260px, 32%) minmax(0, 1fr);
}

.region-tree-panel,
.region-form-panel {
  min-width: 0;
  padding-top: var(--saber-space-4);
}

.region-tree-panel {
  padding-right: var(--saber-space-5);
  border-right: 1px solid var(--saber-border);
}

.region-form-panel {
  padding-left: var(--saber-space-6);
}

.region-section-title {
  margin: 0;
  color: var(--saber-text-primary);
  font-size: 16px;
  font-weight: 600;
  line-height: 32px;
  letter-spacing: 0;
}

.region-form-header {
  display: flex;
  margin-bottom: var(--saber-space-4);
  align-items: center;
  justify-content: space-between;
  gap: var(--saber-space-3);
}

.region-tree-alert,
.region-form-alert {
  margin-bottom: var(--saber-space-4);
}

.region-tree-scroll {
  min-height: 240px;
  max-height: min(680px, calc(100vh - 220px));
  margin-top: var(--saber-space-3);
  overflow: auto;
}

.region-tree-node {
  display: inline-flex;
  min-width: 0;
  align-items: center;
  gap: var(--saber-space-2);
}

.region-tree-node__label {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.region-tree-node__retry {
  flex: 0 0 auto;
}

.region-form-actions {
  display: flex;
  justify-content: flex-end;
  gap: var(--saber-space-2);

  :deep(.el-button + .el-button) {
    margin-left: 0;
  }
}

:deep(.el-select),
:deep(.el-input-number) {
  width: 100%;
}

@media (max-width: 767px) {
  .region-layout {
    grid-template-columns: minmax(0, 1fr);
  }

  .region-tree-panel {
    padding-right: 0;
    padding-bottom: var(--saber-space-5);
    border-right: 0;
    border-bottom: 1px solid var(--saber-border);
  }

  .region-form-panel {
    padding-left: 0;
  }

  .region-tree-scroll {
    max-height: 360px;
  }
}
</style>
