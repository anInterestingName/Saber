<template>
  <page-container
    layout="workspace"
    :title="pageTitle"
    :description="pageDescription"
    :show-breadcrumb="false"
  >
    <template
      v-if="canView && !isWorkbenchView && activeTab === 'product' && productStatusCounts"
      #status
    >
      <div class="catalog-kpi-strip">
        <status-tag
          tone="success"
          :label="t('commerce.catalog.kpiPublished', { count: productStatusCounts.published })"
          class="saber-mono"
        />
        <status-tag
          variant="category"
          :label="t('commerce.catalog.kpiTotalSkus', { count: productStatusCounts.total_skus })"
          class="saber-mono"
        />
        <button
          v-if="productStatusCounts.alert > 0"
          type="button"
          class="catalog-kpi-alert"
          @click="handleJumpToAlert"
        >
          <status-tag
            tone="danger"
            :label="t('commerce.catalog.kpiAlert', { count: productStatusCounts.alert })"
            class="saber-mono"
          />
        </button>
        <status-tag
          v-else
          tone="neutral"
          :label="t('commerce.catalog.kpiAllZeroAlert')"
        />
      </div>
    </template>

    <template v-if="canView && !isWorkbenchView" #actions>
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

    <template v-if="canView && !isWorkbenchView" #tabs>
      <el-tabs v-model="activeTab">
        <el-tab-pane name="product" :label="t('commerce.catalog.productsAndSkusTab')" />
        <el-tab-pane name="category" :label="t('commerce.catalog.categoriesTab')" />
      </el-tabs>
    </template>

    <el-result v-if="!canView" icon="warning" :title="t('commerce.catalog.noPermission')" />

    <template v-else>
      <product-editor-workbench
        v-if="isWorkbenchView"
        ref="workbenchRef"
        :product-id="workbenchProductId"
        :default-category-id="workbenchDefaultCategoryId"
        :categories="catalogCategories"
        :can-edit="canEdit"
        :can-publish="canPublish"
        :can-delete="canDelete"
        :can-bind="canBind"
        :can-import="canImport"
        :initial-focus="workbenchInitialFocus"
        :initial-action="workbenchInitialAction"
        :focus-sku-id="workbenchFocusSkuId"
        @update:dirty="val => (workbenchDirty = val)"
        @back="handleWorkbenchBack"
        @saved="handleWorkbenchSaved"
      />

      <div v-show="!isWorkbenchView" class="catalog-list-stage">
        <keep-alive>
          <product
            v-if="activeTab === 'product'"
            ref="productRef"
            :selected-category-id="selectedCategoryId"
            :catalog-version="catalogVersion"
            @update:selected-category-id="val => (selectedCategoryId = val)"
            @update:header-state="val => (productHeaderState = val)"
            @update:status-counts="val => (productStatusCounts = val)"
            @update:categories="val => (catalogCategories = val)"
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
      </div>
    </template>
  </page-container>
</template>

<script setup lang="ts">
import { computed, defineAsyncComponent, nextTick, ref, watch, type ComponentPublicInstance } from 'vue';
import { useI18n } from 'vue-i18n';
import {
  onBeforeRouteLeave,
  onBeforeRouteUpdate,
  useRoute,
  useRouter,
  type LocationQuery,
} from 'vue-router';
import { Refresh } from '@element-plus/icons-vue';
import type { Category as CategoryRecord, ProductStatusCounts } from '@/api/commerce/catalog';
import PageContainer from '@/components/page-container/main.vue';
import StatusTag from '@/components/status-tag/main.vue';
import { confirmAction } from '@/utils/feedback';
import { useCommerceAction } from './adminSupport';
import Product from './components/product.vue';

const Category = defineAsyncComponent(() => import('./components/category.vue'));
const ProductEditorWorkbench = defineAsyncComponent(
  () => import('./components/product-editor-workbench.vue')
);

interface CatalogHeaderState {
  loading: boolean;
  busy: boolean;
}

const { t } = useI18n();
const route = useRoute();
const router = useRouter();

const activeTab = ref<'product' | 'category'>('product');
const selectedCategoryId = ref('');
const catalogVersion = ref(0);
const catalogCategories = ref<CategoryRecord[]>([]);
const canView = useCommerceAction('catalog:view');
const canEdit = useCommerceAction('catalog:edit');
const canDelete = useCommerceAction('catalog:delete');
const canPublish = useCommerceAction('catalog:publish');
const canImport = useCommerceAction('inventory:import');
const canBind = useCommerceAction('catalog:file');

const productRef = ref<InstanceType<typeof Product>>();
const categoryRef = ref<{ openCreate?: () => void; reload?: () => void }>();
const workbenchRef = ref<ComponentPublicInstance>();
const productHeaderState = ref<CatalogHeaderState>({ loading: false, busy: false });
const categoryHeaderState = ref<CatalogHeaderState>({ loading: false, busy: false });
const productStatusCounts = ref<ProductStatusCounts>();
const workbenchDirty = ref(false);

const firstQueryString = (value: unknown): string => {
  if (typeof value === 'string') return value.trim();
  if (Array.isArray(value)) {
    const first = value.find(item => typeof item === 'string');
    return typeof first === 'string' ? first.trim() : '';
  }
  return '';
};

const rawViewQuery = computed(() => firstQueryString(route?.query?.view));
const rawEditProductIdQuery = computed(() => firstQueryString(route?.query?.editProductId));
const rawIdQuery = computed(() => firstQueryString(route?.query?.id));

const workbenchMode = computed<'create' | 'editor' | ''>(() => {
  if (!canView.value) return '';
  if (rawViewQuery.value === 'create' && canEdit.value) return 'create';
  if (rawViewQuery.value === 'editor' && rawIdQuery.value) return 'editor';
  if (!rawViewQuery.value && rawEditProductIdQuery.value) return 'editor';
  return '';
});

const isWorkbenchView = computed(() => workbenchMode.value !== '');

const workbenchProductId = computed(() => {
  if (workbenchMode.value !== 'editor') return '';
  return rawIdQuery.value || rawEditProductIdQuery.value;
});

const workbenchDefaultCategoryId = computed(
  () => firstQueryString(route?.query?.categoryId) || selectedCategoryId.value
);

const workbenchInitialFocus = computed<'basic' | 'skus'>(() => {
  const focus = firstQueryString(route?.query?.focus);
  if (focus === 'skus') return 'skus';
  return firstQueryString(route?.query?.skuId) ? 'skus' : 'basic';
});

const workbenchInitialAction = computed<'add-sku' | undefined>(() =>
  firstQueryString(route?.query?.action) === 'add-sku' ? 'add-sku' : undefined
);

const workbenchFocusSkuId = computed(() => firstQueryString(route?.query?.skuId));

// 兼容旧版 ?editProductId=...&skuId=... 深链并平滑规整到 ?view=editor&id=...
watch(
  [rawViewQuery, rawEditProductIdQuery],
  ([viewVal, legacyId]) => {
    if (!canView.value || viewVal || !legacyId || typeof router.replace !== 'function') return;
    const nextQuery: LocationQuery = { ...(route?.query ?? {}) };
    delete nextQuery.editProductId;
    nextQuery.view = 'editor';
    nextQuery.id = legacyId;
    if (firstQueryString(route?.query?.skuId)) {
      nextQuery.focus = 'skus';
    }
    void router.replace({ path: route?.path || '/commerce/catalog', query: nextQuery });
  },
  { immediate: true }
);

watch(isWorkbenchView, active => {
  if (!active) {
    workbenchDirty.value = false;
  }
});

const pageTitle = computed(() => {
  if (!isWorkbenchView.value) return t('commerce.catalog.pageTitle');
  return workbenchMode.value === 'create'
    ? t('commerce.product.oneStopCreateTitle')
    : t('commerce.product.oneStopEditTitle');
});

const pageDescription = computed(() =>
  isWorkbenchView.value
    ? t('commerce.product.workbenchSubtitle')
    : t('commerce.catalog.pageDesc')
);

const currentLoading = computed(() =>
  activeTab.value === 'product'
    ? productHeaderState.value.loading
    : categoryHeaderState.value.loading
);
const currentBusy = computed(() =>
  activeTab.value === 'product' ? productHeaderState.value.busy : categoryHeaderState.value.busy
);

const confirmLeaveWorkbench = async (): Promise<boolean> => {
  if (!isWorkbenchView.value || !workbenchDirty.value) return true;
  return confirmAction({
    title: t('commerce.product.workbenchLeaveConfirmTitle'),
    message: t('commerce.product.workbenchLeaveConfirmMessage'),
    type: 'warning',
    confirmText: t('commerce.product.workbenchLeaveConfirmBtn'),
    cancelText: t('commerce.product.workbenchStayBtn'),
    danger: true,
  });
};

onBeforeRouteLeave(async () => confirmLeaveWorkbench());

if (typeof onBeforeRouteUpdate === 'function') {
  onBeforeRouteUpdate(async to => {
    if (!isWorkbenchView.value || !workbenchDirty.value) return true;
    const nextView = firstQueryString(to.query?.view);
    const nextId = firstQueryString(to.query?.id) || firstQueryString(to.query?.editProductId);
    const sameEditorTarget =
      nextView === workbenchMode.value &&
      (nextView !== 'editor' || nextId === workbenchProductId.value);
    if (sameEditorTarget) return true;
    const confirmed = await confirmLeaveWorkbench();
    if (confirmed) {
      workbenchDirty.value = false;
    }
    return confirmed;
  });
}

const clearWorkbenchQuery = () => {
  workbenchDirty.value = false;
  if (typeof router.push !== 'function') return;
  const nextQuery: LocationQuery = { ...(route?.query ?? {}) };
  delete nextQuery.view;
  delete nextQuery.id;
  delete nextQuery.focus;
  delete nextQuery.action;
  delete nextQuery.skuId;
  delete nextQuery.categoryId;
  delete nextQuery.editProductId;
  void router.push({ path: route?.path || '/commerce/catalog', query: nextQuery });
};

const handleWorkbenchBack = () => {
  clearWorkbenchQuery();
};

const handleWorkbenchSaved = async (payload: {
  productId: string;
  isNew: boolean;
  publish: boolean;
}) => {
  workbenchDirty.value = false;
  clearWorkbenchQuery();
  activeTab.value = 'product';
  await nextTick();
  await productRef.value?.handleOneStopSaved(payload.productId);
};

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

.catalog-list-stage {
  min-width: 0;
}
</style>
