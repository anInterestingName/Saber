<template>
  <detail-drawer
    v-model="visible"
    size="md"
    :title="t('commerce.orders.detailDrawerTitle')"
    :subtitle="detail ? t('commerce.orders.orderNoSubtitle', { orderNo: detail.order.order_no }) : undefined"
    :loading="detailLoading"
    :failed="detailFailed"
    @retry="refreshFulfillment(false)"
    @close="clearAll"
  >
    <template v-if="detail" #status>
      <status-tag :type="statusMeta.tagType" :label="statusMeta.label" />
      <status-tag v-if="vpnActionLabel" variant="category" :label="vpnActionLabel" />
      <status-tag
        :type="isRefundable ? 'success' : 'warning'"
        :label="t(isRefundable ? 'commerce.orders.refundableTag' : 'commerce.orders.nonRefundableTag')"
      />
    </template>

    <template v-if="detail">
      <section class="order-status-banner" :class="`order-status-banner--${statusMeta.tagType}`">
        <div class="order-status-banner__main">
          <div class="order-status-banner__badges">
            <status-tag
              :type="statusMeta.tagType"
              :variant="
                statusMeta.tagType === 'warning' || statusMeta.tagType === 'danger'
                  ? 'minimal'
                  : 'auto'
              "
              :label="statusMeta.label"
            />
            <status-tag variant="category" :label="paymentMeta.label" />
            <status-tag v-if="vpnActionLabel" variant="category" :label="vpnActionLabel" />
            <span class="order-status-banner__settled">{{ settlementLabel }}</span>
          </div>
          <p class="order-status-banner__hint">{{ refundMeta?.hint ?? statusMeta.hint }}</p>
          <div
            v-if="!personal && detail.fulfillment?.failure_code"
            class="order-status-banner__failure"
          >
            <span class="failure-label">{{ t('commerce.orders.failureCodeLabel') }}</span>
            <button
              type="button"
              class="failure-code-chip"
              @click="copyValue(detail.fulfillment.failure_code, 'commerce.orders.failureCodeCopied')"
            >
              <span>{{ detail.fulfillment.failure_code }}</span>
              <el-icon><CopyDocument /></el-icon>
            </button>
          </div>
        </div>
        <el-button
          v-if="detail.fulfillment"
          size="small"
          :loading="detailLoading"
          @click="refreshFulfillment(true)"
        >
          {{ t('commerce.orders.refreshStatusShort') }}
        </el-button>
      </section>

      <detail-section v-if="detail.order.reservation" :columns="2">
        <field-value
          :label="t('commerce.renewal.reservationStart')"
          :value="formatEpoch(detail.order.reservation.starts_at)"
          mono
        />
        <field-value
          :label="t('commerce.renewal.reservationEnd')"
          :value="formatEpoch(detail.order.reservation.expires_at)"
          mono
        />
      </detail-section>
      <detail-section v-else-if="detail.order.renewed_expires_at" :columns="2">
        <field-value
          :label="t('commerce.renewal.newExpiry')"
          :value="formatEpoch(detail.order.renewed_expires_at)"
          mono
        />
      </detail-section>

      <section class="order-summary-card">
        <div class="order-summary-card__identity">
          <div class="order-summary-card__cover">
            <product-cover-thumb
              :cover-url="orderCoverUrl"
              :delivery-type="detail.item.delivery_type"
              :alt="t('commerce.orders.coverSnapshotAlt', { product: detail.item.product_name })"
              size="fluid"
              ratio="4/3"
              frameless
              :decorative="false"
            />
          </div>
          <div class="order-summary-card__left">
            <div class="order-summary-card__title-row">
              <h3 class="order-summary-card__title">{{ detail.item.product_name }}</h3>
              <status-tag variant="category" :label="deliveryMeta.label" />
              <status-tag
                :type="isRefundable ? 'success' : 'warning'"
                :label="
                  t(isRefundable ? 'commerce.orders.refundableTag' : 'commerce.orders.nonRefundableTag')
                "
              />
            </div>
            <div class="order-summary-card__meta">
              <span>{{ detail.item.sku_name }}</span>
              <span>·</span>
              <span class="saber-mono">
                {{
                  t('commerce.orders.summaryCardPointsFormula', {
                    price: formatBalanceMoney(detail.item.points_price),
                    qty: detail.item.quantity,
                  })
                }}
              </span>
              <code v-if="detail.item.sku_code" class="sku-code-chip saber-mono">{{ detail.item.sku_code }}</code>
            </div>
          </div>
        </div>
        <div class="order-summary-card__right">
          <div class="order-summary-card__total saber-mono">
            <span class="order-summary-card__points">{{
              formatBalanceMoney(detail.order.total_points)
            }}</span>
          </div>
          <div class="order-summary-card__payment">
            <status-tag variant="category" :label="paymentMeta.label" />
          </div>
          <div
            v-if="paymentMeta.method !== 'BALANCE'"
            class="order-summary-card__breakdown saber-mono"
          >
            {{ paymentMeta.breakdownText }}
          </div>
          <div class="order-summary-card__settled" :class="{ 'is-pending': refundMeta?.tagType === 'warning' }">
            <el-icon v-if="refundMeta?.tagType !== 'warning'"><CircleCheck /></el-icon>
            <span>{{ settlementLabel }}</span>
          </div>
        </div>
      </section>

      <detail-section
        :title="t('commerce.orders.paymentMethodLabel')"
        variant="plain"
        :columns="2"
        :divided="true"
      >
        <field-value :label="t('commerce.orders.paymentMethodLabel')">
          <status-tag variant="category" :label="paymentMeta.label" />
        </field-value>
        <field-value
          :label="t('commerce.orders.balanceDeductedLabel')"
          :value="formatBalanceMoney(paymentMeta.balanceFen)"
          mono
        />
        <field-value
          :label="t('commerce.orders.cashPaidLabel')"
          :value="formatBalanceMoney(paymentMeta.cashFen)"
          mono
        />
        <field-value
          v-if="paymentMeta.cashMethodLabel"
          :label="t('commerce.orders.cashMethodLabel')"
          :value="paymentMeta.cashMethodLabel"
        />
      </detail-section>

      <detail-section
        v-if="detail.order.upgrade_credit"
        :title="t('commerce.orders.upgradeCreditSectionTitle')"
        variant="plain"
        :columns="2"
        :divided="true"
      >
        <field-value
          :label="t('commerce.renewal.originalPointsLabel')"
          :value="
            formatBalanceMoney(
              detail.order.upgrade_credit.original_points ?? detail.order.original_points
            )
          "
          mono
        />
        <field-value
          :label="t('commerce.renewal.creditPointsLabel')"
          :value="
            formatBalanceMoney(
              detail.order.upgrade_credit.credit_points ?? detail.order.credit_points
            )
          "
          mono
        />
        <field-value
          :label="t('commerce.renewal.payablePointsLabel')"
          :value="
            formatBalanceMoney(
              detail.order.upgrade_credit.payable_points ?? detail.order.total_points
            )
          "
          mono
        />
        <field-value
          :label="t('commerce.renewal.sourcePaidPointsLabel')"
          :value="formatBalanceMoney(detail.order.upgrade_credit.source_paid_points)"
          mono
        />
        <field-value
          :label="t('commerce.renewal.timeRatioLabel')"
          :value="formatBpsPercent(detail.order.upgrade_credit.time_ratio_bps)"
          mono
        />
        <field-value
          :label="t('commerce.renewal.trafficRatioLabel')"
          :value="formatBpsPercent(detail.order.upgrade_credit.traffic_ratio_bps)"
          mono
        />
        <field-value
          v-if="detail.order.upgrade_credit.limiting_factor"
          :label="t('commerce.renewal.limitingFactorLabel')"
          :value="upgradeLimitingFactorText(detail.order.upgrade_credit.limiting_factor)"
        />
        <field-value
          v-if="creditSourceOrderId"
          :label="t('commerce.orders.creditSourceOrderIdLabel')"
          :value="creditSourceOrderId"
          mono
          copyable
        />
        <field-value
          v-if="creditSourceSubId"
          :label="t('commerce.orders.creditSourceSubIdLabel')"
          :value="creditSourceSubId"
          mono
          copyable
        />
      </detail-section>

      <div v-if="detail.order.upgrade_credit_locked || cancelBlockedHintText" class="order-vpn-hints">
        <inline-hint
          v-if="detail.order.upgrade_credit_locked"
          tone="info"
          :text="t('commerce.orders.upgradeCreditLockedHint')"
        />
        <inline-hint
          v-if="personal && cancelBlockedHintText && !detail.order.cancelable"
          :tone="cancelBlockedHintTone"
          :text="cancelBlockedHintText"
        />
      </div>

      <section v-if="detail.fulfillment" class="delivery-section">
        <div class="delivery-section__header">
          <h3 class="delivery-section__title">{{ t('commerce.orders.serviceSnapshotTitle') }}</h3>
          <el-button
            v-if="personal && canViewSubscriptions"
            link
            type="primary"
            @click="goTo('/vpn/my-subscriptions')"
          >
            {{ t('commerce.orders.goToVpnSubscriptions') }}
          </el-button>
          <status-tag
            v-else
            variant="category"
            :label="t('commerce.orders.snapshotImmutableTag')"
          />
        </div>

        <div class="snapshot-card">
          <div class="snapshot-card__title">{{ detail.fulfillment.entitlement_version.title }}</div>
          <div v-if="snapshotItems.length" class="snapshot-kpi-grid">
            <div v-for="(item, index) in snapshotItems" :key="index" class="snapshot-kpi-cell">
              <div class="snapshot-kpi-cell__label">{{ item.label }}</div>
              <div class="snapshot-kpi-cell__value mono-num">{{ item.value }}</div>
            </div>
          </div>
        </div>
      </section>

      <section v-else-if="detail.item.delivery_type === 'CARD'" class="delivery-section">
        <div class="delivery-section__header">
          <h3 class="delivery-section__title">{{ t('commerce.orders.deliveryContentTitle') }}</h3>
          <status-tag
            v-if="personal && detail.order.fulfillment_status === 'DELIVERED'"
            :tone="cardDrawerProgress.tagType === 'info' ? 'neutral' : cardDrawerProgress.tagType"
            :label="
              cardDrawerProgress.allUsed
                ? t('commerce.orders.cardAllUsed')
                : t('commerce.orders.cardUsageProgress', {
                    used: cardDrawerProgress.used,
                    total: cardDrawerProgress.total,
                  })
            "
          />
        </div>

        <div v-if="!personal" class="security-notice-card">
          <el-icon class="security-notice-card__icon"><Lock /></el-icon>
          <span>{{ t('commerce.orders.adminCardMaskedHint') }}</span>
        </div>

        <div
          v-else-if="canDeliver && detail.order.fulfillment_status === 'DELIVERED'"
          class="delivery-prompt-card delivery-prompt-card--action"
        >
          <span>{{ t('commerce.orders.cardDeliveryMovedHint') }}</span>
          <el-button type="primary" size="small" @click="emit('open-card-use', orderId)">
            {{ t('commerce.orders.openCardUseDialog') }}
          </el-button>
        </div>

        <div class="snapshot-card-format">
          <detail-section :columns="2" variant="plain">
            <field-value
              :label="t('commerce.cardUsage.orderSnapshotFormatLabel')"
              :value="snapshotCardFormatSummary"
              mono
            />
            <field-value
              :label="t('commerce.product.usageButtonText')"
              :value="snapshotUsageButtonText"
            />
          </detail-section>
          <div v-if="snapshotStructuredFields.length > 0" class="snapshot-card-format__tags">
            <status-tag
              v-for="(field, idx) in snapshotStructuredFields"
              :key="idx"
              variant="category"
            >
              {{ field.label }} ·
              {{
                field.required
                  ? t('commerce.cardFormat.fieldRequiredTag')
                  : t('commerce.cardFormat.fieldOptionalTag')
              }}
              <template v-if="field.sensitive">
                · {{ t('commerce.cardFormat.fieldSensitiveTag') }}
              </template>
            </status-tag>
          </div>
        </div>
      </section>

      <section v-else-if="detail.item.delivery_type === 'FILE'" class="delivery-section">
        <div class="delivery-section__header">
          <h3 class="delivery-section__title">{{ t('commerce.orders.deliveryContentTitle') }}</h3>
          <template v-if="canDeliver">
            <el-button
              v-if="!delivery"
              type="primary"
              plain
              size="small"
              :loading="deliveryLoading"
              @click="loadDelivery(orderId)"
            >
              {{ t('commerce.orders.viewMyDelivery') }}
            </el-button>
            <el-button v-else size="small" @click="clearDelivery">
              {{ t('commerce.orders.hideDelivery') }}
            </el-button>
          </template>
        </div>

        <div class="file-delivery-card">
          <div class="file-delivery-card__info">
            <el-icon class="file-delivery-card__icon"><Document /></el-icon>
            <span class="file-delivery-card__name saber-mono">
              {{ detail.item.asset_display_name || detail.item.sku_name }}
            </span>
          </div>
          <span v-if="!personal" class="file-delivery-card__admin-hint">
            {{ t('commerce.orders.adminFileBoundHint') }}
          </span>
          <div v-else-if="canDeliver && delivery" class="file-delivery-card__actions">
            <template v-for="unit in delivery.records" :key="unit.unit_no">
              <el-button
                v-if="unit.entitlement_id"
                type="primary"
                plain
                size="small"
                :loading="downloading"
                @click="download(unit.entitlement_id)"
              >
                {{ t('commerce.orders.downloadFile') }}
              </el-button>
            </template>
          </div>
        </div>

        <el-result
          v-if="canDeliver && deliveryFailed"
          status="error"
          :title="t('commerce.orders.deliveryLoadFailed')"
        >
          <template #extra>
            <el-button
              type="primary"
              plain
              size="small"
              :loading="deliveryLoading"
              @click="loadDelivery(orderId)"
            >
              {{ t('common.reload') }}
            </el-button>
          </template>
        </el-result>
      </section>

      <section
        v-if="snapshotUsageSteps.length > 0 || snapshotDirectRedeemUrl"
        class="delivery-section"
      >
        <div class="delivery-section__header">
          <h3 class="delivery-section__title">{{ t('commerce.orders.usageGuideSnapshotTitle') }}</h3>
          <el-button
            v-if="snapshotDirectRedeemUrl"
            tag="a"
            :href="snapshotDirectRedeemUrl"
            target="_blank"
            rel="noopener noreferrer"
            link
            type="primary"
            size="small"
          >
            {{ t('commerce.orders.openRedeemSite') }} ↗
          </el-button>
        </div>
        <div class="snapshot-text-card">
          <ol v-if="snapshotUsageSteps.length" class="snapshot-steps-list">
            <li v-for="(step, idx) in snapshotUsageSteps" :key="idx">{{ step }}</li>
          </ol>
          <div v-if="snapshotDirectRedeemUrl" class="snapshot-url-line saber-mono">
            {{ snapshotDirectRedeemUrl }}
          </div>
        </div>
      </section>

      <section v-if="snapshotNoticeLines.length > 0" class="delivery-section">
        <div class="delivery-section__header">
          <h3 class="delivery-section__title">{{ t('commerce.orders.exchangeNoticeSnapshotTitle') }}</h3>
        </div>
        <div class="snapshot-text-card">
          <ul class="snapshot-notice-list">
            <li v-for="(line, idx) in snapshotNoticeLines" :key="idx">{{ line }}</li>
          </ul>
        </div>
      </section>

      <detail-section
        :title="t('commerce.orders.traceSectionTitle')"
        variant="plain"
        :columns="2"
        :divided="true"
      >
        <field-value
          :label="t('commerce.orders.completedTime')"
          :value="formatDateTime(detail.order.completed_time)"
          mono
        />
        <field-value :label="t('commerce.orders.refundableLabel')">
          <status-tag
            :type="isRefundable ? 'success' : 'warning'"
            :label="
              t(isRefundable ? 'commerce.orders.refundableTag' : 'commerce.orders.nonRefundableTag')
            "
          />
        </field-value>
        <field-value
          v-if="detail.item.delivery_type === 'CARD'"
          :label="t('commerce.orders.firstViewedAt')"
          :value="
            detail.first_viewed_at
              ? formatDateTime(detail.first_viewed_at)
              : t('commerce.orders.unviewedYet')
          "
          :mono="Boolean(detail.first_viewed_at)"
        />
        <field-value
          v-if="detail.item.delivery_type === 'FILE'"
          :label="t('commerce.orders.firstDownloadedAt')"
          :value="
            detail.first_downloaded_at
              ? formatDateTime(detail.first_downloaded_at)
              : t('commerce.orders.undownloadedYet')
          "
          :mono="Boolean(detail.first_downloaded_at)"
        />
        <field-value
          v-if="detail.item.delivery_type === 'FILE'"
          :label="t('commerce.orders.downloadCount')"
          :value="t('commerce.orders.downloadCountValue', { count: detail.download_count ?? 0 })"
          mono
        />
        <field-value
          v-if="!personal"
          :label="t('commerce.orders.buyer')"
          :value="detail.order.buyer_id"
          copyable
        >
          <div class="drawer-buyer-value">
            <div class="drawer-buyer-value__primary">
              <display-label
                :value="detail.order.buyer_id"
                :items="detail.order.translations?.buyer_id?.items"
              />
              <span v-if="detail.order.buyer_account" class="drawer-buyer-value__account saber-mono">
                {{ detail.order.buyer_account }}
              </span>
            </div>
            <div class="drawer-buyer-value__id saber-mono">{{ detail.order.buyer_id }}</div>
          </div>
        </field-value>
        <field-value
          v-if="detail.fulfillment"
          :label="t('commerce.orders.fulfillmentId')"
          :value="detail.fulfillment.id"
          mono
          copyable
        />
        <field-value
          v-if="detail.order.direct_purchase_id"
          :label="t('commerce.orders.directPurchaseIdLabel')"
          :value="detail.order.direct_purchase_id"
          mono
          copyable
        />
        <field-value
          v-if="detail.order.recharge_id"
          :label="t('commerce.orders.rechargeIdLabel')"
          :value="detail.order.recharge_id"
          mono
          copyable
        >
          <div class="drawer-recharge-value">
            <span class="saber-mono">{{ detail.order.recharge_id }}</span>
            <el-button
              v-if="effectiveCanViewRecharge"
              link
              type="primary"
              size="small"
              @click="emit('view-recharge', detail.order.recharge_id)"
            >
              {{ t('commerce.orders.viewRechargeRecord') }}
            </el-button>
          </div>
        </field-value>
        <field-value
          v-if="!personal"
          :label="t('commerce.orders.settlementId')"
          :value="detail.settlement_id"
          mono
          copyable
        />
        <field-value
          v-if="!personal"
          :label="t('commerce.orders.entryId')"
          :value="detail.asset_entry_id"
          mono
          copyable
        />
      </detail-section>
    </template>

    <template v-if="detail" #footer="{ close }">
      <div class="drawer-footer-bar">
        <div class="drawer-footer-bar__left">
          <template v-if="personal && canCancelVpnOrder">
            <el-button
              type="danger"
              plain
              :loading="cancellingVpn"
              :disabled="detailLoading || cancellingVpn"
              @click="handleCancelVpnOrder(detail.order)"
            >
              {{ cancelVpnActionLabel }}
            </el-button>
          </template>
          <template v-else-if="!personal">
            <el-button :icon="CopyDocument" @click="copyTroubleshoot">
              {{ t('commerce.orders.copyTroubleshoot') }}
            </el-button>
            <el-button
              v-if="effectiveCanViewRecharge && detail.order.recharge_id"
              type="primary"
              plain
              @click="emit('view-recharge', detail.order.recharge_id)"
            >
              {{ t('commerce.orders.viewRechargeRecord') }}
            </el-button>
            <el-button
              v-if="showReconcileAction"
              type="warning"
              plain
              @click="goToReconciliation"
            >
              {{ t('commerce.orders.goToReconciliation') }}
            </el-button>
          </template>
        </div>
        <div class="drawer-footer-bar__right">
          <el-button
            v-if="detail.fulfillment"
            :loading="detailLoading"
            @click="refreshFulfillment(true)"
          >
            {{ t('commerce.orders.refreshFulfillment') }}
          </el-button>
          <el-button type="primary" @click="close">
            {{ t('commerce.orders.close') }}
          </el-button>
        </div>
      </div>
    </template>
  </detail-drawer>
</template>

<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import { useI18n } from 'vue-i18n';
import { useRouter } from 'vue-router';
import { CircleCheck, CopyDocument, Document, Lock } from '@element-plus/icons-vue';
import { BladeBusinessError } from '@/axios';
import {
  cancelMyVpnOrder,
  getMyDelivery,
  getMyDownload,
  getOrder,
  type Order,
} from '@/api/commerce/selfService';
import DetailDrawer from '@/components/detail-drawer/main.vue';
import DetailSection from '@/components/detail-section/main.vue';
import DisplayLabel from '@/components/display-label/main.vue';
import FieldValue from '@/components/field-value/main.vue';
import InlineHint from '@/components/inline-hint/main.vue';
import StatusTag from '@/components/status-tag/main.vue';
import { useRemoteDetail } from '@/composables/useRemoteDetail';
import { useMyAssetStore } from '@/store/myAsset';
import { useUserStore } from '@/store/user';
import { entitlementItems } from '../entitlementPresentation';
import { copyText } from '@/utils/clipboard';
import {
  confirmAction,
  showErrorMessage,
  showInfoMessage,
  showSuccessMessage,
} from '@/utils/feedback';
import {
  deliveryTypeMeta,
  formatBalanceMoney,
  formatBpsPercent,
  formatDateTime,
  formatTroubleshootSummary,
  formatEpoch,
  normalizeVpnCancelAction,
  orderFulfillmentMeta,
  orderPaymentMethodMeta,
  settlementRefundMeta,
  upgradeLimitingFactorText,
  vpnCancelBlockedReasonText,
  vpnChangeActionLabel,
} from '../selfServicePresentation';
import {
  cardUsageProgressMeta,
  formatCardFormatSummary,
  normalizeCardFormat,
  parseNoticeLines,
  parseUsageSteps,
  resolveDirectRedeemUrl,
} from '../cardUsagePresentation';
import ProductCoverThumb from './product-cover-thumb.vue';

interface OrderDetailDrawerProps {
  modelValue: boolean;
  personal: boolean;
  orderId: string;
  canDeliver: boolean;
  canViewSubscriptions: boolean;
  canReconcile: boolean;
  canViewRecharge?: boolean;
}

const props = defineProps<OrderDetailDrawerProps>();

const emit = defineEmits<{
  'update:modelValue': [visible: boolean];
  refreshed: [];
  'open-card-use': [orderId: string];
  'view-recharge': [rechargeId: string];
}>();

const { t } = useI18n();
const router = useRouter();
const user = useUserStore();
const myAssetStore = useMyAssetStore();
const downloading = ref(false);
const cancellingVpn = ref(false);
const effectiveCanViewRecharge = computed(
  () =>
    !props.personal &&
    (props.canViewRecharge ?? user.permission?.['commerce:payment:recharge:view'] === true)
);

const visible = computed({
  get: () => props.modelValue,
  set: value => emit('update:modelValue', value),
});

const {
  data: detail,
  loading: detailLoading,
  failed: detailFailed,
  load: loadDetail,
  clear: clearDetail,
} = useRemoteDetail((id: string) => getOrder(props.personal, id));

const {
  data: delivery,
  loading: deliveryLoading,
  failed: deliveryFailed,
  load: loadDelivery,
  clear: clearDelivery,
} = useRemoteDetail(getMyDelivery);

const statusMeta = computed(() =>
  orderFulfillmentMeta(detail.value?.order, props.personal)
);
const paymentMeta = computed(() => orderPaymentMethodMeta(detail.value?.order));
const refundMeta = computed(() => settlementRefundMeta(detail.value?.order.settlement_status));
const isRefundable = computed(() =>
  Boolean(detail.value?.item.refundable ?? detail.value?.order.refundable)
);
const settlementLabel = computed(() => refundMeta.value?.label ?? t('commerce.orders.pointsSettled'));
const deliveryMeta = computed(() => deliveryTypeMeta(detail.value?.item.delivery_type));
const orderCoverUrl = computed(
  () => detail.value?.item.cover_url || detail.value?.order.cover_url || ''
);
const cardDrawerProgress = computed(() =>
  cardUsageProgressMeta(detail.value?.item.quantity ?? 0, detail.value?.order.card_used_count ?? 0)
);
const snapshotItems = computed(() =>
  detail.value?.fulfillment
    ? entitlementItems(detail.value.fulfillment.entitlement_version)
    : []
);
const snapshotUsageSteps = computed(() => parseUsageSteps(detail.value?.item.usage_guide));
const snapshotDirectRedeemUrl = computed(() =>
  detail.value?.item.delivery_type === 'CARD'
    ? resolveDirectRedeemUrl(detail.value?.item.redeem_url)
    : ''
);
const snapshotNoticeLines = computed(() => parseNoticeLines(detail.value?.item.exchange_notice));
const snapshotCardFormat = computed(() => normalizeCardFormat(detail.value?.item.card_format));
const snapshotCardFormatSummary = computed(() =>
  formatCardFormatSummary(snapshotCardFormat.value)
);
const snapshotStructuredFields = computed(() =>
  snapshotCardFormat.value.mode === 'structured' ? snapshotCardFormat.value.fields ?? [] : []
);
const snapshotUsageButtonText = computed(
  () => detail.value?.item.usage_button_text?.trim() || t('commerce.cardUsage.copyOnly')
);
const showReconcileAction = computed(() => {
  if (props.personal || !props.canReconcile || !detail.value?.account_id) return false;
  const status = detail.value.order.fulfillment_status;
  return status === 'NOT_DELIVERED' || status === 'UNCERTAIN';
});
const vpnActionLabel = computed(() => vpnChangeActionLabel(detail.value?.order.vpn_change_action));
const normalizedCancelAction = computed(() =>
  normalizeVpnCancelAction(detail.value?.order.cancel_action)
);
const canCancelVpnOrder = computed(
  () =>
    props.personal &&
    Boolean(detail.value?.order.cancelable) &&
    Boolean(normalizedCancelAction.value)
);
const cancelVpnActionLabel = computed(() =>
  normalizedCancelAction.value === 'CANCEL_DOWNGRADE'
    ? t('commerce.orders.cancelVpnDowngrade')
    : t('commerce.orders.cancelVpnRenewal')
);
const creditSourceOrderId = computed(() => {
  const id =
    detail.value?.order.upgrade_credit?.source_order_id ??
    detail.value?.order.credit_source_order_id;
  return id && id !== '0' ? id : '';
});
const creditSourceSubId = computed(() => {
  const id = detail.value?.order.upgrade_credit?.source_subscription_id;
  return id && id !== '0' ? id : '';
});
const cancelBlockedHintText = computed(() => {
  const reason = detail.value?.order.cancel_blocked_reason;
  if (!reason) return '';
  if (reason.trim().toUpperCase() === 'UPGRADE_CREDIT_LOCKED' && detail.value?.order.upgrade_credit_locked) {
    return '';
  }
  return vpnCancelBlockedReasonText(reason);
});
const cancelBlockedHintTone = computed<'warning' | 'info'>(() => {
  const code = (detail.value?.order.cancel_blocked_reason ?? '').trim().toUpperCase();
  return ['MUST_CANCEL_LATEST_FIRST', 'MUST_CANCEL_LATEST_RENEWAL_FIRST', 'CANCEL_DOWNGRADE_FIRST', 'CANCELLING'].includes(
    code
  )
    ? 'warning'
    : 'info';
});

const clearAll = () => {
  clearDetail();
  clearDelivery();
};

const refreshFulfillment = async (notify: boolean) => {
  if (!props.orderId) return;
  await loadDetail(props.orderId);
  if (!detailFailed.value && detail.value && notify) {
    showSuccessMessage(t('commerce.orders.refreshedStatusToast'));
    emit('refreshed');
  }
};

const copyValue = async (value: string | undefined, successKey: string) => {
  if (!value) return;
  if (await copyText(value)) {
    showSuccessMessage(t(successKey));
  } else {
    showErrorMessage(t('commerce.orders.clipboardUnavailable'));
  }
};

const copyTroubleshoot = async () => {
  if (!detail.value || props.personal) return;
  const text = formatTroubleshootSummary(detail.value, statusMeta.value.label);
  await copyValue(text, 'commerce.orders.troubleshootCopied');
};

const download = async (id: string) => {
  if (!props.canDeliver || downloading.value) return;
  const currentOrderId = props.orderId;
  downloading.value = true;
  try {
    const result = await getMyDownload(id);
    if (!visible.value || props.orderId !== currentOrderId || !delivery.value || !props.canDeliver)
      return;
    const url = new URL(result.url, window.location.origin);
    if (url.protocol === 'https:' || url.protocol === 'http:') {
      window.open(url.href, '_blank', 'noopener,noreferrer');
    } else {
      showErrorMessage(t('commerce.orders.invalidDownloadUrl'));
    }
  } catch {
    return;
  } finally {
    downloading.value = false;
  }
};

const goTo = (path: string) => void router.push(path);

const generateVpnCancelRequestId = (): string => {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  const timePart = Date.now().toString(36);
  const randPart = Math.random().toString(36).slice(2, 14);
  return `cvpn_${timePart}_${randPart}`.padEnd(16, '0').slice(0, 64);
};

const handleCancelVpnOrder = async (order: Order) => {
  if (!props.personal || cancellingVpn.value || !order?.id) return;
  const action = normalizeVpnCancelAction(order.cancel_action);
  if (!order.cancelable || !action) return;
  const isDowngrade = action === 'CANCEL_DOWNGRADE';
  const confirmed = await confirmAction({
    title: isDowngrade
      ? t('commerce.orders.cancelVpnDowngradeConfirmTitle')
      : t('commerce.orders.cancelVpnRenewalConfirmTitle'),
    message: isDowngrade
      ? t('commerce.orders.cancelVpnDowngradeConfirmMessage', {
          orderNo: order.order_no,
          amount: formatBalanceMoney(order.total_points),
        })
      : t('commerce.orders.cancelVpnRenewalConfirmMessage', {
          orderNo: order.order_no,
          amount: formatBalanceMoney(order.total_points),
        }),
    type: 'warning',
    confirmText: isDowngrade
      ? t('commerce.orders.cancelVpnDowngrade')
      : t('commerce.orders.cancelVpnRenewal'),
    cancelText: t('common.cancel'),
    danger: true,
  });
  if (!confirmed || !visible.value || props.orderId !== order.id) return;
  cancellingVpn.value = true;
  try {
    const result = await cancelMyVpnOrder({
      order_id: order.id,
      request_id: generateVpnCancelRequestId(),
    });
    if (result.cancel_status === 'CANCELLING' || result.settlement_status === 'REFUND_PENDING') {
      showInfoMessage(t('commerce.orders.cancelVpnPendingToast'));
    } else {
      showSuccessMessage(
        t('commerce.orders.cancelVpnRefundedToast', {
          amount: formatBalanceMoney(result.refund_points || order.total_points),
        })
      );
    }
    void myAssetStore.refresh();
    await loadDetail(order.id);
    emit('refreshed');
  } catch (error) {
    const businessError = error instanceof BladeBusinessError ? error : undefined;
    showErrorMessage(
      businessError?.code === 48247
        ? t('errors.48247')
        : businessError?.message.trim() || t('commerce.orders.cancelVpnFailed')
    );
    await loadDetail(order.id);
    emit('refreshed');
  } finally {
    cancellingVpn.value = false;
  }
};

const goToReconciliation = () => {
  if (!detail.value?.account_id) return;
  void router.push({
    path: '/commerce/reconciliation',
    query: { account_id: detail.value.account_id },
  });
};

watch(
  () => [props.modelValue, props.orderId] as const,
  ([open, orderId]) => {
    if (!open || !orderId) {
      clearAll();
      return;
    }
    clearAll();
    void loadDetail(orderId);
  },
  { immediate: true }
);

watch(
  () => props.canDeliver,
  allowed => {
    if (!allowed) clearDelivery();
  }
);

watch(
  () => [user.tenantId, user.userInfo?.userId],
  () => {
    clearAll();
  }
);
</script>

<style scoped lang="scss">
@use '@/views/commerce/styles/cover-tokens';

.order-status-banner {
  display: flex;
  flex-wrap: wrap;
  align-items: flex-start;
  justify-content: space-between;
  gap: var(--saber-space-3);
  padding: var(--saber-space-4);
  margin-bottom: var(--saber-space-4);
  border: 1px solid var(--saber-border);
  border-radius: var(--saber-radius-surface);
  background: var(--saber-surface-muted);
}

.order-status-banner--success,
.order-status-banner--primary,
.order-status-banner--info {
  border-color: var(--saber-border);
  background: var(--saber-surface-muted);
}

.order-status-banner--warning {
  border-color: var(--saber-border);
  border-left: 3px solid var(--saber-status-warning-dot);
  background: var(--saber-status-warning-soft);
}

.order-status-banner--danger {
  border-color: var(--saber-border);
  border-left: 3px solid var(--saber-status-danger-dot);
  background: var(--saber-status-danger-soft);
}

.order-status-banner__main {
  min-width: 0;
  flex: 1 1 auto;
}

.order-status-banner__badges {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--saber-space-2);
}

.order-status-banner__settled {
  color: var(--saber-text-secondary);
  font-size: var(--saber-font-size-xs);
}

.order-status-banner__hint {
  margin: var(--saber-space-2) 0 0;
  color: var(--saber-text-primary);
  font-size: var(--saber-font-size-sm);
  line-height: var(--saber-line-height-normal);
}

.order-status-banner__failure {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--saber-space-2);
  margin-top: var(--saber-space-3);
}

.failure-label {
  color: var(--saber-text-secondary);
  font-size: var(--saber-font-size-xs);
}

.failure-code-chip {
  display: inline-flex;
  align-items: center;
  gap: var(--saber-space-1);
  padding: var(--saber-space-1) var(--saber-space-2);
  border: 1px solid var(--el-color-danger-light-7);
  border-radius: var(--saber-radius-xs);
  background: var(--saber-surface);
  color: var(--saber-status-danger-text);
  font-family: var(--saber-font-mono);
  font-size: var(--saber-font-size-xs);
  cursor: pointer;
}

.order-summary-card {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: var(--saber-space-4);
  padding: var(--saber-space-4);
  border: 1px solid var(--saber-border);
  border-radius: var(--saber-radius-surface);
  background: var(--saber-surface-muted);
}

.order-summary-card__identity {
  display: flex;
  align-items: center;
  gap: var(--saber-space-3);
  flex: 1 1 260px;
  min-width: 0;
}

.order-summary-card__cover {
  width: calc(var(--saber-space-9) + var(--saber-space-8));
  aspect-ratio: 4 / 3;
  flex-shrink: 0;
  overflow: hidden;
  border: 1px solid var(--saber-border);
  border-radius: var(--saber-radius-control);
  background: var(--saber-commerce-cover-surface);
}

.order-summary-card__left {
  min-width: 0;
  flex: 1 1 auto;
  display: grid;
  gap: var(--saber-space-1);
}

.order-summary-card__title-row {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--saber-space-2);
}

.order-summary-card__title {
  margin: 0;
  color: var(--saber-text-primary);
  font-size: var(--saber-font-size-md);
  font-weight: 600;
}

.order-summary-card__meta {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--saber-space-2);
  color: var(--saber-text-secondary);
  font-size: var(--saber-font-size-xs);
}

.sku-code-chip {
  padding: 0 var(--saber-space-1);
  border: 1px solid var(--saber-border);
  border-radius: var(--saber-radius-xs);
  background: var(--saber-surface);
  color: var(--saber-text-secondary);
  font-size: var(--saber-font-size-xs);
}

.order-summary-card__right {
  flex: 0 0 auto;
  text-align: right;
  display: grid;
  gap: var(--saber-space-1);
}

.order-summary-card__total {
  display: inline-flex;
  align-items: baseline;
  justify-content: flex-end;
  gap: var(--saber-space-1);
}

.order-summary-card__points {
  color: var(--saber-text-primary);
  font-size: var(--saber-font-size-xl);
  font-weight: 600;
}

.order-summary-card__payment {
  display: flex;
  justify-content: flex-end;
}

.order-summary-card__breakdown {
  color: var(--saber-text-secondary);
  font-size: var(--saber-font-size-xs);
}

.order-summary-card__settled {
  display: inline-flex;
  align-items: center;
  justify-content: flex-end;
  gap: var(--saber-space-1);
  color: var(--saber-status-success-text);
  font-size: var(--saber-font-size-xs);
}

.order-summary-card__settled.is-pending {
  color: var(--saber-text-secondary);
}

.delivery-section {
  margin-top: var(--saber-space-5);
  display: grid;
  gap: var(--saber-space-3);
}

.delivery-section__header {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: var(--saber-space-2);
}

.delivery-section__title {
  margin: 0;
  color: var(--saber-text-primary);
  font-size: var(--saber-font-size-md);
  font-weight: 600;
}

.snapshot-card {
  display: grid;
  gap: var(--saber-space-3);
  padding: var(--saber-space-4);
  border: 1px solid var(--saber-border);
  border-radius: var(--saber-radius-surface);
  background: var(--saber-surface);
}

.snapshot-card__title {
  color: var(--saber-text-primary);
  font-size: var(--saber-font-size-base);
  font-weight: 600;
}

.snapshot-kpi-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: var(--saber-space-3);
}

.snapshot-kpi-cell {
  display: grid;
  gap: var(--saber-space-1);
  padding: var(--saber-space-3);
  border: 1px solid var(--saber-border);
  border-radius: var(--saber-radius-control);
  background: var(--saber-surface-muted);
}

.snapshot-kpi-cell__label {
  color: var(--saber-text-secondary);
  font-size: var(--saber-font-size-xs);
}

.snapshot-kpi-cell__value {
  color: var(--saber-text-primary);
  font-size: var(--saber-font-size-base);
  font-weight: 600;
}

.security-notice-card,
.delivery-prompt-card,
.file-delivery-card {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: var(--saber-space-3);
  padding: var(--saber-space-3) var(--saber-space-4);
  border: 1px solid var(--saber-border);
  border-radius: var(--saber-radius-control);
  background: var(--saber-surface-muted);
  color: var(--saber-text-secondary);
  font-size: var(--saber-font-size-xs);
}

.security-notice-card {
  justify-content: flex-start;
}

.security-notice-card__icon {
  color: var(--saber-status-success-text);
  flex-shrink: 0;
}

.delivery-prompt-card {
  border-style: dashed;
  background: var(--saber-surface);
}

.file-delivery-card__info {
  display: flex;
  min-width: 0;
  flex: 1 1 auto;
  align-items: center;
  gap: var(--saber-space-2);
}

.file-delivery-card__icon {
  color: var(--saber-accent-text);
  flex-shrink: 0;
}

.file-delivery-card__name {
  color: var(--saber-text-primary);
  font-size: var(--saber-font-size-sm);
  font-weight: 500;
}

.file-delivery-card__admin-hint {
  color: var(--saber-text-secondary);
}

.delivery-units {
  display: grid;
  gap: var(--saber-space-2);
}

.delivery-unit-card {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: var(--saber-space-3);
  padding: var(--saber-space-3) var(--saber-space-4);
  border: 1px solid var(--saber-border);
  border-radius: var(--saber-radius-control);
  background: var(--saber-surface-subtle);
}

.delivery-unit-card__index {
  color: var(--saber-text-secondary);
  font-size: var(--saber-font-size-xs);
}

.card-content {
  flex: 1 1 auto;
  min-width: 0;
  color: var(--saber-text-primary);
  white-space: pre-wrap;
  overflow-wrap: anywhere;
}

.drawer-buyer-value {
  display: grid;
  gap: var(--saber-space-1);
}

.drawer-recharge-value {
  display: inline-flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--saber-space-2);
}

.drawer-buyer-value__primary {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--saber-space-2);
}

.drawer-buyer-value__account,
.drawer-buyer-value__id {
  color: var(--saber-text-secondary);
  font-size: var(--saber-font-size-xs);
}

.drawer-footer-bar {
  width: 100%;
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: var(--saber-space-2);
}

.drawer-footer-bar__left,
.drawer-footer-bar__right {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--saber-space-2);
}

.drawer-footer-bar__left .el-button + .el-button,
.drawer-footer-bar__right .el-button + .el-button {
  margin-left: 0;
}

@media (max-width: 520px) {
  .snapshot-kpi-grid {
    grid-template-columns: minmax(0, 1fr);
  }

  .order-summary-card__cover {
    width: calc(var(--saber-space-9) + var(--saber-space-6));
  }

  .order-summary-card__right {
    text-align: left;
  }

  .order-summary-card__total,
  .order-summary-card__payment,
  .order-summary-card__settled {
    justify-content: flex-start;
  }
}

.delivery-prompt-card--action {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: var(--saber-space-3);
}

.snapshot-text-card {
  display: grid;
  gap: var(--saber-space-2);
  padding: var(--saber-space-3) var(--saber-space-4);
  border: 1px solid var(--saber-border);
  border-radius: var(--saber-radius-control);
  background: var(--saber-surface-muted);
}

.snapshot-steps-list,
.snapshot-notice-list {
  margin: 0;
  padding-left: var(--saber-space-4);
  display: grid;
  gap: var(--saber-space-1);
  color: var(--saber-text-secondary);
  font-size: var(--saber-font-size-xs);
  line-height: var(--saber-line-height-normal);
}

.snapshot-url-line {
  padding-top: var(--saber-space-2);
  border-top: 1px solid var(--saber-border);
  color: var(--saber-accent-text);
  font-size: var(--saber-font-size-xs);
  word-break: break-all;
}

.snapshot-card-format {
  display: grid;
  gap: var(--saber-space-2);
  padding: var(--saber-space-3) var(--saber-space-4);
  border: 1px solid var(--saber-border);
  border-radius: var(--saber-radius-control);
  background: var(--saber-surface-muted);
}

.snapshot-card-format__tags {
  display: flex;
  flex-wrap: wrap;
  gap: var(--saber-space-1);
}

.order-vpn-hints {
  display: grid;
  gap: var(--saber-space-2);
  margin-top: var(--saber-space-3);
}
</style>
