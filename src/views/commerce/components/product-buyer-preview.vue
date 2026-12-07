<template>
  <aside class="buyer-preview" :class="{ 'buyer-preview--dialog': isDialogLayout }">
    <div class="buyer-preview__head">
      <div class="buyer-preview__title-group">
        <span class="buyer-preview__title">{{ t('commerce.product.previewPanelTitle') }}</span>
        <status-tag variant="category" :label="coverSourceMeta.label" />
      </div>
      <el-segmented v-model="activeView" :options="viewOptions" size="small" />
    </div>

    <div v-if="hasMultiSkus && !(isDialogLayout && activeView === 'modal')" class="preview-sku-bar">
      <span class="preview-sku-bar__label">{{
        t('commerce.product.previewSkuSelectorLabel')
      }}</span>
      <div class="preview-sku-bar__pills" role="tablist">
        <button
          v-for="sku in skus"
          :key="sku.key"
          type="button"
          class="preview-sku-pill"
          :class="{
            'is-active': sku.key === activeSku?.key,
            'is-disabled': sku.status === 2,
          }"
          @click="selectSku(sku.key)"
        >
          <span class="preview-sku-pill__thumb">
            <product-cover-thumb
              :cover-url="resolveSkuPreviewCover(sku)"
              :delivery-type="deliveryType"
              :alt="sku.name || displayName"
              size="fluid"
              ratio="4/3"
              frameless
            />
          </span>
          <span class="preview-sku-pill__name">{{
            sku.name || t('commerce.product.defaultSkuNamePlaceholder')
          }}</span>
          <span v-if="sku.pointsPrice" class="preview-sku-pill__price saber-mono">
            {{ formatBalanceMoney(sku.pointsPrice) }}
          </span>
        </button>
      </div>
    </div>

    <div class="buyer-preview__stage">
      <div v-if="activeView === 'card'" class="preview-card">
        <div class="preview-card__media">
          <product-cover-thumb
            :cover-url="activeCoverUrl"
            :delivery-type="deliveryType"
            :alt="displayName"
            size="fluid"
            ratio="4/3"
            interactive
            frameless
            show-fallback-label
          >
            <template #overlay>
              <div class="preview-card__overlay-top">
                <span class="preview-cover-badge">
                  {{ deliveryTypeMeta(deliveryType).label }}
                </span>
                <el-tag
                  :type="shelfStatusTag.type"
                  size="small"
                  :effect="shelfStatusTag.type === 'danger' ? 'plain' : 'light'"
                >
                  {{ shelfStatusTag.label }}
                </el-tag>
              </div>
              <div v-if="isRefundable || activeSkuHasOwnCover" class="preview-card__overlay-bottom">
                <span v-if="isRefundable" class="preview-cover-badge">
                  {{ t('commerce.product.refundableTag') }}
                </span>
                <span v-if="activeSkuHasOwnCover" class="preview-cover-badge">
                  {{ t('commerce.product.workbenchPreviewSourceOwn') }}
                </span>
              </div>
            </template>
          </product-cover-thumb>
        </div>

        <div class="preview-card__body">
          <div class="preview-card__category">{{ displayCategory }}</div>
          <h4 class="preview-card__title">{{ modalDisplayTitle }}</h4>
          <p v-if="description" class="preview-card__desc">{{ description }}</p>

          <div v-if="highlights.length" class="preview-card__highlights">
            <span
              v-for="(tag, idx) in highlights.slice(0, 3)"
              :key="`${tag}-${idx}`"
              class="preview-card__highlight-pill"
            >
              {{ tag }}
            </span>
          </div>

          <div class="preview-card__footer">
            <div class="preview-card__price saber-mono">
              <strong>{{ formattedPrice }}</strong>
            </div>
            <el-button type="primary" size="small">{{ t('commerce.shop.redeemNow') }}</el-button>
          </div>
        </div>
      </div>

      <div
        v-else-if="activeView === 'modal'"
        class="preview-modal"
        :class="{ 'preview-modal--dialog': isDialogLayout }"
      >
        <div class="preview-modal__hero">
          <div class="preview-modal__visual">
            <div class="preview-modal__cover">
              <product-cover-thumb
                :cover-url="activeCoverUrl"
                :delivery-type="deliveryType"
                :alt="modalDisplayTitle"
                size="fluid"
                ratio="4/3"
                frameless
                show-fallback-label
              >
                <template #overlay>
                  <div class="preview-modal__cover-footer">
                    <span v-if="hasMultiSkus && activeSku?.name" class="preview-cover-badge">
                      {{ activeSku.name }}
                    </span>
                    <span class="preview-cover-badge">
                      {{ coverSourceMeta.label }}
                    </span>
                  </div>
                </template>
              </product-cover-thumb>
            </div>

            <div v-if="highlights.length" class="preview-pills">
              <span v-for="(tag, idx) in highlights" :key="`${tag}-${idx}`" class="preview-pill">
                <el-icon class="preview-pill__icon"><Check /></el-icon>
                <span>{{ tag }}</span>
              </span>
            </div>

            <div class="preview-modal__guarantee">
              <div class="preview-modal__meta">
                <span>{{ displayCategory }}</span>
                <span aria-hidden="true">·</span>
                <span>{{ t('commerce.shop.modalPlatformGuarantee') }}</span>
              </div>
              <div class="preview-card__policy">
                <status-tag
                  :type="isRefundable ? 'success' : 'warning'"
                  :label="
                    t(
                      isRefundable
                        ? 'commerce.product.refundableTag'
                        : 'commerce.product.nonRefundableTag'
                    )
                  "
                />
                <span class="preview-modal__guarantee-text">
                  {{
                    t(
                      isRefundable
                        ? 'commerce.shop.refundableNoticeLine'
                        : 'commerce.shop.nonRefundableNoticeLine'
                    )
                  }}
                </span>
              </div>
            </div>
          </div>

          <div class="preview-modal__checkout">
            <div class="preview-modal__checkout-head">
              <div class="preview-modal__title">{{ displayName }}</div>
              <div class="preview-modal__price-group">
                <strong class="preview-modal__price saber-mono">{{ formattedPrice }}</strong>
                <el-tag :type="shelfStatusTag.type" size="small" effect="plain">
                  {{ shelfStatusTag.label }}
                </el-tag>
              </div>
            </div>

            <div v-if="hasMultiSkus" class="preview-modal__sku-grid">
              <button
                v-for="sku in skus"
                :key="sku.key"
                type="button"
                class="preview-modal__sku-card"
                :class="{
                  'is-active': sku.key === activeSku?.key,
                  'is-disabled': sku.status === 2,
                }"
                @click="selectSku(sku.key)"
              >
                <span class="preview-modal__sku-thumb">
                  <product-cover-thumb
                    :cover-url="resolveSkuPreviewCover(sku)"
                    :delivery-type="deliveryType"
                    :alt="sku.name || displayName"
                    size="fluid"
                    ratio="4/3"
                    frameless
                  />
                </span>
                <span class="preview-modal__sku-info">
                  <span class="preview-modal__sku-name">
                    {{ sku.name || t('commerce.product.defaultSkuNamePlaceholder') }}
                  </span>
                  <span v-if="sku.pointsPrice" class="preview-modal__sku-price saber-mono">
                    {{ formatBalanceMoney(sku.pointsPrice) }}
                  </span>
                </span>
              </button>
            </div>

            <div class="preview-modal__checkout-row">
              <span class="preview-modal__meta">{{ t('commerce.shop.quantityLabel') }}</span>
              <span class="preview-modal__meta saber-mono">
                {{ deliveryType === 'CARD' ? '1' : t('commerce.shop.limitOnePerOrder') }}
              </span>
            </div>

            <el-button type="primary" class="preview-modal__cta">
              {{ t('commerce.shop.proceedToConfirm', { points: formattedPrice }) }}
            </el-button>
          </div>
        </div>

        <div class="preview-modal__details">
          <div class="preview-modal__details-bar">
            <span class="preview-modal__meta">{{ t('commerce.shop.modalFullWidthHint') }}</span>
          </div>
          <el-tabs v-model="modalTab" class="preview-modal__tabs">
            <el-tab-pane name="detail" :label="t('commerce.shop.tabProductDetail')">
              <p class="preview-desc-text">
                {{ description || t('commerce.shop.noDescription') }}
              </p>
            </el-tab-pane>

            <el-tab-pane
              v-if="usageSteps.length > 0 || safeRedeemUrl"
              name="guide"
              :label="t('commerce.shop.tabUsageGuide')"
            >
              <ol v-if="usageSteps.length" class="preview-steps">
                <li v-for="(step, idx) in usageSteps" :key="idx">{{ step }}</li>
              </ol>
              <div v-if="safeRedeemUrl" class="preview-url saber-mono">{{ safeRedeemUrl }}</div>
            </el-tab-pane>

            <el-tab-pane name="notice" :label="t('commerce.shop.tabExchangeNotice')">
              <div class="preview-notice-refund">
                <status-tag
                  :type="isRefundable ? 'success' : 'warning'"
                  :label="
                    t(
                      isRefundable
                        ? 'commerce.product.refundableTag'
                        : 'commerce.product.nonRefundableTag'
                    )
                  "
                />
              </div>
              <ul class="preview-notice-list">
                <li v-for="(line, idx) in noticeLines" :key="idx">{{ line }}</li>
              </ul>
            </el-tab-pane>
          </el-tabs>
        </div>
      </div>

      <div v-else class="preview-use">
        <div class="preview-use__banner">
          <el-icon class="preview-use__banner-icon"><Check /></el-icon>
          <span>{{ t('commerce.shop.postOrderHeadline') }}</span>
        </div>

        <template v-if="deliveryType === 'CARD'">
          <div class="preview-use__card">
            <div v-if="effectiveCardFormat.mode === 'structured'" class="preview-use__sim-bar">
              <span class="preview-use__sim-label">
                {{ t('commerce.product.previewCardSampleModeLabel') }}
              </span>
              <el-segmented v-model="sampleMode" :options="sampleModeOptions" size="small" />
              <el-button size="small" plain @click="previewMasked = !previewMasked">
                {{
                  previewMasked
                    ? t('commerce.cardUsage.showPlain')
                    : t('commerce.cardUsage.hideSensitive')
                }}
              </el-button>
            </div>

            <div
              v-if="parsedSampleCard.structured && parsedSampleCard.entries.length > 0"
              class="preview-structured-fields"
            >
              <div
                v-for="entry in parsedSampleCard.entries"
                :key="entry.index"
                class="preview-structured-field"
              >
                <div class="preview-structured-field__meta">
                  <span class="preview-structured-field__label">{{ entry.label }}</span>
                  <el-tag
                    v-if="entry.sensitive"
                    size="small"
                    type="info"
                    effect="plain"
                  >
                    {{ t('commerce.cardUsage.sensitiveFieldTag') }}
                  </el-tag>
                </div>
                <div class="preview-structured-field__value-row">
                  <span class="preview-structured-field__val saber-mono">
                    {{
                      previewMasked && entry.sensitive
                        ? t('commerce.cardUsage.maskedPlaceholder')
                        : entry.value
                    }}
                  </span>
                  <el-button size="small" plain>
                    {{ t('commerce.cardUsage.copyFieldAction', { label: entry.label }) }}
                  </el-button>
                </div>
              </div>
            </div>

            <template v-else>
              <inline-hint
                v-if="effectiveCardFormat.mode === 'structured'"
                tone="info"
                :text="t('commerce.cardUsage.nonStandardFallbackNotice')"
              />
              <div class="preview-use__code saber-mono">
                {{ parsedSampleCard.raw }}
              </div>
            </template>

            <div class="preview-use__actions">
              <el-button type="primary" size="small">
                {{
                  parsedSampleCard.structured
                    ? effectiveButtonText || t('commerce.cardUsage.copyFullLine')
                    : effectiveButtonText || t('commerce.cardUsage.copyOnly')
                }}
              </el-button>
              <el-button v-if="safeRedeemUrl" plain size="small">
                {{ t('commerce.cardUsage.openOfficialSite') }}
              </el-button>
            </div>
          </div>
          <ol v-if="usageSteps.length" class="preview-steps">
            <li v-for="(step, idx) in usageSteps" :key="idx">{{ step }}</li>
          </ol>
        </template>

        <template v-else-if="deliveryType === 'SERVICE'">
          <div class="preview-use__card">
            <div class="preview-use__service-title">{{ serviceTitle }}</div>
            <div v-if="serviceMeta.length" class="preview-use__service-items">
              <span v-for="(item, idx) in serviceMeta" :key="idx" class="preview-use__kv">
                {{ item.label }}: <strong class="saber-mono">{{ item.value }}</strong>
              </span>
            </div>
            <el-button type="primary" size="small" plain>
              {{ t('commerce.shop.goToVpnSubscriptions') }}
            </el-button>
          </div>
          <ol v-if="usageSteps.length" class="preview-steps">
            <li v-for="(step, idx) in usageSteps" :key="idx">{{ step }}</li>
          </ol>
        </template>

        <template v-else>
          <div class="preview-use__card">
            <div class="preview-use__file-name saber-mono">
              <el-icon><Document /></el-icon>
              <span>{{ activeFileName || t('commerce.product.previewFileSampleName') }}</span>
            </div>
            <el-button type="primary" size="small">{{
              t('commerce.shop.downloadFileNow')
            }}</el-button>
          </div>
          <ol v-if="usageSteps.length" class="preview-steps">
            <li v-for="(step, idx) in usageSteps" :key="idx">{{ step }}</li>
          </ol>
        </template>
      </div>
    </div>

    <section v-if="deliveryType === 'CARD'" class="preview-sources">
      <div class="preview-sources__head">
        <span class="preview-sources__title">
          {{ t('commerce.product.previewEffectiveSourcesTitle') }}
        </span>
      </div>
      <div class="preview-sources__list">
        <div v-for="row in effectiveSourceRows" :key="row.key" class="preview-source-row">
          <span class="preview-source-row__label">{{ row.label }}</span>
          <div class="preview-source-row__right">
            <status-tag variant="category" :label="row.sourceLabel" />
            <span class="preview-source-row__summary saber-mono" :title="row.summary">
              {{ row.summary }}
            </span>
          </div>
        </div>
      </div>
    </section>

    <section v-if="readiness" class="preview-readiness">
      <div class="preview-readiness__head">
        <span class="preview-readiness__title">{{ t('commerce.product.readinessTitle') }}</span>
      </div>
      <ul class="preview-readiness__list">
        <li
          v-for="item in readiness.items"
          :key="item.key"
          class="preview-readiness__item"
          :class="`is-${item.status}`"
        >
          <el-icon class="preview-readiness__icon">
            <CircleCheckFilled v-if="item.status === 'pass'" />
            <WarningFilled v-else-if="item.status === 'warn'" />
            <CircleCloseFilled v-else />
          </el-icon>
          <span>{{ item.label }}</span>
        </li>
      </ul>
      <inline-hint
        v-if="readiness.readyToPublish"
        tone="success"
        compact
        :text="t('commerce.product.readinessFooterReady')"
      />
      <div v-else class="preview-readiness__footer is-pending">
        {{ t('commerce.product.readinessFooterPending') }}
      </div>
    </section>
  </aside>
</template>

<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import { useI18n } from 'vue-i18n';
import {
  Check,
  CircleCheckFilled,
  CircleCloseFilled,
  Document,
  WarningFilled,
} from '@element-plus/icons-vue';
import type { EntitlementVersion } from '@/api/commerce/fulfillment';
import type {
  CardFormat,
  NoticeMode,
  SkuCardFormatMode,
  SkuNoticeMode,
  StockDisplayMode,
  UsageGuideMode,
} from '@/api/commerce/selfService';
import InlineHint from '@/components/inline-hint/main.vue';
import StatusTag from '@/components/status-tag/main.vue';
import type { WorkbenchReadinessResult } from '../catalogPresentation';
import {
  composeEffectiveNotice,
  formatCardFormatSummary,
  normalizeCardFormat,
  parseCardContent,
  parseNoticeLines,
  parseUsageSteps,
  resolveDirectRedeemUrl,
} from '../cardUsagePresentation';
import { entitlementItems } from '../entitlementPresentation';
import {
  deliveryTypeMeta,
  formatBalanceMoney,
  formatCardStockTagByPolicy,
  resolveSafeCoverUrl,
} from '../selfServicePresentation';
import ProductCoverThumb from './product-cover-thumb.vue';

export interface BuyerPreviewSku {
  key: string;
  name: string;
  pointsPrice: string;
  status?: number;
  existingStock?: string;
  initialCardsCount?: number;
  coverUrl?: string;
  effectiveCoverUrl?: string;
  entitlementVersion?: EntitlementVersion;
  providerCode?: string;
  fileName?: string;
  usageButtonText?: string;
  redeemUrl?: string;
  usageGuideMode?: UsageGuideMode;
  usageGuide?: string;
  noticeMode?: SkuNoticeMode;
  exchangeNotice?: string;
  cardFormatMode?: SkuCardFormatMode;
  cardFormat?: CardFormat;
  effectiveUsageButtonText?: string;
  effectiveRedeemUrl?: string;
  effectiveUsageGuide?: string;
  effectiveExchangeNotice?: string;
  effectiveCardFormat?: CardFormat;
}

const props = withDefaults(
  defineProps<{
    name: string;
    categoryName: string;
    deliveryType: 'CARD' | 'FILE' | 'SERVICE';
    coverUrl: string;
    pointsPrice: string;
    description: string;
    highlights: string[];
    usageGuide: string;
    usageButtonText?: string;
    redeemUrl: string;
    noticeMode: NoticeMode;
    exchangeNotice: string;
    defaultNotice: string;
    refundable?: boolean;
    cardFormat?: CardFormat;
    initialCardsCount: number;
    existingStock?: string;
    entitlementVersion?: EntitlementVersion;
    providerCode?: string;
    fileName?: string;
    skus?: BuyerPreviewSku[];
    activeSkuKey?: string;
    readiness?: WorkbenchReadinessResult;
    stockDisplayMode?: StockDisplayMode;
    lowStockThreshold?: number;
    initialView?: 'card' | 'modal' | 'use';
    layout?: 'sidebar' | 'dialog';
  }>(),
  {
    initialView: 'card',
    layout: 'sidebar',
  }
);

const emit = defineEmits<{
  'select-sku': [key: string];
}>();

const { t } = useI18n();

const isDialogLayout = computed(() => props.layout === 'dialog');
const activeView = ref<'card' | 'modal' | 'use'>(props.initialView);
watch(
  () => props.initialView,
  next => {
    if (next) activeView.value = next;
  }
);

const viewOptions = computed(() => [
  { label: t('commerce.product.previewTabCard'), value: 'card' },
  { label: t('commerce.product.previewTabModal'), value: 'modal' },
  { label: t('commerce.product.previewTabUse'), value: 'use' },
]);
const modalTab = ref<'detail' | 'guide' | 'notice'>('detail');
const selectedSkuKey = ref('');
const sampleMode = ref<'full' | 'missing_optional' | 'non_standard'>('full');
const previewMasked = ref(false);

const sampleModeOptions = computed(() => [
  { value: 'full', label: t('commerce.product.previewSampleFull') },
  { value: 'missing_optional', label: t('commerce.product.previewSampleMissingOptional') },
  { value: 'non_standard', label: t('commerce.product.previewSampleNonStandard') },
]);

watch(
  () => [props.skus, props.activeSkuKey] as const,
  ([list, activeKey]) => {
    if (!list || list.length === 0) {
      selectedSkuKey.value = '';
      return;
    }
    if (activeKey && list.some(item => item.key === activeKey)) {
      selectedSkuKey.value = activeKey;
      return;
    }
    if (list.some(item => item.key === selectedSkuKey.value)) {
      return;
    }
    const preferred = list.find(item => (item.status ?? 1) === 1) ?? list[0];
    selectedSkuKey.value = preferred.key;
  },
  { immediate: true, deep: true }
);

const selectSku = (key: string) => {
  selectedSkuKey.value = key;
  emit('select-sku', key);
};

const hasMultiSkus = computed(() => (props.skus?.length ?? 0) > 1);
const activeSku = computed(() => {
  if (!props.skus?.length) return undefined;
  return props.skus.find(item => item.key === selectedSkuKey.value) ?? props.skus[0];
});

const resolveSkuPreviewCover = (sku?: BuyerPreviewSku): string => {
  const candidates = [sku?.effectiveCoverUrl, sku?.coverUrl, props.coverUrl];
  for (const candidate of candidates) {
    const safe = resolveSafeCoverUrl(candidate);
    if (safe) return safe;
  }
  return '';
};

const activeCoverUrl = computed(() => resolveSkuPreviewCover(activeSku.value));
const activeSkuHasOwnCover = computed(() => Boolean(resolveSafeCoverUrl(activeSku.value?.coverUrl)));

const coverSourceMeta = computed(() => {
  if (activeSkuHasOwnCover.value) {
    return {
      label: t('commerce.product.workbenchPreviewSourceOwn'),
      tagType: 'primary' as const,
    };
  }
  if (activeCoverUrl.value) {
    return {
      label: t('commerce.product.workbenchPreviewSourceInherit'),
      tagType: 'info' as const,
    };
  }
  return {
    label: t('commerce.product.workbenchPreviewSourceFallback'),
    tagType: 'info' as const,
  };
});

const activePointsPrice = computed(() =>
  activeSku.value ? activeSku.value.pointsPrice : props.pointsPrice
);
const activeInitialCardsCount = computed(() =>
  activeSku.value ? activeSku.value.initialCardsCount ?? 0 : props.initialCardsCount
);
const activeExistingStock = computed(() =>
  activeSku.value ? activeSku.value.existingStock : props.existingStock
);
const activeEntitlementVersion = computed(() =>
  activeSku.value ? activeSku.value.entitlementVersion : props.entitlementVersion
);
const activeProviderCode = computed(() =>
  activeSku.value ? activeSku.value.providerCode : props.providerCode
);
const activeFileName = computed(() =>
  activeSku.value ? activeSku.value.fileName : props.fileName
);

const displayName = computed(() => props.name.trim() || t('commerce.product.previewSampleName'));
const modalDisplayTitle = computed(() =>
  hasMultiSkus.value && activeSku.value?.name
    ? `${displayName.value} · ${activeSku.value.name}`
    : displayName.value
);
const displayCategory = computed(
  () => props.categoryName.trim() || t('commerce.product.previewCategoryFallback')
);
const formattedPrice = computed(() =>
  formatBalanceMoney(activePointsPrice.value.trim() || '0')
);
const isRefundable = computed(() => Boolean(props.refundable));

const effectiveButtonText = computed(() => {
  const sku = activeSku.value;
  if (sku?.effectiveUsageButtonText !== undefined) {
    return sku.effectiveUsageButtonText.trim();
  }
  return (sku?.usageButtonText ?? '').trim() || (props.usageButtonText ?? '').trim();
});

const effectiveRedeemUrlRaw = computed(() => {
  const sku = activeSku.value;
  if (sku?.effectiveRedeemUrl !== undefined) {
    return sku.effectiveRedeemUrl.trim();
  }
  return (sku?.redeemUrl ?? '').trim() || (props.redeemUrl ?? '').trim();
});

const effectiveUsageGuideRaw = computed(() => {
  const sku = activeSku.value;
  if (sku?.effectiveUsageGuide !== undefined) {
    return sku.effectiveUsageGuide;
  }
  if (sku?.usageGuideMode === 'custom') {
    return sku.usageGuide ?? '';
  }
  return props.usageGuide ?? '';
});

const usageSteps = computed(() => parseUsageSteps(effectiveUsageGuideRaw.value));
const safeRedeemUrl = computed(() =>
  props.deliveryType === 'CARD' ? resolveDirectRedeemUrl(effectiveRedeemUrlRaw.value) : ''
);

const productEffectiveNotice = computed(() =>
  composeEffectiveNotice(
    props.noticeMode,
    props.exchangeNotice,
    props.defaultNotice || t('commerce.shop.defaultNoticeFallback')
  )
);

const effectiveNotice = computed(() => {
  const sku = activeSku.value;
  if (sku?.effectiveExchangeNotice !== undefined && sku.effectiveExchangeNotice.trim() !== '') {
    return sku.effectiveExchangeNotice;
  }
  if (sku?.noticeMode === 'override') {
    return (sku.exchangeNotice ?? '').trim() || productEffectiveNotice.value;
  }
  if (sku?.noticeMode === 'prepend') {
    return composeEffectiveNotice('prepend', sku.exchangeNotice, productEffectiveNotice.value);
  }
  return productEffectiveNotice.value;
});
const noticeLines = computed(() => parseNoticeLines(effectiveNotice.value));

const effectiveCardFormat = computed<CardFormat>(() => {
  const sku = activeSku.value;
  if (sku?.effectiveCardFormat) {
    return normalizeCardFormat(sku.effectiveCardFormat);
  }
  if (sku?.cardFormatMode === 'custom') {
    return normalizeCardFormat(sku.cardFormat);
  }
  return normalizeCardFormat(props.cardFormat);
});

const buildSampleSegmentValue = (label: string, idx: number, sensitive: boolean): string => {
  const clean = label.trim() || `F${idx + 1}`;
  if (sensitive) return `SEC-${idx + 1}-9X7K`;
  return `DEMO-${clean}-${idx + 1}`;
};

const sampleCardRaw = computed(() => {
  const fmt = effectiveCardFormat.value;
  if (fmt.mode !== 'structured' || !fmt.delimiter || !fmt.fields?.length) {
    return t('commerce.product.previewCardSampleCode');
  }
  if (sampleMode.value === 'non_standard') {
    return 'LEGACY_UNSTRUCTURED_CODE_9981';
  }
  return fmt.fields
    .map((field, idx) => {
      if (sampleMode.value === 'missing_optional' && !field.required) {
        return '';
      }
      return buildSampleSegmentValue(field.label, idx, field.sensitive);
    })
    .join(fmt.delimiter);
});

const parsedSampleCard = computed(() =>
  parseCardContent(sampleCardRaw.value, effectiveCardFormat.value)
);

const effectiveSourceRows = computed(() => {
  const sku = activeSku.value;
  const urlOverridden = Boolean(sku?.redeemUrl?.trim());
  const btnOverridden = Boolean(sku?.usageButtonText?.trim());
  const guideOverridden = sku?.usageGuideMode === 'custom';
  const formatOverridden = sku?.cardFormatMode === 'custom';

  let noticeSourceLabel =
    props.noticeMode === 'default'
      ? t('commerce.product.sourceTenantDefault')
      : t('commerce.product.sourceProductDefault');
  let noticeTagType: 'info' | 'primary' | 'warning' | 'success' =
    props.noticeMode === 'default' ? 'info' : 'primary';
  if (sku?.noticeMode === 'override') {
    noticeSourceLabel = t('commerce.product.sourceSkuOverride');
    noticeTagType = 'success';
  } else if (sku?.noticeMode === 'prepend') {
    noticeSourceLabel = t('commerce.product.sourceSkuPrepend');
    noticeTagType = 'warning';
  }

  return [
    {
      key: 'cover',
      label: t('commerce.product.skuCoverColumn'),
      sourceLabel: coverSourceMeta.value.label,
      tagType: (activeSkuHasOwnCover.value ? 'success' : 'info') as 'success' | 'info',
      summary: activeCoverUrl.value
        ? t(
            activeSkuHasOwnCover.value
              ? 'commerce.product.skuCoverOwnBadge'
              : 'commerce.product.skuCoverInheritBadge'
          )
        : t('commerce.product.coverUsingFallback'),
    },
    {
      key: 'redeemUrl',
      label: t('commerce.product.directRedeemUrlLabel'),
      sourceLabel: urlOverridden
        ? t('commerce.product.sourceSkuOverride')
        : t('commerce.product.sourceProductDefault'),
      tagType: (urlOverridden ? 'success' : 'info') as 'success' | 'info',
      summary: safeRedeemUrl.value || '—',
    },
    {
      key: 'usageButtonText',
      label: t('commerce.product.usageButtonText'),
      sourceLabel: btnOverridden
        ? t('commerce.product.sourceSkuOverride')
        : t('commerce.product.sourceProductDefault'),
      tagType: (btnOverridden ? 'success' : 'info') as 'success' | 'info',
      summary: effectiveButtonText.value || t('commerce.cardUsage.copyOnly'),
    },
    {
      key: 'usageGuide',
      label: t('commerce.product.usageGuide'),
      sourceLabel: guideOverridden
        ? t('commerce.product.sourceSkuOverride')
        : t('commerce.product.sourceProductDefault'),
      tagType: (guideOverridden ? 'success' : 'info') as 'success' | 'info',
      summary: `${usageSteps.value.length}`,
    },
    {
      key: 'exchangeNotice',
      label: t('commerce.product.noticeModeLabel'),
      sourceLabel: noticeSourceLabel,
      tagType: noticeTagType,
      summary: `${noticeLines.value.length}`,
    },
    {
      key: 'cardFormat',
      label: t('commerce.cardFormat.sectionTitle'),
      sourceLabel: formatOverridden
        ? t('commerce.product.sourceSkuOverride')
        : t('commerce.product.sourceProductDefault'),
      tagType: (formatOverridden ? 'success' : 'info') as 'success' | 'info',
      summary: formatCardFormatSummary(effectiveCardFormat.value),
    },
    {
      key: 'refundable',
      label: t('commerce.product.refundableLabel'),
      sourceLabel: t('commerce.product.sourceProductDefault'),
      tagType: (isRefundable.value ? 'success' : 'warning') as 'success' | 'warning',
      summary: t(
        isRefundable.value ? 'commerce.product.refundableTag' : 'commerce.product.nonRefundableTag'
      ),
    },
  ];
});

const parseNonNegativeBigInt = (raw?: string | number | null): bigint => {
  if (raw === null || raw === undefined) return 0n;
  const text = String(raw).trim();
  if (!/^-?\d+$/.test(text)) return 0n;
  try {
    const val = BigInt(text);
    return val > 0n ? val : 0n;
  } catch {
    return 0n;
  }
};

const shelfStatusTag = computed(() => {
  if (props.deliveryType === 'CARD') {
    const existing = parseNonNegativeBigInt(activeExistingStock.value);
    const rawIncoming = activeInitialCardsCount.value;
    const incoming = Number.isFinite(rawIncoming)
      ? BigInt(Math.max(0, Math.trunc(rawIncoming)))
      : 0n;
    const total = existing + incoming;
    return formatCardStockTagByPolicy(total, props.stockDisplayMode, props.lowStockThreshold);
  }
  if (props.deliveryType === 'SERVICE') {
    return { label: t('commerce.shop.serviceConfiguredTag'), type: 'primary' as const };
  }
  return { label: t('commerce.shop.fileImmediateDownload'), type: 'info' as const };
});

const serviceTitle = computed(() => activeEntitlementVersion.value?.title || displayName.value);
const serviceMeta = computed(() =>
  activeEntitlementVersion.value
    ? entitlementItems(activeEntitlementVersion.value, activeProviderCode.value)
    : []
);

watch([usageSteps, safeRedeemUrl], ([steps, url]) => {
  if (modalTab.value === 'guide' && steps.length === 0 && !url) {
    modalTab.value = 'detail';
  }
});

defineExpose({
  activeView,
  modalTab,
  selectedSkuKey,
  hasMultiSkus,
  activeSku,
  selectSku,
  shelfStatusTag,
});
</script>

<style scoped lang="scss">
@use '@/views/commerce/styles/cover-tokens';

.buyer-preview {
  position: sticky;
  top: 0;
  display: grid;
  gap: var(--saber-space-3);
  padding: var(--saber-space-4);
  border: 1px solid var(--saber-border);
  border-radius: var(--saber-radius-surface);
  background: var(--saber-surface-muted);
}

.buyer-preview--dialog {
  position: static;
  padding: 0;
  border: none;
  background: transparent;
}

.buyer-preview__head {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: var(--saber-space-2);
}

.buyer-preview__title-group {
  display: inline-flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--saber-space-2);
}

.buyer-preview__title {
  font-size: var(--saber-font-size-sm);
  font-weight: 600;
  color: var(--saber-text-primary);
}

.preview-sku-bar {
  display: grid;
  gap: var(--saber-space-1);
}

.preview-sku-bar__label {
  font-size: var(--saber-font-size-xs);
  color: var(--saber-text-secondary);
}

.preview-sku-bar__pills {
  display: flex;
  flex-wrap: wrap;
  gap: var(--saber-space-1);
}

.preview-sku-pill {
  display: inline-flex;
  align-items: center;
  gap: var(--saber-space-1);
  padding: var(--saber-space-1) var(--saber-space-2);
  border: 1px solid var(--saber-border);
  border-radius: var(--saber-radius-round);
  background: var(--saber-surface);
  color: var(--saber-text-secondary);
  font-size: var(--saber-font-size-xs);
  cursor: pointer;
  transition:
    border-color var(--saber-motion-fast) ease,
    background-color var(--saber-motion-fast) ease,
    color var(--saber-motion-fast) ease;
}

.preview-sku-pill:hover {
  border-color: var(--el-color-primary-light-5);
  color: var(--saber-text-primary);
}

.preview-sku-pill.is-active {
  border-color: var(--el-color-primary);
  background: var(--saber-accent-soft);
  color: var(--saber-accent-text);
  font-weight: 600;
}

.preview-sku-pill.is-disabled {
  opacity: 0.6;
}

.preview-sku-pill__thumb {
  width: var(--saber-space-6);
  aspect-ratio: 4 / 3;
  flex-shrink: 0;
  overflow: hidden;
  border: 1px solid var(--saber-border);
  border-radius: var(--saber-radius-xs);
  background: var(--saber-commerce-cover-surface);
}

.preview-sku-pill__price {
  color: inherit;
}

.buyer-preview__stage {
  display: grid;
  gap: var(--saber-space-3);
}

.preview-card {
  display: flex;
  flex-direction: column;
  overflow: hidden;
  border: 1px solid var(--saber-border);
  border-radius: var(--saber-radius-surface);
  background: var(--saber-surface);
}

.buyer-preview--dialog .preview-card {
  max-width: 380px;
  width: 100%;
  margin: 0 auto;
}

.preview-card__media {
  position: relative;
  width: 100%;
  border-bottom: 1px solid var(--saber-border);
  background: var(--saber-commerce-cover-surface);
}

.preview-card__overlay-top {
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

.preview-card__overlay-bottom,
.preview-modal__cover-footer {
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

.preview-cover-badge {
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

.preview-card__body {
  display: grid;
  gap: var(--saber-space-2);
  padding: var(--saber-space-4);
}

.preview-modal,
.preview-use,
.preview-readiness {
  display: grid;
  gap: var(--saber-space-3);
  padding: var(--saber-space-4);
  border: 1px solid var(--saber-border);
  border-radius: var(--saber-radius-surface);
  background: var(--saber-surface);
}

.preview-modal__hero {
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  gap: var(--saber-space-4);
  align-items: start;
}

.preview-modal--dialog .preview-modal__hero {
  grid-template-columns: minmax(0, 44fr) minmax(0, 56fr);
}

.preview-modal__visual,
.preview-modal__checkout {
  display: grid;
  gap: var(--saber-space-3);
  min-width: 0;
}

.preview-modal__cover {
  overflow: hidden;
  border: 1px solid var(--saber-border);
  border-radius: var(--saber-radius-overlay);
  background: var(--saber-commerce-cover-surface);
}

.preview-modal__guarantee {
  display: grid;
  gap: var(--saber-space-2);
  padding: var(--saber-space-3);
  border: 1px solid var(--saber-border);
  border-radius: var(--saber-radius-control);
  background: var(--saber-surface-muted);
}

.preview-modal__guarantee-text {
  color: var(--saber-text-secondary);
  font-size: var(--saber-font-size-xs);
  line-height: var(--saber-line-height-normal);
}

.preview-modal__checkout {
  padding: var(--saber-space-4);
  border: 1px solid var(--saber-border);
  border-radius: var(--saber-radius-surface);
  background: var(--saber-surface-muted);
}

.preview-modal__checkout-head {
  display: grid;
  gap: var(--saber-space-2);
  padding-bottom: var(--saber-space-3);
  border-bottom: 1px solid var(--saber-border);
}

.preview-modal__price {
  font-size: var(--saber-font-size-2xl);
  font-weight: 700;
  color: var(--saber-text-primary);
}

.preview-modal__sku-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: var(--saber-space-2);
}

.buyer-preview:not(.buyer-preview--dialog) .preview-modal__sku-grid {
  grid-template-columns: minmax(0, 1fr);
}

.preview-modal__sku-card {
  display: flex;
  align-items: center;
  gap: var(--saber-space-2);
  min-width: 0;
  padding: var(--saber-space-2);
  border: 1px solid var(--saber-border);
  border-radius: var(--saber-radius-control);
  background: var(--saber-surface);
  color: var(--saber-text-primary);
  text-align: left;
  cursor: pointer;
  transition:
    border-color var(--saber-motion-fast) ease,
    background-color var(--saber-motion-fast) ease,
    box-shadow var(--saber-motion-fast) ease;
}

.preview-modal__sku-card:hover {
  border-color: var(--el-color-primary-light-5);
}

.preview-modal__sku-card.is-active {
  border-color: var(--saber-commerce-cover-thumb-active-border);
  background: var(--saber-accent-soft);
  box-shadow: var(--saber-commerce-cover-thumb-active-ring);
}

.preview-modal__sku-card.is-disabled {
  opacity: 0.6;
}

.preview-modal__sku-thumb {
  width: var(--saber-space-8);
  aspect-ratio: 4 / 3;
  flex-shrink: 0;
  overflow: hidden;
  border: 1px solid var(--saber-border);
  border-radius: var(--saber-radius-xs);
  background: var(--saber-commerce-cover-surface);
}

.preview-modal__sku-info {
  display: grid;
  gap: var(--saber-space-1);
  min-width: 0;
  flex: 1 1 auto;
}

.preview-modal__sku-name {
  font-size: var(--saber-font-size-xs);
  font-weight: 500;
  color: var(--saber-text-primary);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.preview-modal__sku-price {
  font-size: var(--saber-font-size-xs);
  color: var(--saber-text-secondary);
}

.preview-modal__sku-card.is-active .preview-modal__sku-price {
  color: var(--saber-accent-text);
  font-weight: 600;
}

.preview-modal__checkout-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--saber-space-2);
}

.preview-modal__cta {
  width: 100%;
}

.preview-modal__details {
  display: grid;
  gap: var(--saber-space-2);
  padding: var(--saber-space-3) var(--saber-space-4);
  border: 1px solid var(--saber-border);
  border-radius: var(--saber-radius-surface);
  background: var(--saber-surface-muted);
}

.preview-modal__details-bar {
  display: flex;
  justify-content: flex-end;
}

.preview-card__footer {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: var(--saber-space-2);
  padding-top: var(--saber-space-2);
  border-top: 1px solid var(--saber-border);
}

.preview-card__category,
.preview-modal__meta {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--saber-space-1);
  font-size: var(--saber-font-size-xs);
  color: var(--saber-text-tertiary);
}

.preview-card__highlight-pill {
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

.preview-card__title,
.preview-modal__title {
  margin: 0;
  font-size: var(--saber-font-size-base);
  font-weight: 600;
  color: var(--saber-text-primary);
  overflow-wrap: anywhere;
}

.preview-card__desc {
  margin: 0;
  font-size: var(--saber-font-size-xs);
  color: var(--saber-text-secondary);
  display: -webkit-box;
  overflow: hidden;
  -webkit-line-clamp: 2;
  -webkit-box-orient: vertical;
}

.preview-card__highlights,
.preview-pills {
  display: flex;
  flex-wrap: wrap;
  gap: var(--saber-space-1);
}

.preview-card__price {
  display: flex;
  align-items: baseline;
  gap: var(--saber-space-1);
  color: var(--saber-text-primary);
}

.preview-card__price strong {
  font-size: var(--saber-font-size-lg);
}

.preview-pill {
  display: inline-flex;
  align-items: center;
  gap: var(--saber-space-1);
  padding: var(--saber-space-1) var(--saber-space-2);
  border: 1px solid var(--saber-border);
  border-radius: var(--saber-radius-xs);
  background: var(--saber-surface-muted);
  color: var(--saber-text-secondary);
  font-size: var(--saber-font-size-xs);
}

.preview-pill__icon {
  color: var(--saber-status-success-text);
}

.preview-desc-text {
  margin: 0;
  font-size: var(--saber-font-size-sm);
  color: var(--saber-text-secondary);
  line-height: var(--saber-line-height-relaxed);
  white-space: pre-line;
  overflow-wrap: anywhere;
}

.preview-steps,
.preview-notice-list {
  margin: 0;
  padding-left: var(--saber-space-4);
  display: grid;
  gap: var(--saber-space-1);
  font-size: var(--saber-font-size-xs);
  color: var(--saber-text-secondary);
}

.preview-url {
  margin-top: var(--saber-space-2);
  padding: var(--saber-space-2);
  border-radius: var(--saber-radius-xs);
  background: var(--saber-surface);
  color: var(--saber-accent-text);
  font-size: var(--saber-font-size-xs);
  word-break: break-all;
}

.preview-modal__price-group {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: var(--saber-space-2);
}

.preview-use__banner {
  display: flex;
  align-items: center;
  gap: var(--saber-space-2);
  padding: var(--saber-space-2) var(--saber-space-3);
  border: 1px solid var(--saber-border);
  border-radius: var(--saber-radius-control);
  background: var(--saber-surface-muted);
  color: var(--saber-text-primary);
  font-size: var(--saber-font-size-xs);
  font-weight: 600;
}

.preview-use__banner-icon {
  color: var(--saber-status-success-text);
  flex-shrink: 0;
}

.preview-use__card {
  display: grid;
  gap: var(--saber-space-2);
  padding: var(--saber-space-3);
  border: 1px solid var(--saber-border);
  border-radius: var(--saber-radius-control);
  background: var(--saber-surface-muted);
}

.preview-use__code {
  padding: var(--saber-space-2);
  border-radius: var(--saber-radius-xs);
  background: var(--saber-surface);
  font-size: var(--saber-font-size-sm);
  font-weight: 600;
}

.preview-use__actions {
  display: flex;
  flex-wrap: wrap;
  gap: var(--saber-space-2);
}

.preview-use__actions .el-button + .el-button {
  margin-left: 0;
}

.preview-use__service-title {
  font-size: var(--saber-font-size-sm);
  font-weight: 600;
}

.preview-use__service-items {
  display: flex;
  flex-wrap: wrap;
  gap: var(--saber-space-2);
  font-size: var(--saber-font-size-xs);
  color: var(--saber-text-secondary);
}

.preview-use__file-name {
  display: flex;
  align-items: center;
  gap: var(--saber-space-2);
  font-size: var(--saber-font-size-xs);
  color: var(--saber-text-primary);
}

.preview-readiness {
  gap: var(--saber-space-2);
}

.preview-readiness__head {
  display: flex;
  align-items: center;
  justify-content: space-between;
}

.preview-readiness__title {
  font-size: var(--saber-font-size-sm);
  font-weight: 600;
  color: var(--saber-text-primary);
}

.preview-readiness__list {
  margin: 0;
  padding: 0;
  list-style: none;
  display: grid;
  gap: var(--saber-space-2);
}

.preview-readiness__item {
  display: flex;
  align-items: center;
  gap: var(--saber-space-2);
  font-size: var(--saber-font-size-xs);
  line-height: var(--saber-line-height-normal);
  color: var(--saber-text-secondary);
}

.preview-readiness__icon {
  flex-shrink: 0;
}

.preview-readiness__item.is-pass .preview-readiness__icon {
  color: var(--saber-status-success-text);
}

.preview-readiness__item.is-warn .preview-readiness__icon {
  color: var(--saber-status-warning-text);
}

.preview-readiness__item.is-fail .preview-readiness__icon {
  color: var(--saber-status-danger-text);
}

.preview-readiness__footer {
  padding: var(--saber-space-2) var(--saber-space-3);
  border: 1px solid var(--saber-border);
  border-radius: var(--saber-radius-control);
  font-size: var(--saber-font-size-xs);
  line-height: var(--saber-line-height-normal);
}

.preview-readiness__footer.is-pending {
  border-left: 3px solid var(--saber-status-warning-dot);
  background: var(--saber-status-warning-soft);
  color: var(--saber-text-primary);
}

.preview-card__policy,
.preview-notice-refund {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--saber-space-2);
}

.preview-notice-refund {
  margin-bottom: var(--saber-space-2);
}

.preview-use__sim-bar {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--saber-space-2);
}

.preview-use__sim-bar .el-button + .el-button {
  margin-left: 0;
}

.preview-use__sim-label {
  font-size: var(--saber-font-size-xs);
  color: var(--saber-text-tertiary);
}

.preview-structured-fields {
  display: grid;
  gap: var(--saber-space-2);
}

.preview-structured-field {
  display: grid;
  gap: var(--saber-space-1);
  padding: var(--saber-space-2);
  border: 1px solid var(--saber-border);
  border-radius: var(--saber-radius-xs);
  background: var(--saber-surface);
}

.preview-structured-field__meta {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--saber-space-2);
}

.preview-structured-field__label {
  font-size: var(--saber-font-size-xs);
  font-weight: 600;
  color: var(--saber-text-secondary);
}

.preview-structured-field__value-row {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: var(--saber-space-2);
}

.preview-structured-field__val {
  font-size: var(--saber-font-size-xs);
  color: var(--saber-text-primary);
  word-break: break-all;
}

.preview-sources {
  display: grid;
  gap: var(--saber-space-2);
  padding: var(--saber-space-3);
  border: 1px solid var(--saber-border);
  border-radius: var(--saber-radius-surface);
  background: var(--saber-surface);
}

.preview-sources__head {
  display: flex;
  align-items: center;
  justify-content: space-between;
}

.preview-sources__title {
  font-size: var(--saber-font-size-xs);
  font-weight: 600;
  color: var(--saber-text-primary);
}

.preview-sources__list {
  display: grid;
  gap: var(--saber-space-2);
}

.preview-source-row {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: var(--saber-space-2);
  font-size: var(--saber-font-size-xs);
}

.preview-source-row__label {
  color: var(--saber-text-secondary);
}

.preview-source-row__right {
  display: inline-flex;
  align-items: center;
  gap: var(--saber-space-2);
  min-width: 0;
  max-width: 100%;
}

.preview-source-row__summary {
  max-width: 160px;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  color: var(--saber-text-tertiary);
}

@media (max-width: 1024px) {
  .buyer-preview {
    position: static;
  }
}

@media (max-width: 820px) {
  .preview-modal--dialog .preview-modal__hero {
    grid-template-columns: minmax(0, 1fr);
  }
}

@media (max-width: 560px) {
  .preview-modal__sku-grid {
    grid-template-columns: minmax(0, 1fr);
  }
}
</style>
