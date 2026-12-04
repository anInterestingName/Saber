<template>
  <div v-loading="loading" class="product-card-grid-shell">
    <div v-if="products.length > 0" class="product-card-grid">
      <article
        v-for="row in products"
        :key="row.id"
        class="product-card"
        :class="{ 'product-card--selected': selectedIds.has(row.id) }"
      >
        <div class="product-card__top">
          <div class="product-card__identity">
            <el-checkbox
              :model-value="selectedIds.has(row.id)"
              :disabled="busy"
              :aria-label="row.name"
              @click.stop
              @change="emit('toggle-select', row)"
            />
            <div
              class="product-card__thumb"
              :class="`product-card__thumb--${deliveryToneClass(row.delivery_type)}`"
              aria-hidden="true"
            >
              <img
                v-if="safeCoverUrl(row.cover_url) && !failedCovers.has(row.id)"
                :src="safeCoverUrl(row.cover_url)"
                :alt="row.name"
                class="product-card__thumb-img"
                @error="markCoverFailed(row.id)"
              />
              <el-icon v-else :size="18">
                <Ticket v-if="row.delivery_type === 'CARD'" />
                <Connection v-else-if="row.delivery_type === 'SERVICE'" />
                <Document v-else />
              </el-icon>
            </div>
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
                <commerce-id-chip :value="row.code" />
                <span class="product-card__category" :title="resolveCategoryPath(row.category_id)">
                  {{ resolveCategoryPath(row.category_id) }}
                </span>
              </div>
            </div>
          </div>

          <commerce-status-tag
            :type="productStateTones[row.status] ?? 'info'"
            :label="productStates[row.status] || String(row.status)"
          />
        </div>

        <p v-if="row.description" class="product-card__desc">{{ row.description }}</p>

        <div class="product-card__badges">
          <el-tag :type="deliveryTones[row.delivery_type] ?? 'info'" size="small" effect="light">
            {{ deliveryLabels[row.delivery_type] || row.delivery_type }}
          </el-tag>
          <el-tag :type="healthOf(row).tagType" size="small" effect="light">
            {{ healthOf(row).label }}
          </el-tag>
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
              <small v-if="priceOf(row).hasPrice">{{ t('commerce.common.pointsUnit') }}</small>
            </span>
            <span class="product-card__sku-count saber-mono">
              {{ priceOf(row).skuCountLabel }}
            </span>
          </div>

          <div class="product-card__actions">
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
import { computed, reactive, watch } from 'vue';
import { useI18n } from 'vue-i18n';
import type { TagProps } from 'element-plus';
import { Connection, Document, Ticket } from '@element-plus/icons-vue';
import type { Product } from '@/api/commerce/catalog';
import { resolveProductHealthBadge, resolveProductPriceRange } from '../catalogPresentation';
import { resolveSafeCoverUrl } from '../selfServicePresentation';
import CommerceIdChip from './commerce-id-chip.vue';
import CommerceStatusTag from './commerce-status-tag.vue';

const props = defineProps<{
  products: Product[];
  categoryPaths: Map<string, string>;
  selectedIds: Set<string>;
  loading?: boolean;
  busy?: boolean;
  canEdit: boolean;
  canImport: boolean;
  hasActiveFilters: boolean;
}>();

const emit = defineEmits<{
  'toggle-select': [product: Product];
  edit: [product: Product];
  restock: [product: Product];
  clearFilters: [];
  create: [];
}>();

const { t } = useI18n();
const failedCovers = reactive(new Set<string>());

watch(
  () => props.products,
  () => {
    failedCovers.clear();
  }
);

const productStates = computed<Record<number, string>>(() => ({
  1: t('commerce.product.stateDraft'),
  2: t('commerce.product.statePublished'),
  3: t('commerce.product.stateUnpublished'),
}));

const productStateTones: Record<number, TagProps['type']> = {
  1: 'info',
  2: 'success',
  3: 'warning',
};

const deliveryLabels = computed<Record<string, string>>(() => ({
  CARD: t('commerce.product.deliveryCard'),
  FILE: t('commerce.product.deliveryFile'),
  SERVICE: t('commerce.product.deliveryService'),
}));

const deliveryTones: Record<string, TagProps['type']> = {
  CARD: 'success',
  FILE: 'info',
  SERVICE: 'primary',
};

const deliveryToneClass = (deliveryType: Product['delivery_type']) => {
  if (deliveryType === 'CARD') return 'card';
  if (deliveryType === 'SERVICE') return 'service';
  return 'file';
};

const safeCoverUrl = (coverUrl?: string) => resolveSafeCoverUrl(coverUrl);

const markCoverFailed = (id: string) => {
  failedCovers.add(id);
};

const resolveCategoryPath = (categoryId: string) =>
  props.categoryPaths.get(categoryId) || categoryId;

const healthOf = (row: Product) => resolveProductHealthBadge(row);
const priceOf = (row: Product) => resolveProductPriceRange(row);
</script>

<style scoped lang="scss">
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
  gap: var(--saber-space-3);
  padding: var(--saber-space-4);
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

.product-card__top {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: var(--saber-space-2);
  min-width: 0;
}

.product-card__identity {
  display: flex;
  align-items: flex-start;
  gap: var(--saber-space-2);
  min-width: 0;
  flex: 1 1 auto;
}

.product-card__thumb {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: var(--saber-control-height-large);
  height: var(--saber-control-height-large);
  flex-shrink: 0;
  overflow: hidden;
  border: 1px solid var(--saber-border);
  border-radius: var(--saber-radius-surface);
  background: var(--saber-surface-muted);
  color: var(--saber-text-secondary);
}

.product-card__thumb--card {
  color: var(--el-color-success);
  background: var(--el-color-success-light-9);
  border-color: var(--el-color-success-light-7);
}

.product-card__thumb--service {
  color: var(--el-color-primary);
  background: var(--el-color-primary-light-9);
  border-color: var(--el-color-primary-light-7);
}

.product-card__thumb--file {
  color: var(--el-color-info);
  background: var(--el-color-info-light-9);
  border-color: var(--el-color-info-light-7);
}

.product-card__thumb-img {
  width: 100%;
  height: 100%;
  object-fit: cover;
  display: block;
}

.product-card__title-wrap {
  display: flex;
  flex-direction: column;
  gap: var(--saber-space-1);
  min-width: 0;
  flex: 1 1 auto;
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
    color: var(--el-color-primary);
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

  small {
    margin-left: var(--saber-space-1);
    color: var(--saber-text-secondary);
    font-size: var(--saber-font-size-xs);
    font-weight: 400;
  }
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
</style>
