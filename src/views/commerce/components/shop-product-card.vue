<template>
  <article
    class="shop-card"
    :class="{
      'shop-card--muted': isUnavailable,
      'shop-card--grouped': isGroupedMode,
    }"
    role="button"
    tabindex="0"
    @click="handleOpenModal"
    @keydown.enter.self.prevent="handleOpenModal"
    @keydown.space.self.prevent="handleOpenModal"
  >
    <div class="shop-card__media">
      <product-cover-thumb
        :cover-url="activeCoverUrl"
        :delivery-type="product.delivery_type"
        :alt="displayTitle"
        size="fluid"
        ratio="4/3"
        interactive
        frameless
        show-fallback-label
      >
        <template #overlay>
          <div class="shop-card__overlay-top">
            <span class="shop-card__cover-badge">
              {{ deliveryTypeMeta(product.delivery_type).label }}
            </span>
            <span v-if="statusTagMeta" class="shop-card__status-tag">
              <status-tag
                :tone="statusTagMeta.type === 'info' ? 'neutral' : statusTagMeta.type"
                variant="soft"
                :label="statusTagMeta.label"
              />
            </span>
          </div>
          <div v-if="product.refundable || showOwnCoverBadge" class="shop-card__overlay-bottom">
            <span v-if="product.refundable" class="shop-card__cover-badge shop-card__cover-badge--subtle">
              {{ t('commerce.shop.refundableTag') }}
            </span>
            <span v-if="showOwnCoverBadge" class="shop-card__cover-badge shop-card__cover-badge--subtle">
              {{ t('commerce.shop.skuCoverOwnBadge') }}
            </span>
          </div>
        </template>
      </product-cover-thumb>
    </div>

    <div class="shop-card__body">
      <div class="shop-card__category">
        {{ categoryName || t('commerce.shop.featuredFallback') }}
      </div>

      <header class="shop-card__header">
        <h3 class="shop-card__title">{{ displayTitle }}</h3>
        <p v-if="product.description" class="shop-card__desc">{{ product.description }}</p>
      </header>

      <div
        v-if="groupedMultiSku"
        class="shop-card__sku-strip"
        @mouseleave="hoveredSkuId = ''"
        @click.stop
      >
        <div class="shop-card__sku-thumbs">
          <button
            v-for="preview in skuPreviews"
            :key="preview.sku.id"
            type="button"
            class="shop-card__sku-thumb"
            :class="{ 'is-active': activePreviewSkuId === preview.sku.id }"
            :title="preview.sku.name"
            :aria-label="t('commerce.shop.skuThumbAria', { name: preview.sku.name })"
            :aria-pressed="pinnedSkuId === preview.sku.id"
            @mouseenter="hoveredSkuId = preview.sku.id"
            @focus="hoveredSkuId = preview.sku.id"
            @blur="hoveredSkuId = ''"
            @click.stop="handleSelectPreviewSku(preview.sku.id)"
          >
            <product-cover-thumb
              :cover-url="preview.coverUrl"
              :delivery-type="product.delivery_type"
              :alt="preview.sku.name"
              size="fluid"
              ratio="4/3"
              frameless
            />
          </button>
          <span v-if="extraSkuCount > 0" class="shop-card__sku-more saber-mono">
            {{ t('commerce.shop.skuMoreCount', { count: extraSkuCount }) }}
          </span>
        </div>
        <span class="shop-card__sku-caption">
          {{ groupedCaptionText }}
        </span>
      </div>

      <div v-else-if="visibleHighlights.length" class="shop-card__highlights">
        <span
          v-for="(tag, idx) in visibleHighlights"
          :key="`${tag}-${idx}`"
          class="shop-card__highlight-pill"
        >
          {{ tag }}
        </span>
      </div>

      <dl v-else-if="compactSpecRows.length" class="shop-card__specs">
        <div v-for="(item, idx) in compactSpecRows" :key="idx" class="shop-card__spec-row">
          <dt>{{ item.label }}</dt>
          <dd :class="{ 'shop-card__spec-warn': item.warn }">{{ item.value }}</dd>
        </div>
      </dl>

      <footer class="shop-card__footer">
        <div class="shop-card__price-block">
          <span v-if="formattedDisplayPrice" class="shop-card__price saber-mono">
            {{ formattedDisplayPrice }}
          </span>
          <span v-if="isUnavailable" class="shop-card__balance shop-card__balance--muted">
            {{ unavailableBalanceHint }}
          </span>
        </div>

        <el-button
          type="primary"
          size="small"
          :plain="ctaMeta.plain"
          :disabled="ctaMeta.disabled"
          @click.stop="handlePrimaryAction"
        >
          {{ ctaMeta.label }}
        </el-button>
      </footer>
    </div>
  </article>
</template>

<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import { useI18n } from 'vue-i18n';
import type {
  Account,
  Product,
  ShelfDisplayMode,
  Sku,
  VpnPurchasePreview,
} from '@/api/commerce/selfService';
import StatusTag from '@/components/status-tag/main.vue';
import { entitlementItems } from '../entitlementPresentation';
import {
  deliveryTypeMeta,
  formatBalanceMoney,
  formatCardStockTag,
  formatEpoch,
  isCardSkuInStock,
  parseBigIntSafe,
  purchaseActionText,
  purchaseReasonText,
  resolveEffectiveSkuCover,
  resolveSafeCoverUrl,
  type ShopShelfSkuPreview,
} from '../selfServicePresentation';
import ProductCoverThumb from './product-cover-thumb.vue';

interface SpecRow {
  label: string;
  value: string;
  warn?: boolean;
}

const props = withDefaults(
  defineProps<{
    product: Product;
    sku: Sku | null;
    displayTitle: string;
    categoryName: string;
    mode?: ShelfDisplayMode;
    coverUrl?: string;
    skus?: Sku[];
    skuPreviews?: ShopShelfSkuPreview[];
    extraSkuCount?: number;
    minPriceFen?: string;
    hasPriceRange?: boolean;
    quote?: VpnPurchasePreview | null;
    quotes?: Record<string, VpnPurchasePreview>;
    balance?: Account | null;
    canRedeem: boolean;
    actionDisabled: boolean;
    directPayEnabled?: boolean;
  }>(),
  {
    mode: 'flat',
    coverUrl: '',
    skus: () => [],
    skuPreviews: () => [],
    extraSkuCount: 0,
    minPriceFen: '',
    hasPriceRange: false,
    quote: null,
    quotes: () => ({}),
    balance: null,
    directPayEnabled: false,
  }
);

const emit = defineEmits<{
  open: [payload: { productId: string; skuId?: string }];
}>();

const { t } = useI18n();

const isCard = computed(() => props.product.delivery_type === 'CARD');
const isService = computed(() => props.product.delivery_type === 'SERVICE');
const isFile = computed(() => props.product.delivery_type === 'FILE');
const isGroupedMode = computed(() => props.mode === 'grouped');
const groupedMultiSku = computed(() => isGroupedMode.value && props.skuPreviews.length > 1);

const hoveredSkuId = ref('');
const pinnedSkuId = ref('');

watch(
  () => [props.product.id, props.mode] as const,
  () => {
    hoveredSkuId.value = '';
    pinnedSkuId.value = '';
  }
);

const activePreviewSkuId = computed(() => hoveredSkuId.value || pinnedSkuId.value);
const isPreviewingSpecificSku = computed(
  () => groupedMultiSku.value && Boolean(activePreviewSkuId.value)
);

const activePreviewEntry = computed(() => {
  if (!isPreviewingSpecificSku.value) return null;
  return props.skuPreviews.find(item => item.sku.id === activePreviewSkuId.value) ?? null;
});

const selectedSku = computed<Sku | null>(() => activePreviewEntry.value?.sku ?? props.sku);

const resolveSkuQuote = (sku: Sku | null): VpnPurchasePreview | null => {
  if (!sku) return null;
  if (props.quotes && props.quotes[sku.id]) return props.quotes[sku.id];
  if (props.sku && sku.id === props.sku.id) return props.quote ?? null;
  return null;
};

const activeQuote = computed(() => resolveSkuQuote(selectedSku.value));

const isSkuSelectable = (sku: Sku) => {
  if (isCard.value) return isCardSkuInStock(sku);
  if (isService.value) return sku.redeemable !== false;
  return true;
};

const isSkuAvailable = (sku: Sku): boolean =>
  isSkuSelectable(sku) && !(isService.value && Boolean(resolveSkuQuote(sku)?.reason));

const groupedCandidateSkus = computed<Sku[]>(() => {
  if (props.skus.length > 0) return props.skus;
  if (props.skuPreviews.length > 0) return props.skuPreviews.map(item => item.sku);
  return props.sku ? [props.sku] : [];
});

const isUnavailable = computed(() => {
  if (groupedMultiSku.value) {
    return (
      groupedCandidateSkus.value.length > 0 &&
      !groupedCandidateSkus.value.some(sku => isSkuAvailable(sku))
    );
  }
  return Boolean(
    props.sku && (!isSkuSelectable(props.sku) || (isService.value && Boolean(activeQuote.value?.reason)))
  );
});

const unavailableBalanceHint = computed(() =>
  isCard.value ? t('commerce.shop.soldOutBalanceHint') : t('commerce.shop.unavailableBalanceHint')
);

const activeCoverUrl = computed(() => {
  if (activePreviewEntry.value) {
    return activePreviewEntry.value.coverUrl || resolveEffectiveSkuCover(activePreviewEntry.value.sku, props.product);
  }
  if (props.coverUrl) {
    return props.coverUrl;
  }
  return resolveEffectiveSkuCover(selectedSku.value, props.product);
});

const showOwnCoverBadge = computed(() => {
  if (activePreviewEntry.value) {
    return activePreviewEntry.value.hasOwnCover;
  }
  if (!isGroupedMode.value && selectedSku.value) {
    return Boolean(resolveSafeCoverUrl(selectedSku.value.cover_url));
  }
  return false;
});

const resolveSkuPriceFen = (sku: Sku): string => {
  const quote = resolveSkuQuote(sku);
  return sku.vpn_purchase_preview ? quote?.points_price ?? sku.points_price : sku.points_price;
};

const groupedPriceSummary = computed(() => {
  let minVal: bigint | null = null;
  let maxVal: bigint | null = null;
  for (const sku of groupedCandidateSkus.value) {
    const parsed = parseBigIntSafe(resolveSkuPriceFen(sku));
    if (parsed === null) continue;
    if (minVal === null || parsed < minVal) minVal = parsed;
    if (maxVal === null || parsed > maxVal) maxVal = parsed;
  }
  if (minVal !== null && maxVal !== null) {
    return {
      minFen: minVal.toString(),
      hasRange: minVal !== maxVal,
    };
  }
  return {
    minFen: props.minPriceFen || props.sku?.points_price || '',
    hasRange: props.hasPriceRange,
  };
});

const activePrice = computed(() => {
  if (groupedMultiSku.value && !isPreviewingSpecificSku.value) {
    return groupedPriceSummary.value.minFen;
  }
  const sku = selectedSku.value;
  if (!sku) return '';
  return resolveSkuPriceFen(sku);
});

const showPriceRangeSuffix = computed(
  () => groupedMultiSku.value && !isPreviewingSpecificSku.value && groupedPriceSummary.value.hasRange
);

const formattedDisplayPrice = computed(() => {
  if (!activePrice.value) return '';
  const money = formatBalanceMoney(activePrice.value);
  return showPriceRangeSuffix.value
    ? t('commerce.shop.priceFrom', { price: money })
    : money;
});

const totalSkuCount = computed(() =>
  Math.max(groupedCandidateSkus.value.length, props.skuPreviews.length + props.extraSkuCount)
);

const groupedCaptionText = computed(() => {
  if (activePreviewEntry.value?.sku.name) {
    return activePreviewEntry.value.sku.name;
  }
  return t('commerce.shop.skuOptionsCount', { count: totalSkuCount.value });
});

const statusTagMeta = computed(() => {
  const sku = selectedSku.value;
  if (!sku) return null;
  if (isCard.value) {
    return formatCardStockTag(sku);
  }
  if (isService.value) {
    const quote = activeQuote.value;
    if (!sku.redeemable || quote?.reason) {
      return { label: t('commerce.shop.unavailable'), type: 'warning' as const };
    }
    if (quote?.action === 'renew') {
      return { label: t('commerce.shop.serviceRenewTag'), type: 'primary' as const };
    }
    if (quote?.action === 'activate') {
      return { label: t('commerce.shop.serviceActivateTag'), type: 'success' as const };
    }
    return { label: t('commerce.shop.serviceConfiguredTag'), type: 'info' as const };
  }
  if (isFile.value) {
    return { label: t('commerce.shop.fileImmediateDownload'), type: 'info' as const };
  }
  return null;
});

const visibleHighlights = computed(() => (props.product.highlights ?? []).slice(0, 3));

const compactSpecRows = computed<SpecRow[]>(() => {
  const sku = selectedSku.value;
  if (!sku || !isService.value) return [];
  const quote = activeQuote.value;
  const rows: SpecRow[] = entitlementItems(sku.entitlement_version, sku.provider_code).map(item => ({
    label: item.label,
    value: item.value,
  }));
  const reason = purchaseReasonText(quote);
  if (reason) {
    rows.push({ label: t('commerce.shop.specInfoLabel'), value: reason, warn: true });
  } else if (quote?.action === 'renew' && (quote.renewed_expires_at || quote.expires_at)) {
    rows.push({
      label: t('commerce.renewal.newExpiry'),
      value: formatEpoch(quote.renewed_expires_at ?? quote.expires_at),
    });
  }
  return rows;
});

const ctaMeta = computed(() => {
  if (!props.canRedeem) {
    return { label: t('commerce.shop.viewDetails'), disabled: false, plain: true };
  }
  if (groupedMultiSku.value && !isPreviewingSpecificSku.value) {
    if (isUnavailable.value) {
      return {
        label: isCard.value ? t('commerce.shop.soldOutTag') : t('commerce.shop.unavailable'),
        disabled: true,
        plain: false,
      };
    }
    return {
      label: t('commerce.shop.chooseSkuAction'),
      disabled: props.actionDisabled,
      plain: false,
    };
  }
  const sku = selectedSku.value;
  if (!sku) {
    return { label: t('commerce.shop.viewDetails'), disabled: false, plain: true };
  }
  const quote = activeQuote.value;
  if (isCard.value && !isCardSkuInStock(sku)) {
    return { label: t('commerce.shop.soldOutTag'), disabled: true, plain: false };
  }
  if (isService.value && (!sku.redeemable || Boolean(quote?.reason))) {
    return { label: t('commerce.shop.unavailable'), disabled: true, plain: false };
  }
  if (isService.value && sku.vpn_purchase_preview) {
    return {
      label: purchaseActionText(quote),
      disabled: props.actionDisabled,
      plain: false,
    };
  }
  return { label: t('commerce.shop.redeemNow'), disabled: props.actionDisabled, plain: false };
});

const handleSelectPreviewSku = (skuId: string) => {
  pinnedSkuId.value = skuId;
};

const handleOpenModal = () => {
  emit('open', { productId: props.product.id, skuId: selectedSku.value?.id });
};

const handlePrimaryAction = () => {
  handleOpenModal();
};
</script>

<style scoped lang="scss">
@use '@/views/commerce/styles/cover-tokens';

.shop-card {
  display: flex;
  min-width: 0;
  flex-direction: column;
  overflow: hidden;
  border: 1px solid var(--saber-border);
  border-radius: var(--saber-radius-surface);
  background: var(--saber-surface);
  color: var(--saber-text-primary);
  cursor: pointer;
  transition:
    border-color var(--saber-motion-fast) ease,
    box-shadow var(--saber-motion-fast) ease,
    transform var(--saber-motion-fast) ease;
}

.shop-card:hover,
.shop-card:focus-visible {
  border-color: var(--el-color-primary-light-5);
  box-shadow: var(--saber-shadow-card-hover);
  transform: translateY(-2px);
  outline: none;
}

.shop-card--muted {
  opacity: 0.84;
}

@media (prefers-reduced-motion: reduce) {
  .shop-card:hover,
  .shop-card:focus-visible {
    transform: none;
  }
}

.shop-card__media {
  position: relative;
  width: 100%;
  border-bottom: 1px solid var(--saber-border);
  background: var(--saber-commerce-cover-surface);
}

.shop-card__overlay-top {
  position: absolute;
  top: var(--saber-space-2);
  left: var(--saber-space-2);
  right: var(--saber-space-2);
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: var(--saber-space-2);
  pointer-events: none;
}

.shop-card__overlay-bottom {
  position: absolute;
  left: var(--saber-space-2);
  right: var(--saber-space-2);
  bottom: var(--saber-space-2);
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: var(--saber-space-1);
  pointer-events: none;
}

.shop-card__cover-badge {
  display: inline-flex;
  align-items: center;
  max-width: 100%;
  padding: var(--saber-space-1) var(--saber-space-2);
  border: 1px solid var(--saber-commerce-cover-badge-border);
  border-radius: var(--saber-radius-control);
  background: var(--saber-commerce-cover-badge-bg);
  color: var(--saber-commerce-cover-badge-ink);
  font-size: var(--saber-font-size-xs);
  font-weight: 500;
  line-height: var(--saber-line-height-tight);
  backdrop-filter: blur(8px);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.shop-card__cover-badge--subtle {
  border-radius: var(--saber-radius-xs);
}

.shop-card__status-tag {
  display: inline-flex;
  align-items: center;
  flex-shrink: 0;
  border: 1px solid var(--saber-commerce-cover-badge-border);
  border-radius: var(--saber-radius-xs);
  background: var(--saber-commerce-cover-badge-bg);
  backdrop-filter: blur(8px);
}

.shop-card__body {
  display: flex;
  flex: 1 1 auto;
  flex-direction: column;
  gap: var(--saber-space-2);
  min-width: 0;
  padding: var(--saber-space-4);
}

.shop-card__category {
  color: var(--saber-text-tertiary);
  font-size: var(--saber-font-size-xs);
  line-height: var(--saber-line-height-tight);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.shop-card__header {
  display: grid;
  gap: var(--saber-space-1);
}

.shop-card__title {
  margin: 0;
  font-size: var(--saber-font-size-md);
  font-weight: 600;
  line-height: var(--saber-line-height-tight);
  color: var(--saber-text-primary);
  display: -webkit-box;
  overflow: hidden;
  -webkit-line-clamp: 2;
  -webkit-box-orient: vertical;
  overflow-wrap: anywhere;
}

.shop-card__desc {
  margin: 0;
  color: var(--saber-text-secondary);
  font-size: var(--saber-font-size-xs);
  line-height: var(--saber-line-height-normal);
  display: -webkit-box;
  overflow: hidden;
  -webkit-line-clamp: 2;
  -webkit-box-orient: vertical;
}

.shop-card__sku-strip {
  display: grid;
  gap: var(--saber-space-1);
  padding-top: var(--saber-space-1);
}

.shop-card__sku-thumbs {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--saber-space-1);
}

.shop-card__sku-thumb {
  width: var(--saber-control-height);
  aspect-ratio: 4 / 3;
  padding: 0;
  border: 1px solid var(--saber-border);
  border-radius: var(--saber-radius-xs);
  background: var(--saber-commerce-cover-surface);
  overflow: hidden;
  cursor: pointer;
  flex-shrink: 0;
  transition:
    border-color var(--saber-motion-fast) ease,
    box-shadow var(--saber-motion-fast) ease;
}

.shop-card__sku-thumb:hover,
.shop-card__sku-thumb:focus-visible,
.shop-card__sku-thumb.is-active {
  border-color: var(--saber-commerce-cover-thumb-active-border);
  box-shadow: var(--saber-commerce-cover-thumb-active-ring);
  outline: none;
}

.shop-card__sku-more {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  min-width: var(--saber-control-height-small);
  height: var(--saber-control-height-small);
  padding: 0 var(--saber-space-1);
  border: 1px solid var(--saber-border);
  border-radius: var(--saber-radius-xs);
  background: var(--saber-surface-subtle);
  color: var(--saber-text-secondary);
  font-size: var(--saber-font-size-xs);
  font-weight: 500;
}

.shop-card__sku-caption {
  color: var(--saber-text-tertiary);
  font-size: var(--saber-font-size-xs);
  line-height: var(--saber-line-height-tight);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.shop-card__highlights {
  display: flex;
  flex-wrap: wrap;
  gap: var(--saber-space-1);
}

.shop-card__highlight-pill {
  max-width: 100%;
  padding: var(--saber-space-1) var(--saber-space-2);
  border-radius: var(--saber-radius-xs);
  background: var(--saber-surface-subtle);
  color: var(--saber-text-secondary);
  font-size: var(--saber-font-size-xs);
  line-height: var(--saber-line-height-tight);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.shop-card__specs {
  display: grid;
  gap: var(--saber-space-2);
  margin: 0;
  padding: var(--saber-space-3);
  border-radius: var(--saber-radius-control);
  background: var(--saber-surface-subtle);
}

.shop-card__spec-row,
.shop-card__footer {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: var(--saber-space-2);
}

.shop-card__spec-row dt {
  color: var(--saber-text-secondary);
  font-size: var(--saber-font-size-xs);
}

.shop-card__spec-row dd {
  margin: 0;
  color: var(--saber-text-primary);
  font-size: var(--saber-font-size-xs);
  font-weight: 500;
  font-variant-numeric: tabular-nums;
  text-align: right;
  overflow-wrap: anywhere;
}

.shop-card__spec-warn {
  color: var(--saber-status-warning-text);
}

.shop-card__footer {
  margin-top: auto;
  padding-top: var(--saber-space-3);
  border-top: 1px solid var(--saber-border);
  align-items: flex-end;
}

.shop-card__price-block {
  display: grid;
  gap: var(--saber-space-1);
  min-width: 0;
}

.shop-card__price {
  font-size: var(--saber-font-size-lg);
  font-weight: 600;
  line-height: var(--saber-line-height-tight);
  color: var(--saber-text-primary);
}

.shop-card__balance {
  color: var(--saber-text-tertiary);
  font-size: var(--saber-font-size-xs);
}

.shop-card__balance--muted {
  color: var(--saber-text-tertiary);
}
</style>
