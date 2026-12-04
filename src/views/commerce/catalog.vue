<template>
  <page-container
    layout="workspace"
    :title="t('commerce.catalog.pageTitle')"
    :description="t('commerce.catalog.pageDesc')"
    :show-breadcrumb="false"
  >
    <template v-if="canView && activeTab === 'product' && productStatusCounts" #status>
      <div class="catalog-kpi-strip">
        <el-tag size="small" type="success" effect="light" class="saber-mono">
          {{ t('commerce.catalog.kpiPublished', { count: productStatusCounts.published }) }}
        </el-tag>
        <el-tag size="small" type="info" effect="plain" class="saber-mono">
          {{ t('commerce.catalog.kpiTotalSkus', { count: productStatusCounts.total_skus }) }}
        </el-tag>
        <button
          v-if="productStatusCounts.alert > 0"
          type="button"
          class="catalog-kpi-alert"
          @click="handleJumpToAlert"
        >
          <el-tag size="small" type="danger" effect="light" class="saber-mono">
            {{ t('commerce.catalog.kpiAlert', { count: productStatusCounts.alert }) }}
          </el-tag>
        </button>
        <el-tag v-else size="small" type="success" effect="plain">
          {{ t('commerce.catalog.kpiAllZeroAlert') }}
        </el-tag>
      </div>
    </template>

    <template v-if="canView" #actions>
      <el-button v-if="canEdit" type="primary" :disabled="currentBusy" @click="handleAddAction">
        {{
          activeTab === 'product'
            ? t('commerce.product.addProduct')
            : t('commerce.category.addRoot')
        }}
      </el-button>
      <el-button
        :icon="Refresh"
        :loading="currentLoading"
        :disabled="currentBusy"
        @click="handleRefreshAction"
      >
        {{ t('common.refresh') }}
      </el-button>
    </template>

    <template v-if="canView" #tabs>
      <el-tabs v-model="activeTab">
        <el-tab-pane name="product" :label="t('commerce.catalog.productsAndSkusTab')" />
        <el-tab-pane name="category" :label="t('commerce.catalog.categoriesTab')" />
      </el-tabs>
    </template>

    <el-result v-if="!canView" icon="warning" :title="t('commerce.catalog.noPermission')" />
    <keep-alive v-else>
      <product
        v-if="activeTab === 'product'"
        ref="productRef"
        :selected-category-id="selectedCategoryId"
        :catalog-version="catalogVersion"
        @update:selected-category-id="val => (selectedCategoryId = val)"
        @update:header-state="val => (productHeaderState = val)"
        @update:status-counts="val => (productStatusCounts = val)"
        @categories-changed="catalogVersion += 1"
      />
      <category
        v-else
        ref="categoryRef"
        :catalog-version="catalogVersion"
        @view-products="handleViewProducts"
        @update:header-state="val => (categoryHeaderState = val)"
        @categories-changed="catalogVersion += 1"
      />
    </keep-alive>
  </page-container>
</template>

<script setup lang="ts">
import { computed, ref } from 'vue';
import { useI18n } from 'vue-i18n';
import { Refresh } from '@element-plus/icons-vue';
import type { ProductStatusCounts } from '@/api/commerce/catalog';
import PageContainer from '@/components/page-container/main.vue';
import { useCommerceAction } from './adminSupport';
import Category from './components/category.vue';
import Product from './components/product.vue';

interface CatalogHeaderState {
  loading: boolean;
  busy: boolean;
}

const { t } = useI18n();
const activeTab = ref<'product' | 'category'>('product');
const selectedCategoryId = ref('');
const catalogVersion = ref(0);
const canView = useCommerceAction('catalog:view');
const canEdit = useCommerceAction('catalog:edit');
const productRef = ref<InstanceType<typeof Product>>();
const categoryRef = ref<InstanceType<typeof Category>>();
const productHeaderState = ref<CatalogHeaderState>({ loading: false, busy: false });
const categoryHeaderState = ref<CatalogHeaderState>({ loading: false, busy: false });
const productStatusCounts = ref<ProductStatusCounts>();

const currentLoading = computed(() =>
  activeTab.value === 'product'
    ? productHeaderState.value.loading
    : categoryHeaderState.value.loading
);
const currentBusy = computed(() =>
  activeTab.value === 'product' ? productHeaderState.value.busy : categoryHeaderState.value.busy
);

const handleViewProducts = (categoryId: string) => {
  selectedCategoryId.value = categoryId;
  activeTab.value = 'product';
};

const handleJumpToAlert = () => {
  void productRef.value?.selectStatusTab('alert');
};

const handleAddAction = () => {
  if (activeTab.value === 'product') {
    productRef.value?.openCreate();
  } else {
    categoryRef.value?.openCreate();
  }
};

const handleRefreshAction = () => {
  if (activeTab.value === 'product') {
    void productRef.value?.reload();
  } else {
    void categoryRef.value?.reload();
  }
};
</script>

<style scoped lang="scss">
.catalog-kpi-strip {
  display: inline-flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--saber-space-2);
}

.catalog-kpi-alert {
  display: inline-flex;
  padding: 0;
  border: 0;
  border-radius: var(--saber-radius-round);
  background: transparent;
  cursor: pointer;

  &:focus-visible {
    outline: none;
    box-shadow: var(--saber-focus-ring);
  }
}
</style>
