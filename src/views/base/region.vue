<template>
  <page-container
    layout="workspace"
    :title="t('base.region.pageTitle')"
    :description="t('base.region.pageDescription')"
    :show-breadcrumb="false"
  >
    <template #actions>
      <el-button
        v-if="canAdd"
        type="primary"
        :icon="Plus"
        :disabled="operationLocked || !hasEditableSelection"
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
        :disabled="operationLocked || !hasEditableSelection"
        @click="handleDelete"
      >
        {{ t('common.delete') }}
      </el-button>
      <el-button v-if="canDebug" :icon="VideoPlay" :disabled="operationLocked" @click="openDebug">
        {{ t('base.region.debug') }}
      </el-button>
    </template>

    <div class="region-page">
      <div class="region-layout">
        <section class="region-card region-tree-panel" :aria-label="t('base.region.treeAriaLabel')">
          <header class="region-card__header">
            <h3 class="region-card__title">{{ t('base.region.treeTitle') }}</h3>
            <el-tooltip :content="t('base.region.reloadTree')" placement="top">
              <el-button
                circle
                :icon="Refresh"
                :loading="rootLoading"
                :disabled="operationLocked"
                :aria-label="t('base.region.reloadTree')"
                @click="handleReloadTree"
              />
            </el-tooltip>
          </header>

          <div v-loading="rootLoading" class="region-tree-scroll">
            <el-result
              v-if="rootFailed"
              icon="error"
              :title="t('base.region.treeLoadFailed')"
            >
              <template #extra>
                <el-button type="primary" :icon="Refresh" @click="rebuildTree">
                  {{ t('common.reload') }}
                </el-button>
              </template>
            </el-result>
            <el-tree
              v-else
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
                  <span class="region-tree-node__code saber-mono">{{ data.id }}</span>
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

        <section class="region-card region-form-panel" :aria-label="t('base.region.formAriaLabel')">
          <header class="region-card__header">
            <h3 class="region-card__title">{{ t('base.region.formTitle') }}</h3>
            <status-tag :tone="modeTone" :label="modeLabel" />
          </header>

          <el-empty v-if="mode === 'idle'" :description="t('base.region.selectPrompt')" />
          <el-result
            v-else-if="mode === 'error'"
            icon="error"
            :title="t('base.region.detailLoadFailed')"
          >
            <template #extra>
              <el-button type="primary" :icon="Refresh" @click="retryDetail">
                {{ t('common.reload') }}
              </el-button>
            </template>
          </el-result>

          <template v-else>
            <detail-section
              v-if="mode === 'edit' || mode === 'add-child'"
              class="region-context-summary"
              variant="bordered"
              :columns="2"
              :divided="false"
            >
              <field-value
                :label="t('base.region.parentCode')"
                :value="form.parentCode"
                mono
                copyable
              />
              <field-value :label="t('base.region.parentName')" :value="form.parentName" />
              <field-value
                :label="t('base.region.fullCode')"
                :value="mode === 'add-child' ? codePreview : form.code"
                mono
                copyable
              />
              <field-value
                v-if="mode === 'edit'"
                :label="t('base.region.subCode')"
                :value="form.subCode"
                mono
                copyable
              />
            </detail-section>

            <el-form
              ref="formRef"
              v-loading="formLoading"
              :model="form"
              :rules="formRules"
              :disabled="formDisabled"
              label-width="auto"
            >
              <form-section :columns="2" :divided="false">
                <el-form-item
                  v-if="mode === 'add-child'"
                  class="region-form-span-full"
                  :label="t('base.region.subCode')"
                  prop="subCode"
                >
                  <el-input v-model="form.subCode" class="saber-mono" maxlength="12">
                    <template v-if="codePrefix" #prepend>{{ codePrefix }}</template>
                  </el-input>
                </el-form-item>
                <el-form-item :label="t('base.region.name')" prop="name">
                  <el-input v-model="form.name" maxlength="32" show-word-limit />
                </el-form-item>
                <el-form-item :label="t('base.region.level')" prop="level">
                  <dict-select
                    ref="levelSelectRef"
                    :model-value="form.level"
                    code="region"
                    value-type="number"
                    :placeholder="t('base.region.levelPlaceholder')"
                    @update:model-value="handleLevelChange"
                    @load-error="dictionaryFailed = true"
                    @load-success="dictionaryFailed = false"
                  />
                  <inline-hint
                    v-if="dictionaryFailed"
                    tone="danger"
                    :text="t('base.region.levelLoadFailed')"
                    :action-text="t('common.reload')"
                    @action="retryLevelDictionary"
                  />
                </el-form-item>
                <el-form-item :label="t('base.region.sort')" prop="sort">
                  <el-input-number v-model="form.sort" :min="0" controls-position="right" />
                </el-form-item>
                <el-form-item
                  class="region-form-span-full"
                  :label="t('base.region.remark')"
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

            <div v-if="mode === 'edit' || mode === 'add-child'" class="region-form-actions">
              <el-button :disabled="operationLocked" @click="handleCancel">
                {{ t('common.cancel') }}
              </el-button>
              <el-button
                type="primary"
                :loading="submitting"
                :disabled="deleting || dictionaryFailed"
                @click="handleSubmit"
              >
                {{ t('common.save') }}
              </el-button>
            </div>
          </template>
        </section>
      </div>

      <app-dialog
        v-model="debugVisible"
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

        <detail-section
          :title="t('base.region.debugResultTitle')"
          variant="bordered"
          :columns="1"
          :divided="true"
        >
          <field-value
            :label="t('base.region.debugSelectedCode')"
            :value="debugSelectedCode"
            mono
            copyable
          />
          <field-value
            :label="t('base.region.debugSelectedPath')"
            :value="debugSelectedPath"
            copyable
          />
        </detail-section>

        <template #footer="{ close }">
          <el-button @click="close">{{ t('common.close') }}</el-button>
        </template>
      </app-dialog>
    </div>
  </page-container>
</template>

<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, ref } from 'vue';
import { onBeforeRouteLeave } from 'vue-router';
import { useI18n } from 'vue-i18n';
import { Delete, Plus, Refresh, VideoPlay } from '@element-plus/icons-vue';
import {
  ElForm,
  ElTree,
  type FormItemRule,
  type FormRules,
  type LoadFunction,
} from 'element-plus';
import { storeToRefs } from 'pinia';
import DictSelect from '@/components/dict-select/main.vue';
import AppDialog from '@/components/app-dialog/main.vue';
import DetailSection from '@/components/detail-section/main.vue';
import FieldValue from '@/components/field-value/main.vue';
import FormSection from '@/components/form-section/main.vue';
import InlineHint from '@/components/inline-hint/main.vue';
import StatusTag from '@/components/status-tag/main.vue';
import { confirmAction, showSuccessMessage, showWarningMessage } from '@/utils/feedback';
import { useFormDirty } from '@/composables/useFormDirty';
import { useRemoteDetail } from '@/composables/useRemoteDetail';
import { useRemoteOptions } from '@/composables/useRemoteOptions';
import { getDetail, getLazyTree, getRegionOptions, remove, submit } from '@/api/base/region';
import { hasActionPermission } from '@/utils/permission';
import { useUserStore } from '@/store/user';
import type { DictionaryValue } from '@/types/option';
import type { StatusTone } from '@/types/primitives';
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
const levelSelectRef = ref<InstanceType<typeof DictSelect>>();

const { dirty: formDirty, markClean } = useFormDirty(form, {
  enabled: () => mode.value === 'edit' || mode.value === 'add-child',
});

const treeProps = {
  label: 'title',
  children: 'children',
  isLeaf: 'isLeaf',
};

const detail = useRemoteDetail<RegionEntity, string>(async code => {
  const response = await getDetail<RegionEntity>(code, { silentError: true });
  return response.data.data;
});
const { loading: detailLoading } = detail;
const operationLocked = computed(() => submitting.value || deleting.value);
const hasEditableSelection = computed(
  () =>
    mode.value === 'edit' &&
    Boolean(detail.data.value) &&
    detail.data.value?.code === selectedCode.value
);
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
const modeTone = computed<StatusTone>(() => {
  if (mode.value === 'error') return 'danger';
  if (mode.value === 'edit' || mode.value === 'add-child') return 'primary';
  return 'neutral';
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

const confirmDiscardDirty = async () => {
  if (!formDirty.value) return true;
  return await confirmAction({
    title: t('common.overlayGuard.title'),
    message: t('common.overlayGuard.message'),
    type: 'warning',
    confirmText: t('common.overlayGuard.confirm'),
    cancelText: t('common.overlayGuard.cancel'),
  });
};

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
    const response = await getLazyTree<RegionTreeNode>(
      parentCode,
      isRoot ? { silentError: true } : undefined
    );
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

const refreshParentChildren = async (parentCode: string) => {
  if (!parentCode || parentCode === ROOT_CODE) return;
  const currentTreeVersion = treeVersion.value;
  try {
    const response = await getLazyTree<RegionTreeNode>(parentCode);
    if (currentTreeVersion !== treeVersion.value) return;
    const rows = normalizeTreeRows(response.data.data);
    const parentNode = treeRef.value?.getNode(parentCode);
    if (parentNode) {
      parentNode.isLeaf = rows.length === 0;
      parentNode.loaded = true;
    }
    treeRef.value?.updateKeyChildren(parentCode, rows);
    if (parentNode && rows.length > 0 && !parentNode.expanded) {
      parentNode.expand();
    }
    replaceSetValue(failedNodeCodes, parentCode, false);
  } catch {
    if (currentTreeVersion === treeVersion.value) {
      replaceSetValue(failedNodeCodes, parentCode, true);
    }
  }
};

const retryChildren = async (row: RegionTreeNode) => {
  const code = String(row.id);
  if (retryingNodeCodes.value.has(code)) return;
  replaceSetValue(retryingNodeCodes, code, true);
  try {
    await refreshParentChildren(code);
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
  markClean();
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
  markClean();
  await nextTick();
  formRef.value?.clearValidate();
};

const handleNodeClick = async (row: RegionTreeNode) => {
  if (operationLocked.value) return;
  const nextCode = String(row.id);
  if (nextCode === selectedCode.value && mode.value === 'edit') return;
  if (!(await confirmDiscardDirty())) {
    treeRef.value?.setCurrentKey(selectedCode.value || undefined);
    return;
  }
  await loadRegionDetail(nextCode);
};

const retryDetail = () => {
  if (selectedCode.value) void loadRegionDetail(selectedCode.value);
};

const openAddChild = async () => {
  if (!canAdd.value || operationLocked.value) return;
  const current = detail.data.value;
  if (mode.value !== 'edit' || !current || current.code !== selectedCode.value) {
    showWarningMessage(t('base.region.selectFirst'));
    return;
  }
  if (!(await confirmDiscardDirty())) return;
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
  markClean();
  dictionaryFailed.value = false;
  await nextTick(() => formRef.value?.clearValidate());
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
    markClean();
    dictionaryFailed.value = false;
    nextTick(() => formRef.value?.clearValidate());
  }
};

const retryLevelDictionary = () => {
  void levelSelectRef.value?.retry();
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
  markClean();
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

const handleReloadTree = async () => {
  if (operationLocked.value) return;
  if (!(await confirmDiscardDirty())) return;
  rebuildTree();
};

const handleSubmit = async () => {
  if (!formRef.value || submitting.value || deleting.value || dictionaryFailed.value) return;
  if (mode.value !== 'edit' && mode.value !== 'add-child') return;
  if (mode.value === 'add-child' && !canAdd.value) return;
  const valid = await formRef.value.validate().catch(() => false);
  if (!valid) return;

  const isAddChild = mode.value === 'add-child';
  let code = '';
  let parentCode = '';
  if (isAddChild) {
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
    ...(!isAddChild ? detail.data.value : {}),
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
    showSuccessMessage(t('common.operationSuccess'));
    markClean();
    submitting.value = false;

    if (parentCode === ROOT_CODE) {
      const node = treeRef.value?.getNode(code);
      if (node) {
        node.data.name = payload.name;
        node.data.title = payload.name;
      }
      await loadRegionDetail(code);
    } else if (isAddChild) {
      await refreshParentChildren(parentCode);
      await nextTick();
      treeRef.value?.setCurrentKey(code);
      await loadRegionDetail(code);
    } else {
      const currentNode = treeRef.value?.getNode(code);
      const hadExpandedChildren = Boolean(currentNode?.expanded);
      if (hadExpandedChildren && currentNode) {
        currentNode.data.name = payload.name;
        currentNode.data.title = payload.name;
      } else {
        await refreshParentChildren(parentCode);
        await nextTick();
        treeRef.value?.setCurrentKey(code);
      }
      await loadRegionDetail(code);
    }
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
    showWarningMessage(t('base.region.selectFirst'));
    return;
  }
  const code = current.code;
  const parentCode = current.parentCode;
  const confirmed = await confirmAction({
    title: t('base.region.deleteConfirmTitle'),
    message: t('base.region.deleteConfirm', { name: current.name }),
    type: 'warning',
    confirmText: t('common.delete'),
    cancelText: t('common.cancel'),
    danger: true,
  });
  if (
    !confirmed ||
    !canDelete.value ||
    mode.value !== 'edit' ||
    selectedCode.value !== code ||
    detail.data.value?.code !== code
  ) {
    return;
  }
  deleting.value = true;
  try {
    await remove(code);
    showSuccessMessage(t('common.operationSuccess'));
    deleting.value = false;
    clearSelectionAndForm();
    if (parentCode === ROOT_CODE) {
      const targetNode = treeRef.value?.getNode(code);
      if (targetNode) treeRef.value?.remove(targetNode);
    } else {
      await refreshParentChildren(parentCode);
    }
  } catch {
    // 接口失败时保留当前选择和表单。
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

const debugSelectedCode = computed(
  () => debugForm.value.district || debugForm.value.city || debugForm.value.province
);

const debugSelectedPath = computed(() => {
  const parts: string[] = [];
  const p = provinceState.options.value.find(item => item.code === debugForm.value.province);
  if (p) parts.push(p.name);
  const c = cityState.options.value.find(item => item.code === debugForm.value.city);
  if (c) parts.push(c.name);
  const d = districtState.options.value.find(item => item.code === debugForm.value.district);
  if (d) parts.push(d.name);
  return parts.length ? parts.join(' / ') : undefined;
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

onBeforeRouteLeave(async () => confirmDiscardDirty());

onBeforeUnmount(() => {
  treeVersion.value += 1;
  detail.clear();
  clearDebugState();
});
</script>

<style scoped lang="scss">
.region-page {
  min-width: 0;
}

.region-layout {
  display: grid;
  min-width: 0;
  grid-template-columns: minmax(280px, 34%) minmax(0, 1fr);
  gap: var(--saber-space-4);
  align-items: start;
}

.region-card {
  min-width: 0;
  padding: var(--saber-space-5) var(--saber-space-6);
  border: 1px solid var(--saber-border);
  border-radius: var(--saber-radius-surface, var(--el-border-radius-base));
  background: var(--saber-surface);
}

.region-card__header {
  display: flex;
  min-height: var(--saber-control-height);
  margin-bottom: var(--saber-space-4);
  align-items: center;
  justify-content: space-between;
  gap: var(--saber-space-3);
}

.region-card__title {
  margin: 0;
  color: var(--saber-text-primary);
  font-size: var(--saber-font-size-lg);
  font-weight: 600;
  line-height: var(--saber-line-height-tight);
  letter-spacing: 0;
}

.region-context-summary {
  margin-bottom: var(--saber-space-5);
}

.region-tree-scroll {
  min-height: 260px;
  max-height: min(680px, calc(100vh - 240px));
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

.region-tree-node__code {
  color: var(--saber-text-tertiary);
  font-size: var(--saber-font-size-xs);
}

.region-tree-node__retry {
  flex: 0 0 auto;
}

.region-form-span-full {
  grid-column: 1 / -1;
}

.region-form-actions {
  display: flex;
  margin-top: var(--saber-space-5);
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

@media (max-width: 1024px) {
  .region-layout {
    grid-template-columns: minmax(0, 1fr);
  }

  .region-tree-scroll {
    max-height: 360px;
  }
}

@media (max-width: 767px) {
  .region-card {
    padding: var(--saber-space-4);
  }
}
</style>
