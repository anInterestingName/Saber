<template>
  <section class="recharge-promo-panel">
    <button
      v-if="!expanded && !appliedPromoCode && !error"
      type="button"
      class="promo-toggle"
      :disabled="disabled"
      @click="emit('update:expanded', true)"
    >
      <el-icon><Ticket /></el-icon>
      <span>{{ t('commerce.promo.checkout.toggleAdd') }}</span>
    </button>

    <div v-else class="promo-panel">
      <div class="promo-panel__head">
        <label class="promo-panel__title" :for="promoInputId">
          {{ t('commerce.promo.checkout.sectionTitle') }}
        </label>
        <el-button
          v-if="appliedPromoCode || preview"
          link
          type="info"
          size="small"
          :icon="Close"
          :disabled="disabled"
          @click="emit('clear')"
        >
          {{ t('commerce.promo.checkout.clearAction') }}
        </el-button>
      </div>

      <div v-if="loading || outOfSync" class="promo-recalc">
        <span class="polling-dot" aria-hidden="true" />
        <span>{{ t('commerce.promo.checkout.recalculating') }}</span>
      </div>

      <div v-else-if="preview" class="promo-applied">
        <div class="promo-applied__head">
          <span class="promo-applied__pill saber-mono">
            <el-icon><Ticket /></el-icon>
            <span>
              {{
                t('commerce.promo.checkout.appliedBadge', {
                  code: preview.display_code,
                })
              }}
            </span>
          </span>
          <span v-if="preview.campaign_name" class="promo-applied__campaign">
            {{ preview.campaign_name }}
          </span>
        </div>

        <div class="promo-summary">
          <div class="promo-summary__row">
            <span class="promo-summary__label">
              {{ t('commerce.promo.checkout.originalAmountLabel') }}
            </span>
            <span
              class="promo-summary__value saber-mono"
              :class="{ 'promo-strike': hasPromoDiscount(preview) }"
            >
              {{ formatRechargeMoney(preview.original_amount_fen) }}
            </span>
          </div>

          <div v-if="hasPromoDiscount(preview)" class="promo-summary__row">
            <span class="promo-summary__label">
              {{ t('commerce.promo.checkout.discountAmountLabel') }}
            </span>
            <span class="promo-summary__discount saber-mono">
              -{{ formatRechargeMoney(preview.discount_amount_fen) }}
            </span>
          </div>

          <div v-if="preview.capped_by_min_payable" class="promo-summary__floor-hint">
            <el-icon class="promo-summary__floor-icon"><WarningFilled /></el-icon>
            <span>{{ formatCappedMinPayableHint(preview.min_payable_fen) }}</span>
          </div>

          <div v-if="hasPromoBonusPoints(preview)" class="promo-summary__row">
            <span class="promo-summary__label">
              {{ t('commerce.promo.checkout.promoBonusLabel') }}
            </span>
            <span class="promo-summary__discount saber-mono">
              +{{ formatBalanceMoney(preview.promo_bonus_points) }}
            </span>
          </div>

          <inline-hint
            v-if="tierStackNotice && preview.tier_bonus_stacked"
            tone="success"
            compact
            :text="tierStackNotice"
          />
          <div v-else-if="tierStackNotice" class="promo-summary__note promo-summary__note--warning">
            <el-icon class="promo-summary__note-icon"><InfoFilled /></el-icon>
            <span>{{ tierStackNotice }}</span>
          </div>

          <div v-if="pointsBreakdownText" class="promo-summary__breakdown saber-mono">
            {{ pointsBreakdownText }}
          </div>

          <div class="promo-summary__payable">
            <span class="promo-summary__payable-label">
              {{ t('commerce.promo.checkout.payableAmountLabel') }}
            </span>
            <div class="promo-summary__payable-values">
              <strong class="promo-summary__payable-amount saber-mono">
                {{ formatRechargeMoney(preview.payable_amount_fen) }}
              </strong>
              <span class="promo-summary__payable-points saber-mono">
                +{{ formatBalanceMoney(preview.final_points) }}
              </span>
            </div>
          </div>
        </div>
      </div>

      <div v-else class="promo-input-row">
        <el-input
          :id="promoInputId"
          :model-value="promoInput"
          maxlength="64"
          clearable
          :disabled="disabled"
          :placeholder="t('commerce.promo.checkout.inputPlaceholder')"
          class="promo-input-row__field saber-mono"
          @update:model-value="value => emit('update:promoInput', String(value).trim())"
          @keyup.enter="emit('apply')"
        />
        <el-button
          type="primary"
          :loading="loading"
          :disabled="!promoInput.trim() || !canApply || disabled"
          @click="emit('apply')"
        >
          {{ t('commerce.promo.checkout.applyAction') }}
        </el-button>
      </div>

      <div v-if="error" class="promo-error">
        <div class="promo-error__copy">
          <el-icon class="promo-error__icon"><WarningFilled /></el-icon>
          <span>{{ error }}</span>
        </div>
        <el-button
          v-if="reserveConflict"
          link
          type="primary"
          size="small"
          @click="emit('goToHistory')"
        >
          {{ t('commerce.promo.checkout.goToHistoryAction') }}
        </el-button>
      </div>
    </div>
  </section>
</template>

<script setup lang="ts">
import { useI18n } from 'vue-i18n';
import { Close, InfoFilled, Ticket, WarningFilled } from '@element-plus/icons-vue';
import type { RechargePromoPreview } from '@/api/commerce/promo';
import InlineHint from '@/components/inline-hint/main.vue';
import {
  formatCappedMinPayableHint,
  hasPromoBonusPoints,
  hasPromoDiscount,
} from '../promoPresentation';
import { formatRechargeMoney } from '../rechargePresentation';
import { formatBalanceMoney } from '../selfServicePresentation';

withDefaults(
  defineProps<{
    expanded: boolean;
    promoInput: string;
    appliedPromoCode: string;
    loading: boolean;
    outOfSync: boolean;
    preview?: RechargePromoPreview;
    tierStackNotice?: string;
    pointsBreakdownText?: string;
    error?: string;
    reserveConflict?: boolean;
    canApply?: boolean;
    disabled?: boolean;
  }>(),
  {
    preview: undefined,
    tierStackNotice: '',
    pointsBreakdownText: '',
    error: '',
    reserveConflict: false,
    canApply: false,
    disabled: false,
  }
);

const emit = defineEmits<{
  'update:expanded': [value: boolean];
  'update:promoInput': [value: string];
  apply: [];
  clear: [];
  goToHistory: [];
}>();

const { t } = useI18n();
const promoInputId = `recharge-promo-code-${Math.random().toString(36).slice(2, 8)}`;
</script>

<style scoped lang="scss">
.recharge-promo-panel {
  display: grid;
  gap: var(--saber-space-3);
}

.promo-toggle {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: var(--saber-space-2);
  width: 100%;
  min-height: var(--saber-control-height);
  padding: var(--saber-space-2) var(--saber-space-4);
  border: 1px dashed var(--saber-border-strong);
  border-radius: var(--saber-radius-surface);
  background: var(--saber-surface-muted);
  color: var(--saber-text-secondary);
  font-size: var(--saber-font-size-sm);
  font-weight: 500;
  cursor: pointer;
  transition:
    border-color var(--saber-motion-fast),
    color var(--saber-motion-fast),
    background-color var(--saber-motion-fast);
}

.promo-toggle:hover:not(:disabled) {
  border-color: var(--el-color-primary);
  background: var(--saber-accent-soft);
  color: var(--saber-accent-text);
}

.promo-toggle:focus-visible {
  outline: none;
  box-shadow: var(--saber-focus-ring);
}

.promo-toggle:disabled {
  cursor: not-allowed;
  opacity: 0.6;
}

.promo-panel {
  display: grid;
  gap: var(--saber-space-3);
  padding: var(--saber-space-4);
  border: 1px solid var(--saber-border);
  border-radius: var(--saber-radius-surface);
  background: var(--saber-surface-muted);
}

.promo-panel__head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--saber-space-2);
}

.promo-panel__title {
  margin: 0;
  color: var(--saber-text-primary);
  font-size: var(--saber-font-size-sm);
  font-weight: 600;
  line-height: var(--saber-line-height-tight);
}

.promo-input-row {
  display: flex;
  align-items: center;
  gap: var(--saber-space-2);
}

.promo-input-row__field {
  flex: 1 1 auto;
  min-width: 0;
}

.promo-recalc {
  display: inline-flex;
  align-items: center;
  gap: var(--saber-space-2);
  padding: var(--saber-space-2) var(--saber-space-3);
  border-radius: var(--saber-radius-control);
  background: var(--saber-surface);
  color: var(--saber-text-secondary);
  font-size: var(--saber-font-size-xs);
}

.polling-dot {
  width: var(--saber-space-2);
  height: var(--saber-space-2);
  border-radius: var(--saber-radius-round);
  background: var(--el-color-primary);
  animation: promo-pulse 1.6s ease-in-out infinite;
}

@keyframes promo-pulse {
  0%,
  100% {
    opacity: 1;
    transform: scale(1);
  }
  50% {
    opacity: 0.4;
    transform: scale(0.8);
  }
}

.promo-applied {
  display: grid;
  gap: var(--saber-space-3);
}

.promo-applied__head {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--saber-space-2);
}

.promo-applied__pill {
  display: inline-flex;
  align-items: center;
  gap: var(--saber-space-1);
  padding: var(--saber-space-1) var(--saber-space-3);
  border: 1px solid var(--saber-border);
  border-radius: var(--saber-radius-round);
  background: var(--saber-surface);
  color: var(--saber-status-success-text);
  font-size: var(--saber-font-size-xs);
  font-weight: 600;
}

.promo-applied__campaign {
  color: var(--saber-text-secondary);
  font-size: var(--saber-font-size-xs);
  overflow-wrap: anywhere;
}

.promo-summary {
  display: grid;
  gap: var(--saber-space-2);
  padding: var(--saber-space-3) var(--saber-space-4);
  border: 1px solid var(--saber-border);
  border-radius: var(--saber-radius-control);
  background: var(--saber-surface);
}

.promo-summary__row {
  display: flex;
  flex-wrap: wrap;
  align-items: baseline;
  justify-content: space-between;
  gap: var(--saber-space-2);
  font-size: var(--saber-font-size-sm);
}

.promo-summary__label {
  color: var(--saber-text-secondary);
}

.promo-summary__value {
  color: var(--saber-text-primary);
  font-weight: 500;
}

.promo-summary__discount {
  color: var(--saber-status-success-text);
  font-weight: 600;
}

.promo-strike {
  color: var(--saber-text-tertiary);
  font-size: var(--saber-font-size-xs);
  text-decoration: line-through;
}

.promo-summary__floor-hint {
  display: flex;
  align-items: center;
  gap: var(--saber-space-2);
  padding: var(--saber-space-2) var(--saber-space-3);
  border: 1px solid var(--saber-border);
  border-left: 3px solid var(--saber-status-warning-dot);
  border-radius: var(--saber-radius-control);
  background: var(--saber-status-warning-soft);
  color: var(--saber-text-primary);
  font-size: var(--saber-font-size-xs);
  font-weight: 500;
}

.promo-summary__floor-icon,
.promo-summary__note-icon,
.promo-error__icon {
  color: var(--saber-status-warning-text);
  flex-shrink: 0;
}

.promo-summary__note {
  display: flex;
  align-items: center;
  gap: var(--saber-space-2);
  padding: var(--saber-space-2) var(--saber-space-3);
  border: 1px solid var(--saber-border);
  border-radius: var(--saber-radius-control);
  background: var(--saber-surface-muted);
  color: var(--saber-text-primary);
  font-size: var(--saber-font-size-xs);
  font-weight: 500;
}

.promo-summary__note--warning {
  border-left: 3px solid var(--saber-status-warning-dot);
  background: var(--saber-status-warning-soft);
}

.promo-summary__breakdown {
  color: var(--saber-text-secondary);
  font-size: var(--saber-font-size-xs);
  overflow-wrap: anywhere;
}

.promo-summary__payable {
  display: flex;
  flex-wrap: wrap;
  align-items: baseline;
  justify-content: space-between;
  gap: var(--saber-space-2);
  padding-top: var(--saber-space-2);
  border-top: 1px solid var(--saber-border);
}

.promo-summary__payable-label {
  color: var(--saber-text-primary);
  font-size: var(--saber-font-size-sm);
  font-weight: 600;
}

.promo-summary__payable-values {
  display: inline-flex;
  flex-wrap: wrap;
  align-items: baseline;
  gap: var(--saber-space-2);
}

.promo-summary__payable-amount {
  color: var(--saber-accent-text);
  font-size: var(--saber-font-size-lg);
  font-weight: 700;
}

.promo-summary__payable-points {
  color: var(--saber-status-success-text);
  font-size: var(--saber-font-size-xs);
  font-weight: 600;
}

.promo-error {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: var(--saber-space-2);
  padding: var(--saber-space-2) var(--saber-space-3);
  border: 1px solid var(--saber-border);
  border-left: 3px solid var(--saber-status-warning-dot);
  border-radius: var(--saber-radius-control);
  background: var(--saber-status-warning-soft);
  color: var(--saber-text-primary);
  font-size: var(--saber-font-size-xs);
  font-weight: 500;
}

.promo-error__copy {
  display: inline-flex;
  align-items: center;
  gap: var(--saber-space-2);
  min-width: 0;
  overflow-wrap: anywhere;
}

@media (max-width: 640px) {
  .promo-panel {
    padding: var(--saber-space-3);
  }

  .promo-input-row {
    flex-direction: column;
    align-items: stretch;
  }
}
</style>
