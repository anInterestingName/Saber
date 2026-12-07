<template>
  <div v-loading="loading" class="sku-expand-box">
    <div class="sku-expand-box__header">
      <span class="sku-expand-box__title">
        {{
          t('commerce.product.skuPreviewTitle', {
            count: skus.length || product.sku_count || 0,
          })
        }}
      </span>
      <div class="sku-expand-box__actions">
        <el-button v-if="canEdit" size="small" :disabled="busy" @click="emit('add-sku', product)">
          {{ t('commerce.product.addSku') }}
        </el-button>
        <el-button
          type="primary"
          size="small"
          plain
          :disabled="busy"
          @click="emit('open-workbench', product.id)"
        >
          {{ t('commerce.product.skuExpandManageInWorkbench') }}
        </el-button>
      </div>
    </div>

    <el-result v-if="failed" icon="error" :title="t('common.loadFailed')">
      <template #extra>
        <el-button type="primary" size="small" @click="emit('retry')">
          {{ t('common.reload') }}
        </el-button>
      </template>
    </el-result>

    <el-table v-else-if="skus.length > 0" :data="skus" row-key="id" size="small">
      <el-table-column :label="t('commerce.product.skuCoverColumn')" min-width="136">
        <template #default="{ row: sku }">
          <div class="sku-cover-cell">
            <product-cover-thumb
              :cover-url="resolveEffectiveSkuCover(sku as Sku, product)"
              :delivery-type="product.delivery_type"
              :alt="sku.name"
              size="sm"
              ratio="4/3"
              decorative
            />
            <status-tag
              variant="category"
              :label="
                hasOwnSkuCover(sku as Sku)
                  ? t('commerce.product.skuCoverOwnShort')
                  : t('commerce.product.skuCoverInheritShort')
              "
            />
          </div>
        </template>
      </el-table-column>

      <el-table-column :label="t('commerce.product.skuName')" min-width="210">
        <template #default="{ row: sku }">
          <div class="sku-cell">
            <span class="sku-cell__name">{{ sku.name }}</span>
            <div class="sku-cell__sub saber-mono">
              <copy-chip :value="sku.code" size="small" />
              <copy-chip :value="sku.id" size="small" truncate />
            </div>
          </div>
        </template>
      </el-table-column>

      <el-table-column :label="t('commerce.product.pointsPrice')" min-width="180">
        <template #default="{ row: sku }">
          <product-inline-price
            size="small"
            :points-price="sku.points_price"
            :editable="canEdit && !busy"
            :disabled="busy"
            :saving="Boolean(savingPriceSkuIds?.[sku.id])"
            :conflict="Boolean(conflictPriceSkuIds?.[sku.id])"
            :save-seq="priceSaveSeqBySku?.[sku.id] ?? 0"
            :reload-seq="priceReloadSeqBySku?.[sku.id] ?? 0"
            @save="val => emit('save-price', product, sku as Sku, val)"
            @reload-latest="emit('reload-sku', product, sku as Sku)"
          />
        </template>
      </el-table-column>

      <el-table-column :label="t('commerce.product.skuDeliverySummary')" min-width="250">
        <template #default="{ row: sku }">
          <div v-if="product.delivery_type === 'CARD'" class="sku-delivery-inline">
            <status-tag
              :tone="cardStockTagType(sku.available_stock)"
              class="saber-mono"
              :label="
                t('commerce.product.stockCountUnit', {
                  count: formatPoints(sku.available_stock || '0'),
                })
              "
            />
            <el-tooltip
              v-if="effectiveUrlText(sku as Sku)"
              :content="effectiveUrlText(sku as Sku)"
              placement="top"
            >
              <status-tag
                variant="category"
                :label="
                  sku.redeem_url?.trim()
                    ? t('commerce.product.customUrlBadge')
                    : t('commerce.product.inheritDefaultBadge')
                "
              />
            </el-tooltip>
            <status-tag v-else variant="category" :label="t('commerce.product.inheritDefaultBadge')" />
            <el-tooltip
              v-if="isStructuredFormat(sku as Sku)"
              :content="formatSummaryText(sku as Sku)"
              placement="top"
            >
              <status-tag
                variant="category"
                :label="
                  t('commerce.product.structuredFormatBadge', {
                    count: formatFieldCount(sku as Sku),
                  })
                "
              />
            </el-tooltip>
            <status-tag v-else variant="category" :label="t('commerce.product.plainFormatBadge')" />
          </div>

          <div v-else-if="product.delivery_type === 'FILE'" class="sku-delivery-inline">
            <template v-if="sku.product_asset_id">
              <status-tag tone="success" :label="t('commerce.product.boundFileStatus')" />
              <span
                v-if="sku.product_asset_name"
                class="sku-file-name saber-mono"
                :title="sku.product_asset_name"
              >
                {{ sku.product_asset_name }}
              </span>
              <copy-chip :value="sku.product_asset_id" size="small" truncate />
            </template>
            <template v-else>
              <status-tag tone="warning" :label="t('commerce.product.unbound')" />
              <span class="sku-unbound-hint">{{ t('commerce.product.unboundFileHint') }}</span>
            </template>
          </div>

          <template v-else>
            <div v-if="sku.entitlement_version" class="sku-entitlement-pills">
              <span class="sku-entitlement-pills__title">
                {{ sku.entitlement_version.title }}
              </span>
              <status-tag
                v-for="(item, idx) in entitlementItems(sku.entitlement_version, sku.provider_code)"
                :key="idx"
                variant="category"
                :label="`${item.label}: ${item.value}`"
              />
            </div>
            <div v-else class="sku-delivery-inline">
              <status-tag tone="warning" :label="t('commerce.product.unbound')" />
              <span class="sku-unbound-hint">{{ t('commerce.product.unboundVersionHint') }}</span>
            </div>
          </template>
        </template>
      </el-table-column>

      <el-table-column :label="t('common.status')" min-width="125">
        <template #default="{ row: sku }">
          <div v-if="canEdit" class="sku-status-cell">
            <el-switch
              size="small"
              :model-value="sku.status === 1"
              :loading="Boolean(togglingStatusIds?.[sku.id])"
              :disabled="busy || Boolean(togglingStatusIds?.[sku.id])"
              :aria-label="sku.name"
              @change="val => emit('toggle-status', product, sku as Sku, Boolean(val))"
            />
            <span class="sku-status-cell__text">
              {{ sku.status === 1 ? t('common.enabled') : t('common.disabled') }}
            </span>
          </div>
          <status-tag
            v-else
            :tone="sku.status === 1 ? 'success' : 'neutral'"
            :label="sku.status === 1 ? t('common.enabled') : t('common.disabled')"
          />
        </template>
      </el-table-column>

      <el-table-column
        v-if="hasAnySkuAction"
        :label="t('common.actions')"
        width="210"
        fixed="right"
        align="center"
      >
        <template #default="{ row: sku }">
          <row-actions
            :show-edit="canEdit"
            :disabled="busy"
            :max-inline="2"
            :actions="skuRowActions(sku as Sku)"
            @edit="emit('edit-sku', product, sku as Sku)"
            @action="key => handleSkuAction(key, sku as Sku)"
          />
        </template>
      </el-table-column>
    </el-table>

    <div v-else-if="!loading" class="sku-expand-box__empty">
      {{ t('commerce.product.skuPreviewEmpty') }}
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed } from 'vue';
import { useI18n } from 'vue-i18n';
import type { Product, Sku } from '@/api/commerce/catalog';
import type { CardFormat } from '@/api/commerce/selfService';
import CopyChip from '@/components/copy-chip/main.vue';
import RowActions, { type RowActionItem } from '@/components/row-actions/main.vue';
import StatusTag from '@/components/status-tag/main.vue';
import { formatCardFormatSummary } from '../cardUsagePresentation';
import { DefaultLowStockThreshold } from '../catalogPresentation';
import { entitlementItems } from '../entitlementPresentation';
import {
  formatPoints,
  resolveEffectiveSkuCover,
  resolveSafeCoverUrl,
} from '../selfServicePresentation';
import ProductCoverThumb from './product-cover-thumb.vue';
import ProductInlinePrice from './product-inline-price.vue';

const props = withDefaults(
  defineProps<{
    product: Product;
    skus: Sku[];
    loading?: boolean;
    failed?: boolean;
    canEdit: boolean;
    canBind: boolean;
    canImport: boolean;
    canViewInventory?: boolean;
    busy?: boolean;
    savingPriceSkuIds?: Record<string, boolean>;
    conflictPriceSkuIds?: Record<string, boolean>;
    priceSaveSeqBySku?: Record<string, number>;
    priceReloadSeqBySku?: Record<string, number>;
    togglingStatusIds?: Record<string, boolean>;
  }>(),
  {
    loading: false,
    failed: false,
    canViewInventory: false,
    busy: false,
    savingPriceSkuIds: () => ({}),
    conflictPriceSkuIds: () => ({}),
    priceSaveSeqBySku: () => ({}),
    priceReloadSeqBySku: () => ({}),
    togglingStatusIds: () => ({}),
  }
);

const emit = defineEmits<{
  retry: [];
  'add-sku': [product: Product];
  'open-workbench': [productId: string];
  'edit-sku': [product: Product, sku: Sku];
  'bind-file': [product: Product, sku: Sku];
  restock: [product: Product, sku: Sku];
  'view-inventory': [product: Product, sku: Sku];
  'save-price': [product: Product, sku: Sku, nextPrice: string];
  'reload-sku': [product: Product, sku: Sku];
  'toggle-status': [product: Product, sku: Sku, enabled: boolean];
}>();

const { t } = useI18n();

const hasAnySkuAction = computed(
  () =>
    props.canEdit ||
    (props.product.delivery_type === 'CARD' && (props.canImport || props.canViewInventory)) ||
    (props.product.delivery_type === 'FILE' && props.canBind)
);

const skuRowActions = (sku: Sku): RowActionItem[] => {
  if (props.product.delivery_type === 'CARD') {
    const actions: RowActionItem[] = [];
    if (props.canImport) {
      actions.push({ key: 'restock', label: t('commerce.product.quickRestock') });
    }
    if (props.canViewInventory) {
      actions.push({ key: 'view-inventory', label: t('commerce.product.viewInventoryAction') });
    }
    return actions;
  }
  if (props.product.delivery_type === 'FILE' && props.canBind) {
    return [
      {
        key: 'bind',
        label: sku.product_asset_id
          ? t('commerce.product.rebindFile')
          : t('commerce.product.bindFile'),
      },
    ];
  }
  return [];
};

const handleSkuAction = (key: string, sku: Sku) => {
  if (key === 'restock') emit('restock', props.product, sku);
  else if (key === 'view-inventory') emit('view-inventory', props.product, sku);
  else if (key === 'bind') emit('bind-file', props.product, sku);
};

const hasOwnSkuCover = (sku: Sku): boolean =>
  Boolean((sku.cover_attach_id ?? '').trim() || resolveSafeCoverUrl(sku.cover_url));

const effectiveUrlText = (sku: Sku): string =>
  (sku.effective_redeem_url || sku.redeem_url || props.product.redeem_url || '').trim();

const effectiveFormatFor = (sku: Sku): CardFormat | undefined =>
  sku.effective_card_format ??
  (sku.card_format_mode === 'custom' ? sku.card_format : props.product.card_format);

const isStructuredFormat = (sku: Sku): boolean => {
  const fmt = effectiveFormatFor(sku);
  return fmt?.mode === 'structured' && (fmt.fields?.length ?? 0) > 0;
};

const formatFieldCount = (sku: Sku): number => effectiveFormatFor(sku)?.fields?.length ?? 0;

const formatSummaryText = (sku: Sku): string => formatCardFormatSummary(effectiveFormatFor(sku));

// 按统一低库存阈值（5）划分卡密库存标签语义色
const cardStockTagType = (raw?: string): 'success' | 'warning' | 'danger' => {
  const text = (raw ?? '').trim();
  if (!/^-?\d+$/.test(text)) return 'danger';
  try {
    const stock = BigInt(text);
    if (stock <= 0n) return 'danger';
    if (stock <= BigInt(DefaultLowStockThreshold)) return 'warning';
    return 'success';
  } catch {
    return 'danger';
  }
};
</script>

<style scoped lang="scss">
.sku-expand-box {
  display: flex;
  flex-direction: column;
  gap: var(--saber-space-3);
  padding: var(--saber-space-3) var(--saber-space-4);
  border: 1px solid var(--saber-border);
  border-radius: var(--saber-radius-surface);
  background: var(--saber-surface-muted);
}

.sku-expand-box__header {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: var(--saber-space-2);
}

.sku-expand-box__title {
  color: var(--saber-text-primary);
  font-size: var(--saber-font-size-sm);
  font-weight: 600;
}

.sku-expand-box__actions {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--saber-space-2);
}

.sku-expand-box__empty {
  padding: var(--saber-space-4) 0;
  color: var(--saber-text-tertiary);
  font-size: var(--saber-font-size-xs);
  text-align: center;
}

.sku-cover-cell {
  display: inline-flex;
  align-items: center;
  gap: var(--saber-space-2);
  min-width: 0;
}

.sku-cell {
  display: flex;
  flex-direction: column;
  gap: var(--saber-space-1);
  min-width: 0;
}

.sku-cell__name {
  color: var(--saber-text-primary);
  font-weight: 500;
}

.sku-cell__sub {
  display: inline-flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--saber-space-1);
  color: var(--saber-text-tertiary);
  font-size: var(--saber-font-size-xs);
}

.sku-delivery-inline {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--saber-space-2);
  min-width: 0;
}

.sku-file-name {
  max-width: 180px;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  color: var(--saber-text-primary);
  font-size: var(--saber-font-size-xs);
}

.sku-unbound-hint {
  color: var(--saber-text-tertiary);
  font-size: var(--saber-font-size-xs);
}

.sku-entitlement-pills {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--saber-space-1);
}

.sku-entitlement-pills__title {
  color: var(--saber-text-primary);
  font-size: var(--saber-font-size-xs);
  font-weight: 500;
}

.sku-status-cell {
  display: inline-flex;
  align-items: center;
  gap: var(--saber-space-2);
}

.sku-status-cell__text {
  color: var(--saber-text-secondary);
  font-size: var(--saber-font-size-xs);
}
</style>
