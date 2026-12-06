<template>
  <div v-loading="loading" class="history-panel" role="tabpanel">
    <div v-if="records.length" class="history-list">
      <article v-for="row in records" :key="row.id" class="history-card">
        <div class="history-card__top">
          <div class="history-card__title-group">
            <payment-brand-icon :channel="row.method" size="sm" />
            <div class="history-card__title-copy">
              <span class="history-card__name">
                {{
                  row.package_name ||
                  (row.pricing_mode === 'CUSTOM'
                    ? t('commerce.recharge.customOrderLabel')
                    : '—')
                }}
              </span>
              <el-tag
                v-if="row.pricing_mode === 'CUSTOM'"
                size="small"
                type="primary"
                effect="plain"
              >
                {{ t('commerce.recharge.customBadge') }}
              </el-tag>
            </div>
          </div>
          <status-tag :type="statusTagTypeOf(row)" :label="statusLabelOf(row)" />
        </div>

        <div class="history-card__metrics">
          <strong class="history-card__amount saber-mono">
            {{ formatRechargeMoney(row.amount_fen) }}
          </strong>
          <span v-if="hasPromoDiscount(row)" class="promo-strike saber-mono">
            {{ formatRechargeMoney(row.original_amount_fen) }}
          </span>
          <span class="history-card__points saber-mono">
            +{{ formatPoints(row.points) }} {{ t('commerce.common.pointsUnit') }}
          </span>
          <span v-if="hasBonus(row.bonus_points)" class="history-card__bonus saber-mono">
            {{
              t('commerce.recharge.bonusIncludedNote', {
                bonus: formatPoints(row.bonus_points),
              })
            }}
          </span>
        </div>

        <div v-if="hasPromoApplied(row)" class="history-card__promo">
          <el-tag
            v-if="row.promo_code"
            size="small"
            type="primary"
            effect="plain"
            class="saber-mono"
          >
            {{ row.promo_code }}
          </el-tag>
          <el-tag v-if="hasPromoDiscount(row)" size="small" type="success" effect="light">
            {{
              t('commerce.promo.checkout.promoDiscountBadge', {
                amount: formatRechargeMoney(row.discount_amount_fen),
              })
            }}
          </el-tag>
          <el-tag v-if="hasPromoBonusPoints(row)" size="small" type="success" effect="light">
            {{
              t('commerce.promo.checkout.promoBonusBadge', {
                points: formatPoints(row.promo_bonus_points),
              })
            }}
          </el-tag>
        </div>

        <p
          v-if="
            row.payment_state === 'PAID' &&
            !row.user_refundable &&
            row.user_refund_disabled_reason &&
            !(row.user_refund_disabled_reason === 'ACTIVE_REFUND_EXISTS' && row.user_refund_ticket)
          "
          class="history-card__refund-hint"
        >
          <el-icon><InfoFilled /></el-icon>
          <span>{{ t(getUserRefundDisabledReasonKey(row.user_refund_disabled_reason)) }}</span>
        </p>

        <p
          v-if="row.user_refund_ticket?.state === 'REJECTED' && row.user_refund_ticket.review_note"
          class="history-card__review-note"
        >
          <span>
            {{ t('commerce.recharge.userRefund.reviewNoteLabel') }}：{{
              row.user_refund_ticket.review_note
            }}
          </span>
        </p>

        <div class="history-card__footer">
          <div class="history-card__meta">
            <el-button
              type="primary"
              link
              size="small"
              class="history-card__id saber-mono"
              @click="emit('openDetail', row.id)"
            >
              {{ row.id }}
            </el-button>
            <span class="history-card__time saber-mono">
              {{ formatDateTime(row.created_at) }}
            </span>
          </div>
          <div class="history-card__actions">
            <el-button
              v-if="canCancelOrderOf(row)"
              type="danger"
              link
              size="small"
              :loading="cancellingOrderId === row.id"
              :disabled="submitting || Boolean(cancellingOrderId && cancellingOrderId !== row.id)"
              @click="emit('cancelOrder', row)"
            >
              {{
                t(
                  hasPromoApplied(row)
                    ? 'commerce.promo.checkout.cancelOrderWithPromoAction'
                    : 'commerce.promo.checkout.cancelOrderAction'
                )
              }}
            </el-button>
            <el-button
              v-if="canCancelUserRefundTicket(row)"
              type="warning"
              plain
              size="small"
              :loading="cancellingRefund && cancellingRefundId === row.user_refund_ticket?.id"
              @click="emit('cancelRefund', row)"
            >
              {{ t('commerce.recharge.userRefund.cancelButton') }}
            </el-button>
            <el-button
              v-else-if="row.user_refundable"
              plain
              size="small"
              @click="emit('openRefundDialog', row)"
            >
              {{ t('commerce.recharge.userRefund.applyButton') }}
            </el-button>
            <el-button
              v-if="canContinuePayOf(row)"
              type="primary"
              size="small"
              @click="emit('openDetail', row.id)"
            >
              {{ t('commerce.recharge.continuePay') }}
            </el-button>
            <el-button v-else type="primary" link size="small" @click="emit('openDetail', row.id)">
              {{ t('commerce.recharge.viewDetail') }}
            </el-button>
          </div>
        </div>
      </article>
    </div>

    <el-empty v-else-if="!loading" :description="t('commerce.recharge.emptyHistory')" />

    <div v-if="total > pageSize || currentPage > 1" class="history-panel__pager">
      <list-pagination
        :current-page="currentPage"
        :page-size="pageSize"
        :total="total"
        @change="change => emit('paginate', change)"
      />
    </div>
  </div>
</template>

<script setup lang="ts">
import { useI18n } from 'vue-i18n';
import { InfoFilled } from '@element-plus/icons-vue';
import type { TagProps } from 'element-plus';
import type { RechargeOrder } from '@/api/commerce/payment';
import ListPagination from '@/components/list-pagination/main.vue';
import StatusTag from '@/components/status-tag/main.vue';
import type { PaginationChange } from '@/types/list';
import PaymentBrandIcon from './payment-brand-icon.vue';
import {
  hasPromoApplied,
  hasPromoBonusPoints,
  hasPromoDiscount,
} from '../promoPresentation';
import {
  canCancelUserRefundTicket,
  formatRechargeMoney,
  getUserRefundDisabledReasonKey,
} from '../rechargePresentation';
import { formatDateTime, formatPoints } from '../selfServicePresentation';

defineProps<{
  records: RechargeOrder[];
  loading: boolean;
  currentPage: number;
  pageSize: number;
  total: number;
  cancellingOrderId: string;
  cancellingRefund: boolean;
  cancellingRefundId: string;
  submitting: boolean;
  statusLabelOf: (order: RechargeOrder) => string;
  statusTagTypeOf: (order: RechargeOrder) => TagProps['type'];
  canCancelOrderOf: (order: RechargeOrder) => boolean;
  canContinuePayOf: (order: RechargeOrder) => boolean;
}>();

const emit = defineEmits<{
  openDetail: [id: string];
  cancelOrder: [order: RechargeOrder];
  cancelRefund: [order: RechargeOrder];
  openRefundDialog: [order: RechargeOrder];
  paginate: [change: PaginationChange];
}>();

const { t } = useI18n();

const hasBonus = (raw?: string | null): boolean => {
  if (!raw || !/^-?[0-9]+$/.test(raw.trim())) return false;
  try {
    return BigInt(raw.trim()) > 0n;
  } catch {
    return false;
  }
};
</script>

<style scoped lang="scss">
.history-panel {
  display: grid;
  gap: var(--saber-space-4);
  min-height: 160px;
}

.history-list {
  display: grid;
  gap: var(--saber-space-3);
}

.history-card {
  display: grid;
  gap: var(--saber-space-3);
  padding: var(--saber-space-4);
  border: 1px solid var(--saber-border);
  border-radius: var(--saber-radius-surface);
  background: var(--saber-surface);
  transition:
    border-color var(--saber-motion-fast),
    box-shadow var(--saber-motion-fast);
}

.history-card:hover {
  border-color: var(--saber-border-strong);
  box-shadow: var(--saber-shadow);
}

.history-card__top,
.history-card__footer {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: var(--saber-space-2);
}

.history-card__title-group {
  display: flex;
  align-items: center;
  gap: var(--saber-space-2);
  min-width: 0;
}

.history-card__title-copy {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--saber-space-2);
  min-width: 0;
}

.history-card__name {
  color: var(--saber-text-primary);
  font-size: var(--saber-font-size-base);
  font-weight: 600;
  overflow-wrap: anywhere;
}

.history-card__metrics {
  display: flex;
  flex-wrap: wrap;
  align-items: baseline;
  gap: var(--saber-space-3);
}

.history-card__amount {
  color: var(--saber-text-primary);
  font-size: var(--saber-font-size-lg);
  font-weight: 700;
}

.promo-strike {
  color: var(--saber-text-tertiary);
  font-size: var(--saber-font-size-xs);
  text-decoration: line-through;
}

.history-card__points {
  color: var(--saber-status-success-text);
  font-size: var(--saber-font-size-sm);
  font-weight: 600;
}

.history-card__bonus {
  padding: var(--saber-space-1) var(--saber-space-2);
  border-radius: var(--saber-radius-xs);
  background: var(--saber-status-success-soft);
  color: var(--saber-status-success-text);
  font-size: var(--saber-font-size-xs);
  font-weight: 500;
}

.history-card__promo {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--saber-space-2);
}

.history-card__refund-hint,
.history-card__review-note {
  display: flex;
  align-items: center;
  gap: var(--saber-space-1);
  margin: 0;
  font-size: var(--saber-font-size-xs);
  line-height: var(--saber-line-height-normal);
  overflow-wrap: anywhere;
}

.history-card__refund-hint {
  color: var(--saber-text-secondary);
}

.history-card__review-note {
  padding: var(--saber-space-2) var(--saber-space-3);
  border-radius: var(--saber-radius-control);
  background: var(--saber-status-danger-soft);
  color: var(--saber-status-danger-text);
}

.history-card__footer {
  padding-top: var(--saber-space-2);
  border-top: 1px solid var(--saber-border);
}

.history-card__meta {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--saber-space-3);
  min-width: 0;
}

.history-card__id {
  padding: 0;
  height: auto;
}

.history-card__time {
  color: var(--saber-text-tertiary);
  font-size: var(--saber-font-size-xs);
}

.history-card__actions {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: flex-end;
  gap: var(--saber-space-2);
}

.history-card__actions .el-button + .el-button {
  margin-left: 0;
}

.history-panel__pager {
  display: flex;
  justify-content: flex-end;
}

@media (max-width: 640px) {
  .history-card {
    padding: var(--saber-space-3);
  }

  .history-card__actions {
    width: 100%;
    justify-content: flex-start;
  }
}
</style>
