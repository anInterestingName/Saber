<template>
  <div v-loading="loading" class="product-card-grid-shell">
    <div v-if="products.length > 0" class="product-card-grid">
      <article
        v-for="row in products"
        :key="row.id"
        class="product-card"
        :class="{ 'product-card--selected': selectedIds.has(row.id) }"
      >
        <!-- 顶部通栏 4:3 封面区 -->
        <div class="product-card__media">
          <product-cover-thumb
            :cover-url="row.cover_url"
            :delivery-type="row.delivery_type"
            :alt="row.name"
            size="fluid"
            ratio="4/3"
            interactive
            frameless
            show-fallback-label
          >
            <template #overlay>
              <div class="product-card__media-top">
                <div class="product-card__media-pill" @click.stop>
                  <el-checkbox
                    :model-value="selectedIds.has(row.id)"
                    :disabled="busy"
                    :aria-label="row.name"
                    @change="emit('toggle-select', row)"
                  />
                  <span class="product-card__media-delivery">
                    {{ deliveryLabels[row.delivery_type] || row.delivery_type }}
                  </span>
                </div>

                <div class="product-card__media-pill product-card__media-pill--status" @click.stop>
                  <el-tooltip
                    v-if="canPublish"
                    :content="
                      row.status === 2
                        ? t('commerce.product.unpublish')
                        : t('commerce.product.publish')
                    "
                    placement="top"
                  >
                    <el-switch
                      size="small"
                      :model-value="row.status === 2"
                      :loading="Boolean(publishingIds?.[row.id])"
                      :disabled="busy || Boolean(publishingIds?.[row.id])"
                      :aria-label="row.name"
                      @change="val => emit('toggle-publish', row, Boolean(val))"
                    />
                  </el-tooltip>
                  <status-tag
                    :tone="productStateTones[row.status] ?? 'neutral'"
                    :label="productStates[row.status] || String(row.status)"
                  />
                </div>
              </div>
            </template>
          </product-cover-thumb>
        </div>

        <!-- 卡片信息主体 -->
        <div class="product-card__body">
          <div class="product-card__title-wrap">
            <button
              v-if="canEdit"
              type="button"
              class="product-card__title-btn"
              :disabled="busy"
              @click="emit('edit', row)"
            >
              {{ row.name }}
            </button>
            <span v-else class="product-card__title">{{ row.name }}</span>
            <div class="product-card__sub-meta">
              <copy-chip :value="row.code" size="small" />
              <span class="product-card__category" :title="resolveCategoryPath(row.category_id)">
                {{ resolveCategoryPath(row.category_id) }}
              </span>
            </div>
          </div>

          <p v-if="row.description" class="product-card__desc">{{ row.description }}</p>

          <div class="product-card__badges">
            <status-tag :tone="healthOf(row).tagType" :label="healthOf(row).label" />
            <status-tag
              v-if="skuCoverCoverageOf(row)"
              :tone="skuCoverCoverageOf(row)?.tone"
              :variant="skuCoverCoverageOf(row)?.variant"
              :label="skuCoverCoverageOf(row)?.label"
            />
            <span v-if="healthOf(row).detail" class="product-card__health-detail">
              {{ healthOf(row).detail }}
            </span>
          </div>

          <div v-if="row.highlights?.length" class="product-card__highlights">
            <el-tag
              v-for="(tag, idx) in row.highlights.slice(0, 3)"
              :key="`${row.id}-${idx}`"
              size="small"
              effect="plain"
              type="info"
              class="product-card__highlight-tag"
            >
              {{ tag }}
            </el-tag>
          </div>

          <footer class="product-card__footer">
            <div class="product-card__price-block">
              <span class="product-card__price saber-mono">
                {{ priceOf(row).formatted }}
              </span>
              <span class="product-card__sku-count saber-mono">
                {{ priceOf(row).skuCountLabel }}
              </span>
            </div>

            <div class="product-card__actions">
              <el-button size="small" :disabled="busy" @click="emit('preview', row)">
                {{ t('commerce.product.previewAction') }}
              </el-button>
              <el-button
                v-if="row.delivery_type === 'CARD' && canImport"
                size="small"
                :disabled="busy"
                @click="emit('restock', row)"
              >
                {{ t('commerce.product.quickRestock') }}
              </el-button>
              <el-button
                v-if="canEdit"
                type="primary"
                plain
                size="small"
                :disabled="busy"
                @click="emit('edit', row)"
              >
                {{ t('common.edit') }}
              </el-button>
            </div>
          </footer>
        </div>
      </article>
    </div>

    <div v-else-if="!loading" class="product-card-grid__empty">
      <el-empty
        :description="
          hasActiveFilters
            ? t('commerce.product.emptyFilteredTitle')
            : t('commerce.product.emptyAllTitle')
        "
      >
        <p v-if="hasActiveFilters" class="product-card-grid__empty-desc">
          {{ t('commerce.product.emptyFilteredDesc') }}
        </p>
        <div class="product-card-grid__empty-actions">
          <el-button v-if="hasActiveFilters" @click="emit('clearFilters')">
            {{ t('commerce.product.clearAllFilters') }}
          </el-button>
          <el-button v-if="canEdit" type="primary" @click="emit('create')">
            {{ t('commerce.product.addProduct') }}
          </el-button>
        </div>
      </el-empty>
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed } from 'vue';
import { useI18n } from 'vue-i18n';
import type { Product, Sku } from '@/api/commerce/catalog';
import CopyChip from '@/components/copy-chip/main.vue';
import StatusTag from '@/components/status-tag/main.vue';
import type { StatusTagVariant, StatusTone } from '@/types/primitives';
import { resolveProductHealthBadge, resolveProductPriceRange } from '../catalogPresentation';
import { resolveSafeCoverUrl } from '../selfServicePresentation';
import ProductCoverThumb from './product-cover-thumb.vue';

interface SkuCoverCoverageBadge {
  label: string;
  tone: StatusTone;
  variant: StatusTagVariant;
}

const props = defineProps<{
  products: Product[];
  categoryPaths: Map<string, string>;
  skusByProductId?: Record<string, Sku[]>;
  selectedIds: Set<string>;
  loading?: boolean;
  busy?: boolean;
  canEdit: boolean;
  canImport: boolean;
  canPublish?: boolean;
  publishingIds?: Record<string, boolean>;
  hasActiveFilters: boolean;
}>();

const emit = defineEmits<{
  'toggle-select': [product: Product];
  'toggle-publish': [product: Product, nextPublished: boolean];
  preview: [product: Product];
  edit: [product: Product];
  restock: [product: Product];
  clearFilters: [];
  create: [];
}>();

const { t } = useI18n();

const productStates = computed<Record<number, string>>(() => ({
  1: t('commerce.product.stateDraft'),
  2: t('commerce.product.statePublished'),
  3: t('commerce.product.stateUnpublished'),
}));

const productStateTones: Record<number, StatusTone> = {
  1: 'neutral',
  2: 'success',
  3: 'warning',
};

const deliveryLabels = computed<Record<string, string>>(() => ({
  CARD: t('commerce.product.deliveryCard'),
  FILE: t('commerce.product.deliveryFile'),
  SERVICE: t('commerce.product.deliveryService'),
}));

const resolveCategoryPath = (categoryId: string) =>
  props.categoryPaths.get(categoryId) || categoryId;

const healthOf = (row: Product) => resolveProductHealthBadge(row);
const priceOf = (row: Product) => resolveProductPriceRange(row);

const skuCoverCoverageOf = (row: Product): SkuCoverCoverageBadge | null => {
  const skus = props.skusByProductId?.[row.id];
  if (skus && skus.length > 1) {
    const customCount = skus.filter(sku =>
      Boolean((sku.cover_attach_id ?? '').trim() || resolveSafeCoverUrl(sku.cover_url))
    ).length;
    if (customCount === 0) {
      return {
        label: t('commerce.product.skuCoverAllInheritedTag'),
        tone: 'neutral',
        variant: 'category',
      };
    }
    if (customCount === skus.length) {
      return {
        label: t('commerce.product.skuCoverAllCustomTag'),
        tone: 'primary',
        variant: 'auto',
      };
    }
    return {
      label: t('commerce.product.skuCoverCoverageTag', {
        custom: customCount,
        total: skus.length,
      }),
      tone: 'primary',
      variant: 'auto',
    };
  }
  if ((row.sku_count ?? 0) > 1) {
    return {
      label: t('commerce.product.multiSkuTotalTag', { count: row.sku_count ?? 0 }),
      tone: 'neutral',
      variant: 'category',
    };
  }
  return null;
};
</script>

<style scoped lang="scss">
@use '@/views/commerce/styles/cover-tokens';

.product-card-grid-shell {
  min-width: 0;
  min-height: 160px;
}

.product-card-grid {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: var(--saber-space-4);
}

.product-card {
  display: flex;
  min-width: 0;
  flex-direction: column;
  overflow: hidden;
  border: 1px solid var(--saber-border);
  border-radius: var(--saber-radius-surface);
  background: var(--saber-surface);
  transition: border-color var(--saber-motion-fast) ease, box-shadow var(--saber-motion-fast) ease,
    background-color var(--saber-motion-fast) ease;

  &:hover {
    border-color: var(--el-color-primary-light-5);
    box-shadow: var(--saber-shadow-card-hover);
  }
}

.product-card--selected {
  border-color: var(--el-color-primary);
  background: var(--saber-accent-soft);
}

.product-card__media {
  position: relative;
  border-bottom: 1px solid var(--saber-border);
}

.product-card__media-top {
  position: absolute;
  top: var(--saber-space-2);
  left: var(--saber-space-2);
  right: var(--saber-space-2);
  z-index: 2;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--saber-space-2);
}

.product-card__media-pill {
  display: inline-flex;
  align-items: center;
  gap: var(--saber-space-2);
  padding: var(--saber-space-1) var(--saber-space-2);
  border: 1px solid var(--saber-commerce-cover-badge-border);
  border-radius: var(--saber-radius-control);
  background: var(--saber-commerce-cover-badge-bg);
  color: var(--saber-commerce-cover-badge-ink);
  font-size: var(--saber-font-size-xs);
  font-weight: 500;
  backdrop-filter: blur(8px);
}

.product-card__media-delivery {
  white-space: nowrap;
}

.product-card__body {
  display: flex;
  flex: 1 1 auto;
  flex-direction: column;
  gap: var(--saber-space-3);
  padding: var(--saber-space-4);
  min-width: 0;
}

.product-card__title-wrap {
  display: flex;
  flex-direction: column;
  gap: var(--saber-space-1);
  min-width: 0;
}

.product-card__title,
.product-card__title-btn {
  margin: 0;
  padding: 0;
  border: 0;
  background: transparent;
  color: var(--saber-text-primary);
  font-size: var(--saber-font-size-md);
  font-weight: 600;
  line-height: var(--saber-line-height-tight);
  text-align: left;
  overflow-wrap: anywhere;
}

.product-card__title-btn {
  cursor: pointer;

  &:hover:not(:disabled) {
    color: var(--saber-accent-text);
  }

  &:focus-visible {
    outline: none;
    box-shadow: var(--saber-focus-ring);
    border-radius: var(--saber-radius-xs);
  }
}

.product-card__sub-meta {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--saber-space-2);
  min-width: 0;
}

.product-card__category {
  color: var(--saber-text-tertiary);
  font-size: var(--saber-font-size-xs);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  max-width: 100%;
}

.product-card__desc {
  margin: 0;
  color: var(--saber-text-secondary);
  font-size: var(--saber-font-size-sm);
  line-height: var(--saber-line-height-normal);
  display: -webkit-box;
  overflow: hidden;
  -webkit-line-clamp: 2;
  -webkit-box-orient: vertical;
}

.product-card__badges,
.product-card__highlights {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--saber-space-2);
}

.product-card__health-detail {
  color: var(--saber-text-tertiary);
  font-size: var(--saber-font-size-xs);
  overflow-wrap: anywhere;
}

.product-card__highlight-tag {
  max-width: 100%;
  overflow: hidden;
  text-overflow: ellipsis;
}

.product-card__footer {
  margin-top: auto;
  padding-top: var(--saber-space-3);
  border-top: 1px solid var(--saber-border);
  display: flex;
  flex-wrap: wrap;
  align-items: flex-end;
  justify-content: space-between;
  gap: var(--saber-space-2);
}

.product-card__price-block {
  display: flex;
  flex-direction: column;
  gap: var(--saber-space-1);
  min-width: 0;
}

.product-card__price {
  color: var(--saber-text-primary);
  font-size: var(--saber-font-size-lg);
  font-weight: 600;
  line-height: var(--saber-line-height-tight);
}

.product-card__sku-count {
  color: var(--saber-text-tertiary);
  font-size: var(--saber-font-size-xs);
}

.product-card__actions {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--saber-space-2);
}

.product-card__actions .el-button + .el-button {
  margin-left: 0;
}

.product-card-grid__empty {
  padding: var(--saber-space-4) 0;
}

.product-card-grid__empty-desc {
  margin: 0 0 var(--saber-space-3);
  color: var(--saber-text-tertiary);
  font-size: var(--saber-font-size-xs);
}

.product-card-grid__empty-actions {
  display: inline-flex;
  flex-wrap: wrap;
  justify-content: center;
  gap: var(--saber-space-2);
}

@media (max-width: 1279px) {
  .product-card-grid {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
}

@media (max-width: 767px) {
  .product-card-grid {
    grid-template-columns: minmax(0, 1fr);
  }
}

@media (prefers-reduced-motion: reduce) {
  .product-card {
    transition: none;
  }
}
</style>
