<template>
  <template v-if="isDirectMode && directIntent">
    <section v-if="directIntent.intent_state === 'COMPLETED'" class="receipt-success">
      <div class="receipt-success__header">
        <span class="receipt-success__icon-wrap" aria-hidden="true">
          <el-icon class="receipt-success__icon"><CircleCheckFilled /></el-icon>
        </span>
        <div class="receipt-success__copy">
          <h3 class="receipt-success__title">{{ t('commerce.directPay.state.COMPLETED') }}</h3>
          <p class="receipt-success__subtitle">
            {{ directPlanSummary }}
          </p>
        </div>
      </div>
      <div class="receipt-success__badges">
        <div class="receipt-success__bonus">
          <span class="saber-mono">
            {{ t('commerce.orders.cashPaidLabel') }}: {{ formatRechargeMoney(directIntent.cash_amount_fen) }}
          </span>
        </div>
        <div v-if="hasDirectBalanceDeduction" class="receipt-success__bonus">
          <span class="saber-mono">
            {{ t('commerce.orders.balanceDeductedLabel') }}:
            {{ formatBalanceMoney(directIntent.expected_balance_points) }}
          </span>
        </div>
      </div>
      <div class="receipt-success__actions">
        <el-button
          v-if="directIntent.order_id"
          size="small"
          :icon="CopyDocument"
          @click="emit('copyOrderId', directIntent.order_id)"
        >
          {{ t('commerce.recharge.copyOrderId') }}
        </el-button>
        <el-button type="primary" size="small" :disabled="submitting" @click="emit('reset')">
          {{ t('commerce.directPay.checkout.shopMore') }}
        </el-button>
      </div>
    </section>

    <section
      v-else-if="directIntent.intent_state === 'FALLBACK_CREDITED'"
      class="direct-fallback-card"
      role="status"
    >
      <div class="direct-fallback-card__head">
        <status-tag type="warning" :label="statusLabel" />
        <h4 class="direct-fallback-card__title">
          {{ t('commerce.directPay.checkout.fallbackHeadline') }}
        </h4>
      </div>
      <p class="direct-fallback-card__desc">
        {{
          t('commerce.directPay.checkout.fallbackSummary', {
            amount: formatBalanceMoney(directIntent.cash_points),
            reason: directPurchaseFallbackReasonText(directIntent.fallback_reason),
          })
        }}
      </p>
      <div class="direct-fallback-card__actions">
        <el-button type="primary" size="small" @click="emit('viewDirectRecords', directIntent)">
          {{ t('commerce.directPay.checkout.viewDirectRecords') }}
        </el-button>
        <el-button size="small" :disabled="submitting" @click="emit('reset')">
          {{ t('commerce.directPay.checkout.chooseAgain') }}
        </el-button>
      </div>
    </section>

    <section
      v-else-if="directIntent.intent_state === 'PAID_PENDING_FULFILL'"
      class="cashier-card"
      role="status"
    >
      <payment-brand-icon :channel="directIntent.cash_method" size="lg" />
      <h3 class="cashier-card__title">{{ t('commerce.directPay.state.PAID_PENDING_FULFILL') }}</h3>
      <p class="cashier-card__desc">{{ t('commerce.directPay.checkout.fulfillPendingHint') }}</p>
      <div class="cashier-card__summary">
        <strong class="cashier-card__price saber-mono">
          {{ formatRechargeMoney(directIntent.cash_amount_fen) }}
        </strong>
        <template v-if="hasDirectBalanceDeduction">
          <span class="cashier-card__sep" aria-hidden="true">·</span>
          <span class="cashier-card__deduction saber-mono">
            {{ t('commerce.orders.balanceDeductedLabel') }}
            {{ formatBalanceMoney(directIntent.expected_balance_points) }}
          </span>
        </template>
      </div>
      <div v-if="autoPolling && !pollPaused" class="cashier-card__polling">
        <span class="polling-dot" aria-hidden="true" />
        <span>{{ t('commerce.recharge.pollingActive') }}</span>
      </div>
      <div v-if="pollPaused || pollFailed" class="cashier-card__actions">
        <el-button size="small" :disabled="submitting" @click="emit('refreshStatus')">
          {{ t('commerce.orders.refreshStatusShort') }}
        </el-button>
      </div>
    </section>

    <section
      v-else-if="directIntent.intent_state === 'CLOSED'"
      class="cashier-card cashier-card--result"
    >
      <el-result
        icon="warning"
        :title="
          isExpired ? t('commerce.directPay.checkout.expired') : t('commerce.directPay.state.CLOSED')
        "
      >
        <template #extra>
          <el-button type="primary" :disabled="submitting" @click="emit('reset')">
            {{ t('commerce.directPay.checkout.chooseAgain') }}
          </el-button>
        </template>
      </el-result>
    </section>

    <section v-else-if="hasQr && qrValue && !isExpired" class="cashier-card">
      <div class="cashier-card__head">
        <div class="cashier-card__brand">
          <payment-brand-icon :channel="directIntent.cash_method" size="md" />
          <div class="cashier-card__brand-copy">
            <strong class="cashier-card__method">
              {{ activeMethodLabel }}
            </strong>
            <span class="cashier-card__plan">
              {{ directPlanSummary }}
            </span>
          </div>
        </div>
        <div class="cashier-card__amount-box">
          <strong class="cashier-card__price saber-mono">
            {{ formatRechargeMoney(directIntent.cash_amount_fen) }}
          </strong>
          <span v-if="hasDirectBalanceDeduction" class="cashier-card__deduction saber-mono">
            {{ t('commerce.orders.balanceDeductedLabel') }}
            {{ formatBalanceMoney(directIntent.expected_balance_points) }}
          </span>
        </div>
      </div>

      <qr-code :value="qrValue" :size="200" :label="t('commerce.recharge.scan')" />

      <p class="cashier-card__prompt">{{ t('commerce.recharge.scan') }}</p>

      <div v-if="expiresAt && !isExpired" class="cashier-card__countdown saber-mono">
        <el-icon><Clock /></el-icon>
        <countdown-text :expires-at="expiresAt" :active="!isExpired">
          <template #default="{ formatted, expired }">
            <span v-if="!expired">{{ t('commerce.recharge.remainingTime', { time: formatted }) }}</span>
          </template>
        </countdown-text>
      </div>
      <div v-else-if="formattedCountdown" class="cashier-card__countdown saber-mono">
        <el-icon><Clock /></el-icon>
        <span>{{ t('commerce.recharge.remainingTime', { time: formattedCountdown }) }}</span>
      </div>

      <div v-if="autoPolling && !pollPaused" class="cashier-card__polling">
        <span class="polling-dot" aria-hidden="true" />
        <span>{{ t('commerce.recharge.pollingActive') }}</span>
      </div>

      <div v-if="canCancelOrder || pollPaused || pollFailed" class="cashier-card__actions">
        <el-button
          v-if="pollPaused || pollFailed"
          size="small"
          :disabled="submitting || cancellingOrder"
          @click="emit('refreshStatus')"
        >
          {{ t('commerce.orders.refreshStatusShort') }}
        </el-button>
        <el-button
          v-if="canCancelOrder"
          size="small"
          plain
          type="warning"
          :loading="cancellingOrder"
          :disabled="submitting"
          @click="emit('cancelDirectPurchase', directIntent)"
        >
          {{ t('commerce.directPay.checkout.cancelPayment') }}
        </el-button>
      </div>
    </section>

    <section v-else-if="redirectUrl && !isExpired" class="cashier-card">
      <payment-brand-icon :channel="directIntent.cash_method" size="lg" />
      <h3 class="cashier-card__title">{{ t('commerce.recharge.redirectCardTitle') }}</h3>
      <p class="cashier-card__desc">
        {{
          t('commerce.recharge.redirectCardDesc', {
            method: activeMethodLabel,
          })
        }}
      </p>
      <div class="cashier-card__summary">
        <strong class="cashier-card__price saber-mono">
          {{ formatRechargeMoney(directIntent.cash_amount_fen) }}
        </strong>
        <template v-if="hasDirectBalanceDeduction">
          <span class="cashier-card__sep" aria-hidden="true">·</span>
          <span class="cashier-card__deduction saber-mono">
            {{ t('commerce.orders.balanceDeductedLabel') }}
            {{ formatBalanceMoney(directIntent.expected_balance_points) }}
          </span>
        </template>
      </div>
      <div v-if="expiresAt && !isExpired" class="cashier-card__countdown saber-mono">
        <el-icon><Clock /></el-icon>
        <countdown-text :expires-at="expiresAt" :active="!isExpired">
          <template #default="{ formatted, expired }">
            <span v-if="!expired">{{ t('commerce.recharge.remainingTime', { time: formatted }) }}</span>
          </template>
        </countdown-text>
      </div>
      <div v-else-if="formattedCountdown" class="cashier-card__countdown saber-mono">
        <el-icon><Clock /></el-icon>
        <span>{{ t('commerce.recharge.remainingTime', { time: formattedCountdown }) }}</span>
      </div>
      <div class="cashier-card__actions">
        <el-button type="primary" size="large" @click="emit('openCashier')">
          {{ t('commerce.recharge.openCashier') }}
        </el-button>
        <el-button
          v-if="pollPaused || pollFailed"
          size="large"
          :disabled="submitting || cancellingOrder"
          @click="emit('refreshStatus')"
        >
          {{ t('commerce.orders.refreshStatusShort') }}
        </el-button>
        <el-button
          v-if="canCancelOrder"
          size="large"
          plain
          type="warning"
          :loading="cancellingOrder"
          :disabled="submitting"
          @click="emit('cancelDirectPurchase', directIntent)"
        >
          {{ t('commerce.directPay.checkout.cancelPayment') }}
        </el-button>
      </div>
      <div v-if="autoPolling && !pollPaused" class="cashier-card__polling">
        <span class="polling-dot" aria-hidden="true" />
        <span>{{ t('commerce.recharge.pollingActive') }}</span>
      </div>
    </section>

    <section v-else-if="qrUnavailable" class="cashier-card cashier-card--result">
      <el-result icon="warning" :title="t('commerce.recharge.qrUnavailable')" />
    </section>
    <section v-else-if="isExpired" class="cashier-card cashier-card--result">
      <el-result icon="warning" :title="t('commerce.directPay.checkout.expired')">
        <template #extra>
          <el-button type="primary" :disabled="submitting" @click="emit('reset')">
            {{ t('commerce.directPay.checkout.chooseAgain') }}
          </el-button>
        </template>
      </el-result>
    </section>
    <section
      v-else-if="directIntent.intent_state === 'UNPAID' && !redirectUrl"
      class="cashier-card cashier-card--hint"
    >
      <inline-hint tone="info" :text="t('commerce.recharge.noInstruction')" />
    </section>
  </template>

  <template v-else-if="started">
    <section v-if="isCredited" class="receipt-success">
      <div class="receipt-success__header">
        <span class="receipt-success__icon-wrap" aria-hidden="true">
          <el-icon class="receipt-success__icon"><CircleCheckFilled /></el-icon>
        </span>
        <div class="receipt-success__copy">
          <h3 class="receipt-success__title">{{ t('commerce.recharge.creditedTitle') }}</h3>
          <p class="receipt-success__subtitle">
            {{
              t('commerce.recharge.creditedSubtitle', {
                amount: formatRechargeMoney(started.order.amount_fen),
                points: formatBalanceMoney(started.order.points),
              })
            }}
          </p>
        </div>
      </div>
      <div
        v-if="hasBonusPoints || hasPromoApplied(started.order)"
        class="receipt-success__badges"
      >
        <div v-if="hasBonusPoints" class="receipt-success__bonus">
          <el-icon><Present /></el-icon>
          <span>
            {{
              t('commerce.recharge.bonusIncludedNote', {
                bonus: formatBalanceMoney(started.order.bonus_points),
              })
            }}
          </span>
        </div>
        <div v-if="hasPromoDiscount(started.order)" class="receipt-success__bonus">
          <el-icon><Ticket /></el-icon>
          <span>
            {{
              t('commerce.promo.checkout.promoDiscountBadge', {
                amount: formatRechargeMoney(started.order.discount_amount_fen),
              })
            }}
          </span>
        </div>
        <div v-if="hasPromoBonusPoints(started.order)" class="receipt-success__bonus">
          <el-icon><Present /></el-icon>
          <span>
            {{
              t('commerce.promo.checkout.promoBonusBadge', {
                points: formatBalanceMoney(started.order.promo_bonus_points),
              })
            }}
          </span>
        </div>
      </div>
      <div class="receipt-success__actions">
        <el-button size="small" :icon="CopyDocument" @click="emit('copyOrderId', started.order.id)">
          {{ t('commerce.recharge.copyOrderId') }}
        </el-button>
        <el-button type="primary" size="small" :disabled="submitting" @click="emit('reset')">
          {{ t('commerce.recharge.rechargeAgain') }}
        </el-button>
      </div>
    </section>

    <section v-else-if="hasQr && qrValue" class="cashier-card">
      <div class="cashier-card__head">
        <div class="cashier-card__brand">
          <payment-brand-icon :channel="started.order.method" size="md" />
          <div class="cashier-card__brand-copy">
            <strong class="cashier-card__method">
              {{ activeMethodLabel }}
            </strong>
            <span class="cashier-card__plan">
              {{ started.order.package_name || t('commerce.recharge.customOrderLabel') }}
            </span>
          </div>
        </div>
        <div class="cashier-card__amount-box">
          <div class="cashier-card__price-row">
            <span
              v-if="hasPromoDiscount(started.order)"
              class="cashier-card__original saber-mono"
            >
              {{ formatRechargeMoney(started.order.original_amount_fen) }}
            </span>
            <strong class="cashier-card__price saber-mono">
              {{ formatRechargeMoney(started.order.amount_fen) }}
            </strong>
          </div>
          <span class="cashier-card__points saber-mono">
            +{{ formatBalanceMoney(started.order.points) }}
          </span>
        </div>
      </div>

      <div v-if="hasPromoApplied(started.order)" class="cashier-card__promo">
        <el-tag
          v-if="started.order.promo_code"
          size="small"
          type="primary"
          effect="plain"
          class="saber-mono"
        >
          {{ started.order.promo_code }}
        </el-tag>
        <el-tag v-if="hasPromoDiscount(started.order)" size="small" type="success" effect="light">
          {{
            t('commerce.promo.checkout.promoDiscountBadge', {
              amount: formatRechargeMoney(started.order.discount_amount_fen),
            })
          }}
        </el-tag>
        <el-tag v-if="hasPromoBonusPoints(started.order)" size="small" type="success" effect="light">
          {{
            t('commerce.promo.checkout.promoBonusBadge', {
              points: formatBalanceMoney(started.order.promo_bonus_points),
            })
          }}
        </el-tag>
      </div>

      <qr-code :value="qrValue" :size="200" :label="t('commerce.recharge.scan')" />

      <p class="cashier-card__prompt">{{ t('commerce.recharge.scan') }}</p>

      <div v-if="expiresAt && !isExpired" class="cashier-card__countdown saber-mono">
        <el-icon><Clock /></el-icon>
        <countdown-text :expires-at="expiresAt" :active="!isExpired">
          <template #default="{ formatted, expired }">
            <span v-if="!expired">{{ t('commerce.recharge.remainingTime', { time: formatted }) }}</span>
          </template>
        </countdown-text>
      </div>
      <div v-else-if="formattedCountdown" class="cashier-card__countdown saber-mono">
        <el-icon><Clock /></el-icon>
        <span>{{ t('commerce.recharge.remainingTime', { time: formattedCountdown }) }}</span>
      </div>

      <div v-if="autoPolling && !pollPaused" class="cashier-card__polling">
        <span class="polling-dot" aria-hidden="true" />
        <span>{{ t('commerce.recharge.pollingActive') }}</span>
      </div>
    </section>

    <section v-else-if="redirectUrl" class="cashier-card">
      <payment-brand-icon :channel="started.order.method" size="lg" />
      <h3 class="cashier-card__title">{{ t('commerce.recharge.redirectCardTitle') }}</h3>
      <p class="cashier-card__desc">
        {{
          t('commerce.recharge.redirectCardDesc', {
            method: activeMethodLabel,
          })
        }}
      </p>
      <div class="cashier-card__summary">
        <span v-if="hasPromoDiscount(started.order)" class="cashier-card__original saber-mono">
          {{ formatRechargeMoney(started.order.original_amount_fen) }}
        </span>
        <strong class="cashier-card__price saber-mono">
          {{ formatRechargeMoney(started.order.amount_fen) }}
        </strong>
        <span class="cashier-card__sep" aria-hidden="true">·</span>
        <span class="cashier-card__points saber-mono">
          +{{ formatBalanceMoney(started.order.points) }}
        </span>
      </div>
      <div v-if="hasPromoApplied(started.order)" class="cashier-card__promo">
        <el-tag
          v-if="started.order.promo_code"
          size="small"
          type="primary"
          effect="plain"
          class="saber-mono"
        >
          {{ started.order.promo_code }}
        </el-tag>
        <el-tag v-if="hasPromoDiscount(started.order)" size="small" type="success" effect="light">
          {{
            t('commerce.promo.checkout.promoDiscountBadge', {
              amount: formatRechargeMoney(started.order.discount_amount_fen),
            })
          }}
        </el-tag>
        <el-tag v-if="hasPromoBonusPoints(started.order)" size="small" type="success" effect="light">
          {{
            t('commerce.promo.checkout.promoBonusBadge', {
              points: formatBalanceMoney(started.order.promo_bonus_points),
            })
          }}
        </el-tag>
      </div>
      <div v-if="expiresAt && !isExpired" class="cashier-card__countdown saber-mono">
        <el-icon><Clock /></el-icon>
        <countdown-text :expires-at="expiresAt" :active="!isExpired">
          <template #default="{ formatted, expired }">
            <span v-if="!expired">{{ t('commerce.recharge.remainingTime', { time: formatted }) }}</span>
          </template>
        </countdown-text>
      </div>
      <div v-else-if="formattedCountdown" class="cashier-card__countdown saber-mono">
        <el-icon><Clock /></el-icon>
        <span>{{ t('commerce.recharge.remainingTime', { time: formattedCountdown }) }}</span>
      </div>
      <el-button type="primary" size="large" @click="emit('openCashier')">
        {{ t('commerce.recharge.openCashier') }}
      </el-button>
      <div v-if="autoPolling && !pollPaused" class="cashier-card__polling">
        <span class="polling-dot" aria-hidden="true" />
        <span>{{ t('commerce.recharge.pollingActive') }}</span>
      </div>
    </section>

    <section v-else-if="qrUnavailable" class="cashier-card cashier-card--result">
      <el-result icon="warning" :title="t('commerce.recharge.qrUnavailable')" />
    </section>
    <section v-else-if="isExpired" class="cashier-card cashier-card--result">
      <el-result icon="warning" :title="t('commerce.recharge.expired')">
        <template #extra>
          <el-button type="primary" :disabled="submitting" @click="emit('reset')">
            {{ t('commerce.recharge.newOrder') }}
          </el-button>
        </template>
      </el-result>
    </section>
    <section
      v-else-if="started.order.payment_state === 'CLOSED'"
      class="cashier-card cashier-card--result"
    >
      <el-result icon="info" :title="t('commerce.recharge.closedNotice')">
        <template #extra>
          <el-button type="primary" :disabled="submitting" @click="emit('reset')">
            {{ t('commerce.recharge.newOrder') }}
          </el-button>
        </template>
      </el-result>
    </section>
    <section
      v-else-if="started.order.payment_state === 'PENDING' && !redirectUrl"
      class="cashier-card cashier-card--hint"
    >
      <inline-hint tone="info" :text="t('commerce.recharge.noInstruction')" />
    </section>
  </template>

  <div v-if="pollFailed || (pollPaused && autoPolling)" class="cashier-polling-notices">
    <inline-hint
      v-if="pollFailed"
      tone="warning"
      compact
      :text="t('commerce.recharge.pollFailed')"
    />
    <inline-hint
      v-if="pollPaused && autoPolling"
      tone="info"
      compact
      :text="t('commerce.recharge.pollPaused')"
    />
  </div>

  <section v-if="refundProgress" class="refund-ticket-card">
    <div class="refund-ticket-card__head">
      <div class="refund-ticket-card__title-group">
        <h4 class="refund-ticket-card__title">
          {{ t('commerce.recharge.userRefund.progressTitle') }}
        </h4>
        <status-tag :type="statusType" :label="statusLabel" />
      </div>
      <el-button
        v-if="canCancelRefund"
        type="warning"
        plain
        size="small"
        :loading="cancellingRefund"
        @click="handleCancelRefundClick"
      >
        {{ t('commerce.recharge.userRefund.cancelButton') }}
      </el-button>
    </div>

    <ol class="refund-steps">
      <li
        v-for="(step, idx) in refundProgress"
        :key="step.key"
        class="refund-step"
        :class="`refund-step--${step.status}`"
      >
        <div class="refund-step__rail">
          <span class="refund-step__node" aria-hidden="true">
            <el-icon v-if="step.status === 'finish'"><Check /></el-icon>
            <el-icon v-else-if="step.status === 'error'"><Close /></el-icon>
            <span v-else class="refund-step__index saber-mono">{{ idx + 1 }}</span>
          </span>
          <span
            v-if="idx < refundProgress.length - 1"
            class="refund-step__line"
            aria-hidden="true"
          />
        </div>
        <div class="refund-step__body">
          <span class="refund-step__label">{{ t(step.labelKey) }}</span>
          <span v-if="step.timestamp" class="refund-step__time saber-mono">
            {{ formatDateTime(step.timestamp) }}
          </span>
        </div>
      </li>
    </ol>

    <detail-section v-if="userRefundTicket" variant="plain" :divided="false">
      <field-value
        :label="t('commerce.recharge.userRefund.ticketIdLabel')"
        :value="userRefundTicket.id"
        mono
        copyable
      />
      <field-value
        :label="t('commerce.recharge.userRefund.reasonLabel')"
        :value="userRefundTicket.reason"
      />
      <field-value
        v-if="userRefundTicket.review_note"
        :label="t('commerce.recharge.userRefund.reviewNoteLabel')"
        :value="userRefundTicket.review_note"
      />
      <field-value
        v-if="userRefundTicket.created_at"
        :label="t('commerce.recharge.userRefund.submittedAtLabel')"
        :value="formatDateTime(userRefundTicket.created_at)"
        mono
      />
      <field-value
        v-if="userRefundTicket.reviewed_at"
        :label="t('commerce.recharge.userRefund.reviewedAtLabel')"
        :value="formatDateTime(userRefundTicket.reviewed_at)"
        mono
      />
      <field-value
        v-if="userRefundTicket.refunded_at"
        :label="t('commerce.recharge.userRefund.refundedAtLabel')"
        :value="formatDateTime(userRefundTicket.refunded_at)"
        mono
      />
      <field-value
        v-if="userRefundTicket.cancelled_at"
        :label="t('commerce.recharge.userRefund.cancelledAtLabel')"
        :value="formatDateTime(userRefundTicket.cancelled_at)"
        mono
      />
    </detail-section>
  </section>

  <detail-section
    v-if="showReceipt && isDirectMode && directIntent"
    :title="t('commerce.recharge.receipt')"
    variant="plain"
    :divided="false"
  >
    <field-value
      :label="t('commerce.orders.directPurchaseIdLabel')"
      :value="directIntent.id"
      mono
      copyable
    />
    <field-value :label="t('commerce.orders.productAndSku')" :value="directPlanSummary" />
    <field-value :label="t('commerce.payment.method')">
      <span class="field-inline">
        <payment-brand-icon :channel="directIntent.cash_method" size="sm" />
        <span>{{ activeMethodLabel }}</span>
      </span>
    </field-value>
    <field-value
      :label="t('commerce.orders.paidPoints')"
      :value="formatBalanceMoney(directIntent.total_points)"
      mono
    />
    <field-value
      v-if="hasDirectBalanceDeduction"
      :label="t('commerce.orders.balanceDeductedLabel')"
      :value="formatBalanceMoney(directIntent.expected_balance_points)"
      mono
    />
    <field-value
      :label="t('commerce.orders.cashPaidLabel')"
      :value="formatRechargeMoney(directIntent.cash_amount_fen)"
      mono
    />
    <field-value :label="t('common.status')">
      <status-tag :type="statusType" :label="statusLabel" />
    </field-value>
    <field-value
      v-if="directIntent.order_id"
      :label="t('commerce.recharge.directOrderIdLabel')"
      :value="directIntent.order_id"
      mono
      copyable
    />
    <field-value
      v-if="directIntent.created_at"
      :label="t('commerce.myAssets.createdAt')"
      :value="formatDateTime(directIntent.created_at)"
      mono
    />
  </detail-section>

  <detail-section
    v-else-if="showReceipt && started"
    :title="t('commerce.recharge.receipt')"
    variant="plain"
    :divided="false"
  >
    <field-value :label="t('commerce.recharge.orderId')" :value="started.order.id" mono copyable />
    <field-value :label="t('commerce.payment.name')">
      <span class="field-inline">
        <span>
          {{ started.order.package_name || t('commerce.recharge.customOrderLabel') }}
        </span>
        <el-tag
          v-if="started.order.pricing_mode === 'CUSTOM'"
          size="small"
          type="primary"
          effect="plain"
        >
          {{ t('commerce.recharge.customBadge') }}
        </el-tag>
      </span>
    </field-value>
    <field-value :label="t('commerce.payment.method')">
      <span class="field-inline">
        <payment-brand-icon :channel="started.order.method" size="sm" />
        <span>{{ activeMethodLabel }}</span>
      </span>
    </field-value>
    <field-value :label="t('commerce.payment.price')" mono>
      <span class="field-inline">
        <span class="saber-mono">{{ formatRechargeMoney(started.order.amount_fen) }}</span>
        <span v-if="hasPromoDiscount(started.order)" class="promo-strike saber-mono">
          {{
            t('commerce.promo.checkout.promoOriginalPriceLabel', {
              amount: formatRechargeMoney(started.order.original_amount_fen),
            })
          }}
        </span>
        <el-tag v-if="hasPromoDiscount(started.order)" size="small" type="success" effect="light">
          {{
            t('commerce.promo.checkout.promoDiscountBadge', {
              amount: formatRechargeMoney(started.order.discount_amount_fen),
            })
          }}
        </el-tag>
      </span>
    </field-value>
    <field-value :label="t('commerce.payment.points')" mono>
      <span class="field-inline">
        <span class="saber-mono">
          {{ formatBalanceMoney(started.order.points) }}
        </span>
        <el-tag v-if="hasBonusPoints" size="small" type="success" effect="light">
          {{
            t('commerce.recharge.bonusIncludedNote', {
              bonus: formatBalanceMoney(started.order.bonus_points),
            })
          }}
        </el-tag>
        <el-tag v-if="hasPromoBonusPoints(started.order)" size="small" type="success" effect="light">
          {{
            t('commerce.promo.checkout.promoBonusBadge', {
              points: formatBalanceMoney(started.order.promo_bonus_points),
            })
          }}
        </el-tag>
      </span>
    </field-value>
    <field-value
      v-if="started.order.promo_code"
      :label="t('commerce.promo.checkout.promoCodeSnapshotLabel')"
      :value="started.order.promo_code"
      mono
      copyable
    />
    <field-value :label="t('common.status')">
      <status-tag :type="statusType" :label="statusLabel" />
    </field-value>
    <field-value
      v-if="started.order.credit_entry_id"
      :label="t('commerce.recharge.creditEntry')"
      :value="started.order.credit_entry_id"
      mono
      copyable
    />
    <field-value
      v-if="started.order.created_at"
      :label="t('commerce.myAssets.createdAt')"
      :value="formatDateTime(started.order.created_at)"
      mono
    />
  </detail-section>
</template>

<script setup lang="ts">
import { computed } from 'vue';
import { useI18n } from 'vue-i18n';
import {
  Check,
  CircleCheckFilled,
  Clock,
  Close,
  CopyDocument,
  Present,
  Ticket,
} from '@element-plus/icons-vue';
import type { TagProps } from 'element-plus';
import type {
  DirectPurchase,
  DirectPurchaseCheckout,
  RechargeCheckout,
  RechargeOrder,
} from '@/api/commerce/payment';
import CountdownText from '@/components/countdown-text/main.vue';
import DetailSection from '@/components/detail-section/main.vue';
import FieldValue from '@/components/field-value/main.vue';
import InlineHint from '@/components/inline-hint/main.vue';
import QrCode from '@/components/qr-code/main.vue';
import StatusTag from '@/components/status-tag/main.vue';
import PaymentBrandIcon from './payment-brand-icon.vue';
import {
  hasPromoApplied,
  hasPromoBonusPoints,
  hasPromoDiscount,
} from '../promoPresentation';
import { formatRechargeMoney, type RefundProgressStep } from '../rechargePresentation';
import {
  directPurchaseFallbackReasonText,
  formatBalanceMoney,
  formatDateTime,
} from '../selfServicePresentation';

const props = withDefaults(
  defineProps<{
    mode?: 'recharge' | 'direct';
    started?: RechargeCheckout;
    directCheckout?: DirectPurchaseCheckout;
    isCredited?: boolean;
    hasQr: boolean;
    qrValue?: string;
    redirectUrl?: string;
    qrUnavailable: boolean;
    isExpired: boolean;
    pollFailed: boolean;
    pollPaused: boolean;
    autoPolling: boolean;
    expiresAt?: number | string | null;
    formattedCountdown?: string;
    refundProgress?: RefundProgressStep[] | null;
    canCancelRefund?: boolean;
    cancellingRefund?: boolean;
    canCancelOrder?: boolean;
    cancellingOrder?: boolean;
    submitting?: boolean;
    showReceipt?: boolean;
    statusType: TagProps['type'];
    statusLabel: string;
  }>(),
  {
    mode: undefined,
    started: undefined,
    directCheckout: undefined,
    isCredited: false,
    qrValue: '',
    redirectUrl: '',
    expiresAt: '',
    formattedCountdown: '',
    refundProgress: null,
    canCancelRefund: false,
    cancellingRefund: false,
    canCancelOrder: false,
    cancellingOrder: false,
    submitting: false,
    showReceipt: true,
  }
);

const emit = defineEmits<{
  copyOrderId: [id: string];
  reset: [];
  openCashier: [];
  cancelRefund: [order: RechargeOrder];
  cancelDirectRefund: [intent: DirectPurchase];
  cancelDirectPurchase: [intent: DirectPurchase];
  refreshStatus: [];
  viewDirectRecords: [intent: DirectPurchase];
}>();

const { t } = useI18n();

const isDirectMode = computed(
  () => props.mode === 'direct' || (props.mode !== 'recharge' && Boolean(props.directCheckout))
);
const directIntent = computed(() => props.directCheckout?.intent);

const activeMethodLabel = computed(() => {
  const channel = isDirectMode.value
    ? directIntent.value?.cash_method
    : props.started?.order.method;
  return channel ? t(`commerce.payment.channelName.${channel}`) : '';
});

const directPlanSummary = computed(() => {
  const intent = directIntent.value;
  if (!intent) return '';
  const skuPart = intent.sku_name ? ` · ${intent.sku_name}` : '';
  return `${intent.product_name}${skuPart} × ${intent.quantity}`;
});

const hasDirectBalanceDeduction = computed(() => {
  const intent = directIntent.value;
  if (!intent || !intent.use_balance) return false;
  const raw = intent.expected_balance_points?.trim() ?? '';
  if (!/^-?[0-9]+$/.test(raw)) return false;
  try {
    return BigInt(raw) > 0n;
  } catch {
    return false;
  }
});

const userRefundTicket = computed(
  () => directIntent.value?.refund_ticket ?? props.started?.order.user_refund_ticket
);

const handleCancelRefundClick = () => {
  if (isDirectMode.value && directIntent.value) {
    emit('cancelDirectRefund', directIntent.value);
  } else if (props.started?.order) {
    emit('cancelRefund', props.started.order);
  }
};

const hasBonusPoints = computed(() => {
  const raw = props.started?.order.bonus_points;
  if (!raw || !/^-?[0-9]+$/.test(raw.trim())) return false;
  try {
    return BigInt(raw.trim()) > 0n;
  } catch {
    return false;
  }
});
</script>

<style scoped lang="scss">
.receipt-success {
  display: grid;
  gap: var(--saber-space-3);
  padding: var(--saber-space-5);
  border: 1px solid var(--el-color-success);
  border-radius: var(--saber-radius-surface);
  background: var(--saber-status-success-soft);
}

.receipt-success__header {
  display: flex;
  align-items: flex-start;
  gap: var(--saber-space-3);
}

.receipt-success__icon-wrap {
  display: inline-flex;
  flex-shrink: 0;
  align-items: center;
  justify-content: center;
  width: 40px;
  height: 40px;
  border-radius: var(--saber-radius-round);
  background: var(--saber-surface);
  color: var(--saber-status-success-text);
}

.receipt-success__icon {
  font-size: var(--saber-font-size-2xl);
}

.receipt-success__copy {
  display: grid;
  gap: var(--saber-space-1);
  min-width: 0;
}

.receipt-success__title {
  margin: 0;
  color: var(--saber-text-primary);
  font-size: var(--saber-font-size-lg);
  font-weight: 600;
  line-height: var(--saber-line-height-tight);
}

.receipt-success__subtitle {
  margin: 0;
  color: var(--saber-text-secondary);
  font-size: var(--saber-font-size-sm);
}

.receipt-success__badges {
  display: flex;
  flex-wrap: wrap;
  gap: var(--saber-space-2);
}

.receipt-success__bonus {
  display: inline-flex;
  align-items: center;
  gap: var(--saber-space-2);
  width: fit-content;
  padding: var(--saber-space-1) var(--saber-space-3);
  border-radius: var(--saber-radius-round);
  background: var(--saber-surface);
  color: var(--saber-status-success-text);
  font-size: var(--saber-font-size-xs);
  font-weight: 600;
}

.receipt-success__actions {
  display: flex;
  flex-wrap: wrap;
  gap: var(--saber-space-2);
}

.cashier-card {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: var(--saber-space-3);
  padding: var(--saber-space-5);
  border: 1px solid var(--saber-border);
  border-radius: var(--saber-radius-surface);
  background: var(--saber-surface-muted);
  text-align: center;
}

.cashier-card__head {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: var(--saber-space-3);
  width: 100%;
  padding-bottom: var(--saber-space-3);
  border-bottom: 1px solid var(--saber-border);
  text-align: left;
}

.cashier-card__brand {
  display: flex;
  align-items: center;
  gap: var(--saber-space-3);
  min-width: 0;
}

.cashier-card__brand-copy {
  display: grid;
  gap: var(--saber-space-1);
  min-width: 0;
}

.cashier-card__method {
  color: var(--saber-text-primary);
  font-size: var(--saber-font-size-base);
  font-weight: 600;
}

.cashier-card__plan {
  color: var(--saber-text-secondary);
  font-size: var(--saber-font-size-xs);
}

.cashier-card__amount-box {
  display: flex;
  flex-direction: column;
  align-items: flex-end;
  gap: var(--saber-space-1);
}

.cashier-card__price-row {
  display: inline-flex;
  flex-wrap: wrap;
  align-items: baseline;
  gap: var(--saber-space-2);
}

.cashier-card__original {
  color: var(--saber-text-tertiary);
  font-size: var(--saber-font-size-sm);
  text-decoration: line-through;
}

.cashier-card__promo {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: center;
  gap: var(--saber-space-2);
}

.cashier-card__price {
  color: var(--saber-text-primary);
  font-size: var(--saber-font-size-xl);
  font-weight: 700;
}

.cashier-card__points {
  color: var(--saber-accent-text);
  font-size: var(--saber-font-size-sm);
  font-weight: 600;
}

.cashier-card__deduction {
  color: var(--saber-text-secondary);
  font-size: var(--saber-font-size-xs);
}

.cashier-card__actions {
  display: flex;
  flex-wrap: wrap;
  justify-content: center;
  gap: var(--saber-space-2);
}

.direct-fallback-card {
  display: grid;
  gap: var(--saber-space-3);
  padding: var(--saber-space-4);
  border: 1px solid var(--saber-border);
  border-radius: var(--saber-radius-surface);
  background: var(--saber-surface-muted);
}

.direct-fallback-card__head {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--saber-space-2);
}

.direct-fallback-card__title {
  margin: 0;
  color: var(--saber-text-primary);
  font-size: var(--saber-font-size-base);
  font-weight: 600;
}

.direct-fallback-card__desc {
  margin: 0;
  color: var(--saber-text-secondary);
  font-size: var(--saber-font-size-sm);
  line-height: var(--saber-line-height-normal);
}

.direct-fallback-card__actions {
  display: flex;
  flex-wrap: wrap;
  justify-content: flex-end;
  gap: var(--saber-space-2);
}

.cashier-card--result,
.cashier-card--hint {
  padding: var(--saber-space-4);
}

.cashier-polling-notices {
  display: grid;
  justify-items: center;
  gap: var(--saber-space-2);
  padding: var(--saber-space-1) 0;
}

.cashier-card__title {
  margin: 0;
  color: var(--saber-text-primary);
  font-size: var(--saber-font-size-lg);
  font-weight: 600;
}

.cashier-card__desc {
  margin: 0;
  max-width: 440px;
  color: var(--saber-text-secondary);
  font-size: var(--saber-font-size-sm);
}

.cashier-card__summary {
  display: inline-flex;
  flex-wrap: wrap;
  align-items: baseline;
  justify-content: center;
  gap: var(--saber-space-2);
}

.cashier-card__sep {
  color: var(--saber-text-tertiary);
}

.cashier-card__prompt {
  margin: 0;
  color: var(--saber-text-primary);
  font-size: var(--saber-font-size-sm);
  font-weight: 500;
}

.cashier-card__countdown {
  display: inline-flex;
  align-items: center;
  gap: var(--saber-space-1);
  padding: var(--saber-space-1) var(--saber-space-3);
  border: 1px solid var(--saber-border);
  border-radius: var(--saber-radius-round);
  background: var(--saber-surface);
  color: var(--saber-status-warning-text);
  font-size: var(--saber-font-size-xs);
  font-weight: 600;
}

.cashier-card__polling {
  display: inline-flex;
  align-items: center;
  gap: var(--saber-space-2);
  color: var(--saber-text-secondary);
  font-size: var(--saber-font-size-xs);
}

.polling-dot {
  width: var(--saber-space-2);
  height: var(--saber-space-2);
  border-radius: var(--saber-radius-round);
  background: var(--el-color-primary);
  animation: cashier-pulse 1.6s ease-in-out infinite;
}

@keyframes cashier-pulse {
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

.field-inline {
  display: inline-flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--saber-space-2);
}

.promo-strike {
  color: var(--saber-text-tertiary);
  font-size: var(--saber-font-size-xs);
  text-decoration: line-through;
}

.refund-ticket-card {
  display: grid;
  gap: var(--saber-space-4);
  padding: var(--saber-space-4);
  border: 1px solid var(--saber-border);
  border-radius: var(--saber-radius-surface);
  background: var(--saber-surface-muted);
}

.refund-ticket-card__head {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: var(--saber-space-2);
}

.refund-ticket-card__title-group {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--saber-space-2);
}

.refund-ticket-card__title {
  margin: 0;
  color: var(--saber-text-primary);
  font-size: var(--saber-font-size-base);
  font-weight: 600;
}

.refund-steps {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(0, 1fr));
  gap: var(--saber-space-2);
  margin: 0;
  padding: 0;
  list-style: none;
}

.refund-step {
  display: grid;
  gap: var(--saber-space-2);
  min-width: 0;
}

.refund-step__rail {
  display: flex;
  align-items: center;
  gap: var(--saber-space-2);
}

.refund-step__node {
  display: inline-flex;
  flex-shrink: 0;
  align-items: center;
  justify-content: center;
  width: var(--saber-space-6);
  height: var(--saber-space-6);
  border: 1px solid var(--saber-border-strong);
  border-radius: var(--saber-radius-round);
  background: var(--saber-surface);
  color: var(--saber-text-secondary);
  font-size: var(--saber-font-size-xs);
  font-weight: 600;
}

.refund-step__line {
  flex: 1 1 auto;
  height: 2px;
  border-radius: var(--saber-radius-round);
  background: var(--saber-border);
}

.refund-step--finish .refund-step__node {
  border-color: var(--el-color-success);
  background: var(--saber-status-success-soft);
  color: var(--saber-status-success-text);
}

.refund-step--finish .refund-step__line {
  background: var(--el-color-success);
}

.refund-step--process .refund-step__node {
  border-color: var(--el-color-primary);
  background: var(--saber-accent-soft);
  color: var(--saber-accent-text);
}

.refund-step--error .refund-step__node {
  border-color: var(--el-color-danger);
  background: var(--saber-status-danger-soft);
  color: var(--saber-status-danger-text);
}

.refund-step__body {
  display: grid;
  gap: var(--saber-space-1);
  min-width: 0;
}

.refund-step__label {
  color: var(--saber-text-primary);
  font-size: var(--saber-font-size-xs);
  font-weight: 600;
  line-height: var(--saber-line-height-tight);
  overflow-wrap: anywhere;
}

.refund-step--wait .refund-step__label {
  color: var(--saber-text-tertiary);
  font-weight: 400;
}

.refund-step--error .refund-step__label {
  color: var(--saber-status-danger-text);
}

.refund-step__time {
  color: var(--saber-text-tertiary);
  font-size: var(--saber-font-size-xs);
  overflow-wrap: anywhere;
}

@media (max-width: 640px) {
  .cashier-card {
    padding: var(--saber-space-4);
  }

  .cashier-card__amount-box {
    align-items: flex-start;
  }

  .receipt-success {
    padding: var(--saber-space-4);
  }

  .refund-ticket-card {
    padding: var(--saber-space-3);
  }

  .refund-steps {
    grid-template-columns: minmax(0, 1fr);
    gap: var(--saber-space-3);
  }

  .refund-step {
    grid-template-columns: auto minmax(0, 1fr);
    align-items: start;
    gap: var(--saber-space-3);
  }

  .refund-step__rail {
    flex-direction: column;
    height: 100%;
  }

  .refund-step__line {
    width: 2px;
    min-height: var(--saber-space-4);
    height: auto;
  }
}
</style>
