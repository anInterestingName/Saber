<template>
  <app-dialog
    :model-value="visible"
    size="lg"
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
            :label="`${sku.name} (${formatBalanceMoney(sku.points_price)})`"
            :value="sku.id"
          />
        </el-select>
      </div>
      <product-buyer-preview
        ref="previewRef"
        layout="dialog"
        :initial-view="initialView"
        :name="detail.product.name"
        :category-name="
          categoryPaths.get(detail.product.category_id) || detail.product.category_id
        "
        :delivery-type="(detail.product.delivery_type as 'CARD' | 'FILE' | 'SERVICE')"
        :cover-url="detail.product.cover_url || ''"
        :points-price="activeSku?.points_price || detail.product.min_points_price || ''"
        :description="detail.product.description || ''"
        :highlights="detail.product.highlights || []"
        :usage-guide="detail.product.usage_guide || ''"
        :usage-button-text="detail.product.usage_button_text || ''"
        :redeem-url="detail.product.redeem_url || ''"
        :notice-mode="detail.product.notice_mode || 'default'"
        :exchange-notice="detail.product.exchange_notice || ''"
        :default-notice="defaultNotice || ''"
        :refundable="Boolean(detail.product.refundable)"
        :card-format="detail.product.card_format"
        :initial-cards-count="0"
        :existing-stock="activeSku?.available_stock"
        :entitlement-version="activeSku?.entitlement_version"
        :provider-code="activeSku?.provider_code"
        :file-name="activeSku?.product_asset_name"
        :skus="previewSkus"
        :active-sku-key="skuId"
        :stock-display-mode="stockDisplayMode"
        :low-stock-threshold="lowStockThreshold"
        @select-sku="val => emit('update:skuId', val)"
      />
    </div>
    <template #footer="{ close }">
      <el-button @click="close">{{ t('common.close') }}</el-button>
    </template>
  </app-dialog>
</template>

<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import { useI18n } from 'vue-i18n';
import type { Product, Sku } from '@/api/commerce/catalog';
import type { StockDisplayMode } from '@/api/commerce/selfService';
import AppDialog from '@/components/app-dialog/main.vue';
import { formatBalanceMoney, resolveEffectiveSkuCover } from '../selfServicePresentation';
import ProductBuyerPreview, { type BuyerPreviewSku } from './product-buyer-preview.vue';

const props = withDefaults(
  defineProps<{
    visible: boolean;
    loading: boolean;
    failed: boolean;
    detail: { product: Product; skus: Sku[] } | null;
    skuId: string;
    activeSku?: Sku;
    categoryPaths: Map<string, string>;
    defaultNotice?: string;
    stockDisplayMode?: StockDisplayMode;
    lowStockThreshold?: number;
    initialView?: 'card' | 'modal' | 'use';
  }>(),
  {
    initialView: 'card',
  }
);

const previewRef = ref<InstanceType<typeof ProductBuyerPreview>>();

watch(
  () => props.visible,
  isOpen => {
    if (isOpen && previewRef.value) {
      previewRef.value.activeView = props.initialView;
    }
  }
);

const previewSkus = computed<BuyerPreviewSku[]>(() =>
  (props.detail?.skus ?? []).map(sku => ({
    key: sku.id,
    name: sku.name,
    pointsPrice: sku.points_price,
    status: sku.status,
    existingStock: sku.available_stock,
    initialCardsCount: 0,
    coverUrl: sku.cover_url || '',
    effectiveCoverUrl: resolveEffectiveSkuCover(sku, props.detail?.product),
    entitlementVersion: sku.entitlement_version,
    providerCode: sku.provider_code,
    fileName: sku.product_asset_name,
    usageButtonText: sku.usage_button_text,
    redeemUrl: sku.redeem_url,
    usageGuideMode: sku.usage_guide_mode,
    usageGuide: sku.usage_guide,
    noticeMode: sku.notice_mode,
    exchangeNotice: sku.exchange_notice,
    cardFormatMode: sku.card_format_mode,
    cardFormat: sku.card_format,
    effectiveUsageButtonText: sku.effective_usage_button_text,
    effectiveRedeemUrl: sku.effective_redeem_url,
    effectiveUsageGuide: sku.effective_usage_guide,
    effectiveExchangeNotice: sku.effective_exchange_notice,
    effectiveCardFormat: sku.effective_card_format,
  }))
);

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
