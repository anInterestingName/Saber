<template>
  <div class="user-dept-tree">
    <aside
      v-if="!isCompactViewport"
      class="user-dept-tree__desktop"
      :class="{ 'is-collapsed': collapsed }"
      :aria-label="t('system.user.deptPanelTitle')"
    >
      <div v-if="collapsed" class="user-dept-tree__rail">
        <el-tooltip :content="t('system.user.expandDeptTree')" placement="right">
          <el-button
            circle
            :icon="Expand"
            :aria-label="t('system.user.expandDeptTree')"
            @click="toggleCollapsed"
          />
        </el-tooltip>
        <span
          v-if="selectedDeptName"
          class="user-dept-tree__rail-indicator"
          :title="t('system.user.currentDeptFilter', { name: selectedDeptName })"
        />
      </div>

      <section v-else class="user-dept-tree__panel">
        <header class="user-dept-tree__header">
          <h2 class="user-dept-tree__title">{{ t('system.user.deptPanelTitle') }}</h2>
          <div class="user-dept-tree__header-actions">
            <el-tooltip :content="t('common.refresh')" placement="top">
              <el-button
                circle
                size="small"
                :icon="Refresh"
                :loading="loading"
                :aria-label="t('common.refresh')"
                @click="() => loadDepartments(true)"
              />
            </el-tooltip>
            <el-tooltip :content="t('system.user.collapseDeptTree')" placement="top">
              <el-button
                circle
                size="small"
                :icon="Fold"
                :aria-label="t('system.user.collapseDeptTree')"
                @click="toggleCollapsed"
              />
            </el-tooltip>
          </div>
        </header>

        <div class="user-dept-tree__search">
          <el-input
            v-model="filterText"
            clearable
            :prefix-icon="Search"
            :placeholder="t('system.user.deptSearchPlaceholder')"
            :disabled="loading || failed || !deptTree.length"
          />
        </div>

        <div v-if="failed" class="user-dept-tree__error">
          <el-result
            status="error"
            :title="t('system.user.deptLoadFailed')"
            :sub-title="t('common.loadFailedHint')"
          >
            <template #extra>
              <el-button type="primary" :loading="loading" @click="() => loadDepartments(true)">
                {{ t('common.reload') }}
              </el-button>
            </template>
          </el-result>
        </div>

        <div v-else v-loading="loading" class="user-dept-tree__body">
          <button
            type="button"
            class="user-dept-tree__all"
            :class="{ 'is-active': !modelValue }"
            @click="selectDepartment(undefined)"
          >
            <span>{{ t('system.user.allDepartments') }}</span>
          </button>

          <el-tree
            ref="treeRef"
            class="user-dept-tree__tree"
            :data="deptTree"
            node-key="id"
            :props="treeProps"
            highlight-current
            default-expand-all
            :expand-on-click-node="false"
            :current-node-key="modelValue || undefined"
            :filter-node-method="filterDeptNode"
            :empty-text="t('system.user.deptEmpty')"
            @node-click="handleNodeClick"
          />
        </div>
      </section>
    </aside>

    <div v-else class="user-dept-tree__mobile">
      <div class="user-dept-tree__mobile-control">
        <span class="user-dept-tree__mobile-label">{{ t('system.user.deptFilterLabel') }}</span>
        <el-tree-select
          :model-value="modelValue || undefined"
          class="user-dept-tree__mobile-select"
          :data="deptTree"
          node-key="id"
          :props="treeProps"
          check-strictly
          filterable
          clearable
          :loading="loading"
          :disabled="failed"
          :placeholder="t('system.user.allDepartments')"
          @update:model-value="handleMobileSelect"
        />
        <el-button
          v-if="failed"
          type="primary"
          link
          :loading="loading"
          @click="() => loadDepartments(true)"
        >
          {{ t('common.reload') }}
        </el-button>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue';
import { useI18n } from 'vue-i18n';
import { Expand, Fold, Refresh, Search } from '@element-plus/icons-vue';
import type { ElTree } from 'element-plus';
import { getDeptTree, type DeptRecord } from '@/api/system/dept';

interface UserDeptTreeProps {
  modelValue?: string;
  collapsed?: boolean;
}

const props = withDefaults(defineProps<UserDeptTreeProps>(), {
  modelValue: undefined,
  collapsed: false,
});

const emit = defineEmits<{
  'update:modelValue': [value: string | undefined];
  'update:collapsed': [value: boolean];
  select: [deptId: string | undefined, deptName: string | undefined];
  loaded: [tree: DeptRecord[]];
}>();

const { t } = useI18n();
const treeRef = ref<InstanceType<typeof ElTree>>();
const deptTree = ref<DeptRecord[]>([]);
const loading = ref(false);
const failed = ref(false);
const filterText = ref('');
const COMPACT_VIEWPORT_QUERY = '(max-width: 1023px)';
const mediaQueryList =
  typeof window !== 'undefined' && typeof window.matchMedia === 'function'
    ? window.matchMedia(COMPACT_VIEWPORT_QUERY)
    : undefined;
const isCompactViewport = ref(Boolean(mediaQueryList?.matches));
let filterTimer: ReturnType<typeof setTimeout> | undefined;
let requestVersion = 0;

const handleViewportMatchChange = (event?: MediaQueryListEvent) => {
  isCompactViewport.value = event ? event.matches : Boolean(mediaQueryList?.matches);
};

const treeProps = {
  label: 'title',
  children: 'children',
};

const findDeptName = (nodes: DeptRecord[], targetId?: string): string | undefined => {
  if (!targetId) return undefined;
  for (const node of nodes) {
    if (node.id === targetId) return node.deptName || node.title;
    if (node.children?.length) {
      const found = findDeptName(node.children, targetId);
      if (found) return found;
    }
  }
  return undefined;
};

const selectedDeptName = computed(() => findDeptName(deptTree.value, props.modelValue));

/** 加载左侧部门筛选树，失败仅阻断面板自身而不影响右侧用户列表。 */
const loadDepartments = async (force = false) => {
  const version = ++requestVersion;
  loading.value = true;
  failed.value = false;
  try {
    const response = await getDeptTree(undefined, { silentError: true, force });
    if (version !== requestVersion) return;
    deptTree.value = response.data.data;
    emit('loaded', response.data.data);
    await nextTick();
    treeRef.value?.setCurrentKey(props.modelValue || undefined);
    if (filterText.value.trim()) {
      treeRef.value?.filter(filterText.value);
    }
  } catch {
    if (version === requestVersion) {
      failed.value = true;
    }
  } finally {
    if (version === requestVersion) {
      loading.value = false;
    }
  }
};

const filterDeptNode = (value: string, data: DeptRecord) => {
  const keyword = value.trim().toLowerCase();
  if (!keyword) return true;
  return (
    (data.deptName || '').toLowerCase().includes(keyword) ||
    (data.fullName || '').toLowerCase().includes(keyword) ||
    (data.title || '').toLowerCase().includes(keyword)
  );
};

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

watch(isCompactViewport, compact => {
  if (compact) return;
  void nextTick(() => {
    treeRef.value?.setCurrentKey(props.modelValue || undefined);
    if (filterText.value.trim()) {
      treeRef.value?.filter(filterText.value);
    }
  });
});

watch(
  () => props.modelValue,
  value => {
    nextTick(() => {
      treeRef.value?.setCurrentKey(value || undefined);
    });
  }
);

const selectDepartment = (deptId: string | undefined, deptName?: string) => {
  const normalized = deptId || undefined;
  emit('update:modelValue', normalized);
  emit('select', normalized, deptName);
};

const handleNodeClick = (node: DeptRecord) => {
  selectDepartment(node.id, node.deptName || node.title);
};

const handleMobileSelect = (value: string | number | undefined) => {
  const deptId = value ? String(value) : undefined;
  selectDepartment(deptId, findDeptName(deptTree.value, deptId));
};

const toggleCollapsed = () => {
  emit('update:collapsed', !props.collapsed);
};

onMounted(() => {
  mediaQueryList?.addEventListener?.('change', handleViewportMatchChange);
  handleViewportMatchChange();
  void loadDepartments();
});

onBeforeUnmount(() => {
  mediaQueryList?.removeEventListener?.('change', handleViewportMatchChange);
  if (filterTimer !== undefined) {
    clearTimeout(filterTimer);
    filterTimer = undefined;
  }
});

defineExpose({
  selectedDeptName,
  reload: loadDepartments,
});
</script>

<style scoped lang="scss">
.user-dept-tree {
  min-width: 0;
}

.user-dept-tree__desktop {
  display: block;
}

.user-dept-tree__panel {
  display: flex;
  flex-direction: column;
  gap: var(--saber-space-3);
  padding: var(--saber-space-4);
  border: 1px solid var(--saber-border);
  border-radius: var(--saber-radius-surface);
  background: var(--saber-surface);
}

.user-dept-tree__rail {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: var(--saber-space-2);
  padding: var(--saber-space-3) var(--saber-space-2);
  border: 1px solid var(--saber-border);
  border-radius: var(--saber-radius-surface);
  background: var(--saber-surface);
}

.user-dept-tree__rail-indicator {
  width: 8px;
  height: 8px;
  border-radius: var(--saber-radius-round);
  background: var(--el-color-primary);
}

.user-dept-tree__header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--saber-space-2);
}

.user-dept-tree__title {
  margin: 0;
  color: var(--saber-text-primary);
  font-size: var(--saber-font-size-base);
  font-weight: 600;
  line-height: var(--saber-line-height-tight);
}

.user-dept-tree__header-actions {
  display: inline-flex;
  align-items: center;
  gap: var(--saber-space-1);
}

.user-dept-tree__search {
  min-width: 0;
}

.user-dept-tree__error {
  display: flex;
  flex-direction: column;
  align-items: stretch;
  gap: var(--saber-space-3);
}

.user-dept-tree__body {
  display: flex;
  flex-direction: column;
  gap: var(--saber-space-1);
  max-height: 540px;
  overflow: auto;
}

.user-dept-tree__all {
  display: flex;
  align-items: center;
  width: 100%;
  padding: var(--saber-space-2) var(--saber-space-3);
  border: 0;
  border-radius: var(--saber-radius-control);
  background: transparent;
  color: var(--saber-text-primary);
  font-size: var(--saber-font-size-sm);
  font-weight: 500;
  text-align: left;
  cursor: pointer;
  transition: background-color var(--saber-motion-fast), color var(--saber-motion-fast);

  &:hover {
    background: var(--saber-surface-subtle);
  }

  &.is-active {
    background: var(--saber-accent-soft);
    color: var(--saber-accent-text);
    font-weight: 600;
  }
}

.user-dept-tree__tree {
  background: transparent;
}

.user-dept-tree__mobile {
  display: block;
}

.user-dept-tree__mobile-control {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: var(--saber-space-2);
  padding: var(--saber-space-3) var(--saber-space-4);
  border: 1px solid var(--saber-border);
  border-radius: var(--saber-radius-surface);
  background: var(--saber-surface);
}

.user-dept-tree__mobile-label {
  color: var(--saber-text-secondary);
  font-size: var(--saber-font-size-sm);
  font-weight: 500;
  white-space: nowrap;
}

.user-dept-tree__mobile-select {
  flex: 1 1 220px;
  min-width: 0;
}
</style>
