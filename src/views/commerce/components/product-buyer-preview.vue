<template>
  <aside class="buyer-preview">
    <div class="buyer-preview__head">
      <span class="buyer-preview__title">{{ t('commerce.product.previewPanelTitle') }}</span>
      <el-radio-group v-model="activeView" size="small">
        <el-radio-button value="card">{{ t('commerce.product.previewTabCard') }}</el-radio-button>
        <el-radio-button value="modal">{{ t('commerce.product.previewTabModal') }}</el-radio-button>
        <el-radio-button value="use">{{ t('commerce.product.previewTabUse') }}</el-radio-button>
      </el-radio-group>
    </div>

    <div v-if="hasMultiSkus" class="preview-sku-bar">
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
          <span class="preview-sku-pill__name">{{
            sku.name || t('commerce.product.defaultSkuNamePlaceholder')
          }}</span>
          <span v-if="sku.pointsPrice" class="preview-sku-pill__price saber-mono">
            {{ formatPoints(sku.pointsPrice) }}
          </span>
        </button>
      </div>
    </div>

    <div class="buyer-preview__stage">
      <div v-if="activeView === 'card'" class="preview-card">
        <div class="preview-card__top">
          <div class="preview-card__identity">
            <div class="preview-icon" :class="`preview-icon--${deliveryTone}`">
              <img
                v-if="safeCoverUrl"
                :src="safeCoverUrl"
                :alt="displayName"
                class="preview-icon__img"
              />
              <el-icon v-else :size="18">
                <Ticket v-if="deliveryType === 'CARD'" />
                <Connection v-else-if="deliveryType === 'SERVICE'" />
                <Document v-else />
              </el-icon>
            </div>
            <div class="preview-card__meta">
              <span class="preview-card__delivery">
                {{ deliveryTypeMeta(deliveryType).label }}
              </span>
              <span class="preview-card__meta-sep" aria-hidden="true">·</span>
              <span class="preview-card__category">{{ displayCategory }}</span>
            </div>
          </div>
          <el-tag
            :type="shelfStatusTag.type"
            size="small"
            :effect="shelfStatusTag.type === 'danger' ? 'plain' : 'light'"
          >
            {{ shelfStatusTag.label }}
          </el-tag>
        </div>

        <h4 class="preview-card__title">{{ displayName }}</h4>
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
            <small>{{ t('commerce.common.pointsUnit') }}</small>
          </div>
          <el-button type="primary" size="small">{{ t('commerce.shop.redeemNow') }}</el-button>
        </div>
      </div>

      <div v-else-if="activeView === 'modal'" class="preview-modal">
        <div class="preview-modal__banner">
          <div class="preview-icon" :class="`preview-icon--${deliveryTone}`">
            <img
              v-if="safeCoverUrl"
              :src="safeCoverUrl"
              :alt="displayName"
              class="preview-icon__img"
            />
            <el-icon v-else :size="18">
              <Ticket v-if="deliveryType === 'CARD'" />
              <Connection v-else-if="deliveryType === 'SERVICE'" />
              <Document v-else />
            </el-icon>
          </div>
          <div class="preview-modal__banner-body">
            <div class="preview-modal__title">{{ displayName }}</div>
            <div class="preview-modal__meta">
              {{ displayCategory }} · {{ deliveryTypeMeta(deliveryType).label }}
            </div>
          </div>
        </div>

        <div v-if="hasMultiSkus" class="preview-modal__sku-pills">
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
            <span class="preview-sku-pill__name">{{
              sku.name || t('commerce.product.defaultSkuNamePlaceholder')
            }}</span>
            <span v-if="sku.pointsPrice" class="preview-sku-pill__price saber-mono">
              {{ formatPoints(sku.pointsPrice) }}
            </span>
          </button>
        </div>

        <el-tabs v-model="modalTab" class="preview-modal__tabs">
          <el-tab-pane name="detail" :label="t('commerce.shop.tabProductDetail')">
            <div v-if="highlights.length" class="preview-pills">
              <span v-for="(tag, idx) in highlights" :key="`${tag}-${idx}`" class="preview-pill">
                <el-icon><Check /></el-icon>
                <span>{{ tag }}</span>
              </span>
            </div>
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
            <ul class="preview-notice-list">
              <li v-for="(line, idx) in noticeLines" :key="idx">{{ line }}</li>
            </ul>
          </el-tab-pane>
        </el-tabs>

        <div class="preview-modal__summary">
          <span class="saber-mono">{{ formattedPrice }} {{ t('commerce.common.pointsUnit') }}</span>
          <el-button type="primary" size="small">
            {{ t('commerce.shop.proceedToConfirm', { points: formattedPrice }) }}
          </el-button>
        </div>
      </div>

      <div v-else class="preview-use">
        <div class="preview-use__banner">
          <el-icon><Check /></el-icon>
          <span>{{ t('commerce.shop.postOrderHeadline') }}</span>
        </div>

        <template v-if="deliveryType === 'CARD'">
          <div class="preview-use__card">
            <div class="preview-use__code saber-mono">
              {{ t('commerce.product.previewCardSampleCode') }}
            </div>
            <div class="preview-use__actions">
              <el-button type="primary" size="small">{{
                t('commerce.cardUsage.copyOnly')
              }}</el-button>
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
      <div
        class="preview-readiness__footer"
        :class="readiness.readyToPublish ? 'is-ready' : 'is-pending'"
      >
        {{
          readiness.readyToPublish
            ? t('commerce.product.readinessFooterReady')
            : t('commerce.product.readinessFooterPending')
        }}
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
  Connection,
  Document,
  Ticket,
  WarningFilled,
} from '@element-plus/icons-vue';
import type { EntitlementVersion } from '@/api/commerce/fulfillment';
import type { NoticeMode } from '@/api/commerce/selfService';
import type { WorkbenchReadinessResult } from '../catalogPresentation';
import {
  composeEffectiveNotice,
  parseNoticeLines,
  parseUsageSteps,
  resolveDirectRedeemUrl,
} from '../cardUsagePresentation';
import { entitlementItems } from '../entitlementPresentation';
import { deliveryTypeMeta, formatPoints, resolveSafeCoverUrl } from '../selfServicePresentation';

interface BuyerPreviewSku {
  key: string;
  name: string;
  pointsPrice: string;
  status?: number;
  existingStock?: string;
  initialCardsCount?: number;
  entitlementVersion?: EntitlementVersion;
  providerCode?: string;
  fileName?: string;
}

const props = defineProps<{
  name: string;
  categoryName: string;
  deliveryType: 'CARD' | 'FILE' | 'SERVICE';
  coverUrl: string;
  pointsPrice: string;
  description: string;
  highlights: string[];
  usageGuide: string;
  redeemUrl: string;
  noticeMode: NoticeMode;
  exchangeNotice: string;
  defaultNotice: string;
  initialCardsCount: number;
  existingStock?: string;
  entitlementVersion?: EntitlementVersion;
  providerCode?: string;
  fileName?: string;
  skus?: BuyerPreviewSku[];
  readiness?: WorkbenchReadinessResult;
}>();

const { t } = useI18n();

const activeView = ref<'card' | 'modal' | 'use'>('card');
const modalTab = ref<'detail' | 'guide' | 'notice'>('detail');
const selectedSkuKey = ref('');

watch(
  () => props.skus,
  list => {
    if (!list || list.length === 0) {
      selectedSkuKey.value = '';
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
};

const hasMultiSkus = computed(() => (props.skus?.length ?? 0) > 1);
const activeSku = computed(() => {
  if (!props.skus?.length) return undefined;
  return props.skus.find(item => item.key === selectedSkuKey.value) ?? props.skus[0];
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

const deliveryTone = computed(() =>
  props.deliveryType === 'CARD' ? 'card' : props.deliveryType === 'SERVICE' ? 'service' : 'file'
);
const displayName = computed(() => props.name.trim() || t('commerce.product.previewSampleName'));
const displayCategory = computed(
  () => props.categoryName.trim() || t('commerce.product.previewCategoryFallback')
);
const safeCoverUrl = computed(() => resolveSafeCoverUrl(props.coverUrl));
const formattedPrice = computed(() =>
  activePointsPrice.value.trim() ? formatPoints(activePointsPrice.value.trim()) : '0'
);
const usageSteps = computed(() => parseUsageSteps(props.usageGuide));
const safeRedeemUrl = computed(() =>
  props.deliveryType === 'CARD' ? resolveDirectRedeemUrl(props.redeemUrl) : ''
);
const effectiveNotice = computed(() =>
  composeEffectiveNotice(
    props.noticeMode,
    props.exchangeNotice,
    props.defaultNotice || t('commerce.shop.defaultNoticeFallback')
  )
);
const noticeLines = computed(() => parseNoticeLines(effectiveNotice.value));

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
    return total > 0n
      ? {
          label: t('commerce.shop.stockRemaining', { count: formatPoints(total.toString()) }),
          type: 'success' as const,
        }
      : { label: t('commerce.shop.stockZero'), type: 'danger' as const };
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

<style scoped>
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

.buyer-preview__head {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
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

.preview-sku-bar__pills,
.preview-modal__sku-pills {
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
  transition: border-color var(--saber-motion-fast) ease,
    background-color var(--saber-motion-fast) ease, color var(--saber-motion-fast) ease;
}

.preview-sku-pill:hover {
  border-color: var(--el-color-primary-light-5);
  color: var(--saber-text-primary);
}

.preview-sku-pill.is-active {
  border-color: var(--el-color-primary);
  background: var(--saber-accent-soft);
  color: var(--el-color-primary);
  font-weight: 600;
}

.preview-sku-pill.is-disabled {
  opacity: 0.6;
}

.preview-sku-pill__price {
  color: inherit;
}

.buyer-preview__stage {
  display: grid;
  gap: var(--saber-space-3);
}

.preview-card,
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

.preview-card__top,
.preview-card__footer,
.preview-modal__summary {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: var(--saber-space-2);
}

.preview-card__identity,
.preview-modal__banner {
  display: flex;
  align-items: center;
  gap: var(--saber-space-2);
  min-width: 0;
}

.preview-icon {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: var(--saber-control-height);
  height: var(--saber-control-height);
  flex-shrink: 0;
  overflow: hidden;
  border: 1px solid var(--saber-border);
  border-radius: var(--saber-radius-control);
}

.preview-icon--card {
  color: var(--el-color-success);
  background: var(--el-color-success-light-9);
}

.preview-icon--service {
  color: var(--el-color-primary);
  background: var(--el-color-primary-light-9);
}

.preview-icon--file {
  color: var(--el-color-info);
  background: var(--el-color-info-light-9);
}

.preview-icon__img {
  width: 100%;
  height: 100%;
  object-fit: cover;
  display: block;
}

.preview-card__meta {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--saber-space-1);
  min-width: 0;
  font-size: var(--saber-font-size-xs);
  line-height: var(--saber-line-height-tight);
}

.preview-card__delivery {
  color: var(--saber-text-primary);
  font-weight: 500;
}

.preview-card__meta-sep,
.preview-card__category,
.preview-modal__meta {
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

.preview-card__footer {
  padding-top: var(--saber-space-2);
  border-top: 1px solid var(--saber-border);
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

.preview-card__price small {
  font-size: var(--saber-font-size-xs);
  color: var(--saber-text-secondary);
}

.preview-modal__banner-body {
  display: grid;
  gap: var(--saber-space-1);
  min-width: 0;
}

.preview-pill {
  display: inline-flex;
  align-items: center;
  gap: var(--saber-space-1);
  padding: var(--saber-space-1) var(--saber-space-2);
  border-radius: var(--saber-radius-xs);
  background: var(--el-color-success-light-9);
  color: var(--saber-text-primary);
  font-size: var(--saber-font-size-xs);
}

.preview-desc-text {
  margin: var(--saber-space-2) 0 0;
  font-size: var(--saber-font-size-xs);
  color: var(--saber-text-secondary);
  line-height: var(--saber-line-height-relaxed);
  white-space: pre-line;
  max-height: 160px;
  overflow: auto;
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
  background: var(--saber-surface-muted);
  color: var(--el-color-primary);
  font-size: var(--saber-font-size-xs);
  word-break: break-all;
}

.preview-modal__summary {
  padding-top: var(--saber-space-2);
  border-top: 1px solid var(--saber-border);
  font-weight: 600;
}

.preview-use__banner {
  display: flex;
  align-items: center;
  gap: var(--saber-space-2);
  padding: var(--saber-space-2) var(--saber-space-3);
  border-radius: var(--saber-radius-control);
  background: var(--el-color-success-light-9);
  color: var(--el-color-success);
  font-size: var(--saber-font-size-xs);
  font-weight: 600;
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
  color: var(--el-color-success);
}

.preview-readiness__item.is-warn .preview-readiness__icon {
  color: var(--el-color-warning);
}

.preview-readiness__item.is-fail .preview-readiness__icon {
  color: var(--el-color-danger);
}

.preview-readiness__footer {
  padding: var(--saber-space-2) var(--saber-space-3);
  border-radius: var(--saber-radius-control);
  font-size: var(--saber-font-size-xs);
  line-height: var(--saber-line-height-normal);
}

.preview-readiness__footer.is-ready {
  background: var(--el-color-success-light-9);
  color: var(--el-color-success);
}

.preview-readiness__footer.is-pending {
  background: var(--el-color-warning-light-9);
  color: var(--el-color-warning);
}

@media (max-width: 1024px) {
  .buyer-preview {
    position: static;
  }
}
</style>
