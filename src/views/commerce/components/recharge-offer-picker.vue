<template>
  <section class="recharge-offer-picker">
    <div class="recharge-offer-picker__head">
      <label
        v-if="isCustomOnly"
        :for="customInputId"
        class="recharge-offer-picker__title recharge-offer-picker__title--label"
      >
        {{ t('commerce.recharge.customInputLabel') }}
      </label>
      <h4 v-else class="recharge-offer-picker__title">
        {{ t('commerce.recharge.selectAmountTitle') }}
      </h4>
      <span v-if="baseRateText" class="recharge-offer-picker__rate saber-mono">
        {{ baseRateText }}
      </span>
    </div>

    <div v-if="!hasOffers" class="recharge-offer-picker__empty">
      {{ emptyText || t('commerce.recharge.unavailable') }}
    </div>

    <template v-else>
      <div
        v-if="showOfferGrid"
        class="offer-grid"
        :class="{
          'offer-grid--two': columns === 2,
          'offer-grid--mobile': compactMobile,
        }"
      >
        <button
          v-for="item in packages"
          :key="item.id"
          type="button"
          class="offer-card"
          :class="{ 'offer-card--selected': selectedKey === item.id }"
          :aria-pressed="selectedKey === item.id"
          @click="emit('selectOffer', item.id)"
        >
          <div class="offer-card__head">
            <span class="offer-card__name">{{ item.name }}</span>
            <span v-if="item.badge" class="offer-card__badge">{{ item.badge }}</span>
          </div>
          <div class="offer-card__points">
            <strong class="offer-card__points-num saber-mono">
              {{
                t('commerce.recharge.packageCreditLabel', {
                  amount: formatBalanceMoney(item.points),
                })
              }}
            </strong>
          </div>
          <span v-if="packageBonuses[item.id]" class="offer-card__bonus saber-mono">
            {{
              t('commerce.recharge.packageBonusLabel', {
                amount: formatBalanceMoney(packageBonuses[item.id]?.bonusPoints),
              })
            }}
            <template v-if="(packageBonuses[item.id]?.bonusPercent ?? 0) > 0">
              (+{{ packageBonuses[item.id]?.bonusPercent }}%)
            </template>
          </span>
          <div class="offer-card__footer">
            <span class="offer-card__price saber-mono">
              {{
                t('commerce.recharge.packagePayLabel', {
                  amount: formatRechargeMoney(item.amount_fen),
                })
              }}
            </span>
            <span
              class="offer-card__check"
              :class="{ 'offer-card__check--active': selectedKey === item.id }"
              aria-hidden="true"
            >
              <el-icon v-if="selectedKey === item.id"><Check /></el-icon>
            </span>
          </div>
        </button>

        <button
          v-if="customPolicy?.enabled"
          type="button"
          class="offer-card offer-card--custom"
          :class="{ 'offer-card--selected': isCustomSelected }"
          :aria-pressed="isCustomSelected"
          @click="emit('selectOffer', customSelectionKey)"
        >
          <div class="offer-card__head">
            <span class="offer-card__custom-title">
              <el-icon><EditPen /></el-icon>
              <span>{{ t('commerce.recharge.customCardTitle') }}</span>
            </span>
          </div>
          <p class="offer-card__custom-desc">
            {{ t('commerce.recharge.customCardDesc') }}
          </p>
          <div class="offer-card__footer">
            <span class="offer-card__limit saber-mono">{{ customRangeLabel }}</span>
            <span
              class="offer-card__check"
              :class="{ 'offer-card__check--active': isCustomSelected }"
              aria-hidden="true"
            >
              <el-icon v-if="isCustomSelected"><Check /></el-icon>
            </span>
          </div>
        </button>
      </div>

      <transition name="custom-panel-reveal">
        <div
          v-if="showCustomPanel"
          class="custom-panel"
          :class="{ 'custom-panel--standalone': isCustomOnly }"
        >
          <div v-if="showCustomPanelHeader" class="custom-panel__header">
            <label v-if="!isCustomOnly" class="custom-panel__label" :for="customInputId">
              {{ t('commerce.recharge.customInputLabel') }}
            </label>
            <div class="custom-panel__rules">
              <span v-if="customRangeLabel" class="custom-panel__rule saber-mono">
                {{ customRangeLabel }}
              </span>
              <el-tag
                v-if="customPolicy?.integer_yuan_only"
                size="small"
                type="info"
                effect="plain"
              >
                {{ t('commerce.recharge.customIntegerHint') }}
              </el-tag>
            </div>
          </div>

          <el-input
            :id="customInputId"
            :model-value="customYuan"
            :size="inputSize"
            clearable
            :inputmode="customPolicy?.integer_yuan_only ? 'numeric' : 'decimal'"
            :placeholder="customInputPlaceholder"
            class="custom-panel__input saber-mono"
            @update:model-value="handleCustomYuanUpdate"
          >
            <template #prefix>
              <span class="custom-panel__currency saber-mono">¥</span>
            </template>
          </el-input>

          <div v-if="quickAmounts.length" class="custom-panel__quick">
            <span class="custom-panel__quick-label">
              {{ t('commerce.recharge.customQuickLabel') }}
            </span>
            <div class="custom-panel__quick-list">
              <button
                v-for="fen in quickAmounts"
                :key="fen"
                type="button"
                class="quick-pill saber-mono"
                :class="{
                  'quick-pill--active': customQuote.valid && customQuote.amountFen === fen,
                }"
                @click="handleApplyQuickAmount(fen)"
              >
                ¥{{ fenToYuanInput(fen) }}
              </button>
            </div>
          </div>

          <div v-if="customQuote.valid" class="custom-quote">
            <div class="custom-quote__summary">
              <span class="custom-quote__label">
                {{ t('commerce.recharge.quoteTotalLabel') }}
              </span>
              <strong class="custom-quote__total saber-mono">
                +{{ formatBalanceMoney(customQuote.totalPoints) }}
              </strong>
            </div>
            <div v-if="hasQuoteBonus" class="custom-quote__bonus">
              <el-icon><Present /></el-icon>
              <span>{{ customBonusHeadline }}</span>
            </div>
            <div v-if="hasQuoteBonus" class="custom-quote__breakdown saber-mono">
              {{
                t('commerce.recharge.quoteBreakdown', {
                  base: formatBalanceMoney(customQuote.basePoints),
                  bonus: formatBalanceMoney(customQuote.bonusPoints),
                  total: formatBalanceMoney(customQuote.totalPoints),
                })
              }}
            </div>
          </div>

          <div
            v-else-if="customQuote.errorKey"
            class="custom-hint"
            :class="{
              'custom-hint--warning':
                customQuote.errorKey !== 'commerce.recharge.customAmountRequired',
            }"
          >
            <el-icon><InfoFilled /></el-icon>
            <span>{{ t(customQuote.errorKey) }}</span>
          </div>
        </div>
      </transition>
    </template>
  </section>
</template>

<script setup lang="ts">
import { computed } from 'vue';
import { useI18n } from 'vue-i18n';
import { Check, EditPen, InfoFilled, Present } from '@element-plus/icons-vue';
import type { CustomRechargePolicy, RechargePackage } from '@/api/commerce/payment';
import {
  fenToYuanInput,
  formatRechargeMoney,
  type CustomRechargeQuote,
  type PackageBonusSummary,
} from '../rechargePresentation';
import { formatBalanceMoney } from '../selfServicePresentation';

const props = withDefaults(
  defineProps<{
    packages: RechargePackage[];
    packageBonuses?: Record<string, PackageBonusSummary>;
    customPolicy?: CustomRechargePolicy;
    selectedKey: string;
    customSelectionKey?: string;
    customYuan: string;
    customQuote: CustomRechargeQuote;
    customRangeLabel?: string;
    customInputPlaceholder?: string;
    customBonusHeadline?: string;
    baseRateText?: string;
    quickAmounts?: string[];
    columns?: 2 | 3;
    compactMobile?: boolean;
    inputSize?: 'default' | 'large';
    emptyText?: string;
  }>(),
  {
    packageBonuses: () => ({}),
    customPolicy: undefined,
    customSelectionKey: 'CUSTOM',
    customRangeLabel: '',
    customInputPlaceholder: '',
    customBonusHeadline: '',
    baseRateText: '',
    quickAmounts: () => [],
    columns: 3,
    compactMobile: false,
    inputSize: 'large',
    emptyText: '',
  }
);

const emit = defineEmits<{
  selectOffer: [key: string];
  'update:customYuan': [value: string];
  applyQuickAmount: [fen: string];
}>();

const { t } = useI18n();
const customInputId = `recharge-custom-amount-${Math.random().toString(36).slice(2, 8)}`;

const hasOffers = computed(
  () => props.packages.length > 0 || Boolean(props.customPolicy?.enabled)
);

const isCustomOnly = computed(
  () => props.packages.length === 0 && Boolean(props.customPolicy?.enabled)
);

const showOfferGrid = computed(() => props.packages.length > 0);

const isCustomSelected = computed(
  () =>
    Boolean(props.customPolicy?.enabled) &&
    (isCustomOnly.value || props.selectedKey === props.customSelectionKey)
);

const showCustomPanel = computed(() => isCustomSelected.value && Boolean(props.customPolicy));

const showCustomPanelHeader = computed(
  () =>
    !isCustomOnly.value ||
    Boolean(props.customRangeLabel) ||
    Boolean(props.customPolicy?.integer_yuan_only)
);

const hasQuoteBonus = computed(
  () => Boolean(props.customQuote.bonusPoints && props.customQuote.bonusPoints !== '0')
);

const ensureCustomOfferSelected = () => {
  if (props.customPolicy?.enabled && props.selectedKey !== props.customSelectionKey) {
    emit('selectOffer', props.customSelectionKey);
  }
};

const handleCustomYuanUpdate = (value: string) => {
  ensureCustomOfferSelected();
  emit('update:customYuan', value);
};

const handleApplyQuickAmount = (fen: string) => {
  ensureCustomOfferSelected();
  emit('applyQuickAmount', fen);
};
</script>

<style scoped lang="scss">
.recharge-offer-picker {
  display: grid;
  gap: var(--saber-space-3);
  min-width: 0;
}

.recharge-offer-picker__head {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: var(--saber-space-2);
}

.recharge-offer-picker__title {
  margin: 0;
  color: var(--saber-text-primary);
  font-size: var(--saber-font-size-sm);
  font-weight: 600;
  line-height: var(--saber-line-height-tight);
}

.recharge-offer-picker__title--label {
  cursor: pointer;
}

.recharge-offer-picker__rate {
  color: var(--saber-text-tertiary);
  font-size: var(--saber-font-size-xs);
}

.recharge-offer-picker__empty {
  padding: var(--saber-space-4);
  border: 1px dashed var(--saber-border-strong);
  border-radius: var(--saber-radius-control);
  background: var(--saber-surface-muted);
  color: var(--saber-text-secondary);
  font-size: var(--saber-font-size-xs);
  text-align: center;
}

.offer-grid {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: var(--saber-space-3);
}

.offer-grid--two {
  grid-template-columns: repeat(2, minmax(0, 1fr));
}

.offer-grid--mobile {
  grid-template-columns: minmax(0, 1fr);
}

.offer-card {
  position: relative;
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: var(--saber-space-2);
  min-width: 0;
  padding: var(--saber-space-4);
  border: 1px solid var(--saber-border);
  border-radius: var(--saber-radius-surface);
  background: var(--saber-surface);
  text-align: left;
  cursor: pointer;
  transition:
    border-color var(--saber-motion-fast),
    background var(--saber-motion-fast),
    box-shadow var(--saber-motion-fast);
}

.offer-card:hover {
  border-color: var(--el-color-primary-light-3);
  box-shadow: var(--saber-shadow-card-hover);
}

.offer-card:focus-visible {
  outline: none;
  box-shadow: var(--saber-focus-ring);
}

.offer-card--custom {
  border-style: dashed;
}

.offer-card--selected {
  border-style: solid;
  border-color: var(--el-color-primary);
  background: var(--saber-state-selected);
  box-shadow: var(--saber-focus-ring-primary);
}

.offer-card__head {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: var(--saber-space-2);
  width: 100%;
  min-width: 0;
}

.offer-card__name {
  color: var(--saber-text-secondary);
  font-size: var(--saber-font-size-sm);
  font-weight: 500;
  overflow-wrap: anywhere;
}

.offer-card__badge {
  flex-shrink: 0;
  padding: var(--saber-space-1) var(--saber-space-2);
  border-radius: var(--saber-radius-round);
  background: var(--el-color-primary);
  color: var(--saber-text-on-accent);
  font-size: var(--saber-font-size-xs);
  font-weight: 600;
  line-height: 1;
}

.offer-card__points {
  display: flex;
  flex-wrap: wrap;
  align-items: baseline;
  gap: var(--saber-space-1);
  min-width: 0;
}

.offer-card__points-num {
  color: var(--saber-text-primary);
  font-size: var(--saber-font-size-xl);
  font-weight: 700;
  line-height: var(--saber-line-height-tight);
  overflow-wrap: anywhere;
}

.offer-card__points-unit {
  color: var(--saber-text-secondary);
  font-size: var(--saber-font-size-xs);
}

.offer-card__bonus {
  display: inline-flex;
  align-items: center;
  padding: var(--saber-space-1) var(--saber-space-2);
  border-radius: var(--saber-radius-xs);
  background: var(--saber-status-success-soft);
  color: var(--saber-status-success-text);
  font-size: var(--saber-font-size-xs);
  font-weight: 600;
  line-height: var(--saber-line-height-tight);
}

.offer-card__custom-title {
  display: inline-flex;
  align-items: center;
  gap: var(--saber-space-1);
  color: var(--saber-text-primary);
  font-size: var(--saber-font-size-md);
  font-weight: 600;
}

.offer-card__custom-desc {
  margin: 0;
  color: var(--saber-text-secondary);
  font-size: var(--saber-font-size-xs);
  line-height: var(--saber-line-height-normal);
}

.offer-card__footer {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--saber-space-2);
  width: 100%;
  margin-top: auto;
  padding-top: var(--saber-space-2);
  border-top: 1px solid var(--saber-border);
}

.offer-card__price {
  color: var(--saber-text-primary);
  font-size: var(--saber-font-size-md);
  font-weight: 600;
}

.offer-card--selected .offer-card__price {
  color: var(--saber-accent-text);
}

.offer-card__limit {
  color: var(--saber-text-tertiary);
  font-size: var(--saber-font-size-xs);
  overflow-wrap: anywhere;
}

.offer-card__check {
  display: inline-flex;
  flex-shrink: 0;
  align-items: center;
  justify-content: center;
  width: 18px;
  height: 18px;
  border: 1px solid var(--saber-border-strong);
  border-radius: var(--saber-radius-round);
  background: var(--saber-surface);
  color: var(--saber-text-on-accent);
  font-size: var(--saber-font-size-xs);
  transition:
    border-color var(--saber-motion-fast),
    background-color var(--saber-motion-fast);
}

.offer-card__check--active {
  border-color: var(--el-color-primary);
  background: var(--el-color-primary);
}

.custom-panel {
  display: grid;
  gap: var(--saber-space-3);
  padding: var(--saber-space-4);
  border: 1px solid var(--saber-border);
  border-radius: var(--saber-radius-surface);
  background: var(--saber-surface-muted);
}

.custom-panel__header {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: var(--saber-space-2);
}

.custom-panel__label {
  color: var(--saber-text-primary);
  font-size: var(--saber-font-size-sm);
  font-weight: 600;
}

.custom-panel__rules {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--saber-space-2);
}

.custom-panel__rule {
  color: var(--saber-text-secondary);
  font-size: var(--saber-font-size-xs);
}

.custom-panel__currency {
  color: var(--saber-text-primary);
  font-size: var(--saber-font-size-md);
  font-weight: 600;
}

.custom-panel__quick {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--saber-space-2);
}

.custom-panel__quick-label {
  color: var(--saber-text-secondary);
  font-size: var(--saber-font-size-xs);
}

.custom-panel__quick-list {
  display: flex;
  flex-wrap: wrap;
  gap: var(--saber-space-2);
}

.quick-pill {
  padding: var(--saber-space-1) var(--saber-space-3);
  border: 1px solid var(--saber-border);
  border-radius: var(--saber-radius-round);
  background: var(--saber-surface);
  color: var(--saber-text-primary);
  font-size: var(--saber-font-size-xs);
  font-weight: 500;
  cursor: pointer;
  transition:
    border-color var(--saber-motion-fast),
    background-color var(--saber-motion-fast),
    color var(--saber-motion-fast);
}

.quick-pill:hover {
  border-color: var(--el-color-primary-light-3);
  color: var(--saber-accent-text);
}

.quick-pill:focus-visible {
  outline: none;
  box-shadow: var(--saber-focus-ring);
}

.quick-pill--active {
  border-color: var(--el-color-primary);
  background: var(--saber-accent-soft);
  color: var(--saber-accent-text);
  font-weight: 600;
}

.custom-quote {
  display: grid;
  gap: var(--saber-space-2);
  padding: var(--saber-space-3) var(--saber-space-4);
  border: 1px solid var(--saber-border);
  border-radius: var(--saber-radius-control);
  background: var(--saber-surface);
}

.custom-quote__summary {
  display: flex;
  flex-wrap: wrap;
  align-items: baseline;
  justify-content: space-between;
  gap: var(--saber-space-2);
}

.custom-quote__label {
  color: var(--saber-text-secondary);
  font-size: var(--saber-font-size-sm);
}

.custom-quote__total {
  color: var(--saber-accent-text);
  font-size: var(--saber-font-size-lg);
  font-weight: 700;
}

.custom-quote__bonus {
  display: flex;
  align-items: center;
  gap: var(--saber-space-2);
  padding: var(--saber-space-2) var(--saber-space-3);
  border-radius: var(--saber-radius-control);
  background: var(--saber-status-success-soft);
  color: var(--saber-status-success-text);
  font-size: var(--saber-font-size-xs);
  font-weight: 600;
}

.custom-quote__breakdown {
  color: var(--saber-text-secondary);
  font-size: var(--saber-font-size-xs);
}

.custom-hint {
  display: flex;
  align-items: center;
  gap: var(--saber-space-2);
  padding: var(--saber-space-2) var(--saber-space-3);
  border-radius: var(--saber-radius-control);
  background: var(--saber-surface);
  color: var(--saber-text-secondary);
  font-size: var(--saber-font-size-xs);
}

.custom-hint--warning {
  background: var(--saber-status-warning-soft);
  color: var(--saber-status-warning-text);
  font-weight: 500;
}

.custom-panel-reveal-enter-active,
.custom-panel-reveal-leave-active {
  transition:
    opacity var(--saber-motion-fast),
    transform var(--saber-motion-fast);
}

.custom-panel-reveal-enter-from,
.custom-panel-reveal-leave-to {
  opacity: 0;
  transform: translateY(-4px);
}

@media (max-width: 640px) {
  .offer-grid {
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: var(--saber-space-2);
  }

  .offer-grid--mobile,
  .offer-grid--two {
    grid-template-columns: minmax(0, 1fr);
  }

  .offer-card {
    padding: var(--saber-space-3);
  }

  .offer-card__points-num {
    font-size: var(--saber-font-size-lg);
  }
}
</style>
