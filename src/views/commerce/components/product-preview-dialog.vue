<template>
  <app-dialog
    :model-value="visible"
    size="sm"
    :title="detail?.product.name || t('commerce.product.buyerPreviewAction')"
    :loading="loading"
    :failed="failed"
    @update:model-value="val => emit('update:visible', val)"
    @retry="emit('retry')"
    @close="emit('close')"
  >
    <div v-if="detail" class="buyer-preview-dialog">
      <div v-if="detail.skus.length > 1" class="buyer-preview-dialog__sku-bar">
        <span class="buyer-preview-dialog__sku-label">
          {{ t('commerce.product.previewSkuSelectorLabel') }}
        </span>
        <el-select
          :model-value="skuId"
          size="small"
          class="buyer-preview-dialog__sku-select"
          @update:model-value="val => emit('update:skuId', val)"
        >
          <el-option
            v-for="sku in detail.skus"
            :key="sku.id"
            :label="`${sku.name} (${formatPoints(sku.points_price)} ${t(
              'commerce.common.pointsUnit'
            )})`"
            :value="sku.id"
          />
        </el-select>
      </div>
      <product-buyer-preview
        :name="detail.product.name"
        :category-name="
          categoryPaths.get(detail.product.category_id) || detail.product.category_id
        "
        :delivery-type="detail.product.delivery_type"
        :cover-url="detail.product.cover_url || ''"
        :points-price="activeSku?.points_price || detail.product.min_points_price || ''"
        :description="detail.product.description || ''"
        :highlights="detail.product.highlights || []"
        :usage-guide="detail.product.usage_guide || ''"
        :redeem-url="detail.product.redeem_url || ''"
        :notice-mode="detail.product.notice_mode || 'default'"
        :exchange-notice="detail.product.exchange_notice || ''"
        :default-notice="detail.product.effective_exchange_notice || ''"
        :initial-cards-count="0"
        :existing-stock="activeSku?.available_stock"
        :entitlement-version="activeSku?.entitlement_version"
        :provider-code="activeSku?.provider_code"
        :file-name="activeSku?.product_asset_name"
        :stock-display-mode="stockDisplayMode"
        :low-stock-threshold="lowStockThreshold"
      />
    </div>
    <template #footer="{ close }">
      <el-button @click="close">{{ t('common.close') }}</el-button>
    </template>
  </app-dialog>
</template>

<script setup lang="ts">
import { useI18n } from 'vue-i18n';
import type { Product, Sku } from '@/api/commerce/catalog';
import type { StockDisplayMode } from '@/api/commerce/selfService';
import AppDialog from '@/components/app-dialog/main.vue';
import { formatPoints } from '../selfServicePresentation';
import ProductBuyerPreview from './product-buyer-preview.vue';

defineProps<{
  visible: boolean;
  loading: boolean;
  failed: boolean;
  detail: { product: Product; skus: Sku[] } | null;
  skuId: string;
  activeSku?: Sku;
  categoryPaths: Map<string, string>;
  stockDisplayMode?: StockDisplayMode;
  lowStockThreshold?: number;
}>();

const emit = defineEmits<{
  'update:visible': [value: boolean];
  'update:skuId': [value: string];
  retry: [];
  close: [];
}>();

const { t } = useI18n();
</script>

<style scoped lang="scss">
.buyer-preview-dialog {
  display: flex;
  flex-direction: column;
  gap: var(--saber-space-3);
}

.buyer-preview-dialog__sku-bar {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--saber-space-2);
}

.buyer-preview-dialog__sku-label {
  color: var(--saber-text-secondary);
  font-size: var(--saber-font-size-xs);
}

.buyer-preview-dialog__sku-select {
  flex: 1 1 200px;
  min-width: 0;
}
</style>
