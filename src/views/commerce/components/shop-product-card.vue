<template>
  <article
    class="shop-card"
    :class="{
      'shop-card--muted': isUnavailable,
    }"
    role="button"
    tabindex="0"
    @click="handleOpenModal"
    @keydown.enter.space.prevent="handleOpenModal"
  >
    <div class="shop-card__top">
      <div class="shop-card__identity">
        <div
          class="shop-card__icon"
          :class="`shop-card__icon--${deliveryIconTone}`"
          aria-hidden="true"
        >
          <img
            v-if="safeCoverUrl && !coverLoadFailed"
            :src="safeCoverUrl"
            :alt="displayTitle"
            class="shop-card__icon-img"
            @error="coverLoadFailed = true"
          />
          <el-icon v-else :size="20">
            <Ticket v-if="isCard" />
            <Connection v-else-if="isService" />
            <Document v-else />
          </el-icon>
        </div>

        <div class="shop-card__meta">
          <span class="shop-card__delivery">
            {{ deliveryTypeMeta(product.delivery_type).label }}
          </span>
          <span class="shop-card__meta-sep" aria-hidden="true">·</span>
          <span class="shop-card__category">
            {{ categoryName || t('commerce.shop.featuredFallback') }}
          </span>
        </div>
      </div>

      <el-tag
        v-if="statusTagMeta"
        :type="statusTagMeta.type"
        size="small"
        :effect="statusTagMeta.type === 'danger' ? 'plain' : 'light'"
      >
        {{ statusTagMeta.label }}
      </el-tag>
    </div>

    <header class="shop-card__header">
      <h3 class="shop-card__title">{{ displayTitle }}</h3>
      <p v-if="product.description" class="shop-card__desc">{{ product.description }}</p>
    </header>

    <div class="shop-card__policy">
      <commerce-status-tag
        :type="product.refundable ? 'success' : 'warning'"
        :label="
          t(product.refundable ? 'commerce.shop.refundableTag' : 'commerce.shop.nonRefundableTag')
        "
      />
    </div>

    <div v-if="visibleHighlights.length" class="shop-card__highlights">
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
        <span v-if="activePrice" class="shop-card__price saber-mono">
          {{ formatPoints(activePrice) }}
          <small>{{ t('commerce.common.pointsUnit') }}</small>
        </span>
        <span v-if="isUnavailable" class="shop-card__balance shop-card__balance--muted">
          {{ unavailableBalanceHint }}
        </span>
        <span v-else-if="shortfall" class="shop-card__balance shop-card__balance--short saber-mono">
          {{ t('commerce.shop.shortfallLabel', { shortfall: formatPoints(shortfall) }) }}
        </span>
        <span
          v-else-if="projected !== null && projected !== ''"
          class="shop-card__balance shop-card__balance--ok saber-mono"
        >
          {{ t('commerce.shop.pointsSufficient', { points: formatPoints(projected) }) }}
        </span>
      </div>

      <el-button
        type="primary"
        :plain="ctaMeta.plain"
        :disabled="ctaMeta.disabled"
        @click.stop="handlePrimaryAction"
      >
        {{ ctaMeta.label }}
      </el-button>
    </footer>
  </article>
</template>

<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import { useI18n } from 'vue-i18n';
import { Connection, Document, Ticket } from '@element-plus/icons-vue';
import type { Account, Product, Sku, VpnPurchasePreview } from '@/api/commerce/selfService';
import { entitlementItems } from '../entitlementPresentation';
import {
  deliveryTypeMeta,
  formatEpoch,
  formatPoints,
  pointsShortfall,
  purchaseActionText,
  purchaseReasonText,
  remainingPoints,
  resolveSafeCoverUrl,
} from '../selfServicePresentation';
import CommerceStatusTag from './commerce-status-tag.vue';

interface SpecRow {
  label: string;
  value: string;
  warn?: boolean;
}

const props = defineProps<{
  product: Product;
  sku: Sku | null;
  displayTitle: string;
  categoryName: string;
  quote?: VpnPurchasePreview | null;
  balance?: Account | null;
  canRedeem: boolean;
  actionDisabled: boolean;
}>();

const emit = defineEmits<{
  open: [payload: { productId: string; skuId?: string }];
}>();

const { t } = useI18n();

const coverLoadFailed = ref(false);
const safeCoverUrl = computed(() => resolveSafeCoverUrl(props.product.cover_url));

watch(safeCoverUrl, () => {
  coverLoadFailed.value = false;
});

const isCard = computed(() => props.product.delivery_type === 'CARD');
const isService = computed(() => props.product.delivery_type === 'SERVICE');
const isFile = computed(() => props.product.delivery_type === 'FILE');

const deliveryIconTone = computed(() => {
  if (isCard.value) return 'card';
  if (isService.value) return 'service';
  return 'file';
});

const isSkuSelectable = (sku: Sku) => {
  if (isCard.value) return (Number(sku.available_stock) || 0) > 0;
  if (isService.value) return sku.redeemable !== false;
  return true;
};

const isUnavailable = computed(() =>
  Boolean(
    props.sku && (!isSkuSelectable(props.sku) || (isService.value && Boolean(props.quote?.reason)))
  )
);

const unavailableBalanceHint = computed(() =>
  isCard.value ? t('commerce.shop.soldOutBalanceHint') : t('commerce.shop.unavailableBalanceHint')
);

const activePrice = computed(() => {
  const sku = props.sku;
  if (!sku) return '';
  return sku.vpn_purchase_preview ? props.quote?.points_price ?? sku.points_price : sku.points_price;
});

const statusTagMeta = computed(() => {
  const sku = props.sku;
  if (!sku) return null;
  if (isCard.value) {
    const stock = Number(sku.available_stock) || 0;
    if (stock <= 0) return { label: t('commerce.shop.stockZero'), type: 'danger' as const };
    if (stock <= 5) return { label: t('commerce.shop.stockLow', { count: stock }), type: 'warning' as const };
    return { label: t('commerce.shop.stockRemaining', { count: stock }), type: 'success' as const };
  }
  if (isService.value) {
    if (!sku.redeemable || props.quote?.reason) {
      return { label: t('commerce.shop.unavailable'), type: 'warning' as const };
    }
    if (props.quote?.action === 'renew') {
      return { label: t('commerce.shop.serviceRenewTag'), type: 'primary' as const };
    }
    if (props.quote?.action === 'activate') {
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
  const sku = props.sku;
  if (!sku || !isService.value) return [];
  const rows: SpecRow[] = entitlementItems(sku.entitlement_version, sku.provider_code).map(item => ({
    label: item.label,
    value: item.value,
  }));
  const reason = purchaseReasonText(props.quote);
  if (reason) {
    rows.push({ label: t('commerce.shop.specInfoLabel'), value: reason, warn: true });
  } else if (props.quote?.action === 'renew' && (props.quote.renewed_expires_at || props.quote.expires_at)) {
    rows.push({
      label: t('commerce.renewal.newExpiry'),
      value: formatEpoch(props.quote.renewed_expires_at ?? props.quote.expires_at),
    });
  }
  return rows;
});

const shortfall = computed(() => {
  if (!props.balance || !activePrice.value) return '';
  return pointsShortfall(activePrice.value, props.balance.available);
});

const projected = computed(() => {
  if (!props.balance || !activePrice.value || shortfall.value) return null;
  return remainingPoints(props.balance.available, activePrice.value);
});

const ctaMeta = computed(() => {
  if (!props.canRedeem) {
    return { label: t('commerce.shop.viewDetails'), disabled: false, plain: true };
  }
  const sku = props.sku;
  if (!sku) {
    return { label: t('commerce.shop.viewDetails'), disabled: false, plain: true };
  }
  if (isCard.value && (Number(sku.available_stock) || 0) <= 0) {
    return { label: t('commerce.shop.soldOutTag'), disabled: true, plain: false };
  }
  if (isService.value && (!sku.redeemable || Boolean(props.quote?.reason))) {
    return { label: t('commerce.shop.unavailable'), disabled: true, plain: false };
  }
  if (shortfall.value) {
    return {
      label: t('commerce.shop.viewDetails'),
      disabled: false,
      plain: true,
    };
  }
  if (isService.value && sku.vpn_purchase_preview) {
    return {
      label: purchaseActionText(props.quote),
      disabled: props.actionDisabled,
      plain: false,
    };
  }
  return { label: t('commerce.shop.redeemNow'), disabled: props.actionDisabled, plain: false };
});

const handleOpenModal = () => {
  emit('open', { productId: props.product.id, skuId: props.sku?.id });
};

const handlePrimaryAction = () => {
  handleOpenModal();
};
</script>

<style scoped>
.shop-card {
  display: flex;
  min-width: 0;
  flex-direction: column;
  gap: var(--saber-space-3);
  padding: var(--saber-space-4);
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

.shop-card__top,
.shop-card__spec-row,
.shop-card__footer {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: var(--saber-space-2);
}

.shop-card__identity {
  display: flex;
  align-items: center;
  gap: var(--saber-space-2);
  min-width: 0;
}

.shop-card__icon {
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
}

.shop-card__icon--card {
  color: var(--el-color-success);
  background: var(--el-color-success-light-9);
  border-color: var(--el-color-success-light-7);
}

.shop-card__icon--service {
  color: var(--el-color-primary);
  background: var(--el-color-primary-light-9);
  border-color: var(--el-color-primary-light-7);
}

.shop-card__icon--file {
  color: var(--el-color-info);
  background: var(--el-color-info-light-9);
  border-color: var(--el-color-info-light-7);
}

.shop-card__icon-img {
  width: 100%;
  height: 100%;
  object-fit: cover;
  display: block;
}

.shop-card__meta {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--saber-space-1);
  min-width: 0;
  font-size: var(--saber-font-size-xs);
  line-height: var(--saber-line-height-tight);
}

.shop-card__delivery {
  color: var(--saber-text-primary);
  font-weight: 500;
}

.shop-card__meta-sep,
.shop-card__category {
  color: var(--saber-text-tertiary);
}

.shop-card__category {
  overflow-wrap: anywhere;
}

.shop-card__header {
  display: grid;
  gap: var(--saber-space-1);
}

.shop-card__title {
  margin: 0;
  font-size: var(--saber-font-size-lg);
  font-weight: 600;
  line-height: var(--saber-line-height-tight);
  color: var(--saber-text-primary);
  overflow-wrap: anywhere;
}

.shop-card__desc {
  margin: 0;
  color: var(--saber-text-secondary);
  font-size: var(--saber-font-size-sm);
  line-height: var(--saber-line-height-normal);
  display: -webkit-box;
  overflow: hidden;
  -webkit-line-clamp: 2;
  -webkit-box-orient: vertical;
}

.shop-card__highlights {
  display: flex;
  flex-wrap: wrap;
  gap: var(--saber-space-1);
}

.shop-card__policy {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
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
  color: var(--el-color-warning);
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
  font-size: var(--saber-font-size-xl);
  font-weight: 600;
  line-height: var(--saber-line-height-tight);
  color: var(--saber-text-primary);
}

.shop-card__price small {
  color: var(--saber-text-secondary);
  font-size: var(--saber-font-size-xs);
  font-weight: 400;
}

.shop-card__balance {
  color: var(--saber-text-tertiary);
  font-size: var(--saber-font-size-xs);
}

.shop-card__balance--ok {
  color: var(--el-color-success);
}

.shop-card__balance--short {
  color: var(--el-color-danger);
}

.shop-card__balance--muted {
  color: var(--saber-text-tertiary);
}
</style>
