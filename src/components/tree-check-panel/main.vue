<template>
  <div v-loading="loading" class="tree-check-panel">
    <div class="tree-check-panel__toolbar">
      <div class="tree-check-panel__summary">
        <div class="tree-check-panel__linkage">
          <span>{{ t('common.treeCheck.strictly') }}</span>
          <el-tooltip :content="t('common.treeCheck.strictlyTooltip')" placement="top">
            <el-icon><QuestionFilled /></el-icon>
          </el-tooltip>
          <el-switch
            :model-value="linked"
            :disabled="operationsDisabled"
            :aria-label="t('common.treeCheck.strictly')"
            @change="handleLinkedChange"
          />
        </div>
        <span class="tree-check-panel__count saber-mono">
          {{ t('common.treeCheck.selectedCount', { count: modelValue.length }) }}
        </span>
      </div>
      <div class="tree-check-panel__actions">
        <el-button size="small" :disabled="operationsDisabled" @click="expandAll">
          {{ t('common.treeCheck.expandAll') }}
        </el-button>
        <el-button size="small" :disabled="operationsDisabled" @click="collapseAll">
          {{ t('common.treeCheck.collapseAll') }}
        </el-button>
        <el-button size="small" :disabled="operationsDisabled" @click="handleCheckAll">
          {{ t('common.selectAll') }}
        </el-button>
        <el-button size="small" :disabled="operationsDisabled" @click="handleInvert">
          {{ t('common.invertSelection') }}
        </el-button>
        <el-button
          size="small"
          :disabled="operationsDisabled || modelValue.length === 0"
          @click="handleClear"
        >
          {{ t('common.clear') }}
        </el-button>
      </div>
    </div>
    <div v-if="filterable" class="tree-check-panel__search">
      <el-input
        v-model="filterText"
        clearable
        :prefix-icon="Search"
        :disabled="loading || data.length === 0"
        :placeholder="resolvedFilterPlaceholder"
      />
    </div>
    <div class="tree-check-panel__content" :style="contentStyle">
      <el-tree
        ref="treeRef"
        :data="displayData"
        :node-key="resolvedNodeKey"
        show-checkbox
        default-expand-all
        :check-strictly="!linked"
        :empty-text="resolvedEmptyText"
        :props="treeProps"
        :filter-node-method="filterNode"
        @check="handleCheck"
      />
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, ref, watch } from 'vue';
import { useI18n } from 'vue-i18n';
import { QuestionFilled, Search } from '@element-plus/icons-vue';
import { ElTree } from 'element-plus';
import type { TreeKey } from '@/types/tree';

export interface TreeCheckFieldProps {
  children?: string;
  label?: string;
  disabled?: string;
}

type TreeItem = object;
type TreeRecord = Record<string, TreeKey | string | boolean | TreeItem[] | undefined>;

interface TreeCheckPanelProps {
  modelValue: TreeKey[];
  linked: boolean;
  data: TreeItem[];
  nodeKey?: string;
  props?: TreeCheckFieldProps;
  loading?: boolean;
  disabled?: boolean;
  maxHeight?: string | number;
  emptyText?: string;
  filterable?: boolean;
  filterPlaceholder?: string;
}

const props = withDefaults(defineProps<TreeCheckPanelProps>(), {
  nodeKey: 'id',
  props: () => ({}),
  loading: false,
  disabled: false,
  maxHeight: 'min(52vh, 480px)',
  emptyText: '',
  filterable: true,
  filterPlaceholder: '',
});

const emit = defineEmits<{
  'update:modelValue': [keys: TreeKey[]];
  'update:linked': [linked: boolean];
}>();

const { t } = useI18n();
const resolvedEmptyText = computed(() => props.emptyText || t('common.treeCheck.empty'));
const resolvedFilterPlaceholder = computed(
  () => props.filterPlaceholder || t('common.treeCheck.filterPlaceholder')
);

const resolvedNodeKey = computed(() => props.nodeKey || 'id');
const childrenField = computed(() => props.props?.children || 'children');
const labelField = computed(() => props.props?.label || 'title');
const disabledField = computed(() => props.props?.disabled || 'disabled');

const treeRef = ref<InstanceType<typeof ElTree>>();
const filterText = ref('');
const syncing = ref(false);
let syncSeq = 0;
let lastEmittedKeys: TreeKey[] | null = null;
let filterTimer: ReturnType<typeof setTimeout> | undefined;

const treeProps = computed(() => {
  const dField = disabledField.value;
  return {
    children: childrenField.value,
    label: labelField.value,
    disabled: (data: TreeItem) => props.disabled || Boolean(asRecord(data)[dField]),
  };
});

const asRecord = (node: TreeItem) => node as TreeRecord;
const getNodeKey = (node: TreeItem) => asRecord(node)[resolvedNodeKey.value] as TreeKey;
const getNodeLabel = (node: TreeItem) => String(asRecord(node)[labelField.value] ?? '');
const getNodeChildren = (node: TreeItem) =>
  asRecord(node)[childrenField.value] as TreeItem[] | undefined;

const displayData = computed(() => props.data);

const operationsDisabled = computed(
  () => props.loading || props.disabled || props.data.length === 0
);
const contentStyle = computed(() => ({
  maxHeight: typeof props.maxHeight === 'number' ? `${props.maxHeight}px` : props.maxHeight,
}));

const collectKeys = (rows: TreeItem[], leavesOnly = false, keys: TreeKey[] = []) => {
  rows.forEach(row => {
    const children = getNodeChildren(row);
    const hasChildren = Boolean(children?.length);
    if (!leavesOnly || !hasChildren) keys.push(getNodeKey(row));
    if (hasChildren) collectKeys(children ?? [], leavesOnly, keys);
  });
  return keys;
};

const retainLinkedKeys = (rows: TreeItem[], checkedKeys: TreeKey[]): TreeKey[] => {
  const checkedSet = new Set(checkedKeys);
  const retained: TreeKey[] = [];

  const visit = (nodes: TreeItem[]): boolean => {
    let allSiblingsChecked = true;
    for (const node of nodes) {
      const key = getNodeKey(node);
      const children = getNodeChildren(node);
      if (children?.length) {
        const allDescendantsChecked = visit(children);
        if (!allDescendantsChecked) allSiblingsChecked = false;
      } else if (checkedSet.has(key)) {
        retained.push(key);
      } else {
        allSiblingsChecked = false;
      }
    }
    return allSiblingsChecked;
  };

  visit(rows);
  return retained;
};

const filterNode = (value: string, data: TreeItem) => {
  const keyword = value.trim().toLowerCase();
  if (!keyword) return true;
  return getNodeLabel(data).toLowerCase().includes(keyword);
};

const keysEqual = (a: TreeKey[], b: TreeKey[]) =>
  a.length === b.length && a.every((item, index) => item === b[index]);

watch(filterText, value => {
  if (filterTimer !== undefined) {
    clearTimeout(filterTimer);
    filterTimer = undefined;
  }
  filterTimer = setTimeout(() => {
    filterTimer = undefined;
    treeRef.value?.filter(value);
  }, 180);
});

const syncCheckedKeys = async (keys: TreeKey[]) => {
  const seq = ++syncSeq;
  syncing.value = true;
  try {
    await nextTick();
    if (seq !== syncSeq) return;
    treeRef.value?.setCheckedKeys(keys, false);
    await nextTick();
  } finally {
    if (seq === syncSeq) syncing.value = false;
  }
};

watch(
  () => [props.data, props.nodeKey] as const,
  () => {
    lastEmittedKeys = null;
    void syncCheckedKeys(props.modelValue);
  },
  { immediate: true }
);

watch(
  () => props.modelValue,
  nextKeys => {
    if (lastEmittedKeys && keysEqual(nextKeys, lastEmittedKeys)) {
      lastEmittedKeys = null;
      return;
    }
    lastEmittedKeys = null;
    void syncCheckedKeys(nextKeys);
  }
);

const emitKeys = (keys: TreeKey[]) => {
  lastEmittedKeys = [...keys];
  emit('update:modelValue', keys);
};

const emitCurrentKeys = () => {
  if (syncing.value) return;
  emitKeys((treeRef.value?.getCheckedKeys(false) as TreeKey[]) ?? []);
};

const handleCheck = () => emitCurrentKeys();

const handleLinkedChange = async (value: string | number | boolean) => {
  const nextLinked = Boolean(value);
  const currentChecked = (treeRef.value?.getCheckedKeys(false) as TreeKey[]) ?? [];
  const retainedKeys = nextLinked ? retainLinkedKeys(props.data, currentChecked) : currentChecked;
  emit('update:linked', nextLinked);
  await nextTick();
  await syncCheckedKeys(retainedKeys);
  emitCurrentKeys();
};

const handleCheckAll = async () => {
  const keys = collectKeys(props.data, props.linked);
  await syncCheckedKeys(keys);
  emitKeys((treeRef.value?.getCheckedKeys(false) as TreeKey[]) ?? []);
};

const handleInvert = async () => {
  const candidates = collectKeys(props.data, props.linked);
  const current = new Set((treeRef.value?.getCheckedKeys(false) as TreeKey[]) ?? []);
  await syncCheckedKeys(candidates.filter(key => !current.has(key)));
  emitKeys((treeRef.value?.getCheckedKeys(false) as TreeKey[]) ?? []);
};

const handleClear = async () => {
  await syncCheckedKeys([]);
  emitKeys([]);
};

onBeforeUnmount(() => {
  if (filterTimer !== undefined) {
    clearTimeout(filterTimer);
    filterTimer = undefined;
  }
});

const setAllExpanded = (expanded: boolean) => {
  const nodesMap = treeRef.value?.store?.nodesMap;
  if (!nodesMap) return;
  Object.values(nodesMap).forEach(node => {
    node.expanded = expanded;
  });
};

const expandAll = () => setAllExpanded(true);
const collapseAll = () => setAllExpanded(false);
</script>

<style scoped lang="scss">
@use '@/styles/variables' as vars;

.tree-check-panel {
  min-height: 220px;
  border: 1px solid var(--saber-border);
  border-radius: var(--saber-radius-control);
  background: var(--saber-surface);
}

.tree-check-panel__toolbar {
  display: flex;
  flex-wrap: wrap;
  min-height: 48px;
  padding: var(--saber-space-2) var(--saber-space-3);
  border-bottom: 1px solid var(--saber-border);
  align-items: center;
  justify-content: space-between;
  gap: var(--saber-space-2) var(--saber-space-3);
}

.tree-check-panel__summary,
.tree-check-panel__linkage,
.tree-check-panel__actions {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--saber-space-2);
}

.tree-check-panel__linkage {
  color: var(--saber-text-secondary);
}

.tree-check-panel__count {
  padding: 0 var(--saber-space-2);
  border-radius: var(--saber-radius-round);
  background: var(--saber-surface-muted);
  color: var(--saber-text-secondary);
  font-size: var(--saber-font-size-xs);
  line-height: var(--saber-line-height-tight);
}

.tree-check-panel__actions :deep(.el-button + .el-button) {
  margin-left: 0;
}

.tree-check-panel__search {
  padding: var(--saber-space-2) var(--saber-space-3);
  border-bottom: 1px solid var(--saber-border);
  background: var(--saber-surface-muted);
}

.tree-check-panel__content {
  min-height: 170px;
  padding: var(--saber-space-3);
  overflow: auto;
}

@media (max-width: #{vars.$breakpoint_sm - 1px}) {
  .tree-check-panel__toolbar {
    align-items: flex-start;
    flex-direction: column;
  }
}
</style>
