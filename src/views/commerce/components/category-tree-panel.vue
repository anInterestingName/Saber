<template>
  <aside
    class="category-tree-panel"
    :class="{ 'category-tree-panel--collapsed': collapsed }"
    :aria-label="t('commerce.category.treeTitle')"
  >
    <div v-if="collapsed" class="category-tree-panel__rail">
      <el-tooltip :content="t('commerce.category.expandTree')" placement="right">
        <el-button
          circle
          size="small"
          :icon="ArrowRight"
          :aria-label="t('commerce.category.expandTree')"
          @click="emit('update:collapsed', false)"
        />
      </el-tooltip>
      <span class="category-tree-panel__rail-title">{{ t('commerce.category.treeTitle') }}</span>
    </div>

    <template v-else>
      <header class="category-tree-panel__header">
        <span class="category-tree-panel__title">{{ t('commerce.category.treeTitle') }}</span>
        <div class="category-tree-panel__header-actions">
          <el-tooltip v-if="canEdit" :content="t('commerce.category.addRoot')" placement="top">
            <el-button
              circle
              size="small"
              :icon="Plus"
              :disabled="busy"
              :aria-label="t('commerce.category.addRoot')"
              @click="emit('addRoot')"
            />
          </el-tooltip>
          <el-tooltip :content="t('commerce.category.collapseTree')" placement="top">
            <el-button
              circle
              size="small"
              :icon="ArrowLeft"
              :aria-label="t('commerce.category.collapseTree')"
              @click="emit('update:collapsed', true)"
            />
          </el-tooltip>
        </div>
      </header>

      <div class="category-tree-panel__controls">
        <el-input
          v-model.trim="keyword"
          size="small"
          clearable
          :prefix-icon="Search"
          :placeholder="t('commerce.category.searchPlaceholder')"
        />
        <div class="category-tree-panel__descendants-row">
          <el-checkbox
            :model-value="includeDescendants"
            size="small"
            @update:model-value="val => emit('update:includeDescendants', Boolean(val))"
          >
            {{ t('commerce.category.includeDescendants') }}
          </el-checkbox>
        </div>
      </div>

      <div class="category-tree-panel__body">
        <button
          type="button"
          class="category-tree-panel__all-btn"
          :class="{ 'is-active': selectedId === '' }"
          @click="emit('select', '')"
        >
          <span>{{ t('commerce.category.allCategories') }}</span>
          <span class="category-tree-panel__count saber-mono">{{ totalProducts }}</span>
        </button>

        <el-tree
          v-if="treeNodes.length"
          ref="treeRef"
          :data="treeNodes"
          node-key="id"
          :props="{ label: 'name', children: 'children' }"
          :current-node-key="selectedId"
          :expand-on-click-node="false"
          :filter-node-method="filterNode"
          default-expand-all
          highlight-current
          @node-click="node => emit('select', node.id)"
        >
          <template #default="{ data }">
            <div class="category-tree-panel__node">
              <span class="category-tree-panel__node-label" :title="data.path">{{
                data.name
              }}</span>
              <el-tag
                v-if="data.status === 2"
                size="small"
                type="info"
                effect="plain"
                class="category-tree-panel__status-tag"
              >
                {{ t('common.disabled') }}
              </el-tag>
              <span v-if="canEdit" class="category-tree-panel__node-ops" @click.stop>
                <el-button
                  link
                  size="small"
                  :icon="Plus"
                  :disabled="busy"
                  :aria-label="t('commerce.category.addChild')"
                  @click="emit('addChild', data.id)"
                />
                <el-button
                  link
                  size="small"
                  :icon="Edit"
                  :disabled="busy"
                  :aria-label="t('common.edit')"
                  @click="emit('edit', data)"
                />
              </span>
              <span class="category-tree-panel__count saber-mono">
                {{ includeDescendants ? data.totalProductCount : data.directProductCount }}
              </span>
            </div>
          </template>
        </el-tree>
        <el-empty v-else :description="t('commerce.category.emptyFilter')" :image-size="48" />
      </div>
    </template>
  </aside>
</template>

<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import { useI18n } from 'vue-i18n';
import { ArrowLeft, ArrowRight, Edit, Plus, Search } from '@element-plus/icons-vue';
import type { ElTree } from 'element-plus';
import type { Category } from '@/api/commerce/catalog';
import { buildCategoryTree, type CategoryTreeNode } from '../categoryTree';

const props = defineProps<{
  categories: Category[];
  selectedId: string;
  includeDescendants: boolean;
  collapsed: boolean;
  canEdit: boolean;
  busy?: boolean;
}>();

const emit = defineEmits<{
  select: [id: string];
  'update:includeDescendants': [value: boolean];
  'update:collapsed': [value: boolean];
  addRoot: [];
  addChild: [parentId: string];
  edit: [category: Category];
}>();

const { t } = useI18n();
const keyword = ref('');
const treeRef = ref<InstanceType<typeof ElTree>>();

const treeIndex = computed(() => buildCategoryTree(props.categories));
const treeNodes = computed(() => treeIndex.value.roots);
const totalProducts = computed(() =>
  props.categories.reduce((sum, item) => sum + (item.product_count ?? 0), 0)
);

const filterNode = (value: string, data: CategoryTreeNode) => {
  if (!value) return true;
  const kw = value.toLowerCase();
  return data.name.toLowerCase().includes(kw) || data.path.toLowerCase().includes(kw);
};

watch(keyword, value => {
  treeRef.value?.filter(value.trim());
});

watch(
  [() => props.selectedId, () => treeNodes.value],
  ([id]) => {
    if (treeRef.value) treeRef.value.setCurrentKey(id || undefined);
  },
  { flush: 'post' }
);
</script>

<style scoped lang="scss">
.category-tree-panel {
  width: 240px;
  flex: 0 0 240px;
  display: flex;
  flex-direction: column;
  border: 1px solid var(--saber-border);
  border-radius: var(--saber-radius-surface);
  background: var(--saber-surface);
  overflow: hidden;
}

.category-tree-panel--collapsed {
  width: 48px;
  flex: 0 0 48px;
}

.category-tree-panel__rail {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: var(--saber-space-3);
  padding: var(--saber-space-3) var(--saber-space-2);
}

.category-tree-panel__rail-title {
  color: var(--saber-text-secondary);
  font-size: var(--saber-font-size-xs);
  writing-mode: vertical-rl;
  letter-spacing: 0.08em;
}

.category-tree-panel__header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--saber-space-2);
  padding: var(--saber-space-3) var(--saber-space-4);
  border-bottom: 1px solid var(--saber-border);
}

.category-tree-panel__title {
  color: var(--saber-text-primary);
  font-size: var(--saber-font-size-md);
  font-weight: 600;
}

.category-tree-panel__header-actions {
  display: flex;
  align-items: center;
  gap: var(--saber-space-1);
}

.category-tree-panel__controls {
  display: flex;
  flex-direction: column;
  gap: var(--saber-space-2);
  padding: var(--saber-space-3);
  border-bottom: 1px solid var(--saber-border);
  background: var(--saber-surface-muted);
}

.category-tree-panel__descendants-row {
  display: flex;
  align-items: center;
  min-width: 0;
  white-space: nowrap;
}

.category-tree-panel__body {
  padding: var(--saber-space-2);
  max-height: 540px;
  overflow-y: auto;
}

.category-tree-panel__all-btn {
  width: 100%;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--saber-space-2);
  padding: var(--saber-space-2) var(--saber-space-3);
  margin-bottom: var(--saber-space-1);
  border: 0;
  border-radius: var(--saber-radius-control);
  background: transparent;
  color: var(--saber-text-primary);
  font-size: var(--saber-font-size-sm);
  cursor: pointer;
  transition: background-color var(--saber-motion-fast) ease;

  &:hover {
    background: var(--saber-surface-muted);
  }

  &.is-active {
    background: var(--saber-accent-soft);
    color: var(--saber-accent-text);
    font-weight: 600;
  }
}

.category-tree-panel__node {
  flex: 1 1 auto;
  min-width: 0;
  display: flex;
  align-items: center;
  gap: var(--saber-space-1);
  padding-right: var(--saber-space-2);
}

.category-tree-panel__node-label {
  flex: 1 1 auto;
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  font-size: var(--saber-font-size-sm);
}

.category-tree-panel__status-tag {
  flex: 0 0 auto;
}

.category-tree-panel__node-ops {
  display: inline-flex;
  flex: 0 0 auto;
  align-items: center;
  opacity: 0;
  transition: opacity var(--el-transition-duration-fast);
}

.category-tree-panel__node:hover .category-tree-panel__node-ops,
.category-tree-panel__node:focus-within .category-tree-panel__node-ops {
  opacity: 1;
}

@media (hover: none), (pointer: coarse) {
  .category-tree-panel__node-ops {
    opacity: 1;
  }
}

.category-tree-panel__count {
  flex: 0 0 auto;
  color: var(--saber-text-tertiary);
  font-size: var(--saber-font-size-xs);
}

@media (max-width: 1023px) {
  .category-tree-panel {
    display: none;
  }
}
</style>
