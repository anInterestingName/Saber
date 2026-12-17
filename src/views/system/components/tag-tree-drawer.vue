<template>
  <detail-drawer
    v-model="visible"
    :title="
      category
        ? t('system.tag.drawerTitleWithCategory', { name: category.categoryName })
        : t('system.tag.drawerTitle')
    "
    size="xl"
    :loading="loading"
    @close="resetDrawer"
  >
    <template v-if="category">
      <detail-section
        class="tag-tree-summary"
        :title="t('system.tag.summaryTitle')"
        variant="bordered"
        :columns="2"
      >
        <field-value
          :label="t('system.tag.categoryCode')"
          :value="category.categoryCode"
          mono
          copyable
        />
        <field-value :label="t('system.tag.selectionRule')" :value="selectionRuleText" />
        <field-value :label="t('system.tag.categoryStatus')" :value="category.status">
          <status-tag
            :tone="category.status === 1 ? 'success' : 'neutral'"
            :label="
              category.statusName ||
              (category.status === 1 ? t('common.enabled') : t('common.disabled'))
            "
          />
        </field-value>
        <field-value :label="t('system.tag.tagCount')" :value="displayedTagCount" mono />
      </detail-section>

      <div class="tag-tree-toolbar">
        <el-form class="tag-tree-toolbar__filters" :model="filterForm" inline>
          <el-form-item :label="t('system.tag.filterName')">
            <el-input
              v-model="filterForm.name"
              clearable
              :placeholder="t('system.tag.filterTagNamePlaceholder')"
            />
          </el-form-item>
          <el-form-item :label="t('system.tag.filterCode')">
            <el-input
              v-model="filterForm.code"
              clearable
              :placeholder="t('system.tag.filterTagCodePlaceholder')"
            />
          </el-form-item>
          <el-form-item :label="t('system.tag.filterStatus')">
            <el-select
              v-model="filterForm.status"
              clearable
              :placeholder="t('system.tag.allStatus')"
            >
              <el-option :label="t('common.enabled')" :value="1" />
              <el-option :label="t('common.disabled')" :value="0" />
            </el-select>
          </el-form-item>
        </el-form>
        <div class="tag-tree-toolbar__actions">
          <el-button
            :icon="isAllExpanded ? Fold : Expand"
            :disabled="loading || isFiltered || !data.length"
            @click="toggleExpandAll"
          >
            {{ isAllExpanded ? t('system.common.collapseAll') : t('system.common.expandAll') }}
          </el-button>
          <el-button :icon="RefreshLeft" :disabled="!isFiltered" @click="resetFilter">
            {{ t('system.tag.resetFilter') }}
          </el-button>
          <el-button
            v-if="canCreate"
            type="primary"
            :icon="Plus"
            :disabled="!treeReady || Boolean(tagActionId)"
            @click="openAddRoot"
          >
            {{ t('system.tag.addRootTag') }}
          </el-button>
          <el-tooltip :content="t('common.refresh')" placement="top">
            <el-button
              circle
              :icon="Refresh"
              :loading="loading"
              :disabled="loading || Boolean(tagActionId)"
              :aria-label="t('system.tag.refreshTreeAria')"
              @click="loadTree"
            />
          </el-tooltip>
        </div>
      </div>

      <list-panel compact :failed="failed" :loading="loading" @retry="loadTree">
        <template #failed="{ retry }">
          <el-result
            status="error"
            :title="t('system.tag.treeLoadFailedTitle')"
            :sub-title="t('system.tag.treeLoadFailedHint')"
          >
            <template #extra>
              <el-button type="primary" :disabled="loading" @click="retry">
                {{ t('common.reload') }}
              </el-button>
            </template>
          </el-result>
        </template>

        <el-table
          :data="filteredTree"
          row-key="id"
          :expand-row-keys="tableExpandedRowKeys"
          :tree-props="{ children: 'children' }"
          @expand-change="handleTableExpandChange"
        >
          <el-table-column
            prop="tagName"
            :label="t('system.tag.tagName')"
            min-width="190"
            show-overflow-tooltip
          >
            <template #default="{ row }">
              <button
                v-if="canView"
                type="button"
                class="saber-table-link"
                @click="openView(row as TagTreeNode)"
              >
                {{ row.tagName }}
              </button>
              <span v-else>{{ row.tagName }}</span>
            </template>
          </el-table-column>
          <el-table-column :label="t('system.tag.tagCode')" min-width="170">
            <template #default="{ row }">
              <copy-chip :value="row.tagCode" :label="t('system.tag.tagCode')" plain mono />
            </template>
          </el-table-column>
          <el-table-column :label="t('system.tag.depth')" min-width="90">
            <template #default="{ row }">{{
              t('system.tag.depthValue', { depth: row.depth })
            }}</template>
          </el-table-column>
          <el-table-column prop="sort" :label="t('system.tag.sort')" min-width="90" />
          <el-table-column :label="t('common.status')" min-width="110">
            <template #default="{ row }">
              <el-switch
                v-if="canStatus"
                :model-value="row.status === 1"
                :loading="tagActionId === row.id"
                :disabled="Boolean(tagActionId) && tagActionId !== row.id"
                inline-prompt
                :active-text="t('system.tag.switchOn')"
                :inactive-text="t('system.tag.switchOff')"
                @change="value => handleStatusChange(row as TagTreeNode, Boolean(value))"
              />
              <status-tag
                v-else
                :tone="row.status === 1 ? 'success' : 'neutral'"
                :label="
                  row.statusName || (row.status === 1 ? t('common.enabled') : t('common.disabled'))
                "
              />
            </template>
          </el-table-column>
          <el-table-column
            v-if="hasAnyRowAction"
            :label="t('common.actions')"
            fixed="right"
            width="88"
            align="center"
          >
            <template #default="{ row }">
              <row-actions
                :show-view="canView"
                :show-edit="canEdit"
                :show-delete="canDelete"
                :delete-disabled="Boolean(row.children?.length)"
                :delete-disabled-reason="
                  row.children?.length ? t('system.tag.deleteDisabledHasChildren') : undefined
                "
                :actions="
                  canCreate
                    ? [{ key: 'add-child', label: t('system.tag.addChildTag'), icon: Plus }]
                    : []
                "
                :disabled="Boolean(tagActionId)"
                @view="openView(row as TagTreeNode)"
                @edit="openEdit(row as TagTreeNode)"
                @delete="handleDelete(row as TagTreeNode)"
                @action="openAddChild(row as TagTreeNode)"
              />
            </template>
          </el-table-column>

          <template #empty>
            <div class="tag-tree-empty">
              <el-empty
                :description="
                  isFiltered ? t('system.tag.emptyFilteredTags') : t('system.tag.emptyCategoryTags')
                "
                :image-size="88"
              />
              <el-button
                v-if="canCreate && !isFiltered"
                type="primary"
                :icon="Plus"
                @click="openAddRoot"
              >
                {{ t('system.tag.addRootTag') }}
              </el-button>
            </div>
          </template>
        </el-table>
      </list-panel>
    </template>
  </detail-drawer>

  <tag-editor-dialog
    v-if="category"
    v-model="editorVisible"
    :mode="editorMode"
    :category-id="category.id"
    :category-code="category.categoryCode"
    :category-name="category.categoryName"
    :tag-id="editorTagId"
    :parent-id="editorParentId"
    :tree="data"
    :tree-ready="treeReady"
    :tree-loading="loading"
    :can-create="canCreate"
    :can-edit="canEdit"
    @retry-tree="loadTree"
    @saved="handleEditorSaved"
  />
</template>

<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import { useI18n } from 'vue-i18n';
import { Expand, Fold, Plus, Refresh, RefreshLeft } from '@element-plus/icons-vue';
import DetailDrawer from '@/components/detail-drawer/main.vue';
import DetailSection from '@/components/detail-section/main.vue';
import FieldValue from '@/components/field-value/main.vue';
import ListPanel from '@/components/list-panel/main.vue';
import CopyChip from '@/components/copy-chip/main.vue';
import StatusTag from '@/components/status-tag/main.vue';
import RowActions from '@/components/row-actions/main.vue';
import TagEditorDialog from './tag-editor-dialog.vue';
import { BladeBusinessError } from '@/axios';
import { useTreeList } from '@/composables/useTreeList';
import { confirmAction, showSuccessMessage, showWarningMessage } from '@/utils/feedback';
import {
  changeTagStatus,
  getTagTree,
  removeTag,
  type TagCategoryListItem,
  type TagTreeNode,
} from '@/api/system/tag';
import type { CrudMode } from '@/types/crud';
import {
  collectExpandableIds,
  countTagTreeNodes,
  filterTagTree,
  hasTagTreeFilter,
  type TagTreeFilter,
} from '../tagTree';

interface TagTreeDrawerProps {
  modelValue: boolean;
  category: TagCategoryListItem | null;
  canView?: boolean;
  canCreate?: boolean;
  canEdit?: boolean;
  canDelete?: boolean;
  canStatus?: boolean;
}

interface TagTreeQuery {
  categoryId: string;
}

const props = withDefaults(defineProps<TagTreeDrawerProps>(), {
  canView: false,
  canCreate: false,
  canEdit: false,
  canDelete: false,
  canStatus: false,
});

const emit = defineEmits<{
  'update:modelValue': [visible: boolean];
  changed: [];
}>();

const { t } = useI18n();
const createInitialFilter = (): TagTreeFilter => ({});
const filterForm = ref<TagTreeFilter>(createInitialFilter());
const treeReady = ref(false);
const tagActionId = ref('');
const editorVisible = ref(false);
const editorMode = ref<CrudMode>('add');
const editorTagId = ref<string>();
const editorParentId = ref('0');
let latestTreeRequest = 0;

const visible = computed({
  get: () => props.modelValue,
  set: value => emit('update:modelValue', value),
});
const selectionRuleText = computed(() => {
  if (!props.category) return '—';
  return props.category.selectionMode === 1
    ? t('system.tag.singleSelect')
    : t('system.tag.multiSelectLimit', { count: props.category.maxSelectCount });
});
const hasAnyRowAction = computed(
  () => props.canView || props.canCreate || props.canEdit || props.canDelete
);

type TagTreeResponse = Awaited<ReturnType<typeof getTagTree>>;
const {
  data,
  query,
  loading,
  failed,
  expandedRowKeys,
  isAllExpanded,
  search,
  handleExpandChange,
  toggleExpandAll,
} = useTreeList<TagTreeNode, TagTreeQuery, TagTreeResponse>({
  fetcher: treeQuery => getTagTree(treeQuery.categoryId),
  resolveResponse: response => response.data.data,
  createInitialQuery: () => ({ categoryId: '' }),
});

const isFiltered = computed(() => hasTagTreeFilter(filterForm.value));
const filteredTree = computed(() => filterTagTree(data.value, filterForm.value));
const tableExpandedRowKeys = computed(() =>
  isFiltered.value ? collectExpandableIds(filteredTree.value) : expandedRowKeys.value.map(String)
);
const displayedTagCount = computed(() =>
  treeReady.value ? countTagTreeNodes(data.value) : props.category?.tagCount ?? 0
);

const loadTree = async () => {
  if (!props.category) return;
  const request = ++latestTreeRequest;
  const categoryId = props.category.id;
  treeReady.value = false;
  await search({ categoryId });
  if (request === latestTreeRequest && props.modelValue && props.category?.id === categoryId) {
    treeReady.value = !failed.value;
  }
};

const resetFilter = () => {
  filterForm.value = createInitialFilter();
};

const handleTableExpandChange = (row: TagTreeNode, expanded: boolean | TagTreeNode[]) => {
  const isExpanded = Array.isArray(expanded) ? expanded.some(item => item.id === row.id) : expanded;
  handleExpandChange(row, isExpanded);
};

const openEditor = (mode: CrudMode, tagId?: string, parentId = '0') => {
  if (!treeReady.value && mode !== 'view') return;
  editorMode.value = mode;
  editorTagId.value = tagId;
  editorParentId.value = parentId;
  editorVisible.value = true;
};
const openAddRoot = () => openEditor('add');
const openAddChild = (row: TagTreeNode) => openEditor('add', undefined, row.id);
const openView = (row: TagTreeNode) => openEditor('view', row.id);
const openEdit = (row: TagTreeNode) => openEditor('edit', row.id);

const recoverActionError = async (error: object) => {
  if (!(error instanceof BladeBusinessError)) return;
  if (error.code === 48101) {
    visible.value = false;
    emit('changed');
  } else if (error.code === 48102 || error.code === 48112) {
    if (error.code === 48112) showWarningMessage(t('system.tag.treeRefreshedNotice'));
    await loadTree();
  }
};

const handleStatusChange = async (row: TagTreeNode, enabled: boolean) => {
  if (!props.canStatus || tagActionId.value) return;
  const nextStatus = enabled ? 1 : 0;
  if (nextStatus === row.status) return;

  const confirmed = await confirmAction({
    title: enabled ? t('system.tag.enableTagTitle') : t('system.tag.disableTagTitle'),
    message: enabled ? t('system.tag.enableTagConfirm') : t('system.tag.disableTagConfirm'),
    type: 'warning',
    danger: !enabled,
    confirmText: enabled ? t('common.enabled') : t('common.disabled'),
  });
  if (!confirmed) return;

  tagActionId.value = row.id;
  try {
    await changeTagStatus({ id: row.id, status: nextStatus, lockVersion: row.lockVersion });
    await loadTree();
    emit('changed');
    showSuccessMessage(t('system.tag.statusUpdateSuccess'));
  } catch (error) {
    await recoverActionError(
      error instanceof Error ? error : new Error(t('system.tag.statusUpdateFailed'))
    );
  } finally {
    tagActionId.value = '';
  }
};

const handleDelete = async (row: TagTreeNode) => {
  if (!props.canDelete || tagActionId.value) return;
  if (row.children?.length) {
    showWarningMessage(t('system.tag.deleteChildTagsFirst'));
    return;
  }

  const confirmed = await confirmAction({
    title: t('system.tag.deleteTagTitle'),
    message: t('system.tag.deleteTagConfirm', { name: row.tagName }),
    type: 'warning',
    danger: true,
    confirmText: t('common.delete'),
  });
  if (!confirmed) return;

  tagActionId.value = row.id;
  try {
    await removeTag({ id: row.id, lockVersion: row.lockVersion });
    await loadTree();
    emit('changed');
    showSuccessMessage(t('common.deleteSuccess'));
  } catch (error) {
    await recoverActionError(
      error instanceof Error ? error : new Error(t('system.tag.deleteFailed'))
    );
  } finally {
    tagActionId.value = '';
  }
};

const handleEditorSaved = async () => {
  await loadTree();
  emit('changed');
};

const prepareDrawer = () => {
  editorVisible.value = false;
  editorTagId.value = undefined;
  editorParentId.value = '0';
  filterForm.value = createInitialFilter();
  expandedRowKeys.value = [];
  query.value = { categoryId: props.category?.id ?? '' };
  void loadTree();
};

watch(
  () => [props.modelValue, props.category?.id],
  ([drawerVisible]) => {
    if (drawerVisible) prepareDrawer();
  }
);

function resetDrawer() {
  latestTreeRequest += 1;
  editorVisible.value = false;
  editorTagId.value = undefined;
  editorParentId.value = '0';
  filterForm.value = createInitialFilter();
  data.value = [];
  expandedRowKeys.value = [];
  treeReady.value = false;
}
</script>

<style scoped lang="scss">
.tag-tree-summary {
  margin-bottom: var(--saber-space-5);
}

.tag-tree-toolbar {
  display: flex;
  min-width: 0;
  margin-bottom: var(--saber-space-4);
  align-items: flex-start;
  justify-content: space-between;
  gap: var(--saber-space-4);
}

.tag-tree-toolbar__filters {
  display: flex;
  min-width: 0;
  flex: 1 1 auto;
  flex-wrap: wrap;
  gap: var(--saber-space-3);

  :deep(.el-form-item) {
    width: min(210px, 100%);
    margin-right: 0;
    margin-bottom: 0;
  }
}

.tag-tree-toolbar__actions {
  display: flex;
  flex: 0 0 auto;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--saber-space-2);

  :deep(.el-button + .el-button) {
    margin-left: 0;
  }
}

.tag-tree-empty {
  padding: var(--saber-space-4) 0 var(--saber-space-6);
  text-align: center;
}

:deep(.el-select) {
  width: 100%;
}

@media (max-width: 767px) {
  .tag-tree-toolbar {
    flex-direction: column;
  }

  .tag-tree-toolbar__filters,
  .tag-tree-toolbar__actions {
    width: 100%;
  }
}
</style>
