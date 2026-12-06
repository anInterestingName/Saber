<template>
  <div v-if="selectedCount > 0" class="product-batch-bar">
    <div class="product-batch-bar__summary">
      <el-tag type="primary" effect="dark" size="small" class="saber-mono">
        {{ t('commerce.product.batchSelectedCount', { count: selectedCount }) }}
      </el-tag>
      <el-tag v-if="selectedCount > 50" type="warning" size="small" effect="light">
        {{ t('commerce.product.batchLimitWarning') }}
      </el-tag>
    </div>

    <div class="product-batch-bar__actions">
      <el-button
        v-if="canPublish"
        size="small"
        type="success"
        plain
        :disabled="batchBusy || busy"
        @click="emit('batch-status', 2)"
      >
        {{ t('commerce.product.batchPublish') }}
      </el-button>
      <el-button
        v-if="canPublish"
        size="small"
        type="warning"
        plain
        :disabled="batchBusy || busy"
        @click="emit('batch-status', 3)"
      >
        {{ t('commerce.product.batchUnpublish') }}
      </el-button>
      <el-button
        v-if="canEdit"
        size="small"
        type="primary"
        plain
        :disabled="batchBusy || busy"
        @click="emit('open-batch-move')"
      >
        {{ t('commerce.product.batchMoveCategory') }}
      </el-button>
      <el-button
        v-if="canDelete"
        size="small"
        type="danger"
        plain
        :disabled="batchBusy || busy"
        @click="emit('batch-delete')"
      >
        {{ t('commerce.product.batchDelete') }}
      </el-button>
      <el-button size="small" link :disabled="batchBusy" @click="emit('clear-selection')">
        {{ t('commerce.product.batchClearSelection') }}
      </el-button>
    </div>
  </div>

  <div v-else class="product-filter-bar">
    <el-input
      :model-value="keyword"
      class="product-filter-bar__keyword"
      maxlength="100"
      clearable
      :prefix-icon="Search"
      :placeholder="t('commerce.product.searchPlaceholderV2')"
      @update:model-value="val => emit('update:keyword', val)"
      @input="emit('keyword-input')"
      @keyup.enter="emit('keyword-immediate')"
      @clear="emit('keyword-clear')"
    />

    <el-tree-select
      :model-value="categoryId"
      class="product-filter-bar__mobile-category"
      :data="categorySelectOptions"
      :placeholder="t('commerce.product.allCategories')"
      check-strictly
      filterable
      clearable
      default-expand-all
      :render-after-expand="false"
      @change="val => emit('select-category', val || '')"
    />

    <el-segmented
      :model-value="deliveryType || ''"
      :options="deliveryFilterOptions"
      size="small"
      :disabled="batchBusy"
      :aria-label="t('commerce.product.deliveryType')"
      @change="val => emit('select-delivery-type', val as '' | 'CARD' | 'SERVICE' | 'FILE')"
    />

    <el-select
      :model-value="sortBy"
      class="product-filter-bar__sort"
      @update:model-value="val => emit('update:sortBy', val)"
      @change="emit('sort-change')"
    >
      <el-option value="" :label="t('commerce.product.sortDefault')" />
      <el-option value="price_asc" :label="t('commerce.product.sortPriceAsc')" />
      <el-option value="price_desc" :label="t('commerce.product.sortPriceDesc')" />
      <el-option value="stock_asc" :label="t('commerce.product.sortStockAsc')" />
    </el-select>

    <el-tag
      v-if="activeCategoryPath"
      closable
      type="primary"
      effect="light"
      @close="emit('select-category', '')"
    >
      {{ t('commerce.product.activeCategoryFilter', { path: activeCategoryPath }) }}
      <template v-if="includeDescendants">
        · {{ t('commerce.product.includeDescendantsTag') }}
      </template>
    </el-tag>

    <el-button v-if="hasActiveFilters" link type="primary" @click="emit('reset-filters')">
      {{ t('commerce.product.clearAllFilters') }}
    </el-button>
  </div>

  <el-alert
    v-if="batchFailureSummary"
    class="product-batch-alert"
    type="warning"
    :title="batchFailureSummary.title"
    show-icon
    closable
    @close="emit('clear-batch-failure')"
  >
    <ul class="product-batch-alert__list">
      <li v-for="item in batchFailureSummary.items" :key="item.id">
        {{ item.text }}
      </li>
    </ul>
  </el-alert>

  <el-alert
    v-if="restockUncertain"
    class="product-batch-alert"
    type="warning"
    :title="t('commerce.inventory.importUncertain')"
    :closable="false"
    show-icon
  >
    <el-button link type="primary" @click="emit('resume-restock')">
      {{ t('commerce.inventory.resumeImport') }}
    </el-button>
  </el-alert>
</template>

<script setup lang="ts">
import { computed } from 'vue';
import { useI18n } from 'vue-i18n';
import { Search } from '@element-plus/icons-vue';
import type { ProductSortBy } from '@/api/commerce/catalog';
import type { CategoryTreeSelectOption } from '../categoryTree';

export interface ProductBatchFailureSummary {
  title: string;
  items: Array<{ id: string; text: string }>;
}

defineProps<{
  selectedCount: number;
  busy: boolean;
  batchBusy: boolean;
  canPublish: boolean;
  canEdit: boolean;
  canDelete: boolean;
  keyword: string;
  categoryId: string;
  categorySelectOptions: CategoryTreeSelectOption[];
  deliveryType: '' | 'CARD' | 'SERVICE' | 'FILE';
  sortBy: ProductSortBy;
  activeCategoryPath: string;
  includeDescendants: boolean;
  hasActiveFilters: boolean;
  batchFailureSummary: ProductBatchFailureSummary | null;
  restockUncertain: boolean;
}>();

const emit = defineEmits<{
  'batch-status': [status: 2 | 3];
  'open-batch-move': [];
  'batch-delete': [];
  'clear-selection': [];
  'update:keyword': [value: string];
  'keyword-input': [];
  'keyword-immediate': [];
  'keyword-clear': [];
  'select-category': [categoryId: string];
  'select-delivery-type': [deliveryType: '' | 'CARD' | 'SERVICE' | 'FILE'];
  'update:sortBy': [sortBy: ProductSortBy];
  'sort-change': [];
  'reset-filters': [];
  'clear-batch-failure': [];
  'resume-restock': [];
}>();

const { t } = useI18n();

const deliveryFilterOptions = computed<
  Array<{ value: '' | 'CARD' | 'SERVICE' | 'FILE'; label: string }>
>(() => [
  { value: '', label: t('commerce.product.deliveryFilterAll') },
  { value: 'CARD', label: t('commerce.product.deliveryCard') },
  { value: 'SERVICE', label: t('commerce.product.deliveryService') },
  { value: 'FILE', label: t('commerce.product.deliveryFile') },
]);
</script>

<style scoped lang="scss">
.product-filter-bar {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--saber-space-2);
  margin-bottom: var(--saber-space-4);
}

.product-filter-bar__keyword {
  flex: 1 1 220px;
  min-width: 180px;
  max-width: 320px;
}

.product-filter-bar__mobile-category {
  display: none;
  flex: 1 1 100%;
  min-width: 0;
}

.product-filter-bar__sort {
  width: 190px;
  flex: 0 0 auto;
}

.product-batch-bar {
  position: sticky;
  top: 0;
  z-index: 10;
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: var(--saber-space-2);
  padding: var(--saber-space-2) var(--saber-space-3);
  margin-bottom: var(--saber-space-4);
  border: 1px solid var(--el-color-primary-light-7);
  border-radius: var(--saber-radius-control);
  background: var(--saber-accent-soft);
}

.product-batch-bar__summary,
.product-batch-bar__actions {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--saber-space-2);
}

.product-batch-alert {
  margin-bottom: var(--saber-space-4);
}

.product-batch-alert__list {
  margin: var(--saber-space-1) 0 0;
  padding-left: var(--saber-space-4);
  font-size: var(--saber-font-size-xs);
}

@media (max-width: 1023px) {
  .product-filter-bar__mobile-category {
    display: block;
  }
}

@media (max-width: 767px) {
  .product-filter-bar__keyword,
  .product-filter-bar__sort {
    flex: 1 1 100%;
    max-width: 100%;
    width: 100%;
  }
}
</style>
