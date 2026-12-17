<template>
  <page-container
    layout="workspace"
    :title="t('system.tag.title')"
    :description="t('system.tag.description')"
    :show-breadcrumb="false"
  >
    <div class="tag-management-page">
      <search-panel
        :model="searchForm"
        :loading="loading"
        @search="handleSearch"
        @reset="handleReset"
      >
        <el-col :xs="24" :sm="12" :md="6">
          <el-form-item :label="t('system.tag.filterName')" prop="name">
            <el-input
              v-model="searchForm.name"
              clearable
              :placeholder="t('system.tag.filterNamePlaceholder')"
            />
          </el-form-item>
        </el-col>
        <el-col :xs="24" :sm="12" :md="6">
          <el-form-item :label="t('system.tag.filterCode')" prop="code">
            <el-input
              v-model="searchForm.code"
              clearable
              :placeholder="t('system.tag.filterCodePlaceholder')"
            />
          </el-form-item>
        </el-col>
        <el-col :xs="24" :sm="12" :md="6">
          <el-form-item :label="t('system.tag.filterStatus')" prop="status">
            <el-select
              v-model="searchForm.status"
              clearable
              :placeholder="t('system.tag.allStatus')"
            >
              <el-option :label="t('common.enabled')" :value="1" />
              <el-option :label="t('common.disabled')" :value="0" />
            </el-select>
          </el-form-item>
        </el-col>
      </search-panel>

      <list-panel :failed="failed" :loading="loading" @retry="refreshCategories">
        <template v-if="canCategoryAdd" #actions>
          <el-button
            type="primary"
            :icon="Plus"
            :disabled="Boolean(categoryActionId)"
            @click="openCategoryDialog('add')"
          >
            {{ t('system.tag.addCategory') }}
          </el-button>
        </template>
        <template #tools>
          <el-tooltip :content="t('common.refresh')" placement="top">
            <el-button
              circle
              :icon="Refresh"
              :loading="loading"
              :disabled="Boolean(categoryActionId)"
              :aria-label="t('system.tag.refreshListAria')"
              @click="refreshCategories"
            />
          </el-tooltip>
        </template>

        <el-table v-loading="loading" :data="data" row-key="id">
          <el-table-column
            prop="categoryName"
            :label="t('system.tag.categoryName')"
            min-width="180"
            show-overflow-tooltip
          >
            <template #default="{ row }">
              <button
                v-if="canCategoryView"
                type="button"
                class="saber-table-link"
                @click="openCategoryDialog('view', row as TagCategoryListItem)"
              >
                {{ row.categoryName }}
              </button>
              <span v-else>{{ row.categoryName }}</span>
            </template>
          </el-table-column>
          <el-table-column :label="t('system.tag.categoryCode')" min-width="170">
            <template #default="{ row }">
              <copy-chip
                :value="row.categoryCode"
                :label="t('system.tag.categoryCode')"
                plain
                mono
              />
            </template>
          </el-table-column>
          <el-table-column :label="t('system.tag.selectionRule')" min-width="150">
            <template #default="{ row }">{{
              getSelectionRule(row as TagCategoryListItem)
            }}</template>
          </el-table-column>
          <el-table-column :label="t('system.tag.tagCount')" min-width="110">
            <template #default="{ row }">
              <el-button
                v-if="canTagView"
                type="primary"
                link
                class="saber-mono"
                :disabled="Boolean(categoryActionId)"
                @click="openTagDrawer(row as TagCategoryListItem)"
              >
                {{ row.tagCount }}
              </el-button>
              <span v-else class="saber-mono">{{ row.tagCount }}</span>
            </template>
          </el-table-column>
          <el-table-column prop="sort" :label="t('system.tag.sort')" min-width="90" />
          <el-table-column :label="t('common.status')" min-width="110">
            <template #default="{ row }">
              <el-switch
                v-if="canCategoryStatus"
                :model-value="row.status === 1"
                :loading="categoryActionId === row.id"
                :disabled="Boolean(categoryActionId) && categoryActionId !== row.id"
                inline-prompt
                :active-text="t('system.tag.switchOn')"
                :inactive-text="t('system.tag.switchOff')"
                @change="value => handleStatusChange(row as TagCategoryListItem, Boolean(value))"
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
          <el-table-column prop="updateTime" :label="t('system.tag.updateTime')" min-width="170">
            <template #default="{ row }">
              <span class="saber-mono">{{ formatTime(row.updateTime) }}</span>
            </template>
          </el-table-column>
          <el-table-column
            v-if="hasAnyCategoryRowAction"
            :label="t('common.actions')"
            fixed="right"
            width="96"
            align="center"
          >
            <template #default="{ row }">
              <row-actions
                :show-view="canCategoryView"
                :show-edit="canCategoryEdit"
                :show-delete="canCategoryDelete"
                :delete-disabled="row.tagCount > 0"
                :delete-disabled-reason="
                  row.tagCount > 0
                    ? t('system.tag.deleteDisabledHasTags', { count: row.tagCount })
                    : undefined
                "
                :actions="
                  canTagView
                    ? [{ key: 'manage-tags', label: t('system.tag.manageTags'), icon: CollectionTag }]
                    : []
                "
                :disabled="Boolean(categoryActionId)"
                @view="openCategoryDialog('view', row as TagCategoryListItem)"
                @edit="openCategoryDialog('edit', row as TagCategoryListItem)"
                @delete="handleDelete(row as TagCategoryListItem)"
                @action="openTagDrawer(row as TagCategoryListItem)"
              />
            </template>
          </el-table-column>

          <template #empty>
            <div class="tag-category-empty">
              <el-empty :description="t('system.tag.emptyCategories')" :image-size="88" />
              <el-button
                v-if="canCategoryAdd"
                type="primary"
                :icon="Plus"
                @click="openCategoryDialog('add')"
              >
                {{ t('system.tag.addCategory') }}
              </el-button>
            </div>
          </template>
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

      <tag-category-dialog
        v-model="categoryDialogVisible"
        :mode="categoryDialogMode"
        :category-id="categoryDialogId"
        :can-create="canCategoryAdd"
        :can-edit="canCategoryEdit"
        @saved="handleCategorySaved"
      />

      <tag-tree-drawer
        v-model="tagDrawerVisible"
        :category="selectedCategory"
        :can-view="canTagView"
        :can-create="canTagAdd"
        :can-edit="canTagEdit"
        :can-delete="canTagDelete"
        :can-status="canTagStatus"
        @changed="refreshCategories"
      />
    </div>
  </page-container>
</template>

<script setup lang="ts">
import { computed, onMounted, ref } from 'vue';
import { useI18n } from 'vue-i18n';
import { storeToRefs } from 'pinia';
import { CollectionTag, Plus, Refresh } from '@element-plus/icons-vue';
import dayjs from 'dayjs';
import PageContainer from '@/components/page-container/main.vue';
import SearchPanel from '@/components/search-panel/main.vue';
import ListPanel from '@/components/list-panel/main.vue';
import ListPagination from '@/components/list-pagination/main.vue';
import CopyChip from '@/components/copy-chip/main.vue';
import StatusTag from '@/components/status-tag/main.vue';
import RowActions from '@/components/row-actions/main.vue';
import TagCategoryDialog from './components/tag-category-dialog.vue';
import TagTreeDrawer from './components/tag-tree-drawer.vue';
import { BladeBusinessError } from '@/axios';
import { useCrudPermission } from '@/composables/useCrudPermission';
import { usePagedList } from '@/composables/usePagedList';
import { useUserStore } from '@/store/user';
import { hasActionPermission } from '@/utils/permission';
import { confirmAction, showSuccessMessage, showWarningMessage } from '@/utils/feedback';
import {
  changeTagCategoryStatus,
  getTagCategoryList,
  removeTagCategory,
  type TagCategoryListItem,
  type TagCategoryQuery,
} from '@/api/system/tag';
import type { CrudMode } from '@/types/crud';
import type { PaginationChange } from '@/types/list';

type TagCategoryListResponse = Awaited<ReturnType<typeof getTagCategoryList>>;

const { t } = useI18n();
const createInitialQuery = (): TagCategoryQuery => ({});
const searchForm = ref<TagCategoryQuery>(createInitialQuery());
const categoryDialogVisible = ref(false);
const categoryDialogMode = ref<CrudMode>('add');
const categoryDialogId = ref<string>();
const tagDrawerVisible = ref(false);
const selectedCategory = ref<TagCategoryListItem | null>(null);
const categoryActionId = ref('');

const { permission, isAdmin } = storeToRefs(useUserStore());
const {
  add: canCategoryAdd,
  view: canCategoryView,
  edit: canCategoryEdit,
  delete: canCategoryDelete,
} = useCrudPermission('tag_category', {
  add: 'system:tag-category:create',
  view: 'system:tag-category:view',
  edit: 'system:tag-category:edit',
  delete: 'system:tag-category:delete',
});
const {
  add: canTagAdd,
  view: canTagView,
  edit: canTagEdit,
  delete: canTagDelete,
} = useCrudPermission('tag', {
  add: 'system:tag:create',
  view: 'system:tag:view',
  edit: 'system:tag:edit',
  delete: 'system:tag:delete',
});
const canCategoryStatus = computed(() =>
  hasActionPermission(permission.value, 'system:tag-category:status', isAdmin.value)
);
const canTagStatus = computed(() =>
  hasActionPermission(permission.value, 'system:tag:status', isAdmin.value)
);
const hasAnyCategoryRowAction = computed(
  () =>
    canCategoryView.value || canCategoryEdit.value || canCategoryDelete.value || canTagView.value
);

const { data, page, loading, failed, load, search, reset, refresh } = usePagedList<
  TagCategoryListItem,
  TagCategoryQuery,
  TagCategoryListResponse
>({
  fetcher: (current, size, query) => getTagCategoryList(current, size, query),
  resolveResponse: response => ({
    records: response.data.data.records,
    total: response.data.data.total,
  }),
  createInitialQuery,
});

const formatTime = (value?: string) => (value ? dayjs(value).format('YYYY-MM-DD HH:mm:ss') : '—');
const getSelectionRule = (row: TagCategoryListItem) =>
  row.selectionMode === 1
    ? t('system.tag.singleSelect')
    : t('system.tag.multiSelectLimit', { count: row.maxSelectCount });

const handleSearch = () => {
  void search({
    name: searchForm.value.name?.trim() || undefined,
    code: searchForm.value.code?.trim().toLowerCase() || undefined,
    status: searchForm.value.status,
  });
};

const handleReset = () => {
  searchForm.value = createInitialQuery();
  void reset();
};

const handlePageChange = (nextPage: PaginationChange) => {
  page.value = { ...page.value, ...nextPage };
  void load();
};

const syncSelectedCategory = () => {
  if (!selectedCategory.value) return;
  const latest = data.value.find(item => item.id === selectedCategory.value?.id);
  if (latest) selectedCategory.value = latest;
  else {
    selectedCategory.value = null;
    tagDrawerVisible.value = false;
  }
};

const refreshCategories = async () => {
  await refresh();
  syncSelectedCategory();
};

const openCategoryDialog = (mode: CrudMode, row?: TagCategoryListItem) => {
  categoryDialogMode.value = mode;
  categoryDialogId.value = row?.id;
  categoryDialogVisible.value = true;
};

const handleCategorySaved = () => void refreshCategories();

const openTagDrawer = (row: TagCategoryListItem) => {
  if (!canTagView.value) return;
  selectedCategory.value = row;
  tagDrawerVisible.value = true;
};

const recoverCategoryError = async (error: object) => {
  if (!(error instanceof BladeBusinessError)) return;
  if (error.code === 48101 || error.code === 48112) {
    if (error.code === 48112) showWarningMessage(t('system.tag.categoryRefreshedNotice'));
    await refreshCategories();
  }
};

const handleStatusChange = async (row: TagCategoryListItem, enabled: boolean) => {
  if (!canCategoryStatus.value || categoryActionId.value) return;
  const nextStatus = enabled ? 1 : 0;
  if (nextStatus === row.status) return;

  const confirmed = await confirmAction({
    title: enabled ? t('system.tag.enableCategoryTitle') : t('system.tag.disableCategoryTitle'),
    message: enabled
      ? t('system.tag.enableCategoryConfirm')
      : t('system.tag.disableCategoryConfirm'),
    type: 'warning',
    danger: !enabled,
    confirmText: enabled ? t('common.enabled') : t('common.disabled'),
  });
  if (!confirmed) return;

  categoryActionId.value = row.id;
  try {
    await changeTagCategoryStatus({
      id: row.id,
      status: nextStatus,
      lockVersion: row.lockVersion,
    });
    await refreshCategories();
    showSuccessMessage(t('system.tag.statusUpdateSuccess'));
  } catch (error) {
    await recoverCategoryError(
      error instanceof Error ? error : new Error(t('system.tag.statusUpdateFailed'))
    );
  } finally {
    categoryActionId.value = '';
  }
};

const handleDelete = async (row: TagCategoryListItem) => {
  if (!canCategoryDelete.value || categoryActionId.value) return;
  if (row.tagCount > 0) {
    showWarningMessage(t('system.tag.deleteTagsFirst'));
    return;
  }

  const confirmed = await confirmAction({
    title: t('system.tag.deleteCategoryTitle'),
    message: t('system.tag.deleteCategoryConfirm', { name: row.categoryName }),
    type: 'warning',
    danger: true,
    confirmText: t('common.delete'),
  });
  if (!confirmed) return;

  categoryActionId.value = row.id;
  try {
    await removeTagCategory({ id: row.id, lockVersion: row.lockVersion });
    await refreshCategories();
    showSuccessMessage(t('common.deleteSuccess'));
  } catch (error) {
    await recoverCategoryError(
      error instanceof Error ? error : new Error(t('system.tag.deleteFailed'))
    );
  } finally {
    categoryActionId.value = '';
  }
};

onMounted(() => void load());
</script>

<style scoped lang="scss">
.tag-management-page {
  min-width: 0;
}

.tag-category-empty {
  padding: var(--saber-space-4) 0 var(--saber-space-6);
  text-align: center;
}

:deep(.el-select) {
  width: 100%;
}
</style>
