<template>
  <search-panel :model="filters" :loading="loading" @search="handleSearch" @reset="handleReset">
    <el-col :xs="24" :sm="12" :md="8">
      <el-form-item :label="t('commerce.category.name')">
        <el-input
          v-model.trim="filters.keyword"
          clearable
          :placeholder="t('commerce.category.searchPlaceholder')"
        />
      </el-form-item>
    </el-col>
    <el-col :xs="24" :sm="12" :md="8">
      <el-form-item :label="t('common.status')">
        <el-select v-model="filters.status">
          <el-option :label="t('commerce.product.allStatuses')" :value="0" />
          <el-option :label="t('common.enabled')" :value="1" />
          <el-option :label="t('common.disabled')" :value="2" />
        </el-select>
      </el-form-item>
    </el-col>
  </search-panel>

  <list-panel :title="t('commerce.category.listTitle')" :failed="loadFailed" :loading="loading" @retry="load">
    <template #tools>
      <el-button :disabled="loading || !treeNodes.length" @click="toggleExpandAll">
        {{ allExpanded ? t('commerce.category.collapseAll') : t('commerce.category.expandAll') }}
      </el-button>
    </template>

    <el-table
      v-loading="loading"
      :data="filteredTree"
      row-key="id"
      :expand-row-keys="expandedRowKeys"
      :tree-props="{ children: 'children' }"
      @expand-change="handleExpandChange"
    >
      <el-table-column prop="name" :label="t('commerce.category.name')" min-width="220" show-overflow-tooltip />
      <el-table-column prop="path" :label="t('commerce.category.path')" min-width="220" show-overflow-tooltip />
      <el-table-column :label="t('commerce.category.stats')" min-width="180">
        <template #default="{ row }">
          <span class="category-stats saber-mono">
            {{ t('commerce.category.childCount', { count: row.children.length }) }}
            ·
            {{ t('commerce.category.productCount', { count: row.totalProductCount }) }}
          </span>
        </template>
      </el-table-column>
      <el-table-column prop="sort" :label="t('commerce.common.sort')" min-width="100" />
      <el-table-column :label="t('common.status')" min-width="100">
        <template #default="{ row }">
          <status-tag
            :type="row.status === 1 ? 'success' : 'info'"
            :label="row.status === 1 ? t('common.enabled') : t('common.disabled')"
          />
        </template>
      </el-table-column>
      <el-table-column :label="t('common.actions')" width="220" fixed="right" align="center">
        <template #default="{ row }">
          <row-actions
            :show-edit="canEdit"
            :show-delete="canDelete"
            :disabled="busy"
            :max-inline="2"
            :actions="rowCustomActions()"
            @edit="openForm(row as Category)"
            @delete="remove(row as Category)"
            @action="key => handleRowAction(key, row as Category)"
          />
        </template>
      </el-table-column>
    </el-table>
  </list-panel>

  <category-form-dialog
    ref="formDialogRef"
    :categories="categories"
    :can-edit="canEdit"
    @saved="handleSaved"
  />
</template>

<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue';
import { useI18n } from 'vue-i18n';
import { Plus, View } from '@element-plus/icons-vue';
import { getCategories, removeCategory, type Category } from '@/api/commerce/catalog';
import ListPanel from '@/components/list-panel/main.vue';
import RowActions from '@/components/row-actions/main.vue';
import SearchPanel from '@/components/search-panel/main.vue';
import StatusTag from '@/components/status-tag/main.vue';
import { useCommerceAction, useConfirmedAction } from '../adminSupport';
import { buildCategoryTree, filterCategoryTree, type CategoryTreeNode } from '../categoryTree';
import CategoryFormDialog from './category-form-dialog.vue';

const props = withDefaults(
  defineProps<{
    catalogVersion?: number;
  }>(),
  {
    catalogVersion: 0,
  }
);

const emit = defineEmits<{
  viewProducts: [categoryId: string];
  categoriesChanged: [];
  'update:header-state': [state: { loading: boolean; busy: boolean }];
}>();

const { t } = useI18n();
const canView = useCommerceAction('catalog:view');
const canEdit = useCommerceAction('catalog:edit');
const canDelete = useCommerceAction('catalog:delete');
const { busy, run } = useConfirmedAction();

const categories = ref<Category[]>([]);
const loading = ref(false);
const loadFailed = ref(false);
const filters = ref({ keyword: '', status: 0 });
const appliedFilters = ref({ keyword: '', status: 0 });
const expandedRowKeys = ref<string[]>([]);
const formDialogRef = ref<InstanceType<typeof CategoryFormDialog>>();

const treeIndex = computed(() => buildCategoryTree(categories.value));
const treeNodes = computed(() => treeIndex.value.roots);
const filteredTree = computed(() =>
  filterCategoryTree(treeNodes.value, appliedFilters.value.keyword, appliedFilters.value.status)
);
const parentIds = computed(() =>
  categories.value
    .filter(item => (treeIndex.value.byId.get(item.id)?.children.length ?? 0) > 0)
    .map(item => item.id)
);
const allExpanded = computed(
  () => parentIds.value.length > 0 && parentIds.value.every(id => expandedRowKeys.value.includes(id))
);

const load = async () => {
  if (!canView.value || loading.value) return;
  loading.value = true;
  loadFailed.value = false;
  try {
    categories.value = (await getCategories()).records;
    if (expandedRowKeys.value.length === 0) {
      expandedRowKeys.value = parentIds.value;
    }
  } catch {
    loadFailed.value = true;
  } finally {
    loading.value = false;
  }
};

const handleSearch = () => {
  appliedFilters.value = { ...filters.value };
  if (appliedFilters.value.keyword || appliedFilters.value.status) {
    expandedRowKeys.value = parentIds.value;
  }
};

const handleReset = () => {
  filters.value = { keyword: '', status: 0 };
  appliedFilters.value = { keyword: '', status: 0 };
  expandedRowKeys.value = parentIds.value;
};

const handleExpandChange = (row: CategoryTreeNode, expandedOrRows: boolean | CategoryTreeNode[]) => {
  if (Array.isArray(expandedOrRows)) {
    expandedRowKeys.value = expandedOrRows.map(item => item.id);
    return;
  }
  if (expandedOrRows) {
    if (!expandedRowKeys.value.includes(row.id)) {
      expandedRowKeys.value = [...expandedRowKeys.value, row.id];
    }
  } else {
    expandedRowKeys.value = expandedRowKeys.value.filter(id => id !== row.id);
  }
};

const toggleExpandAll = () => {
  expandedRowKeys.value = allExpanded.value ? [] : [...parentIds.value];
};

const openForm = (row?: Category, parentId = '') => {
  formDialogRef.value?.open(row, parentId);
};

const rowCustomActions = () => {
  const list = [{ key: 'view-products', label: t('commerce.category.viewProducts'), icon: View }];
  if (canEdit.value) {
    list.push({ key: 'add-child', label: t('commerce.category.addChild'), icon: Plus });
  }
  return list;
};

const handleRowAction = (key: string, row: Category) => {
  if (key === 'view-products') {
    emit('viewProducts', row.id);
  } else if (key === 'add-child') {
    openForm(undefined, row.id);
  }
};

const handleSaved = async () => {
  await load();
  emit('categoriesChanged');
};

const remove = (row: Category) => {
  if (!canDelete.value) return;
  return run(t('commerce.category.deleteConfirm', { name: row.name }), async () => {
    await removeCategory(row);
    await load();
    emit('categoriesChanged');
  });
};

watch(
  () => props.catalogVersion,
  () => {
    void load();
  }
);

watch(
  () => [loading.value, busy.value] as const,
  ([nextLoading, nextBusy]) => {
    emit('update:header-state', { loading: nextLoading, busy: nextBusy });
  },
  { immediate: true }
);

onMounted(load);

defineExpose({
  openCreate: () => openForm(),
  reload: load,
});
</script>

<style scoped lang="scss">
.category-stats {
  color: var(--saber-text-secondary);
  font-size: var(--saber-font-size-xs);
}
</style>
