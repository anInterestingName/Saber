<template>
  <detail-drawer
    v-model="visible"
    size="lg"
    :title="t('commerce.recharge.review.drawerTitle')"
    :subtitle="context ? context.refund.merchant_refund_no : undefined"
    :loading="loading"
    :failed="failed"
    :submitting="submitting"
    :dirty="drawerDirty"
    @retry="reloadContext"
    @close="handleDrawerClose"
  >
    <template v-if="context" #status>
      <status-tag
        :type="refundStateTagType(context.refund.state)"
        :label="t(refundStateLabelKey(context.refund.state))"
      />
      <el-tag
        size="small"
        :type="context.refund.initiator_type === 'USER' ? 'primary' : 'info'"
        effect="light"
      >
        {{
          t(
            context.refund.initiator_type === 'USER'
              ? 'commerce.recharge.review.initiatorUser'
              : 'commerce.recharge.review.initiatorAdmin'
          )
        }}
      </el-tag>
      <el-tag size="small" :type="holdModeTagType(context.refund.hold_mode)" effect="plain">
        {{ holdModeLabel(context.refund.hold_mode) }}
      </el-tag>
      <el-tag
        size="small"
        :type="isDirectFallback ? 'warning' : 'info'"
        effect="plain"
      >
        {{
          t(
            isDirectFallback
              ? 'commerce.recharge.review.sourceSceneDirectFallback'
              : 'commerce.recharge.review.sourceSceneRecharge'
          )
        }}
      </el-tag>
    </template>

    <template v-if="context">
      <el-alert
        v-if="isDirectFallback"
        :title="
          t('commerce.recharge.review.directFallbackAlert', {
            directPurchaseId: context.recharge.order.direct_purchase_id || context.recharge.order.id,
          })
        "
        type="info"
        show-icon
        :closable="false"
      />
      <el-alert
        v-if="isPendingReview && approveBlockedReason"
        :title="approveBlockedReason"
        type="error"
        show-icon
        :closable="false"
      />
      <el-alert
        v-else-if="isManualConfirm"
        :title="t('commerce.recharge.review.manualConfirmAlertTitle')"
        :description="manualConfirmAlertDescription"
        type="warning"
        show-icon
        :closable="false"
      />

      <detail-section :title="t('commerce.recharge.review.sectionRecharge')" :columns="2">
        <field-value
          :label="t('commerce.recharge.refundNo')"
          :value="context.refund.merchant_refund_no"
          mono
          copyable
        />
        <field-value
          :label="t('commerce.recharge.userRefund.ticketIdLabel')"
          :value="context.refund.id"
          mono
          copyable
        />
        <field-value
          :label="t('commerce.recharge.orderId')"
          :value="context.recharge.order.id"
          mono
          copyable
        />
        <field-value :label="t('commerce.recharge.review.sourceSceneLabel')">
          <status-tag
            :type="isDirectFallback ? 'warning' : 'info'"
            :label="
              t(
                isDirectFallback
                  ? 'commerce.recharge.review.sourceSceneDirectFallback'
                  : 'commerce.recharge.review.sourceSceneRecharge'
              )
            "
          />
        </field-value>
        <field-value
          v-if="context.recharge.order.direct_purchase_id"
          :label="t('commerce.recharge.directPurchaseIdLabel')"
          :value="context.recharge.order.direct_purchase_id"
          mono
          copyable
        />
        <field-value
          v-if="context.recharge.order.direct_order_id"
          :label="t('commerce.recharge.directOrderIdLabel')"
          :value="context.recharge.order.direct_order_id"
          mono
          copyable
        />
        <field-value
          :label="t('commerce.recharge.merchantOrderNo')"
          :value="context.recharge.merchant_order_no"
          mono
          copyable
        />
        <field-value
          v-if="context.recharge.channel_trade_no"
          :label="t('commerce.recharge.channelTradeNo')"
          :value="context.recharge.channel_trade_no"
          mono
          copyable
        />
        <field-value
          v-if="context.refund.channel_refund_no"
          :label="t('commerce.recharge.channelRefundNo')"
          :value="context.refund.channel_refund_no"
          mono
          copyable
        />
        <field-value
          :label="t('commerce.payment.price')"
          :value="formatRechargeMoney(context.recharge.order.amount_fen)"
          mono
        />
        <field-value
          :label="t('commerce.payment.points')"
          :value="formatBalanceMoney(context.recharge.order.points)"
          mono
        />
        <field-value
          :label="t('commerce.payment.channel')"
          :value="t(`commerce.payment.channelName.${context.recharge.channel}`)"
        />
        <field-value
          :label="t('commerce.payment.merchant')"
          :value="context.recharge.merchant_id"
          mono
          copyable
        />
        <field-value
          :label="t('commerce.recharge.review.paidAtLabel')"
          :value="formatDateTime(context.recharge.order.paid_at)"
          mono
        />
        <field-value
          :label="t('commerce.recharge.review.createdAtLabel')"
          :value="formatDateTime(context.refund.created_at)"
          mono
        />
        <field-value :label="t('commerce.recharge.review.creditStateLabel')">
          <status-tag
            :type="creditStateTagType(context.recharge.order.credit_state)"
            :label="creditStateLabel(context.recharge.order.credit_state)"
          />
        </field-value>
        <field-value
          :label="t('commerce.recharge.review.holdModeLabel')"
          :value="holdModeLabel(context.refund.hold_mode)"
        />
        <field-value
          v-if="context.recharge.credit_failure_code"
          :label="t('commerce.recharge.review.creditFailureCodeLabel')"
          :value="failureLabel(context.recharge.credit_failure_code)"
          mono
        />
        <field-value
          v-if="context.refund.failure_code"
          :label="t('commerce.recharge.review.refundFailureCodeLabel')"
          :value="failureLabel(context.refund.failure_code)"
          mono
        />
        <field-value
          :label="t('commerce.recharge.reason')"
          :value="context.refund.reason"
          multiline
          span="full"
        />
        <field-value
          v-if="context.refund.reviewed_by"
          :label="t('commerce.recharge.review.reviewedByLabel')"
          :value="context.refund.reviewed_by"
          mono
        />
        <field-value
          v-if="context.refund.reviewed_at"
          :label="t('commerce.recharge.review.reviewedAtLabel')"
          :value="formatDateTime(context.refund.reviewed_at)"
          mono
        />
        <field-value
          v-if="context.refund.cancelled_at"
          :label="t('commerce.recharge.review.cancelledAtLabel')"
          :value="formatDateTime(context.refund.cancelled_at)"
          mono
        />
        <field-value
          v-if="context.refund.review_note"
          :label="t('commerce.recharge.review.reviewNoteLabel')"
          :value="context.refund.review_note"
          multiline
          span="full"
        />
      </detail-section>

      <detail-section :title="t('commerce.recharge.review.sectionAccount')" :columns="2">
        <field-value :label="t('commerce.recharge.review.accountStatus')">
          <status-tag
            :type="context.account.account_status === 1 ? 'success' : 'danger'"
            :label="context.account.account_status === 1 ? t('common.normal') : t('common.frozen')"
          />
        </field-value>
        <field-value
          :label="t('commerce.recharge.buyerId')"
          :value="context.recharge.buyer_id"
          mono
          copyable
        />
        <field-value
          :label="t('commerce.recharge.review.availablePoints')"
          :value="formatBalanceMoney(context.account.available_points)"
          mono
        />
        <field-value
          :label="t('commerce.recharge.review.requiredPoints')"
          :value="formatBalanceMoney(context.account.required_points)"
          mono
        />
        <field-value
          :label="t('commerce.recharge.review.heldPoints')"
          :value="formatBalanceMoney(context.account.held_points)"
          mono
        />
        <field-value :label="t('commerce.recharge.review.shortfallPoints')">
          <status-tag
            v-if="hasPositiveShortfall"
            type="danger"
            :label="formatBalanceMoney(displayShortfall)"
          />
          <span v-else class="saber-mono">{{ formatBalanceMoney(displayShortfall) }}</span>
        </field-value>
      </detail-section>

      <section class="review-section">
        <header class="review-section__header">
          <h3 class="review-section__title">
            {{ t('commerce.recharge.review.sectionPostPaidOrders') }}
          </h3>
          <el-tag
            v-if="context.post_paid_orders.length > 0"
            size="small"
            type="info"
            effect="plain"
            round
            class="saber-mono"
          >
            {{ context.post_paid_orders.length }}
          </el-tag>
        </header>

        <el-empty
          v-if="context.post_paid_orders.length === 0"
          :description="t('commerce.recharge.review.noPostPaidOrders')"
          :image-size="64"
        />

        <list-panel v-else title="" compact>
          <el-table :data="context.post_paid_orders" row-key="order_id">
            <el-table-column :label="t('commerce.recharge.review.colProductSku')" min-width="195">
              <template #default="{ row }">
                <div class="review-order-cell">
                  <span class="review-order-cell__title">{{ row.product_name }}</span>
                  <span class="review-order-cell__meta">
                    {{ row.sku_name }} × {{ row.quantity }}
                  </span>
                  <span class="review-order-cell__sub saber-mono">
                    {{ row.order_no }} · {{ formatDateTime(row.completed_time) }}
                  </span>
                </div>
              </template>
            </el-table-column>

            <el-table-column :label="t('commerce.product.deliveryType')" min-width="105">
              <template #default="{ row }">
                <status-tag
                  :type="deliveryTypeMeta(row.delivery_type).tagType"
                  :label="deliveryTypeMeta(row.delivery_type).label"
                  :dot="false"
                />
              </template>
            </el-table-column>

            <el-table-column :label="t('commerce.recharge.review.colPoints')" min-width="95">
              <template #default="{ row }">
                <span class="saber-mono">{{ formatBalanceMoney(row.total_points) }}</span>
              </template>
            </el-table-column>

            <el-table-column :label="t('commerce.recharge.review.colRefundable')" min-width="135">
              <template #default="{ row }">
                <status-tag
                  :type="row.refundable ? 'success' : 'warning'"
                  :label="
                    t(row.refundable ? 'commerce.orders.refundableTag' : 'commerce.orders.nonRefundableTag')
                  "
                />
              </template>
            </el-table-column>

            <el-table-column
              :label="t('commerce.recharge.review.colConsumptionTrace')"
              min-width="210"
            >
              <template #default="{ row }">
                <status-tag
                  :type="consumptionTraceMeta(row as RefundReviewPostPaidOrder).tagType"
                  :label="consumptionTraceMeta(row as RefundReviewPostPaidOrder).label"
                />
              </template>
            </el-table-column>
          </el-table>
        </list-panel>
      </section>

      <el-form
        v-if="isManualConfirm"
        ref="manualFormRef"
        :model="manualDraft"
        :rules="manualRules"
        label-position="top"
        :disabled="submitting"
        class="review-section"
        @submit.prevent="openManualConfirmDialog"
      >
        <form-section
          :columns="1"
          :divided="false"
          :description="t('commerce.recharge.review.manualConfirmAlertHint')"
        >
          <template #title>
            <div class="review-section__header review-section__header--compact">
              <h3 class="review-section__title">
                {{ t('commerce.recharge.review.sectionManualResolution') }}
              </h3>
              <span class="review-section__revision saber-mono">
                {{ t('commerce.recharge.review.revisionLabel') }} #{{ context.refund.revision }}
              </span>
            </div>
          </template>

          <el-alert
            v-if="!canDecide"
            :title="t('commerce.recharge.review.manualConfirmReadOnlyHint')"
            type="info"
            show-icon
            :closable="false"
          />

          <template v-else>
            <el-form-item :label="t('commerce.recharge.review.manualOutcomeLabel')" prop="outcome">
              <el-radio-group v-model="manualDraft.outcome" class="manual-outcome-group">
                <div
                  class="manual-outcome-card"
                  :class="{
                    'manual-outcome-card--active': manualDraft.outcome === 'CONFIRMED_SUCCEEDED',
                  }"
                  @click="selectManualOutcome('CONFIRMED_SUCCEEDED')"
                >
                  <el-radio value="CONFIRMED_SUCCEEDED">
                    {{ t('commerce.recharge.review.manualOutcomeSucceeded') }}
                  </el-radio>
                  <p class="manual-outcome-card__hint">
                    {{ t('commerce.recharge.review.manualOutcomeSucceededHint') }}
                  </p>
                </div>

                <div
                  class="manual-outcome-card manual-outcome-card--danger"
                  :class="{
                    'manual-outcome-card--active': manualDraft.outcome === 'CONFIRMED_FAILED',
                  }"
                  @click="selectManualOutcome('CONFIRMED_FAILED')"
                >
                  <el-radio value="CONFIRMED_FAILED">
                    {{ t('commerce.recharge.review.manualOutcomeFailed') }}
                  </el-radio>
                  <p class="manual-outcome-card__hint">
                    {{ t('commerce.recharge.review.manualOutcomeFailedHint') }}
                  </p>
                </div>
              </el-radio-group>
            </el-form-item>

            <el-form-item
              :label="t('commerce.recharge.review.manualChannelRefundNoLabel')"
              prop="channel_refund_no"
            >
              <el-input
                v-model="manualDraft.channel_refund_no"
                :disabled="manualDraft.outcome !== 'CONFIRMED_SUCCEEDED' || submitting"
                maxlength="128"
                clearable
                class="saber-mono"
                :placeholder="t('commerce.recharge.review.manualChannelRefundNoPlaceholder')"
              />
            </el-form-item>

            <el-form-item :label="t('commerce.recharge.review.manualNoteLabel')" prop="note">
              <el-input
                v-model="manualDraft.note"
                type="textarea"
                :rows="3"
                maxlength="500"
                show-word-limit
                :placeholder="t('commerce.recharge.review.manualNotePlaceholder')"
              />
            </el-form-item>
          </template>
        </form-section>
      </el-form>

      <section v-else class="review-section">
        <header class="review-section__header">
          <h3 class="review-section__title">
            {{ t('commerce.recharge.review.sectionDecision') }}
          </h3>
          <span class="review-section__revision saber-mono">
            {{ t('commerce.recharge.review.revisionLabel') }} #{{ context.refund.revision }}
          </span>
        </header>

        <el-alert
          v-if="!isPendingReview"
          :title="
            t('commerce.recharge.review.decisionReadOnlyHint', {
              status: t(refundStateLabelKey(context.refund.state)),
            })
          "
          type="info"
          show-icon
          :closable="false"
        />
        <el-alert
          v-else-if="!canDecide"
          :title="t('commerce.recharge.review.readOnlyHint')"
          type="info"
          show-icon
          :closable="false"
        />
        <template v-else>
          <el-alert
            v-if="approveBlockedReason"
            class="review-decision-alert"
            :title="approveBlockedReason"
            type="warning"
            show-icon
            :closable="false"
          />
          <el-form label-position="top" :disabled="submitting">
            <el-form-item :label="t('commerce.recharge.review.approveNoteLabel')">
              <el-input
                v-model="approveNote"
                type="textarea"
                :rows="2"
                maxlength="500"
                show-word-limit
                :placeholder="t('commerce.recharge.review.approveNotePlaceholder')"
              />
            </el-form-item>
          </el-form>
        </template>
      </section>

      <detail-section
        v-if="hasManualResolutionRecord"
        :title="t('commerce.recharge.review.sectionManualAudit')"
        :columns="2"
      >
        <field-value
          v-if="context.refund.manual_resolved_by"
          :label="t('commerce.recharge.review.manualResolvedByLabel')"
          :value="context.refund.manual_resolved_by"
          mono
          copyable
        />
        <field-value
          v-if="context.refund.manual_resolved_at"
          :label="t('commerce.recharge.review.manualResolvedAtLabel')"
          :value="formatDateTime(context.refund.manual_resolved_at)"
          mono
        />
        <field-value
          v-if="context.refund.channel_refund_no"
          :label="t('commerce.recharge.channelRefundNo')"
          :value="context.refund.channel_refund_no"
          mono
          copyable
        />
        <field-value
          v-if="context.refund.manual_resolution_note"
          :label="t('commerce.recharge.review.manualResolutionNoteLabel')"
          :value="context.refund.manual_resolution_note"
          multiline
          span="full"
        />
      </detail-section>
    </template>

    <template v-if="context" #footer="{ close }">
      <el-button :disabled="submitting" :loading="loading" @click="reloadContext">
        {{ t('common.refresh') }}
      </el-button>
      <el-button :disabled="submitting" @click="close">
        {{ t('common.close') }}
      </el-button>
      <template v-if="isPendingReview && canDecide">
        <el-button
          type="danger"
          plain
          :disabled="submitting"
          :loading="rejecting"
          @click="openRejectDialog"
        >
          {{ t('commerce.recharge.review.rejectButton') }}
        </el-button>
        <el-tooltip
          :disabled="!approveBlockedReason"
          :content="approveBlockedReason"
          placement="top"
        >
          <span class="review-footer-action">
            <el-button
              type="primary"
              :disabled="Boolean(approveBlockedReason) || submitting"
              :loading="approving"
              @click="handleApprove"
            >
              {{ t('commerce.recharge.review.approveButton') }}
            </el-button>
          </span>
        </el-tooltip>
      </template>
      <el-button
        v-else-if="isManualConfirm && canDecide"
        :type="manualDraft.outcome === 'CONFIRMED_FAILED' ? 'danger' : 'warning'"
        :disabled="submitting"
        :loading="resolvingManual"
        @click="openManualConfirmDialog"
      >
        {{ t('commerce.recharge.review.manualSubmitButton') }}
      </el-button>
    </template>
  </detail-drawer>

  <app-dialog
    v-model="rejectDialogOpen"
    :title="t('commerce.recharge.review.rejectDialogTitle')"
    size="sm"
    :submitting="rejecting"
    :dirty="Boolean(rejectDraft.reason.trim()) && !rejecting"
    destroy-on-close
  >
    <el-form ref="rejectFormRef" :model="rejectDraft" :rules="rejectRules" label-position="top">
      <el-form-item :label="t('commerce.recharge.review.rejectReasonLabel')" prop="reason">
        <el-input
          v-model="rejectDraft.reason"
          type="textarea"
          :rows="4"
          maxlength="500"
          show-word-limit
          :placeholder="t('commerce.recharge.review.rejectReasonPlaceholder')"
        />
      </el-form-item>
    </el-form>
    <template #footer="{ close }">
      <el-button :disabled="rejecting" @click="close">{{ t('common.cancel') }}</el-button>
      <el-button type="danger" :loading="rejecting" :disabled="rejecting" @click="submitReject">
        {{ t('commerce.recharge.review.confirmRejectButton') }}
      </el-button>
    </template>
  </app-dialog>

  <app-dialog
    v-model="manualConfirmDialogOpen"
    :title="t('commerce.recharge.review.manualConfirmDialogTitle')"
    size="sm"
    :submitting="resolvingManual"
    destroy-on-close
  >
    <el-alert
      :title="t('commerce.recharge.review.manualConfirmDialogWarning')"
      type="warning"
      show-icon
      :closable="false"
    />
    <p class="manual-confirm-summary">{{ manualConfirmDialogSummary }}</p>
    <detail-section v-if="context" variant="bordered" :columns="1" :divided="false">
      <field-value
        :label="t('commerce.recharge.review.manualOutcomeLabel')"
        :value="
          t(
            manualDraft.outcome === 'CONFIRMED_SUCCEEDED'
              ? 'commerce.recharge.review.manualOutcomeSucceeded'
              : 'commerce.recharge.review.manualOutcomeFailed'
          )
        "
      />
      <field-value
        v-if="
          manualDraft.outcome === 'CONFIRMED_SUCCEEDED' && manualDraft.channel_refund_no.trim()
        "
        :label="t('commerce.recharge.channelRefundNo')"
        :value="manualDraft.channel_refund_no.trim()"
        mono
      />
      <field-value
        :label="t('commerce.recharge.review.manualResolutionNoteLabel')"
        :value="manualDraft.note.trim()"
        multiline
      />
    </detail-section>
    <template #footer="{ close }">
      <el-button :disabled="resolvingManual" @click="close">{{ t('common.cancel') }}</el-button>
      <el-button
        :type="manualDraft.outcome === 'CONFIRMED_FAILED' ? 'danger' : 'warning'"
        :loading="resolvingManual"
        :disabled="resolvingManual"
        @click="submitManualResolve"
      >
        {{ t('commerce.recharge.review.manualConfirmDialogSubmit') }}
      </el-button>
    </template>
  </app-dialog>
</template>

<script setup lang="ts">
import { computed, nextTick, ref, watch } from 'vue';
import { ElMessage, ElMessageBox, type FormInstance, type TagProps } from 'element-plus';
import { useI18n } from 'vue-i18n';
import {
  approveRefundReview,
  getRefundReviewContext,
  rejectRefundReview,
  resolveManualRefund,
  type ManualRefundResolutionOutcome,
  type RechargeCreditState,
  type RefundHoldMode,
  type RefundReviewPostPaidOrder,
} from '@/api/commerce/payment';
import { BladeBusinessError } from '@/axios';
import AppDialog from '@/components/app-dialog/main.vue';
import DetailDrawer from '@/components/detail-drawer/main.vue';
import DetailSection from '@/components/detail-section/main.vue';
import FieldValue from '@/components/field-value/main.vue';
import FormSection from '@/components/form-section/main.vue';
import ListPanel from '@/components/list-panel/main.vue';
import StatusTag from '@/components/status-tag/main.vue';
import { useRemoteDetail } from '@/composables/useRemoteDetail';
import { getAuthSession, isSessionCurrent } from '@/utils/session';
import {
  formatRechargeMoney,
  refundStateLabelKey,
  refundStateTagType,
} from '../rechargePresentation';
import {
  deliveryTypeMeta,
  formatBalanceMoney,
  formatDateTime,
  fulfillmentStatusMeta,
} from '../selfServicePresentation';

const props = withDefaults(
  defineProps<{
    modelValue: boolean;
    refundId: string;
    canDecide?: boolean;
  }>(),
  {
    canDecide: false,
  }
);

const emit = defineEmits<{
  'update:modelValue': [visible: boolean];
  updated: [];
  close: [];
}>();

const { t, te } = useI18n();

const visible = computed({
  get: () => props.modelValue,
  set: value => emit('update:modelValue', value),
});

const {
  data: context,
  loading,
  failed,
  load: loadContext,
  clear,
} = useRemoteDetail(getRefundReviewContext);

interface ManualResolutionDraft {
  outcome: ManualRefundResolutionOutcome | '';
  channel_refund_no: string;
  note: string;
}

const emptyManualDraft = (): ManualResolutionDraft => ({
  outcome: '',
  channel_refund_no: '',
  note: '',
});

const approveNote = ref('');
const approving = ref(false);
const rejecting = ref(false);
const resolvingManual = ref(false);
const rejectDialogOpen = ref(false);
const rejectFormRef = ref<FormInstance>();
const rejectDraft = ref({ reason: '' });
const manualFormRef = ref<FormInstance>();
const manualDraft = ref<ManualResolutionDraft>(emptyManualDraft());
const manualConfirmDialogOpen = ref(false);
const submitting = computed(() => approving.value || rejecting.value || resolvingManual.value);
const drawerDirty = computed(
  () =>
    !submitting.value &&
    Boolean(
      approveNote.value.trim() ||
        manualDraft.value.outcome ||
        manualDraft.value.channel_refund_no.trim() ||
        manualDraft.value.note.trim()
    )
);

// eslint-disable-next-line no-control-regex
const CONTROL_CHAR_PATTERN = /[\u0000-\u001f\u007f]/;
const MANUAL_CONFLICT_CODES = new Set([48232, 48205]);

const isValidChannelRefundNo = (raw: string): boolean => {
  const trimmed = raw.trim();
  if (!trimmed) return true;
  return Array.from(trimmed).length <= 128 && !CONTROL_CHAR_PATTERN.test(trimmed);
};

const rejectRules = computed(() => ({
  reason: [
    {
      required: true,
      whitespace: true,
      message: t('commerce.recharge.review.rejectReasonRequired'),
    },
  ],
}));

const manualRules = computed(() => ({
  outcome: [
    {
      required: true,
      message: t('commerce.recharge.review.manualOutcomeRequired'),
      trigger: 'change',
    },
  ],
  channel_refund_no: [
    {
      validator: (_rule: object, value: string, callback: (err?: Error) => void) => {
        if (manualDraft.value.outcome !== 'CONFIRMED_SUCCEEDED') {
          callback();
          return;
        }
        if (!isValidChannelRefundNo(value ?? '')) {
          callback(new Error(t('commerce.recharge.review.manualChannelRefundNoInvalid')));
          return;
        }
        callback();
      },
      trigger: ['blur', 'change'],
    },
  ],
  note: [
    {
      required: true,
      whitespace: true,
      message: t('commerce.recharge.review.manualNoteRequired'),
      trigger: 'blur',
    },
    {
      validator: (_rule: object, value: string, callback: (err?: Error) => void) => {
        const trimmed = (value ?? '').trim();
        if (!trimmed || Array.from(trimmed).length > 500) {
          callback(new Error(t('commerce.recharge.review.manualNoteRequired')));
          return;
        }
        callback();
      },
      trigger: ['blur', 'change'],
    },
  ],
}));

const INTEGER_PATTERN = /^-?\d+$/;

const parsePointsBigInt = (raw?: string | number | null): bigint | null => {
  if (raw === null || raw === undefined) return null;
  const text = String(raw).trim();
  if (!INTEGER_PATTERN.test(text)) return null;
  try {
    return BigInt(text);
  } catch {
    return null;
  }
};

const isPendingReview = computed(() => context.value?.refund.state === 'PENDING_REVIEW');
const isManualConfirm = computed(() => context.value?.refund.state === 'MANUAL_CONFIRM');
const isDirectFallback = computed(
  () => context.value?.recharge.order.order_scene === 'DIRECT_PURCHASE'
);
const hasManualResolutionRecord = computed(() => {
  const refund = context.value?.refund;
  if (!refund) return false;
  return Boolean(
    refund.manual_resolved_by || refund.manual_resolved_at || refund.manual_resolution_note
  );
});

const manualConfirmAlertDescription = computed(() => {
  const ctx = context.value;
  if (!ctx) return '';
  return t('commerce.recharge.review.manualConfirmAlertDesc', {
    merchantId: ctx.recharge.merchant_id || '-',
    merchantOrderNo: ctx.recharge.merchant_order_no || '-',
    channelTradeNo: ctx.recharge.channel_trade_no || '-',
  });
});

const manualConfirmDialogSummary = computed(() => {
  const ctx = context.value;
  if (!ctx) return '';
  const key =
    manualDraft.value.outcome === 'CONFIRMED_SUCCEEDED'
      ? 'commerce.recharge.review.manualConfirmDialogSucceededSummary'
      : 'commerce.recharge.review.manualConfirmDialogFailedSummary';
  return t(key, {
    refundNo: ctx.refund.merchant_refund_no,
    amount: formatRechargeMoney(ctx.recharge.order.amount_fen),
  });
});

const displayShortfall = computed(() => {
  const ctx = context.value;
  if (!ctx) return '0';
  if (ctx.refund.hold_mode === 'NONE') {
    const available = parsePointsBigInt(ctx.account.available_points);
    const required = parsePointsBigInt(ctx.account.required_points);
    if (available !== null && required !== null && required > available) {
      return (required - available).toString();
    }
  }
  return ctx.account.shortfall_points || '0';
});

const hasPositiveShortfall = computed(() => {
  const val = parsePointsBigInt(displayShortfall.value);
  return val !== null && val > 0n;
});

const approveBlockedReason = computed(() => {
  const ctx = context.value;
  if (!ctx || ctx.refund.state !== 'PENDING_REVIEW') return '';

  if (
    !ctx.recharge.merchant_allow_refund ||
    ctx.recharge.refund_block_reason === 'MERCHANT_DISABLED'
  ) {
    return t('commerce.recharge.review.merchantDisabledAlert');
  }
  if (ctx.refund.hold_mode === 'NONE') {
    if (ctx.account.account_status !== 1) {
      return t('commerce.recharge.review.accountFrozenAlert');
    }
    const available = parsePointsBigInt(ctx.account.available_points);
    const required = parsePointsBigInt(ctx.account.required_points);
    if (available === null || required === null || available < required) {
      return t('commerce.recharge.review.shortfallAlert', {
        shortfall: formatBalanceMoney(displayShortfall.value),
      });
    }
  }
  return '';
});

const reloadContext = () => {
  if (!props.refundId) return Promise.resolve(null);
  return loadContext(props.refundId);
};

const resetManualDraft = () => {
  manualConfirmDialogOpen.value = false;
  manualDraft.value = emptyManualDraft();
  void nextTick(() => manualFormRef.value?.clearValidate());
};

const resetDecisionDrafts = () => {
  approveNote.value = '';
  rejectDialogOpen.value = false;
  rejectDraft.value = { reason: '' };
  resetManualDraft();
};

const selectManualOutcome = (outcome: ManualRefundResolutionOutcome) => {
  if (submitting.value) return;
  manualDraft.value.outcome = outcome;
};

watch(
  () => manualDraft.value.outcome,
  outcome => {
    if (outcome !== 'CONFIRMED_SUCCEEDED' && manualDraft.value.channel_refund_no) {
      manualDraft.value.channel_refund_no = '';
    }
    if (outcome !== 'CONFIRMED_SUCCEEDED') {
      void nextTick(() => manualFormRef.value?.clearValidate('channel_refund_no'));
    }
  }
);

watch(
  () => [props.modelValue, props.refundId] as const,
  ([open, id], previous) => {
    if (!open || !id) return;
    if (!previous || previous[0] !== open || previous[1] !== id) {
      resetDecisionDrafts();
      void loadContext(id);
    }
  },
  { immediate: true }
);

const handleDrawerClose = () => {
  resetDecisionDrafts();
  clear();
  emit('close');
};

const holdModeLabel = (mode: RefundHoldMode) => {
  if (mode === 'POINTS') return t('commerce.recharge.review.holdModePoints');
  if (mode === 'CREDIT_PAUSE') return t('commerce.recharge.review.holdModeCreditPause');
  return t('commerce.recharge.review.holdModeNone');
};

const holdModeTagType = (mode: RefundHoldMode): TagProps['type'] => {
  if (mode === 'POINTS') return 'success';
  if (mode === 'CREDIT_PAUSE') return 'primary';
  return 'warning';
};

const creditStateLabel = (state: RechargeCreditState) => {
  const key = `commerce.recharge.review.creditStateName.${state}`;
  return te(key) ? t(key) : state;
};

const creditStateTagType = (state: RechargeCreditState): TagProps['type'] => {
  if (state === 'CREDITED') return 'success';
  if (state === 'PENDING') return 'warning';
  if (state === 'REFUND_HELD') return 'primary';
  return 'info';
};

const failureLabel = (code: string) => {
  const key = `commerce.recharge.failureName.${code}`;
  return te(key) ? t(key) : code;
};

const consumptionTraceMeta = (
  row: RefundReviewPostPaidOrder
): { label: string; tagType: TagProps['type'] } => {
  if (row.delivery_type === 'CARD') {
    if (row.first_viewed_at || row.viewed_card_count > 0) {
      return {
        tagType: 'danger',
        label: t('commerce.recharge.review.viewedAtTrace', {
          count: row.viewed_card_count,
          time: formatDateTime(row.first_viewed_at),
        }),
      };
    }
    return {
      tagType: 'info',
      label: t('commerce.recharge.review.unviewedCardTrace'),
    };
  }
  if (row.delivery_type === 'FILE') {
    if (row.download_count > 0 || row.first_downloaded_at) {
      return {
        tagType: 'danger',
        label: t('commerce.recharge.review.downloadedTrace', {
          count: row.download_count,
          time: formatDateTime(row.first_downloaded_at),
        }),
      };
    }
    return {
      tagType: 'info',
      label: t('commerce.recharge.review.undownloadedTrace'),
    };
  }
  const meta = fulfillmentStatusMeta(row.fulfillment_status, false);
  return {
    tagType: meta.tagType,
    label: t('commerce.recharge.review.serviceTrace', { status: meta.label }),
  };
};

const handleReviewError = async (cause: object, targetId: string) => {
  if (cause instanceof BladeBusinessError) {
    if (cause.code === 48232 || cause.code === 48205) {
      rejectDialogOpen.value = false;
      ElMessage.warning(t('commerce.recharge.review.conflictRefreshed'));
      await loadContext(targetId);
      emit('updated');
      return;
    }
    ElMessage.error(cause.message || t('common.operationFailed'));
    await loadContext(targetId);
    emit('updated');
    return;
  }
  ElMessage.error(t('common.operationFailed'));
};

const handleApprove = async () => {
  const ctx = context.value;
  if (
    !props.canDecide ||
    !ctx ||
    ctx.refund.state !== 'PENDING_REVIEW' ||
    Boolean(approveBlockedReason.value) ||
    submitting.value
  ) {
    return;
  }
  const generation = getAuthSession()?.generation;
  if (!generation) return;

  try {
    await ElMessageBox.confirm(
      t('commerce.recharge.review.approveConfirmMessage'),
      t('commerce.recharge.review.approveConfirmTitle'),
      { type: 'warning' }
    );
  } catch {
    return;
  }
  if (!isSessionCurrent(generation)) return;

  approving.value = true;
  try {
    await approveRefundReview({
      id: ctx.refund.id,
      revision: ctx.refund.revision,
      note: approveNote.value.trim() || undefined,
    });
    if (!isSessionCurrent(generation)) return;
    ElMessage.success(t('commerce.recharge.review.approveSuccess'));
    approveNote.value = '';
    await loadContext(ctx.refund.id);
    emit('updated');
  } catch (cause) {
    if (isSessionCurrent(generation)) {
      await handleReviewError(cause as object, ctx.refund.id);
    }
  } finally {
    approving.value = false;
  }
};

const openRejectDialog = () => {
  if (!props.canDecide || !isPendingReview.value || submitting.value) {
    return;
  }
  rejectDraft.value = { reason: '' };
  rejectDialogOpen.value = true;
  void nextTick(() => rejectFormRef.value?.clearValidate());
};

const submitReject = async () => {
  const ctx = context.value;
  if (
    !props.canDecide ||
    !ctx ||
    ctx.refund.state !== 'PENDING_REVIEW' ||
    submitting.value ||
    !rejectFormRef.value
  ) {
    return;
  }
  const generation = getAuthSession()?.generation;
  if (!generation) return;

  const valid = await rejectFormRef.value.validate().catch(() => false);
  if (!valid || !isSessionCurrent(generation)) return;

  rejecting.value = true;
  try {
    await rejectRefundReview({
      id: ctx.refund.id,
      revision: ctx.refund.revision,
      reason: rejectDraft.value.reason.trim(),
    });
    if (!isSessionCurrent(generation)) return;
    rejectDialogOpen.value = false;
    rejectDraft.value = { reason: '' };
    ElMessage.success(t('commerce.recharge.review.rejectSuccess'));
    await loadContext(ctx.refund.id);
    emit('updated');
  } catch (cause) {
    if (isSessionCurrent(generation)) {
      await handleReviewError(cause as object, ctx.refund.id);
    }
  } finally {
    rejecting.value = false;
  }
};

const handleManualResolveError = async (cause: object, targetId: string) => {
  manualConfirmDialogOpen.value = false;
  if (cause instanceof BladeBusinessError) {
    if (MANUAL_CONFLICT_CODES.has(cause.code)) {
      ElMessage.warning(t('commerce.recharge.review.manualResolveConflictRefreshed'));
      await loadContext(targetId);
      emit('updated');
      return;
    }
    ElMessage.error(cause.message || t('common.operationFailed'));
    await loadContext(targetId);
    emit('updated');
    return;
  }
  ElMessage.error(t('common.operationFailed'));
};

const openManualConfirmDialog = async () => {
  const ctx = context.value;
  if (
    !props.canDecide ||
    !ctx ||
    ctx.refund.state !== 'MANUAL_CONFIRM' ||
    submitting.value
  ) {
    return;
  }
  if (manualFormRef.value) {
    const valid = await manualFormRef.value.validate().catch(() => false);
    if (!valid) return;
  }
  const outcome = manualDraft.value.outcome;
  if (outcome !== 'CONFIRMED_SUCCEEDED' && outcome !== 'CONFIRMED_FAILED') {
    ElMessage.warning(t('commerce.recharge.review.manualOutcomeRequired'));
    return;
  }
  const trimmedNote = manualDraft.value.note.trim();
  if (!trimmedNote || Array.from(trimmedNote).length > 500) {
    ElMessage.warning(t('commerce.recharge.review.manualNoteRequired'));
    return;
  }
  if (outcome === 'CONFIRMED_SUCCEEDED' && !isValidChannelRefundNo(manualDraft.value.channel_refund_no)) {
    ElMessage.warning(t('commerce.recharge.review.manualChannelRefundNoInvalid'));
    return;
  }
  manualConfirmDialogOpen.value = true;
};

const submitManualResolve = async () => {
  const ctx = context.value;
  if (
    !props.canDecide ||
    !ctx ||
    ctx.refund.state !== 'MANUAL_CONFIRM' ||
    submitting.value
  ) {
    return;
  }
  const outcome = manualDraft.value.outcome;
  const note = manualDraft.value.note.trim();
  const channelRefundNo =
    outcome === 'CONFIRMED_SUCCEEDED' ? manualDraft.value.channel_refund_no.trim() : '';
  if (
    (outcome !== 'CONFIRMED_SUCCEEDED' && outcome !== 'CONFIRMED_FAILED') ||
    !note ||
    Array.from(note).length > 500 ||
    !isValidChannelRefundNo(channelRefundNo)
  ) {
    manualConfirmDialogOpen.value = false;
    return;
  }
  const generation = getAuthSession()?.generation;
  if (!generation) return;

  resolvingManual.value = true;
  try {
    await resolveManualRefund({
      id: ctx.refund.id,
      revision: ctx.refund.revision,
      outcome,
      note,
      channel_refund_no:
        outcome === 'CONFIRMED_SUCCEEDED' && channelRefundNo ? channelRefundNo : undefined,
    });
    if (!isSessionCurrent(generation)) return;
    resetManualDraft();
    ElMessage.success(
      t(
        outcome === 'CONFIRMED_SUCCEEDED'
          ? 'commerce.recharge.review.manualResolveSucceededSuccess'
          : 'commerce.recharge.review.manualResolveFailedSuccess'
      )
    );
    await loadContext(ctx.refund.id);
    emit('updated');
  } catch (cause) {
    if (isSessionCurrent(generation)) {
      await handleManualResolveError(cause as object, ctx.refund.id);
    }
  } finally {
    resolvingManual.value = false;
  }
};

defineExpose({
  context,
  isDirectFallback,
  isManualConfirm,
  hasManualResolutionRecord,
  approveBlockedReason,
  approveNote,
  rejectDialogOpen,
  rejectDraft,
  rejectFormRef,
  manualFormRef,
  manualDraft,
  manualConfirmDialogOpen,
  resolvingManual,
  handleApprove,
  openRejectDialog,
  submitReject,
  openManualConfirmDialog,
  submitManualResolve,
  reloadContext,
});
</script>

<style scoped lang="scss">
@use '@/views/commerce/styles/pay-tokens';

.review-section {
  min-width: 0;
  margin-top: var(--saber-section-gap, var(--saber-space-6));
  padding-top: var(--saber-section-gap, var(--saber-space-6));
  border-top: 1px solid var(--saber-border);
}

.review-section__header {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: var(--saber-space-2);
  margin-bottom: var(--saber-space-4);
}

.review-section__header--compact {
  margin-bottom: 0;
}

.review-section__title {
  margin: 0;
  color: var(--saber-text-primary);
  font-size: var(--saber-font-size-md);
  font-weight: 600;
  line-height: var(--saber-line-height-tight);
}

.review-section__revision {
  color: var(--saber-text-tertiary);
  font-size: var(--saber-font-size-xs);
}

.review-order-cell {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: var(--saber-space-1);
  min-width: 0;
}

.review-order-cell__title {
  color: var(--saber-text-primary);
  font-weight: 500;
  line-height: var(--saber-line-height-tight);
  overflow-wrap: anywhere;
}

.review-order-cell__meta {
  color: var(--saber-text-secondary);
  font-size: var(--saber-font-size-xs);
}

.review-order-cell__sub {
  color: var(--saber-text-tertiary);
  font-size: var(--saber-font-size-xs);
  overflow-wrap: anywhere;
}

.review-decision-alert {
  margin-bottom: var(--saber-space-4);
}

.review-footer-action {
  display: inline-flex;
}

.manual-outcome-group {
  display: flex;
  flex-direction: column;
  align-items: stretch;
  width: 100%;
  gap: var(--saber-space-3);
}

.manual-outcome-card {
  display: flex;
  flex-direction: column;
  gap: var(--saber-space-1);
  padding: var(--saber-space-3) var(--saber-space-4);
  border: 1px solid var(--saber-border);
  border-radius: var(--saber-radius-control);
  background: var(--saber-surface-muted);
  cursor: pointer;
  transition:
    border-color var(--saber-motion-fast),
    background-color var(--saber-motion-fast);
}

.manual-outcome-card--active {
  border-color: var(--el-color-primary);
  background: var(--saber-accent-soft);
}

.manual-outcome-card--danger.manual-outcome-card--active {
  border-color: var(--el-color-danger);
  background: var(--saber-pay-danger-soft);
}

.manual-outcome-card__hint {
  margin: 0;
  padding-left: var(--saber-space-6);
  color: var(--saber-text-secondary);
  font-size: var(--saber-font-size-xs);
  line-height: var(--saber-line-height-normal);
  white-space: normal;
  overflow-wrap: anywhere;
}

.manual-confirm-summary {
  margin: 0 0 var(--saber-space-4);
  color: var(--saber-text-primary);
  font-size: var(--saber-font-size-base);
  line-height: var(--saber-line-height-normal);
  overflow-wrap: anywhere;
}
</style>
