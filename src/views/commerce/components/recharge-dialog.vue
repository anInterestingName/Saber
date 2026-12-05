<template>
  <app-dialog
    v-model="visible"
    :title="t('commerce.recharge.title')"
    size="md"
    :submitting="submitting || cancellingRefund"
  >
    <el-alert v-if="error" :title="error" type="warning" show-icon :closable="false">
      <template v-if="activeReserveConflict && tab !== 'history'" #default>
        <el-button link type="primary" size="small" @click="goToHistory">
          {{ t('commerce.promo.checkout.goToHistoryAction') }}
        </el-button>
      </template>
    </el-alert>

    <div class="recharge-dialog">
      <div
        class="recharge-tabs"
        role="tablist"
        :aria-label="t('commerce.recharge.title')"
      >
        <button
          type="button"
          role="tab"
          class="recharge-tabs__item"
          :class="{ 'recharge-tabs__item--active': tab === 'checkout' }"
          :aria-selected="tab === 'checkout'"
          :tabindex="tab === 'checkout' ? 0 : -1"
          :disabled="submitting"
          @click="switchTab('checkout')"
          @keydown.right.prevent="switchTab('history')"
          @keydown.left.prevent="switchTab('history')"
        >
          <el-icon class="recharge-tabs__icon"><Wallet /></el-icon>
          <span>{{ t('commerce.recharge.title') }}</span>
        </button>
        <button
          type="button"
          role="tab"
          class="recharge-tabs__item"
          :class="{ 'recharge-tabs__item--active': tab === 'history' }"
          :aria-selected="tab === 'history'"
          :tabindex="tab === 'history' ? 0 : -1"
          :disabled="submitting"
          @click="switchTab('history')"
          @keydown.left.prevent="switchTab('checkout')"
          @keydown.right.prevent="switchTab('checkout')"
        >
          <el-icon class="recharge-tabs__icon"><Tickets /></el-icon>
          <span>{{ t('commerce.recharge.history') }}</span>
        </button>
      </div>

      <div
        v-if="tab === 'checkout'"
        v-loading="optionsLoading || (detailLoading && !started)"
        class="recharge-dialog__content"
        role="tabpanel"
      >
        <template v-if="started">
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
                      points: formatPoints(started.order.points),
                    })
                  }}
                </p>
              </div>
            </div>
            <div
              v-if="hasBonusPoints(started.order) || hasPromoApplied(started.order)"
              class="receipt-success__badges"
            >
              <div v-if="hasBonusPoints(started.order)" class="receipt-success__bonus">
                <el-icon><Present /></el-icon>
                <span>
                  {{
                    t('commerce.recharge.bonusIncludedNote', {
                      bonus: formatPoints(started.order.bonus_points),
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
                      points: formatPoints(started.order.promo_bonus_points),
                    })
                  }}
                </span>
              </div>
            </div>
            <div class="receipt-success__actions">
              <el-button size="small" :icon="CopyDocument" @click="copyOrderId(started.order.id)">
                {{ t('commerce.recharge.copyOrderId') }}
              </el-button>
              <el-button type="primary" size="small" :disabled="submitting" @click="reset">
                {{ t('commerce.recharge.rechargeAgain') }}
              </el-button>
            </div>
          </section>

          <section v-else-if="qr" class="cashier-card">
            <div class="cashier-card__head">
              <div class="cashier-card__brand">
                <payment-brand-icon :channel="started.order.method" size="md" />
                <div class="cashier-card__brand-copy">
                  <strong class="cashier-card__method">
                    {{ methodLabel(started.order.method) }}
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
                  +{{ formatPoints(started.order.points) }} {{ t('commerce.common.pointsUnit') }}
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
              <el-tag
                v-if="hasPromoDiscount(started.order)"
                size="small"
                type="success"
                effect="light"
              >
                {{
                  t('commerce.promo.checkout.promoDiscountBadge', {
                    amount: formatRechargeMoney(started.order.discount_amount_fen),
                  })
                }}
              </el-tag>
              <el-tag
                v-if="hasPromoBonusPoints(started.order)"
                size="small"
                type="success"
                effect="light"
              >
                {{
                  t('commerce.promo.checkout.promoBonusBadge', {
                    points: formatPoints(started.order.promo_bonus_points),
                  })
                }}
              </el-tag>
            </div>

            <div class="recharge-qr__frame">
              <svg
                class="recharge-qr__svg"
                :viewBox="`0 0 ${qr.size} ${qr.size}`"
                width="216"
                height="216"
                role="img"
                :aria-label="t('commerce.recharge.scan')"
              >
                <rect class="recharge-qr__bg" width="100%" height="100%" />
                <path class="recharge-qr__fg" :d="qr.path" />
              </svg>
            </div>

            <p class="cashier-card__prompt">{{ t('commerce.recharge.scan') }}</p>

            <div v-if="formattedCountdown" class="cashier-card__countdown saber-mono">
              <el-icon><Clock /></el-icon>
              <span>{{ t('commerce.recharge.remainingTime', { time: formattedCountdown }) }}</span>
            </div>

            <div v-if="shouldAutoPoll(started) && !pollPaused" class="cashier-card__polling">
              <span class="polling-dot" aria-hidden="true" />
              <span>{{ t('commerce.recharge.pollingActive') }}</span>
            </div>
          </section>

          <section v-else-if="redirect" class="cashier-card">
            <payment-brand-icon :channel="started.order.method" size="lg" />
            <h3 class="cashier-card__title">{{ t('commerce.recharge.redirectCardTitle') }}</h3>
            <p class="cashier-card__desc">
              {{
                t('commerce.recharge.redirectCardDesc', {
                  method: methodLabel(started.order.method),
                })
              }}
            </p>
            <div class="cashier-card__summary">
              <span
                v-if="hasPromoDiscount(started.order)"
                class="cashier-card__original saber-mono"
              >
                {{ formatRechargeMoney(started.order.original_amount_fen) }}
              </span>
              <strong class="cashier-card__price saber-mono">
                {{ formatRechargeMoney(started.order.amount_fen) }}
              </strong>
              <span class="cashier-card__sep" aria-hidden="true">·</span>
              <span class="cashier-card__points saber-mono">
                +{{ formatPoints(started.order.points) }} {{ t('commerce.common.pointsUnit') }}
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
              <el-tag
                v-if="hasPromoDiscount(started.order)"
                size="small"
                type="success"
                effect="light"
              >
                {{
                  t('commerce.promo.checkout.promoDiscountBadge', {
                    amount: formatRechargeMoney(started.order.discount_amount_fen),
                  })
                }}
              </el-tag>
              <el-tag
                v-if="hasPromoBonusPoints(started.order)"
                size="small"
                type="success"
                effect="light"
              >
                {{
                  t('commerce.promo.checkout.promoBonusBadge', {
                    points: formatPoints(started.order.promo_bonus_points),
                  })
                }}
              </el-tag>
            </div>
            <div v-if="formattedCountdown" class="cashier-card__countdown saber-mono">
              <el-icon><Clock /></el-icon>
              <span>{{ t('commerce.recharge.remainingTime', { time: formattedCountdown }) }}</span>
            </div>
            <el-button type="primary" size="large" @click="goToPayment">
              {{ t('commerce.recharge.openCashier') }}
            </el-button>
            <div v-if="shouldAutoPoll(started) && !pollPaused" class="cashier-card__polling">
              <span class="polling-dot" aria-hidden="true" />
              <span>{{ t('commerce.recharge.pollingActive') }}</span>
            </div>
          </section>

          <el-alert
            v-else-if="qrUnavailable"
            :title="t('commerce.recharge.qrUnavailable')"
            type="warning"
            show-icon
            :closable="false"
          />
          <el-alert
            v-else-if="isExpired"
            :title="t('commerce.recharge.expired')"
            type="warning"
            show-icon
            :closable="false"
          >
            <template #default>
              <el-button link type="primary" :disabled="submitting" @click="reset">
                {{ t('commerce.recharge.newOrder') }}
              </el-button>
            </template>
          </el-alert>
          <el-alert
            v-else-if="started.order.payment_state === 'PENDING' && !redirect"
            :title="t('commerce.recharge.noInstruction')"
            type="info"
            show-icon
            :closable="false"
          />

          <el-alert
            v-if="pollFailed"
            :title="t('commerce.recharge.pollFailed')"
            type="warning"
            show-icon
            :closable="false"
          />
          <el-alert
            v-if="pollPaused && shouldAutoPoll(started)"
            :title="t('commerce.recharge.pollPaused')"
            type="info"
            show-icon
            :closable="false"
          />

          <section v-if="refundProgress" class="refund-ticket-card">
            <div class="refund-ticket-card__head">
              <div class="refund-ticket-card__title-group">
                <h4 class="refund-ticket-card__title">
                  {{ t('commerce.recharge.userRefund.progressTitle') }}
                </h4>
                <commerce-status-tag
                  :type="statusTagType(started.order)"
                  :label="statusLabel(started.order)"
                />
              </div>
              <el-button
                v-if="canCancelRefund"
                type="warning"
                plain
                size="small"
                :loading="cancellingRefund"
                @click="cancelRefund(started.order)"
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

            <el-alert
              v-if="userRefundTicket?.state === 'REJECTED' && userRefundTicket.review_note"
              type="error"
              show-icon
              :closable="false"
              :title="t('commerce.recharge.userRefund.reviewNoteLabel')"
              :description="userRefundTicket.review_note"
            />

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
                v-if="userRefundTicket.review_note && userRefundTicket.state !== 'REJECTED'"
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

          <el-alert
            v-if="detailDisabledReasonKey"
            :title="t(detailDisabledReasonKey)"
            type="info"
            show-icon
            :closable="false"
          />

          <detail-section
            :title="t('commerce.recharge.receipt')"
            variant="plain"
            :divided="false"
          >
            <field-value
              :label="t('commerce.recharge.orderId')"
              :value="started.order.id"
              mono
              copyable
            />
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
                <span>{{ methodLabel(started.order.method) }}</span>
              </span>
            </field-value>
            <field-value :label="t('commerce.payment.price')" mono>
              <span class="field-inline">
                <span class="saber-mono">{{ formatRechargeMoney(started.order.amount_fen) }}</span>
                <span
                  v-if="hasPromoDiscount(started.order)"
                  class="promo-strike saber-mono"
                >
                  {{
                    t('commerce.promo.checkout.promoOriginalPriceLabel', {
                      amount: formatRechargeMoney(started.order.original_amount_fen),
                    })
                  }}
                </span>
                <el-tag
                  v-if="hasPromoDiscount(started.order)"
                  size="small"
                  type="success"
                  effect="light"
                >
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
                  {{ formatPoints(started.order.points) }} {{ t('commerce.common.pointsUnit') }}
                </span>
                <el-tag
                  v-if="hasBonusPoints(started.order)"
                  size="small"
                  type="success"
                  effect="light"
                >
                  {{
                    t('commerce.recharge.bonusIncludedNote', {
                      bonus: formatPoints(started.order.bonus_points),
                    })
                  }}
                </el-tag>
                <el-tag
                  v-if="hasPromoBonusPoints(started.order)"
                  size="small"
                  type="success"
                  effect="light"
                >
                  {{
                    t('commerce.promo.checkout.promoBonusBadge', {
                      points: formatPoints(started.order.promo_bonus_points),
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
              <commerce-status-tag
                :type="statusTagType(started.order)"
                :label="statusLabel(started.order)"
              />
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

        <template v-else-if="pending && !detailId">
          <el-alert
            :title="t('commerce.recharge.pendingSummary')"
            type="warning"
            show-icon
            :closable="false"
          />
          <detail-section
            :title="t('commerce.recharge.receipt')"
            variant="plain"
            :divided="false"
          >
            <field-value v-if="pendingDisplay.packageName" :label="t('commerce.payment.name')">
              <span class="field-inline">
                <span>{{ pendingDisplay.packageName }}</span>
                <el-tag
                  v-if="pendingDisplay.isCustom"
                  size="small"
                  type="primary"
                  effect="plain"
                >
                  {{ t('commerce.recharge.customBadge') }}
                </el-tag>
              </span>
            </field-value>
            <field-value
              v-else-if="pending.package_id"
              :label="t('commerce.payment.packages')"
              :value="pending.package_id"
              mono
            />
            <field-value v-if="pendingDisplay.amountFen" :label="t('commerce.payment.price')" mono>
              <span class="field-inline">
                <span class="saber-mono">{{ formatRechargeMoney(pendingDisplay.amountFen) }}</span>
                <span
                  v-if="
                    hasBonusText(pendingDisplay.discountAmountFen) &&
                    pendingDisplay.originalAmountFen
                  "
                  class="promo-strike saber-mono"
                >
                  {{
                    t('commerce.promo.checkout.promoOriginalPriceLabel', {
                      amount: formatRechargeMoney(pendingDisplay.originalAmountFen),
                    })
                  }}
                </span>
                <el-tag
                  v-if="hasBonusText(pendingDisplay.discountAmountFen)"
                  size="small"
                  type="success"
                  effect="light"
                >
                  {{
                    t('commerce.promo.checkout.promoDiscountBadge', {
                      amount: formatRechargeMoney(pendingDisplay.discountAmountFen),
                    })
                  }}
                </el-tag>
              </span>
            </field-value>
            <field-value v-if="pendingDisplay.points" :label="t('commerce.payment.points')" mono>
              <span class="field-inline">
                <span class="saber-mono">
                  {{ formatPoints(pendingDisplay.points) }} {{ t('commerce.common.pointsUnit') }}
                </span>
                <el-tag
                  v-if="hasBonusText(pendingDisplay.bonusPoints)"
                  size="small"
                  type="success"
                  effect="light"
                >
                  {{
                    t('commerce.recharge.bonusIncludedNote', {
                      bonus: formatPoints(pendingDisplay.bonusPoints),
                    })
                  }}
                </el-tag>
                <el-tag
                  v-if="hasBonusText(pendingDisplay.promoBonusPoints)"
                  size="small"
                  type="success"
                  effect="light"
                >
                  {{
                    t('commerce.promo.checkout.promoBonusBadge', {
                      points: formatPoints(pendingDisplay.promoBonusPoints),
                    })
                  }}
                </el-tag>
              </span>
            </field-value>
            <field-value
              v-if="pendingDisplay.promoCode"
              :label="t('commerce.promo.checkout.promoCodeSnapshotLabel')"
              :value="pendingDisplay.promoCode"
              mono
              copyable
            />
            <field-value :label="t('commerce.payment.method')">
              <span class="field-inline">
                <payment-brand-icon :channel="pending.method" size="sm" />
                <span>{{ methodLabel(pending.method) }}</span>
              </span>
            </field-value>
          </detail-section>
        </template>

        <template v-else-if="!pending && !detailId">
          <el-alert
            v-if="frozen"
            :title="t('commerce.myAssets.statusFrozen')"
            type="warning"
            show-icon
            :closable="false"
          />

          <section class="balance-hero">
            <div class="balance-hero__top">
              <span class="balance-hero__label">{{ t('commerce.recharge.currentBalance') }}</span>
              <span v-if="basePointsPerYuan" class="balance-hero__rate saber-mono">
                {{
                  t('commerce.recharge.baseRateLabel', {
                    rate: formatPoints(basePointsPerYuan),
                  })
                }}
              </span>
            </div>
            <div class="balance-hero__main">
              <div class="balance-hero__value-group">
                <strong class="balance-hero__balance saber-mono">
                  {{ formatPoints(props.availablePoints) }}
                </strong>
                <span class="balance-hero__unit">{{ t('commerce.common.pointsUnit') }}</span>
              </div>
              <span
                v-if="projectedAfterPoints"
                class="balance-hero__delta saber-mono"
                :title="
                  t('commerce.recharge.afterRechargePreview', {
                    points: formatPoints(projectedAfterPoints),
                  })
                "
              >
                +{{ formatPoints(previewDeltaPoints) }} → {{ formatPoints(projectedAfterPoints) }}
              </span>
            </div>
            <p class="balance-hero__disclaimer">
              {{ t('commerce.recharge.previewDisclaimer') }}
            </p>
          </section>

          <el-empty
            v-if="!optionsLoading && !hasOffers"
            :description="t('commerce.recharge.unavailable')"
          />

          <template v-if="hasOffers && options">
            <section class="checkout-section">
              <h4 class="checkout-section__title">
                {{ t('commerce.recharge.selectAmountTitle') }}
              </h4>

              <div class="offer-grid">
                <button
                  v-for="item in options.packages"
                  :key="item.id"
                  type="button"
                  class="offer-card"
                  :class="{ 'offer-card--selected': selectedKey === item.id }"
                  :aria-pressed="selectedKey === item.id"
                  @click="selectOffer(item.id)"
                >
                  <div class="offer-card__head">
                    <span class="offer-card__name">{{ item.name }}</span>
                    <span v-if="item.badge" class="offer-card__badge">{{ item.badge }}</span>
                  </div>
                  <div class="offer-card__points">
                    <strong class="offer-card__points-num saber-mono">
                      {{ formatPoints(item.points) }}
                    </strong>
                    <span class="offer-card__points-unit">
                      {{ t('commerce.common.pointsUnit') }}
                    </span>
                  </div>
                  <span v-if="packageBonuses[item.id]" class="offer-card__bonus saber-mono">
                    {{
                      t('commerce.recharge.packageBonusTag', {
                        points: formatPoints(packageBonuses[item.id]?.bonusPoints),
                      })
                    }}
                    <template v-if="(packageBonuses[item.id]?.bonusPercent ?? 0) > 0">
                      (+{{ packageBonuses[item.id]?.bonusPercent }}%)
                    </template>
                  </span>
                  <div class="offer-card__footer">
                    <span class="offer-card__price saber-mono">
                      {{ formatRechargeMoney(item.amount_fen) }}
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
                  v-if="customEnabled"
                  type="button"
                  class="offer-card offer-card--custom"
                  :class="{ 'offer-card--selected': isCustomMode }"
                  :aria-pressed="isCustomMode"
                  @click="selectOffer(CUSTOM_SELECTION_ID)"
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
                      :class="{ 'offer-card__check--active': isCustomMode }"
                      aria-hidden="true"
                    >
                      <el-icon v-if="isCustomMode"><Check /></el-icon>
                    </span>
                  </div>
                </button>
              </div>

              <transition name="custom-panel-reveal">
                <div v-if="isCustomMode && options.custom_policy" class="custom-panel">
                  <div class="custom-panel__header">
                    <label class="custom-panel__label" :for="customInputId">
                      {{ t('commerce.recharge.customInputLabel') }}
                    </label>
                    <div class="custom-panel__rules">
                      <span class="custom-panel__rule saber-mono">{{ customRangeLabel }}</span>
                      <el-tag
                        v-if="options.custom_policy.integer_yuan_only"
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
                    v-model="customYuanInput"
                    size="large"
                    clearable
                    :inputmode="options.custom_policy.integer_yuan_only ? 'numeric' : 'decimal'"
                    :placeholder="customInputPlaceholder"
                    class="custom-panel__input saber-mono"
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
                        @click="applyQuickAmount(fen)"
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
                        +{{ formatPoints(customQuote.totalPoints) }}
                        {{ t('commerce.common.pointsUnit') }}
                      </strong>
                    </div>
                    <div v-if="hasBonusText(customQuote.bonusPoints)" class="custom-quote__bonus">
                      <el-icon><Present /></el-icon>
                      <span>{{ customBonusHeadline }}</span>
                    </div>
                    <div
                      v-if="hasBonusText(customQuote.bonusPoints)"
                      class="custom-quote__breakdown saber-mono"
                    >
                      {{
                        t('commerce.recharge.quoteBreakdown', {
                          base: formatPoints(customQuote.basePoints),
                          bonus: formatPoints(customQuote.bonusPoints),
                          total: formatPoints(customQuote.totalPoints),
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
            </section>

            <section class="checkout-section">
              <h4 class="checkout-section__title">
                {{ t('commerce.recharge.selectMethodTitle') }}
              </h4>
              <div class="method-grid">
                <button
                  v-for="item in options.methods"
                  :key="item"
                  type="button"
                  class="method-card"
                  :class="{ 'method-card--selected': method === item }"
                  :aria-pressed="method === item"
                  @click="method = item"
                >
                  <payment-brand-icon :channel="item" size="md" />
                  <div class="method-card__body">
                    <strong class="method-card__name">{{ methodLabel(item) }}</strong>
                    <span class="method-card__delivery">
                      {{ t(getBuyerMethodDeliveryKey(item, optionsTerminal)) }}
                    </span>
                  </div>
                  <span
                    class="method-card__radio"
                    :class="{ 'method-card__radio--active': method === item }"
                    aria-hidden="true"
                  >
                    <el-icon v-if="method === item"><Check /></el-icon>
                  </span>
                </button>
              </div>
            </section>

            <section v-if="promoEnabled" class="checkout-section promo-section">
              <button
                v-if="!promoExpanded && !appliedPromoCode && !promoError"
                type="button"
                class="promo-toggle"
                :disabled="submitting"
                @click="promoExpanded = true"
              >
                <el-icon><Ticket /></el-icon>
                <span>{{ t('commerce.promo.checkout.toggleAdd') }}</span>
              </button>

              <div v-else class="promo-panel">
                <div class="promo-panel__head">
                  <label class="checkout-section__title" :for="promoInputId">
                    {{ t('commerce.promo.checkout.sectionTitle') }}
                  </label>
                  <el-button
                    v-if="appliedPromoCode || activePromoPreview"
                    link
                    type="info"
                    size="small"
                    :icon="Close"
                    :disabled="submitting"
                    @click="clearPromo()"
                  >
                    {{ t('commerce.promo.checkout.clearAction') }}
                  </el-button>
                </div>

                <div v-if="promoLoading || isPromoOutOfSync" class="promo-recalc">
                  <span class="polling-dot" aria-hidden="true" />
                  <span>{{ t('commerce.promo.checkout.recalculating') }}</span>
                </div>

                <div v-else-if="activePromoPreview" class="promo-applied">
                  <div class="promo-applied__head">
                    <span class="promo-applied__pill saber-mono">
                      <el-icon><Ticket /></el-icon>
                      <span>
                        {{
                          t('commerce.promo.checkout.appliedBadge', {
                            code: activePromoPreview.display_code,
                          })
                        }}
                      </span>
                    </span>
                    <span v-if="activePromoPreview.campaign_name" class="promo-applied__campaign">
                      {{ activePromoPreview.campaign_name }}
                    </span>
                  </div>

                  <div class="promo-summary">
                    <div class="promo-summary__row">
                      <span class="promo-summary__label">
                        {{ t('commerce.promo.checkout.originalAmountLabel') }}
                      </span>
                      <span
                        class="promo-summary__value saber-mono"
                        :class="{ 'promo-strike': hasPromoDiscount(activePromoPreview) }"
                      >
                        {{ formatRechargeMoney(activePromoPreview.original_amount_fen) }}
                      </span>
                    </div>

                    <div v-if="hasPromoDiscount(activePromoPreview)" class="promo-summary__row">
                      <span class="promo-summary__label">
                        {{ t('commerce.promo.checkout.discountAmountLabel') }}
                      </span>
                      <span class="promo-summary__discount saber-mono">
                        -{{ formatRechargeMoney(activePromoPreview.discount_amount_fen) }}
                      </span>
                    </div>

                    <div
                      v-if="activePromoPreview.capped_by_min_payable"
                      class="promo-summary__floor-hint"
                    >
                      <el-icon><WarningFilled /></el-icon>
                      <span>
                        {{ formatCappedMinPayableHint(activePromoPreview.min_payable_fen) }}
                      </span>
                    </div>

                    <div v-if="hasPromoBonusPoints(activePromoPreview)" class="promo-summary__row">
                      <span class="promo-summary__label">
                        {{ t('commerce.promo.checkout.promoBonusLabel') }}
                      </span>
                      <span class="promo-summary__discount saber-mono">
                        +{{ formatPoints(activePromoPreview.promo_bonus_points) }}
                        {{ t('commerce.common.pointsUnit') }}
                      </span>
                    </div>

                    <div
                      v-if="promoTierStackNotice"
                      class="promo-summary__note"
                      :class="{
                        'promo-summary__note--warning': !activePromoPreview.tier_bonus_stacked,
                      }"
                    >
                      <el-icon><InfoFilled /></el-icon>
                      <span>{{ promoTierStackNotice }}</span>
                    </div>

                    <div
                      v-if="promoPointsBreakdownText"
                      class="promo-summary__breakdown saber-mono"
                    >
                      {{ promoPointsBreakdownText }}
                    </div>

                    <div class="promo-summary__payable">
                      <span class="promo-summary__payable-label">
                        {{ t('commerce.promo.checkout.payableAmountLabel') }}
                      </span>
                      <div class="promo-summary__payable-values">
                        <strong class="promo-summary__payable-amount saber-mono">
                          {{ formatRechargeMoney(activePromoPreview.payable_amount_fen) }}
                        </strong>
                        <span class="promo-summary__payable-points saber-mono">
                          +{{ formatPoints(activePromoPreview.final_points) }}
                          {{ t('commerce.common.pointsUnit') }}
                        </span>
                      </div>
                    </div>
                  </div>
                </div>

                <div v-else class="promo-input-row">
                  <el-input
                    :id="promoInputId"
                    v-model.trim="promoInput"
                    maxlength="64"
                    clearable
                    :disabled="submitting"
                    :placeholder="t('commerce.promo.checkout.inputPlaceholder')"
                    class="promo-input-row__field saber-mono"
                    @keyup.enter="applyPromoCode"
                  />
                  <el-button
                    type="primary"
                    :loading="promoLoading"
                    :disabled="!promoInput.trim() || !baseSelection || submitting"
                    @click="applyPromoCode"
                  >
                    {{ t('commerce.promo.checkout.applyAction') }}
                  </el-button>
                </div>

                <div v-if="promoError" class="promo-error">
                  <div class="promo-error__copy">
                    <el-icon><WarningFilled /></el-icon>
                    <span>{{ promoError }}</span>
                  </div>
                  <el-button
                    v-if="promoReserveConflict"
                    link
                    type="primary"
                    size="small"
                    @click="goToHistory"
                  >
                    {{ t('commerce.promo.checkout.goToHistoryAction') }}
                  </el-button>
                </div>
              </div>
            </section>
          </template>
        </template>
      </div>

      <div v-else v-loading="historyLoading" class="history-panel" role="tabpanel">
        <div v-if="history.length" class="history-list">
          <article v-for="row in history" :key="row.id" class="history-card">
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
              <commerce-status-tag :type="statusTagType(row)" :label="statusLabel(row)" />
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
              <span v-if="hasBonusPoints(row)" class="history-card__bonus saber-mono">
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
                  @click="openDetail(row.id)"
                >
                  {{ row.id }}
                </el-button>
                <span class="history-card__time saber-mono">
                  {{ formatDateTime(row.created_at) }}
                </span>
              </div>
              <div class="history-card__actions">
                <el-button
                  v-if="canCancelOrder(row)"
                  type="danger"
                  link
                  size="small"
                  :loading="cancellingOrderId === row.id"
                  :disabled="
                    submitting || Boolean(cancellingOrderId && cancellingOrderId !== row.id)
                  "
                  @click="cancelOrder(row)"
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
                  @click="cancelRefund(row)"
                >
                  {{ t('commerce.recharge.userRefund.cancelButton') }}
                </el-button>
                <el-button
                  v-else-if="row.user_refundable"
                  plain
                  size="small"
                  @click="openRefundDialog(row)"
                >
                  {{ t('commerce.recharge.userRefund.applyButton') }}
                </el-button>
                <el-button
                  v-if="canContinuePay(row)"
                  type="primary"
                  size="small"
                  @click="openDetail(row.id)"
                >
                  {{ t('commerce.recharge.continuePay') }}
                </el-button>
                <el-button v-else type="primary" link size="small" @click="openDetail(row.id)">
                  {{ t('commerce.recharge.viewDetail') }}
                </el-button>
              </div>
            </div>
          </article>
        </div>

        <el-empty v-else-if="!historyLoading" :description="t('commerce.recharge.emptyHistory')" />

        <div v-if="page.total > page.pageSize || page.currentPage > 1" class="history-panel__pager">
          <list-pagination
            :current-page="page.currentPage"
            :page-size="page.pageSize"
            :total="page.total"
            @change="paginate"
          />
        </div>
      </div>
    </div>

    <template #footer>
      <div class="recharge-dialog__footer-actions">
        <el-button v-if="tab === 'history'" :loading="historyLoading" @click="loadHistory">
          {{ t('common.refresh') }}
        </el-button>
        <template v-else-if="detailId">
          <template v-if="isCredited">
            <el-button :loading="detailLoading" @click="refreshDetail()">
              {{ t('common.refresh') }}
            </el-button>
            <el-button
              v-if="started?.order.user_refundable"
              plain
              @click="openRefundDialog(started.order)"
            >
              {{ t('commerce.recharge.userRefund.applyButton') }}
            </el-button>
            <el-button type="primary" :disabled="submitting" @click="reset">
              {{ t('commerce.recharge.rechargeAgain') }}
            </el-button>
          </template>
          <template v-else>
            <el-button :disabled="submitting || cancellingRefund" @click="reset">
              {{ t('commerce.recharge.newOrder') }}
            </el-button>
            <el-button
              v-if="started && canCancelOrder(started.order)"
              type="danger"
              plain
              :loading="cancellingOrderId === started.order.id"
              :disabled="
                submitting || Boolean(cancellingOrderId && cancellingOrderId !== started.order.id)
              "
              @click="cancelOrder(started.order)"
            >
              {{
                t(
                  hasPromoApplied(started.order)
                    ? 'commerce.promo.checkout.cancelOrderWithPromoAction'
                    : 'commerce.promo.checkout.cancelOrderAction'
                )
              }}
            </el-button>
            <el-button :loading="detailLoading" @click="refreshDetail()">
              {{ t('commerce.recharge.refreshStatus') }}
            </el-button>
            <el-button
              v-if="canCancelRefund && started"
              type="warning"
              plain
              :loading="cancellingRefund"
              @click="cancelRefund(started.order)"
            >
              {{ t('commerce.recharge.userRefund.cancelButton') }}
            </el-button>
            <el-button
              v-else-if="started?.order.user_refundable"
              plain
              @click="openRefundDialog(started.order)"
            >
              {{ t('commerce.recharge.userRefund.applyButton') }}
            </el-button>
            <el-button v-if="redirect" type="primary" @click="goToPayment">
              {{ t('commerce.recharge.openCashier') }}
            </el-button>
          </template>
        </template>
        <template v-else-if="pending">
          <el-button :disabled="submitting" @click="discardPending">
            {{ t('commerce.recharge.discardPending') }}
          </el-button>
          <el-button type="primary" :loading="submitting" @click="submit(pending)">
            {{ t('commerce.common.retryOriginalRequest') }}
          </el-button>
        </template>
        <template v-else>
          <el-button :loading="optionsLoading" @click="refreshOptions()">
            {{ t('common.refresh') }}
          </el-button>
          <el-button type="primary" :disabled="!canSubmit" :loading="submitting" @click="confirm">
            {{ submitButtonLabel }}
          </el-button>
        </template>
      </div>
    </template>
  </app-dialog>

  <app-dialog
    v-model="refundDialogOpen"
    :title="t('commerce.recharge.userRefund.dialogTitle')"
    size="sm"
    :submitting="refundSubmitting"
    :dirty="Boolean(refundDraft.reason.trim()) && !refundDraft.request_id"
    destroy-on-close
  >
    <el-alert
      :title="t('commerce.recharge.userRefund.neutralNotice')"
      type="info"
      show-icon
      :closable="false"
    />
    <el-alert
      v-if="refundError"
      :title="refundError"
      type="warning"
      show-icon
      :closable="false"
    />

    <detail-section
      v-if="refundTargetOrder"
      :title="t('commerce.recharge.receipt')"
      variant="plain"
      :divided="false"
    >
      <field-value :label="t('commerce.recharge.orderId')" :value="refundTargetOrder.id" mono />
      <field-value
        :label="t('commerce.payment.price')"
        :value="formatRechargeMoney(refundTargetOrder.amount_fen)"
        mono
      />
      <field-value
        :label="t('commerce.payment.points')"
        :value="`${formatPoints(refundTargetOrder.points)} ${t('commerce.common.pointsUnit')}`"
        mono
      />
    </detail-section>

    <el-form
      ref="refundFormRef"
      :model="refundDraft"
      :rules="refundRules"
      label-position="top"
      class="refund-apply-form"
    >
      <el-form-item :label="t('commerce.recharge.userRefund.reasonLabel')" prop="reason">
        <el-input
          v-model="refundDraft.reason"
          type="textarea"
          :rows="4"
          maxlength="500"
          show-word-limit
          :disabled="Boolean(refundDraft.request_id) || refundSubmitting"
          :placeholder="t('commerce.recharge.userRefund.reasonPlaceholder')"
        />
      </el-form-item>
    </el-form>

    <template #footer="{ cancel }">
      <el-button :disabled="refundSubmitting" @click="cancel">
        {{ t('common.cancel') }}
      </el-button>
      <el-button
        v-if="refundDraft.request_id"
        :disabled="refundSubmitting"
        @click="discardPendingRefund"
      >
        {{ t('common.reset') }}
      </el-button>
      <el-button
        type="primary"
        :loading="refundSubmitting"
        :disabled="refundSubmitting"
        @click="submitUserRefund"
      >
        {{
          refundDraft.request_id
            ? t('commerce.common.retryOriginalRequest')
            : t('commerce.recharge.userRefund.submitButton')
        }}
      </el-button>
    </template>
  </app-dialog>
</template>

<script setup lang="ts">
import { computed, nextTick, onUnmounted, ref, watch } from 'vue';
import { useI18n } from 'vue-i18n';
import {
  Check,
  CircleCheckFilled,
  Clock,
  Close,
  CopyDocument,
  EditPen,
  InfoFilled,
  Present,
  Ticket,
  Tickets,
  Wallet,
  WarningFilled,
} from '@element-plus/icons-vue';
import { ElMessage, ElMessageBox, type FormInstance, type TagProps } from 'element-plus';
import {
  applyMyRefund,
  cancelMyRecharge,
  cancelMyRefund,
  checkoutRecharge,
  getMyRecharge,
  getMyRecharges,
  getRechargeOptions,
  type ApplyMyRefundInput,
  type CheckoutRechargeInput,
  type PaymentMethod,
  type PaymentPricingMode,
  type RechargeCheckout,
  type RechargeOptions,
  type RechargeOrder,
  type RechargeTerminal,
} from '@/api/commerce/payment';
import { previewRechargePromo, type RechargePromoPreview } from '@/api/commerce/promo';
import { BladeBusinessError } from '@/axios';
import AppDialog from '@/components/app-dialog/main.vue';
import DetailSection from '@/components/detail-section/main.vue';
import FieldValue from '@/components/field-value/main.vue';
import ListPagination from '@/components/list-pagination/main.vue';
import { usePagedList } from '@/composables/usePagedList';
import type { PaginationChange } from '@/types/list';
import { generateQrMatrix } from '@/utils/qrCode';
import { getAuthSession, isSessionCurrent } from '@/utils/session';
import CommerceStatusTag from './commerce-status-tag.vue';
import PaymentBrandIcon from './payment-brand-icon.vue';
import {
  formatCappedMinPayableHint,
  hasPromoApplied,
  hasPromoBonusPoints,
  hasPromoDiscount,
  normalizePromoCodeInput,
} from '../promoPresentation';
import {
  buildUserRefundProgress,
  calculateCustomRechargeQuote,
  calculatePackageBonus,
  canCancelUserRefundTicket,
  fenToYuanInput,
  formatRechargeMoney,
  getBuyerMethodDeliveryKey,
  getUserRefundDisabledReasonKey,
  isUserRechargeCreditedView,
  rechargeRedirect,
  rechargeStatus,
  yuanTextToFen,
  type PackageBonusSummary,
} from '../rechargePresentation';
import { copyText, formatDateTime, formatPoints } from '../selfServicePresentation';

interface PendingRechargeMeta {
  pricing_mode?: PaymentPricingMode;
  package_name?: string;
  amount_fen?: string;
  original_amount_fen?: string;
  discount_amount_fen?: string;
  points?: string;
  bonus_points?: string;
  promo_bonus_points?: string;
  promo_code?: string;
}

interface StoredPendingRecharge extends CheckoutRechargeInput {
  meta?: PendingRechargeMeta;
}

interface LoadOptionsConfig {
  autoSelectOffer?: boolean;
  preserveCustom?: boolean;
}

const CUSTOM_SELECTION_ID = 'CUSTOM';
const POLL_INTERVAL_MS = 5000;
const COUNTDOWN_TICK_MS = 1000;
const PROMO_DEBOUNCE_MS = 250;
const MAX_AUTO_POLLS = 180;
const POLL_FAILURE_THRESHOLD = 3;
const PROMO_BUSINESS_CODES = new Set([48222, 48223, 48224, 48225, 48226, 48227]);
const TERMINAL_BUSINESS_CODES = new Set([
  48201, 48205, 48206, 48209, 48211, 48214, 48221, 48222, 48223, 48224, 48225, 48226, 48227,
]);
const POSITIVE_INT_PATTERN = /^[1-9][0-9]{0,18}$/;
const SIGNED_INT_PATTERN = /^-?[0-9]+$/;
const REQUEST_ID_PATTERN = /^[A-Za-z0-9_-]{16,128}$/;

const props = withDefaults(
  defineProps<{
    initialId?: string;
    frozen: boolean;
    availablePoints?: string;
  }>(),
  {
    initialId: undefined,
    availablePoints: '0',
  }
);
const visible = defineModel<boolean>({ required: true });
const emit = defineEmits<{ credited: []; refundUpdated: []; selectOrder: [id: string] }>();
const { t } = useI18n();

const customInputId = `recharge-custom-amount-${Math.random().toString(36).slice(2, 8)}`;
const promoInputId = `recharge-promo-code-${Math.random().toString(36).slice(2, 8)}`;
const tab = ref<'checkout' | 'history'>('checkout');
const options = ref<RechargeOptions>();
const optionsLoading = ref(false);
const optionsTerminal = ref<RechargeTerminal>('DESKTOP');
const selectedKey = ref('');
const customYuanInput = ref('');
const method = ref<PaymentMethod>();
const detailId = ref('');
const detailLoading = ref(false);
const started = ref<RechargeCheckout>();
const submitting = ref(false);
const cancellingOrderId = ref('');
const error = ref('');
const activeReserveConflict = ref(false);
const pending = ref<CheckoutRechargeInput>();
const pendingMeta = ref<PendingRechargeMeta>();
const promoExpanded = ref(false);
const promoInput = ref('');
const appliedPromoCode = ref('');
const promoPreview = ref<RechargePromoPreview>();
const promoPreviewKey = ref('');
const promoLoading = ref(false);
const promoError = ref('');
const promoReserveConflict = ref(false);
const now = ref(Date.now());
const autoPollCount = ref(0);
const pollPaused = ref(false);
const pollFailureCount = ref(0);
const pollFailed = ref(false);
const creditedOrders = new Set<string>();
let requestSequence = 0;
let promoPreviewSeq = 0;
let promoAbortController: AbortController | undefined;
let promoDebounceTimer: ReturnType<typeof setTimeout> | number | undefined;
let suppressPromoWatch = false;
let timer: number | undefined;
let countdownTimer: number | undefined;

const scheduleTimeout = (fn: () => void, ms: number) =>
  typeof window !== 'undefined' && typeof window.setTimeout === 'function'
    ? window.setTimeout(fn, ms)
    : setTimeout(fn, ms);

const cancelTimeout = (id: ReturnType<typeof setTimeout> | number | undefined) => {
  if (id === undefined) return;
  if (typeof window !== 'undefined' && typeof window.clearTimeout === 'function') {
    window.clearTimeout(id as number);
  } else {
    clearTimeout(id as ReturnType<typeof setTimeout>);
  }
};

const parseSignedBigInt = (raw?: string | null): bigint | null => {
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  if (!SIGNED_INT_PATTERN.test(trimmed)) return null;
  try {
    return BigInt(trimmed);
  } catch {
    return null;
  }
};

const isValidMethod = (value?: string): value is PaymentMethod =>
  value === 'ALIPAY' || value === 'WECHAT';

const isValidTerminal = (value?: string): value is RechargeTerminal =>
  value === 'DESKTOP' || value === 'MOBILE';

const hasBonusText = (raw?: string | null): boolean => {
  const val = parseSignedBigInt(raw);
  return val !== null && val > 0n;
};

const hasBonusPoints = (order?: Pick<RechargeOrder, 'bonus_points'> | null): boolean =>
  hasBonusText(order?.bonus_points);

const statusLabel = (order: RechargeOrder) =>
  t(`commerce.recharge.status.${rechargeStatus(order)}`);

const statusTagType = (order: RechargeOrder): TagProps['type'] => {
  const state = rechargeStatus(order);
  if (state === 'credited') return 'success';
  if (state === 'creditPending') return 'primary';
  if (state === 'paymentPending') return 'warning';
  if (
    state === 'checking' ||
    state === 'closed' ||
    state === 'refund-SUCCEEDED' ||
    state === 'refund-CANCELLED'
  ) {
    return 'info';
  }
  if (state === 'refund-FAILED' || state === 'refund-REJECTED') return 'danger';
  return 'warning';
};

const methodLabel = (value: PaymentMethod) => t(`commerce.payment.channelName.${value}`);

const isUnpaidOrder = (order: RechargeOrder) =>
  order.credit_state !== 'CREDITED' &&
  order.credit_state !== 'REFUND_HELD' &&
  order.credit_state !== 'CANCELLED' &&
  ['CREATED', 'UNKNOWN', 'PENDING'].includes(order.payment_state);

const isOrderExpired = (order: RechargeOrder) => {
  if (!isUnpaidOrder(order)) return false;
  const expiresAt = Date.parse(order.expires_at);
  return Number.isFinite(expiresAt) && expiresAt <= now.value;
};

const canContinuePay = (order: RechargeOrder) =>
  order.payment_state === 'PENDING' && !isOrderExpired(order);

const canCancelOrder = (order: RechargeOrder) => isUnpaidOrder(order);

const customEnabled = computed(() => Boolean(options.value?.custom_policy?.enabled));
const promoEnabled = computed(() => Boolean(options.value?.promo_enabled));

const basePointsPerYuan = computed(() => {
  const val = parseSignedBigInt(options.value?.custom_policy?.points_per_yuan);
  return val !== null && val > 0n ? val.toString() : '';
});

const hasOffers = computed(() =>
  Boolean(
    options.value?.enabled &&
      options.value.methods.length &&
      (options.value.packages.length || customEnabled.value)
  )
);

const isCustomMode = computed(
  () => selectedKey.value === CUSTOM_SELECTION_ID && customEnabled.value
);

const selectedPackage = computed(() =>
  isCustomMode.value
    ? undefined
    : options.value?.packages.find(item => item.id === selectedKey.value)
);

const customAmountFenInput = computed(() => {
  const raw = customYuanInput.value.trim();
  if (!raw) return '';
  return yuanTextToFen(raw) ?? 'INVALID';
});

const customQuote = computed(() =>
  calculateCustomRechargeQuote(
    customAmountFenInput.value,
    options.value?.custom_policy,
    options.value?.packages ?? []
  )
);

const quickAmounts = computed(() =>
  (options.value?.custom_policy?.quick_amounts_fen ?? []).filter(fen =>
    POSITIVE_INT_PATTERN.test(fen)
  )
);

const customRangeLabel = computed(() => {
  const policy = options.value?.custom_policy;
  if (!policy) return '';
  return t('commerce.recharge.customLimitHint', {
    min: formatRechargeMoney(policy.min_amount_fen),
    max: formatRechargeMoney(policy.max_amount_fen),
  });
});

const customInputPlaceholder = computed(() => {
  const policy = options.value?.custom_policy;
  if (!policy) return '';
  return t('commerce.recharge.customInputPlaceholder', {
    min: formatRechargeMoney(policy.min_amount_fen),
    max: formatRechargeMoney(policy.max_amount_fen),
  });
});

const customBonusHeadline = computed(() => {
  const quote = customQuote.value;
  if (!quote.valid || !hasBonusText(quote.bonusPoints)) return '';
  if (quote.matchedPackageName) {
    return t('commerce.recharge.tierBonusMatched', {
      name: quote.matchedPackageName,
      percent: quote.bonusPercent,
      bonus: formatPoints(quote.bonusPoints),
    });
  }
  return t('commerce.recharge.tierBonusMatchedGeneric', {
    percent: quote.bonusPercent,
    bonus: formatPoints(quote.bonusPoints),
  });
});

const packageBonuses = computed<Record<string, PackageBonusSummary>>(() => {
  const result: Record<string, PackageBonusSummary> = {};
  const rate = basePointsPerYuan.value;
  if (!rate || !options.value?.packages.length) return result;
  for (const pkg of options.value.packages) {
    const summary = calculatePackageBonus(pkg, rate);
    if (hasBonusText(summary.bonusPoints)) {
      result[pkg.id] = summary;
    }
  }
  return result;
});

const baseSelection = computed(() => {
  if (isCustomMode.value) {
    return customQuote.value.valid
      ? {
          pricingMode: 'CUSTOM' as const,
          amountFen: customQuote.value.amountFen,
          basePoints: customQuote.value.basePoints,
          tierBonusPoints: customQuote.value.bonusPoints,
          totalPoints: customQuote.value.totalPoints,
        }
      : null;
  }
  const pkg = selectedPackage.value;
  return pkg
    ? {
        pricingMode: 'PACKAGE' as const,
        packageId: pkg.id,
        amountFen: pkg.amount_fen,
        basePoints: pkg.points,
        tierBonusPoints: '0',
        totalPoints: pkg.points,
      }
    : null;
});

const promoSelectionKey = computed(() => {
  if (!promoEnabled.value) return 'DISABLED';
  const base = baseSelection.value;
  if (!base) {
    return `INVALID:${selectedKey.value}:${customAmountFenInput.value}:${method.value ?? ''}`;
  }
  if (base.pricingMode === 'PACKAGE') {
    const rev = selectedPackage.value?.revision ?? '';
    return `PACKAGE:${base.packageId}:${method.value ?? ''}:${rev}`;
  }
  const rev = options.value?.custom_policy?.revision ?? '';
  return `CUSTOM:${base.amountFen}:${method.value ?? ''}:${rev}`;
});

const isPromoOutOfSync = computed(
  () =>
    Boolean(appliedPromoCode.value) &&
    (!promoPreview.value || promoPreviewKey.value !== promoSelectionKey.value)
);

const activePromoPreview = computed(() =>
  promoEnabled.value && !isPromoOutOfSync.value ? promoPreview.value : undefined
);

const promoTierStackNotice = computed(() => {
  const preview = activePromoPreview.value;
  if (!preview || !isCustomMode.value || !hasBonusText(customQuote.value.bonusPoints)) return '';
  if (preview.tier_bonus_stacked && hasBonusText(preview.tier_bonus_points)) {
    return t('commerce.promo.checkout.tierBonusStackedNote', {
      points: formatPoints(preview.tier_bonus_points),
    });
  }
  if (!preview.tier_bonus_stacked) {
    return t('commerce.promo.checkout.tierBonusNotStackedNote');
  }
  return '';
});

const promoPointsBreakdownText = computed(() => {
  const preview = activePromoPreview.value;
  if (!preview) return '';
  const hasTier = hasBonusText(preview.tier_bonus_points);
  const hasPromoBonus = hasPromoBonusPoints(preview);
  if (hasTier && hasPromoBonus) {
    return t('commerce.promo.checkout.pointsBreakdownWithPromo', {
      base: formatPoints(preview.base_points),
      tier: formatPoints(preview.tier_bonus_points),
      promo: formatPoints(preview.promo_bonus_points),
      total: formatPoints(preview.final_points),
    });
  }
  if (hasPromoBonus) {
    return t('commerce.promo.checkout.pointsBreakdownSimple', {
      base: formatPoints(preview.base_points),
      promo: formatPoints(preview.promo_bonus_points),
      total: formatPoints(preview.final_points),
    });
  }
  return '';
});

const activeSelection = computed(() => {
  const base = baseSelection.value;
  if (!base) return null;
  const preview = activePromoPreview.value;
  if (preview) {
    return {
      amountFen: preview.payable_amount_fen,
      totalPoints: preview.final_points,
    };
  }
  return {
    amountFen: base.amountFen,
    totalPoints: base.totalPoints,
  };
});

const currentAvailableBigInt = computed(() => parseSignedBigInt(props.availablePoints) ?? 0n);

const previewDeltaPoints = computed(() => activeSelection.value?.totalPoints ?? '');

const projectedAfterPoints = computed(() => {
  const delta = parseSignedBigInt(previewDeltaPoints.value);
  if (delta === null || delta <= 0n) return '';
  return (currentAvailableBigInt.value + delta).toString();
});

const submitButtonLabel = computed(() =>
  activeSelection.value
    ? t('commerce.recharge.payNowButton', {
        amount: formatRechargeMoney(activeSelection.value.amountFen),
      })
    : t('commerce.recharge.confirm')
);

const canSubmit = computed(() => {
  if (
    !hasOffers.value ||
    !options.value ||
    !method.value ||
    !options.value.methods.includes(method.value) ||
    props.frozen ||
    optionsLoading.value ||
    submitting.value ||
    pending.value ||
    promoLoading.value ||
    isPromoOutOfSync.value
  ) {
    return false;
  }
  if (appliedPromoCode.value && !activePromoPreview.value) {
    return false;
  }
  if (isCustomMode.value) {
    return Boolean(
      customQuote.value.valid &&
        POSITIVE_INT_PATTERN.test(options.value.custom_policy?.revision ?? '')
    );
  }
  return Boolean(selectedPackage.value);
});

const pendingDisplay = computed(() => {
  const req = pending.value;
  if (!req) {
    return {
      isCustom: false,
      packageName: '',
      amountFen: '',
      originalAmountFen: '',
      discountAmountFen: '',
      points: '',
      bonusPoints: '',
      promoBonusPoints: '',
      promoCode: '',
    };
  }
  if (req.pricing_mode === 'CUSTOM') {
    return {
      isCustom: true,
      packageName: pendingMeta.value?.package_name || t('commerce.recharge.customOrderLabel'),
      amountFen: req.expected_amount_fen || pendingMeta.value?.amount_fen || req.amount_fen || '',
      originalAmountFen: pendingMeta.value?.original_amount_fen || req.amount_fen || '',
      discountAmountFen: pendingMeta.value?.discount_amount_fen || '',
      points: req.expected_points || pendingMeta.value?.points || '',
      bonusPoints: pendingMeta.value?.bonus_points || '',
      promoBonusPoints: pendingMeta.value?.promo_bonus_points || '',
      promoCode: req.promo_code || pendingMeta.value?.promo_code || '',
    };
  }
  const pkg = options.value?.packages.find(item => item.id === req.package_id);
  return {
    isCustom: false,
    packageName: pendingMeta.value?.package_name || pkg?.name || '',
    amountFen: req.expected_amount_fen || pendingMeta.value?.amount_fen || pkg?.amount_fen || '',
    originalAmountFen: pendingMeta.value?.original_amount_fen || pkg?.amount_fen || '',
    discountAmountFen: pendingMeta.value?.discount_amount_fen || '',
    points: req.expected_points || pendingMeta.value?.points || pkg?.points || '',
    bonusPoints: '',
    promoBonusPoints: pendingMeta.value?.promo_bonus_points || '',
    promoCode: req.promo_code || pendingMeta.value?.promo_code || '',
  };
});

const isCredited = computed(() => isUserRechargeCreditedView(started.value?.order));
const userRefundTicket = computed(() => started.value?.order.user_refund_ticket);
const refundProgress = computed(() => buildUserRefundProgress(started.value?.order));
const canCancelRefund = computed(() => canCancelUserRefundTicket(started.value?.order));
const detailDisabledReasonKey = computed(() => {
  const order = started.value?.order;
  if (!order || order.payment_state !== 'PAID' || order.user_refundable) return '';
  if (!order.user_refund_disabled_reason) return '';
  if (order.user_refund_disabled_reason === 'ACTIVE_REFUND_EXISTS' && refundProgress.value) {
    return '';
  }
  return getUserRefundDisabledReasonKey(order.user_refund_disabled_reason);
});
const isExpired = computed(() => Boolean(started.value && isOrderExpired(started.value.order)));

const remainingSeconds = computed(() => {
  const order = started.value?.order;
  if (!order || !isUnpaidOrder(order)) return 0;
  const expiresAt = Date.parse(order.expires_at);
  if (!Number.isFinite(expiresAt)) return 0;
  return Math.max(0, Math.ceil((expiresAt - now.value) / 1000));
});

const formattedCountdown = computed(() => {
  const total = remainingSeconds.value;
  if (total <= 0) return '';
  const hours = Math.floor(total / 3600);
  const minutes = Math.floor((total % 3600) / 60);
  const seconds = total % 60;
  const mm = String(minutes).padStart(2, '0');
  const ss = String(seconds).padStart(2, '0');
  return hours > 0 ? `${String(hours).padStart(2, '0')}:${mm}:${ss}` : `${mm}:${ss}`;
});

const needsCountdown = computed(() =>
  Boolean(
    visible.value &&
      tab.value === 'checkout' &&
      started.value &&
      isUnpaidOrder(started.value.order) &&
      remainingSeconds.value > 0
  )
);

const usableInstruction = computed(() => {
  const result = started.value;
  if (!result || result.order.payment_state !== 'PENDING') return undefined;
  const expiresAt = Date.parse(result.order.expires_at);
  return Number.isFinite(expiresAt) && expiresAt > now.value ? result.instruction : undefined;
});

const redirect = computed(() => (usableInstruction.value ? rechargeRedirect(started.value) : ''));

const qr = computed(() => {
  if (usableInstruction.value?.kind !== 'QR') return;
  const matrix = generateQrMatrix(usableInstruction.value.value);
  if (!matrix) return;
  const quietZone = 4;
  const segments: string[] = [];
  matrix.forEach((row, y) =>
    row.forEach((cell, x) => {
      if (cell) segments.push(`M${x + quietZone},${y + quietZone}h1v1h-1z`);
    })
  );
  return { size: matrix.length + quietZone * 2, path: segments.join('') };
});

const qrUnavailable = computed(() => usableInstruction.value?.kind === 'QR' && !qr.value);

const shouldAutoPoll = (checkout?: RechargeCheckout) => {
  if (!checkout || isOrderExpired(checkout.order)) return false;
  const state = rechargeStatus(checkout.order);
  return ['checking', 'paymentPending', 'creditPending'].includes(state);
};

const resetPollingState = () => {
  autoPollCount.value = 0;
  pollPaused.value = false;
  pollFailureCount.value = 0;
  pollFailed.value = false;
};

const stopPollingTimer = () => {
  if (timer !== undefined && typeof window !== 'undefined') {
    window.clearInterval(timer);
  }
  timer = undefined;
};

const stopCountdownTimer = () => {
  if (countdownTimer !== undefined && typeof window !== 'undefined') {
    window.clearInterval(countdownTimer);
  }
  countdownTimer = undefined;
};

const startCountdownTimer = () => {
  stopCountdownTimer();
  now.value = Date.now();
  if (typeof window !== 'undefined') {
    countdownTimer = window.setInterval(() => {
      now.value = Date.now();
    }, COUNTDOWN_TICK_MS);
  }
};

const {
  data: history,
  loading: historyLoading,
  page,
  load: loadHistory,
  changePage,
  changeSize,
} = usePagedList({
  fetcher: getMyRecharges,
  createInitialQuery: () => ({}),
  resolveResponse: response => ({ records: response.records, total: Number(response.total) }),
});

const paginate = ({ currentPage, pageSize }: PaginationChange) =>
  pageSize === page.value.pageSize ? changePage(currentPage) : changeSize(pageSize);

const storageKey = (generation: string) => `commerce:recharge:${generation}`;

const terminal = (): RechargeTerminal =>
  (typeof navigator !== 'undefined' && /Android|iPhone|iPad|Mobile/i.test(navigator.userAgent)) ||
  (typeof matchMedia === 'function' && matchMedia('(max-width: 640px)').matches)
    ? 'MOBILE'
    : 'DESKTOP';

const switchTab = (next: 'checkout' | 'history') => {
  if (submitting.value || tab.value === next) return;
  tab.value = next;
};

const goToHistory = () => {
  if (submitting.value) return;
  error.value = '';
  activeReserveConflict.value = false;
  if (tab.value === 'history') {
    void loadHistory();
  } else {
    tab.value = 'history';
  }
};

const cancelPendingPromoRequest = () => {
  cancelTimeout(promoDebounceTimer);
  promoDebounceTimer = undefined;
  if (promoAbortController) {
    promoAbortController.abort();
    promoAbortController = undefined;
  }
};

const clearPromo = (cfg?: {
  keepInput?: boolean;
  keepExpanded?: boolean;
  errorText?: string;
  reserveConflict?: boolean;
}) => {
  cancelPendingPromoRequest();
  promoPreviewSeq += 1;
  appliedPromoCode.value = '';
  promoPreview.value = undefined;
  promoPreviewKey.value = '';
  promoLoading.value = false;
  promoError.value = cfg?.errorText ?? '';
  promoReserveConflict.value = Boolean(cfg?.reserveConflict);
  if (!cfg?.keepInput) {
    promoInput.value = '';
  }
  if (!cfg?.keepExpanded && !cfg?.errorText && !cfg?.keepInput) {
    promoExpanded.value = false;
  }
};

const runPromoPreview = async (
  rawCode: string,
  mode: 'manual' | 'recalc' = 'manual'
): Promise<boolean> => {
  const generation = getAuthSession()?.generation;
  if (!generation || !promoEnabled.value) return false;
  const normalized = normalizePromoCodeInput(rawCode);
  if (!normalized) {
    promoError.value = t('commerce.promo.checkout.enterCodeRequired');
    promoReserveConflict.value = false;
    return false;
  }
  const base = baseSelection.value;
  if (!base) {
    if (mode === 'manual') {
      promoError.value = t('commerce.promo.checkout.selectOfferFirst');
      promoReserveConflict.value = false;
    } else {
      promoPreview.value = undefined;
      promoPreviewKey.value = '';
      promoLoading.value = false;
    }
    return false;
  }

  cancelPendingPromoRequest();
  const seq = ++promoPreviewSeq;
  const targetKey = promoSelectionKey.value;
  const controller = new AbortController();
  promoAbortController = controller;
  promoLoading.value = true;
  promoError.value = '';
  promoReserveConflict.value = false;
  promoExpanded.value = true;

  try {
    const result = await previewRechargePromo(
      {
        pricing_mode: base.pricingMode,
        package_id: base.pricingMode === 'PACKAGE' ? base.packageId : undefined,
        amount_fen: base.pricingMode === 'CUSTOM' ? base.amountFen : undefined,
        promo_code: normalized,
        method: method.value,
      },
      controller.signal
    );
    if (
      controller.signal.aborted ||
      seq !== promoPreviewSeq ||
      !isSessionCurrent(generation) ||
      targetKey !== promoSelectionKey.value
    ) {
      return false;
    }
    promoPreview.value = result;
    promoPreviewKey.value = targetKey;
    appliedPromoCode.value = result.display_code || normalized;
    promoInput.value = result.display_code || normalized;
    promoError.value = '';
    promoReserveConflict.value = false;
    activeReserveConflict.value = false;
    return true;
  } catch (cause) {
    if (controller.signal.aborted || seq !== promoPreviewSeq || !isSessionCurrent(generation)) {
      return false;
    }
    appliedPromoCode.value = '';
    promoPreview.value = undefined;
    promoPreviewKey.value = '';
    if (cause instanceof BladeBusinessError) {
      if (cause.code === 48226) {
        promoReserveConflict.value = true;
        promoError.value = t('commerce.promo.checkout.activeReserveConflict');
      } else if (cause.code === 48224 && mode === 'recalc') {
        promoError.value = t('commerce.promo.checkout.codeClearedOnAmountChange');
      } else {
        promoError.value = cause.message;
      }
    } else {
      promoError.value = t('commerce.promo.checkout.previewFailed');
    }
    return false;
  } finally {
    if (seq === promoPreviewSeq) {
      promoLoading.value = false;
      if (promoAbortController === controller) {
        promoAbortController = undefined;
      }
    }
  }
};

const applyPromoCode = () => {
  if (submitting.value || promoLoading.value) return;
  void runPromoPreview(promoInput.value, 'manual');
};

const schedulePromoRecalc = (delayMs: number) => {
  cancelPendingPromoRequest();
  if (!appliedPromoCode.value || !promoEnabled.value) return;
  promoPreview.value = undefined;
  promoPreviewKey.value = '';
  promoError.value = '';
  promoReserveConflict.value = false;
  if (!baseSelection.value) return;
  const code = appliedPromoCode.value;
  if (delayMs <= 0) {
    void runPromoPreview(code, 'recalc');
    return;
  }
  promoDebounceTimer = scheduleTimeout(() => {
    promoDebounceTimer = undefined;
    if (
      appliedPromoCode.value === code &&
      visible.value &&
      tab.value === 'checkout' &&
      !detailId.value &&
      !pending.value
    ) {
      void runPromoPreview(code, 'recalc');
    }
  }, delayMs);
};

const selectOffer = (key: string) => {
  selectedKey.value = key;
};

const applyQuickAmount = (fen: string) => {
  customYuanInput.value = fenToYuanInput(fen);
};

const copyOrderId = async (id: string) => {
  let ok = await copyText(id);
  if (!ok && typeof document !== 'undefined') {
    try {
      const textarea = document.createElement('textarea');
      textarea.value = id;
      textarea.style.position = 'fixed';
      textarea.style.opacity = '0';
      document.body.appendChild(textarea);
      textarea.select();
      ok = document.execCommand('copy');
      textarea.remove();
    } catch {
      ok = false;
    }
  }
  if (ok) ElMessage.success(t('commerce.recharge.orderIdCopied'));
  else ElMessage.error(t('common.copyFailed'));
};

const readPending = () => {
  pending.value = undefined;
  pendingMeta.value = undefined;
  try {
    const generation = getAuthSession()?.generation;
    const stored = generation && sessionStorage.getItem(storageKey(generation));
    if (!stored) return;
    const data: StoredPendingRecharge = JSON.parse(stored);
    if (
      !data ||
      typeof data !== 'object' ||
      typeof data.request_id !== 'string' ||
      !REQUEST_ID_PATTERN.test(data.request_id) ||
      !isValidMethod(data.method) ||
      !isValidTerminal(data.terminal)
    ) {
      return;
    }

    const rawPromo = typeof data.promo_code === 'string' ? data.promo_code.trim() : '';
    const hasPromo = rawPromo.length > 0;
    if (hasPromo) {
      if (
        rawPromo.length > 64 ||
        typeof data.expected_amount_fen !== 'string' ||
        !POSITIVE_INT_PATTERN.test(data.expected_amount_fen) ||
        typeof data.expected_points !== 'string' ||
        !POSITIVE_INT_PATTERN.test(data.expected_points)
      ) {
        return;
      }
    } else if (data.expected_amount_fen !== undefined && data.expected_amount_fen !== '') {
      return;
    }

    if (data.pricing_mode === 'CUSTOM') {
      if (
        typeof data.amount_fen === 'string' &&
        POSITIVE_INT_PATTERN.test(data.amount_fen) &&
        typeof data.policy_revision === 'string' &&
        POSITIVE_INT_PATTERN.test(data.policy_revision) &&
        typeof data.expected_points === 'string' &&
        POSITIVE_INT_PATTERN.test(data.expected_points)
      ) {
        pending.value = {
          pricing_mode: 'CUSTOM',
          amount_fen: data.amount_fen,
          policy_revision: data.policy_revision,
          expected_points: data.expected_points,
          ...(hasPromo
            ? {
                promo_code: rawPromo,
                expected_amount_fen: data.expected_amount_fen,
              }
            : {}),
          method: data.method,
          terminal: data.terminal,
          request_id: data.request_id,
        };
      }
    } else if (
      (!data.pricing_mode || data.pricing_mode === 'PACKAGE') &&
      typeof data.package_id === 'string' &&
      POSITIVE_INT_PATTERN.test(data.package_id) &&
      typeof data.package_revision === 'string' &&
      POSITIVE_INT_PATTERN.test(data.package_revision)
    ) {
      pending.value = {
        pricing_mode: data.pricing_mode === 'PACKAGE' ? 'PACKAGE' : undefined,
        package_id: data.package_id,
        package_revision: data.package_revision,
        ...(hasPromo
          ? {
              promo_code: rawPromo,
              expected_amount_fen: data.expected_amount_fen,
              expected_points: data.expected_points,
            }
          : {}),
        method: data.method,
        terminal: data.terminal,
        request_id: data.request_id,
      };
    }

    if (pending.value && data.meta && typeof data.meta === 'object') {
      pendingMeta.value = {
        pricing_mode:
          data.meta.pricing_mode === 'CUSTOM' || data.meta.pricing_mode === 'PACKAGE'
            ? data.meta.pricing_mode
            : pending.value.pricing_mode,
        package_name: typeof data.meta.package_name === 'string' ? data.meta.package_name : '',
        amount_fen: typeof data.meta.amount_fen === 'string' ? data.meta.amount_fen : '',
        original_amount_fen:
          typeof data.meta.original_amount_fen === 'string' ? data.meta.original_amount_fen : '',
        discount_amount_fen:
          typeof data.meta.discount_amount_fen === 'string' ? data.meta.discount_amount_fen : '',
        points: typeof data.meta.points === 'string' ? data.meta.points : '',
        bonus_points: typeof data.meta.bonus_points === 'string' ? data.meta.bonus_points : '',
        promo_bonus_points:
          typeof data.meta.promo_bonus_points === 'string' ? data.meta.promo_bonus_points : '',
        promo_code: typeof data.meta.promo_code === 'string' ? data.meta.promo_code : '',
      };
    }
  } catch {
    return;
  }
};

const applySelectionAfterLoad = (result: RechargeOptions, cfg?: LoadOptionsConfig) => {
  const autoSelectOffer = cfg?.autoSelectOffer ?? true;
  const preserveCustom = cfg?.preserveCustom ?? false;

  if (!method.value || !result.methods.includes(method.value)) {
    method.value = result.methods[0];
  }

  const customAllowed = Boolean(result.custom_policy?.enabled);
  if (selectedKey.value === CUSTOM_SELECTION_ID) {
    if (customAllowed) return;
    selectedKey.value = '';
    if (preserveCustom) return;
  } else if (selectedKey.value && result.packages.some(item => item.id === selectedKey.value)) {
    return;
  } else {
    selectedKey.value = '';
  }

  if (!autoSelectOffer) return;

  if (result.packages.length > 0) {
    selectedKey.value = result.packages[0].id;
  } else if (customAllowed) {
    selectedKey.value = CUSTOM_SELECTION_ID;
  }
};

const loadOptions = async (cfg?: LoadOptionsConfig): Promise<boolean> => {
  const generation = getAuthSession()?.generation;
  if (!generation || optionsLoading.value) return false;
  optionsLoading.value = true;
  error.value = '';
  try {
    const currentTerminal = terminal();
    const result = await getRechargeOptions(currentTerminal);
    if (isSessionCurrent(generation)) {
      optionsTerminal.value = currentTerminal;
      options.value = result;
      applySelectionAfterLoad(result, cfg);
      if (!result.promo_enabled) {
        clearPromo();
      }
      return true;
    }
    return false;
  } catch {
    if (isSessionCurrent(generation)) {
      options.value = undefined;
      error.value = t('commerce.recharge.optionsFailed');
    }
    return false;
  } finally {
    optionsLoading.value = false;
  }
};

const refreshOptions = async () => {
  const code = appliedPromoCode.value;
  suppressPromoWatch = true;
  try {
    const loaded = await loadOptions();
    if (loaded && code && options.value?.promo_enabled && baseSelection.value) {
      await runPromoPreview(code, 'recalc');
    }
  } finally {
    suppressPromoWatch = false;
  }
};

const showCheckout = (result: RechargeCheckout) => {
  started.value = result;
  if (result.order.credit_state === 'CREDITED' && !creditedOrders.has(result.order.id)) {
    creditedOrders.add(result.order.id);
    emit('credited');
  }
};

const refreshDetail = async (background = false) => {
  const generation = getAuthSession()?.generation;
  const id = detailId.value;
  if (!id || !generation || detailLoading.value) return;
  const sequence = ++requestSequence;
  detailLoading.value = true;
  if (!background) {
    error.value = '';
    resetPollingState();
  }
  try {
    const result = await getMyRecharge(id);
    if (sequence === requestSequence && isSessionCurrent(generation)) {
      pollFailureCount.value = 0;
      pollFailed.value = false;
      showCheckout(result);
      if (tab.value === 'history') void loadHistory();
    }
  } catch {
    if (sequence === requestSequence && isSessionCurrent(generation)) {
      if (background) {
        pollFailureCount.value += 1;
        if (pollFailureCount.value >= POLL_FAILURE_THRESHOLD) {
          pollFailed.value = true;
        }
      } else {
        error.value = t('commerce.recharge.detailFailed');
      }
    }
  } finally {
    if (sequence === requestSequence) detailLoading.value = false;
  }
};

const tickPoll = () => {
  now.value = Date.now();
  const isHidden = typeof document !== 'undefined' && document.hidden;
  if (!visible.value || tab.value !== 'checkout' || isHidden || !started.value) return;
  if (detailLoading.value || pollPaused.value || !shouldAutoPoll(started.value)) return;
  if (autoPollCount.value >= MAX_AUTO_POLLS) {
    pollPaused.value = true;
    return;
  }
  autoPollCount.value += 1;
  if (autoPollCount.value >= MAX_AUTO_POLLS) {
    pollPaused.value = true;
  }
  void refreshDetail(true);
};

const startPollingTimer = () => {
  stopPollingTimer();
  now.value = Date.now();
  if (typeof window !== 'undefined') {
    timer = window.setInterval(tickPoll, POLL_INTERVAL_MS);
  }
};

const openDetail = (id: string, updateRoute = true) => {
  if (!POSITIVE_INT_PATTERN.test(id)) return;
  if (detailId.value !== id) {
    requestSequence += 1;
    started.value = undefined;
    detailLoading.value = false;
    refundDialogOpen.value = false;
    refundTargetOrder.value = undefined;
    refundError.value = '';
    cancellingRefundId.value = '';
    resetPollingState();
  }
  detailId.value = id;
  tab.value = 'checkout';
  if (updateRoute) emit('selectOrder', id);
  void refreshDetail();
};

const reset = () => {
  requestSequence += 1;
  detailId.value = '';
  detailLoading.value = false;
  started.value = undefined;
  error.value = '';
  activeReserveConflict.value = false;
  refundDialogOpen.value = false;
  refundTargetOrder.value = undefined;
  refundError.value = '';
  selectedKey.value = '';
  customYuanInput.value = '';
  method.value = undefined;
  clearPromo();
  resetPollingState();
  emit('selectOrder', '');
  if (!pending.value) void loadOptions();
};

const finishAttempt = (generation: string) => {
  pending.value = undefined;
  pendingMeta.value = undefined;
  try {
    sessionStorage.removeItem(storageKey(generation));
  } catch {
    // 已确定的请求即使仍留在存储中，也只会重读原单。
  }
};

const discardPending = () => {
  if (submitting.value) return;
  const generation = getAuthSession()?.generation;
  if (generation) {
    finishAttempt(generation);
  } else {
    pending.value = undefined;
    pendingMeta.value = undefined;
  }
  error.value = '';
  activeReserveConflict.value = false;
  selectedKey.value = '';
  customYuanInput.value = '';
  method.value = undefined;
  clearPromo();
  void loadOptions();
};

const cancelOrder = async (order: RechargeOrder) => {
  const generation = getAuthSession()?.generation;
  if (!generation || !canCancelOrder(order) || cancellingOrderId.value || submitting.value) {
    return;
  }
  const hadPromo = hasPromoApplied(order);
  try {
    await ElMessageBox.confirm(
      t(
        hadPromo
          ? 'commerce.promo.checkout.confirmCancelOrderWithPromo'
          : 'commerce.promo.checkout.confirmCancelOrder'
      ),
      t('commerce.common.confirmAction'),
      {
        type: 'warning',
        confirmButtonText: t(
          hadPromo
            ? 'commerce.promo.checkout.cancelOrderWithPromoAction'
            : 'commerce.promo.checkout.cancelOrderAction'
        ),
        cancelButtonText: t('common.cancel'),
      }
    );
  } catch {
    return;
  }
  if (!isSessionCurrent(generation)) return;

  cancellingOrderId.value = order.id;
  error.value = '';
  try {
    const closedOrder = await cancelMyRecharge(order.id);
    if (!isSessionCurrent(generation)) return;
    if (promoReserveConflict.value) promoError.value = '';
    activeReserveConflict.value = false;
    promoReserveConflict.value = false;
    ElMessage.success(
      t(
        hadPromo
          ? 'commerce.promo.checkout.orderCancelledSuccess'
          : 'commerce.promo.checkout.orderCancelledPlainSuccess'
      )
    );
    if (detailId.value === order.id && started.value) {
      started.value = { order: closedOrder };
      resetPollingState();
    }
    if (tab.value === 'history') {
      await loadHistory();
    }
  } catch (cause) {
    if (!isSessionCurrent(generation)) return;
    if (cause instanceof BladeBusinessError && cause.code === 48205) {
      activeReserveConflict.value = false;
      promoReserveConflict.value = false;
      ElMessage.info(t('commerce.promo.checkout.orderAlreadyPaidNotice'));
      if (detailId.value === order.id) {
        await refreshDetail(false);
      } else {
        openDetail(order.id);
      }
      if (tab.value === 'history') {
        void loadHistory();
      }
    } else if (cause instanceof BladeBusinessError) {
      error.value = cause.message;
    } else {
      error.value = t('commerce.promo.checkout.cancelOrderFailed');
    }
  } finally {
    if (cancellingOrderId.value === order.id) {
      cancellingOrderId.value = '';
    }
  }
};

const isTerminalSubmitError = (cause: BladeBusinessError) =>
  TERMINAL_BUSINESS_CODES.has(cause.code) ||
  (cause.code >= 400 && cause.code < 500 && cause.code !== 408);

const submit = async (data: CheckoutRechargeInput) => {
  const generation = getAuthSession()?.generation;
  if (!generation || submitting.value) return;
  submitting.value = true;
  error.value = '';
  activeReserveConflict.value = false;
  try {
    const result = await checkoutRecharge(data);
    if (!isSessionCurrent(generation)) return;
    finishAttempt(generation);
    clearPromo();
    resetPollingState();
    detailId.value = result.order.id;
    showCheckout(result);
    emit('selectOrder', result.order.id);
  } catch (cause) {
    if (!isSessionCurrent(generation)) return;
    if (cause instanceof BladeBusinessError && isTerminalSubmitError(cause)) {
      finishAttempt(generation);
      const wasCustom = data.pricing_mode === 'CUSTOM';
      const hadPromo = Boolean(data.promo_code?.trim());
      if (cause.code === 48226) {
        activeReserveConflict.value = true;
        clearPromo({
          keepInput: hadPromo,
          keepExpanded: hadPromo,
          errorText: hadPromo ? t('commerce.promo.checkout.activeReserveConflict') : '',
          reserveConflict: hadPromo,
        });
        if (!options.value) await loadOptions();
        error.value = t('commerce.promo.checkout.activeReserveConflict');
      } else if (cause.code === 48206 && hadPromo) {
        suppressPromoWatch = true;
        try {
          if (wasCustom) {
            if (!customYuanInput.value.trim() && data.amount_fen) {
              customYuanInput.value = fenToYuanInput(data.amount_fen);
            }
            selectedKey.value = CUSTOM_SELECTION_ID;
          } else if (data.package_id) {
            selectedKey.value = data.package_id;
          }
          if (isValidMethod(data.method)) {
            method.value = data.method;
          }
          const loaded = await loadOptions({
            preserveCustom: wasCustom,
            autoSelectOffer: false,
          });
          const codeToRetry = data.promo_code?.trim() ?? '';
          promoInput.value = codeToRetry;
          promoExpanded.value = Boolean(codeToRetry);
          if (loaded && options.value?.promo_enabled && codeToRetry && baseSelection.value) {
            await runPromoPreview(codeToRetry, 'recalc');
          } else {
            clearPromo({
              keepInput: Boolean(codeToRetry),
              keepExpanded: Boolean(codeToRetry),
            });
          }
          if (loaded) {
            error.value = t('commerce.promo.checkout.quoteChangedPromo');
          }
        } finally {
          suppressPromoWatch = false;
        }
      } else if (PROMO_BUSINESS_CODES.has(cause.code)) {
        clearPromo({
          keepInput: cause.code !== 48222 && hadPromo,
          keepExpanded: cause.code !== 48222 && hadPromo,
          errorText: cause.code !== 48222 ? cause.message : '',
        });
        if (cause.code === 48222 || !options.value) {
          await loadOptions();
        }
        error.value = cause.message;
      } else if (cause.code === 48206 || cause.code === 48221 || cause.code === 48205) {
        if (wasCustom && cause.code === 48206) {
          if (!customYuanInput.value.trim() && data.amount_fen) {
            customYuanInput.value = fenToYuanInput(data.amount_fen);
          }
          selectedKey.value = CUSTOM_SELECTION_ID;
          const loaded = await loadOptions({ preserveCustom: true });
          if (loaded) error.value = t('commerce.recharge.quoteChangedCustom');
        } else {
          selectedKey.value = '';
          const loaded = await loadOptions({ autoSelectOffer: cause.code !== 48206 });
          if (loaded) {
            error.value =
              cause.code === 48206
                ? wasCustom
                  ? t('commerce.recharge.quoteChangedCustom')
                  : t('commerce.recharge.quoteChanged')
                : cause.message;
          }
        }
      } else {
        if (!options.value) await loadOptions();
        error.value = cause.message;
      }
    } else {
      error.value = t('commerce.recharge.unconfirmed');
    }
  } finally {
    submitting.value = false;
  }
};

const confirm = () => {
  const generation = getAuthSession()?.generation;
  if (!generation || !canSubmit.value || !method.value) return;
  try {
    const preview = activePromoPreview.value;
    let data: CheckoutRechargeInput;
    let meta: PendingRechargeMeta;
    if (isCustomMode.value) {
      const policy = options.value?.custom_policy;
      const quote = customQuote.value;
      if (!policy || !quote.valid) return;
      data = {
        pricing_mode: 'CUSTOM',
        amount_fen: quote.amountFen,
        policy_revision: policy.revision,
        expected_points: preview ? preview.final_points : quote.totalPoints,
        ...(preview
          ? {
              promo_code: preview.display_code,
              expected_amount_fen: preview.payable_amount_fen,
            }
          : {}),
        method: method.value,
        terminal: optionsTerminal.value,
        request_id: crypto.randomUUID(),
      };
      meta = {
        pricing_mode: 'CUSTOM',
        package_name: t('commerce.recharge.customOrderLabel'),
        amount_fen: preview ? preview.payable_amount_fen : quote.amountFen,
        original_amount_fen: preview ? preview.original_amount_fen : quote.amountFen,
        discount_amount_fen: preview ? preview.discount_amount_fen : '0',
        points: preview ? preview.final_points : quote.totalPoints,
        bonus_points: preview ? preview.tier_bonus_points : quote.bonusPoints,
        promo_bonus_points: preview ? preview.promo_bonus_points : '0',
        promo_code: preview ? preview.display_code : '',
      };
    } else {
      const pkg = selectedPackage.value;
      if (!pkg) return;
      data = {
        pricing_mode: 'PACKAGE',
        package_id: pkg.id,
        package_revision: pkg.revision,
        ...(preview
          ? {
              promo_code: preview.display_code,
              expected_amount_fen: preview.payable_amount_fen,
              expected_points: preview.final_points,
            }
          : {}),
        method: method.value,
        terminal: optionsTerminal.value,
        request_id: crypto.randomUUID(),
      };
      meta = {
        pricing_mode: 'PACKAGE',
        package_name: pkg.name,
        amount_fen: preview ? preview.payable_amount_fen : pkg.amount_fen,
        original_amount_fen: preview ? preview.original_amount_fen : pkg.amount_fen,
        discount_amount_fen: preview ? preview.discount_amount_fen : '0',
        points: preview ? preview.final_points : pkg.points,
        bonus_points: '0',
        promo_bonus_points: preview ? preview.promo_bonus_points : '0',
        promo_code: preview ? preview.display_code : '',
      };
    }
    const stored: StoredPendingRecharge = { ...data, meta };
    sessionStorage.setItem(storageKey(generation), JSON.stringify(stored));
    pending.value = data;
    pendingMeta.value = meta;
    void submit(data);
  } catch {
    error.value = t('commerce.shop.sessionStorageError');
  }
};

const goToPayment = () => {
  if (redirect.value) window.location.assign(redirect.value);
};

const refundDialogOpen = ref(false);
const refundTargetOrder = ref<RechargeOrder>();
const refundFormRef = ref<FormInstance>();
const refundSubmitting = ref(false);
const refundError = ref('');
const refundDraft = ref<ApplyMyRefundInput>({ recharge_id: '', request_id: '', reason: '' });
const cancellingRefund = ref(false);
const cancellingRefundId = ref('');

const refundRules = computed(() => ({
  reason: [
    {
      required: true,
      whitespace: true,
      message: t('commerce.recharge.userRefund.reasonRequired'),
      trigger: 'blur',
    },
    {
      validator: (_rule: object, value: string, callback: (err?: Error) => void) => {
        const trimmed = (value ?? '').trim();
        if (!trimmed) {
          callback(new Error(t('commerce.recharge.userRefund.reasonRequired')));
          return;
        }
        if (Array.from(trimmed).length > 500) {
          callback(new Error(t('commerce.recharge.userRefund.reasonPlaceholder')));
          return;
        }
        callback();
      },
      trigger: 'change',
    },
  ],
}));

const refundStorageKey = (generation: string, rechargeId: string) =>
  `commerce:user-refund:${generation}:${rechargeId}`;

const clearRefundStorage = (generation: string, rechargeId: string) => {
  try {
    sessionStorage.removeItem(refundStorageKey(generation, rechargeId));
  } catch {
    // 忽略会话存储清理异常。
  }
};

const isDeterministicRefundFailure = (cause: object) =>
  cause instanceof BladeBusinessError &&
  !(cause.code >= 500 && cause.code < 600) &&
  cause.code !== 408 &&
  cause.code !== 48201 &&
  cause.code !== 48303;

const openRefundDialog = (order: RechargeOrder) => {
  if (!order.user_refundable || refundSubmitting.value) return;
  const generation = getAuthSession()?.generation;
  if (!generation) return;
  refundTargetOrder.value = order;
  refundError.value = '';
  refundDraft.value = { recharge_id: order.id, request_id: '', reason: '' };
  try {
    const raw = sessionStorage.getItem(refundStorageKey(generation, order.id));
    if (raw) {
      const saved: ApplyMyRefundInput = JSON.parse(raw);
      if (
        saved &&
        typeof saved === 'object' &&
        saved.recharge_id === order.id &&
        typeof saved.request_id === 'string' &&
        REQUEST_ID_PATTERN.test(saved.request_id) &&
        typeof saved.reason === 'string' &&
        saved.reason.trim().length > 0 &&
        Array.from(saved.reason.trim()).length <= 500
      ) {
        refundDraft.value = {
          recharge_id: order.id,
          request_id: saved.request_id,
          reason: saved.reason.trim(),
        };
        refundError.value = t('commerce.recharge.unconfirmed');
      }
    }
  } catch {
    refundError.value = t('commerce.shop.sessionStorageError');
  }
  refundDialogOpen.value = true;
  void nextTick(() => refundFormRef.value?.clearValidate());
};

const discardPendingRefund = () => {
  if (refundSubmitting.value) return;
  const generation = getAuthSession()?.generation;
  if (generation && refundDraft.value.recharge_id) {
    clearRefundStorage(generation, refundDraft.value.recharge_id);
  }
  refundDraft.value = {
    recharge_id: refundDraft.value.recharge_id,
    request_id: '',
    reason: '',
  };
  refundError.value = '';
  void nextTick(() => refundFormRef.value?.clearValidate());
};

const submitUserRefund = async () => {
  const generation = getAuthSession()?.generation;
  if (!generation || refundSubmitting.value || !refundDraft.value.recharge_id) return;
  if (refundFormRef.value) {
    const valid = await refundFormRef.value.validate().catch(() => false);
    if (!valid || !isSessionCurrent(generation)) return;
  }
  const trimmedReason = refundDraft.value.reason.trim();
  const reasonLength = Array.from(trimmedReason).length;
  if (!trimmedReason || reasonLength > 500) {
    refundError.value = t(
      reasonLength > 500
        ? 'commerce.recharge.userRefund.reasonPlaceholder'
        : 'commerce.recharge.userRefund.reasonRequired'
    );
    return;
  }
  refundSubmitting.value = true;
  refundError.value = '';
  const payload: ApplyMyRefundInput = {
    recharge_id: refundDraft.value.recharge_id,
    request_id: refundDraft.value.request_id || crypto.randomUUID(),
    reason: trimmedReason,
  };
  const key = refundStorageKey(generation, payload.recharge_id);
  try {
    try {
      sessionStorage.setItem(key, JSON.stringify(payload));
      refundDraft.value = payload;
    } catch {
      refundError.value = t('commerce.shop.sessionStorageError');
      return;
    }
    await applyMyRefund(payload);
    if (!isSessionCurrent(generation)) return;
    clearRefundStorage(generation, payload.recharge_id);
    refundDraft.value = { recharge_id: '', request_id: '', reason: '' };
    refundTargetOrder.value = undefined;
    refundDialogOpen.value = false;
    ElMessage.success(t('commerce.recharge.userRefund.submitSuccess'));
    emit('refundUpdated');
    if (detailId.value === payload.recharge_id) {
      await refreshDetail();
    } else if (tab.value === 'history') {
      openDetail(payload.recharge_id);
      void loadHistory();
    }
  } catch (cause) {
    if (!isSessionCurrent(generation)) return;
    if (isDeterministicRefundFailure(cause as object)) {
      clearRefundStorage(generation, payload.recharge_id);
      refundDraft.value = { ...refundDraft.value, request_id: '' };
      refundError.value = (cause as BladeBusinessError).message;
      if (detailId.value === payload.recharge_id) {
        void refreshDetail();
      } else if (tab.value === 'history') {
        void loadHistory();
      }
    } else {
      refundError.value = t('commerce.recharge.unconfirmed');
    }
  } finally {
    refundSubmitting.value = false;
  }
};

const cancelRefund = async (order: RechargeOrder) => {
  const generation = getAuthSession()?.generation;
  const ticket = order.user_refund_ticket;
  if (!generation || cancellingRefund.value || !ticket || ticket.state !== 'PENDING_REVIEW') {
    return;
  }
  try {
    await ElMessageBox.confirm(
      t('commerce.recharge.userRefund.cancelConfirmMessage'),
      t('commerce.recharge.userRefund.cancelConfirmTitle'),
      {
        type: 'warning',
        confirmButtonText: t('common.confirm'),
        cancelButtonText: t('common.cancel'),
      }
    );
  } catch {
    return;
  }
  if (!isSessionCurrent(generation)) return;
  cancellingRefund.value = true;
  cancellingRefundId.value = ticket.id;
  error.value = '';
  try {
    await cancelMyRefund({ id: ticket.id, revision: ticket.revision });
    if (!isSessionCurrent(generation)) return;
    clearRefundStorage(generation, order.id);
    ElMessage.success(t('commerce.recharge.userRefund.cancelSuccess'));
    emit('refundUpdated');
    if (detailId.value === order.id) {
      await refreshDetail();
    } else if (tab.value === 'history') {
      await loadHistory();
    }
  } catch (cause) {
    if (!isSessionCurrent(generation)) return;
    if (cause instanceof BladeBusinessError && (cause.code === 48205 || cause.code === 48232)) {
      ElMessage.warning(cause.message || t('commerce.recharge.review.conflictRefreshed'));
      emit('refundUpdated');
      if (detailId.value === order.id) {
        await refreshDetail();
      } else if (tab.value === 'history') {
        await loadHistory();
      }
    } else {
      ElMessage.error(
        cause instanceof BladeBusinessError ? cause.message : t('commerce.recharge.unconfirmed')
      );
    }
  } finally {
    cancellingRefund.value = false;
    cancellingRefundId.value = '';
  }
};

watch(needsCountdown, active => {
  if (active) startCountdownTimer();
  else stopCountdownTimer();
});

watch(
  () => props.initialId,
  id => {
    if (visible.value && id && (id !== detailId.value || tab.value !== 'checkout')) {
      openDetail(id, false);
    }
  }
);

watch(
  visible,
  open => {
    if (!open) {
      stopPollingTimer();
      stopCountdownTimer();
      cancelPendingPromoRequest();
      refundDialogOpen.value = false;
      refundTargetOrder.value = undefined;
      refundError.value = '';
      return;
    }
    startPollingTimer();
    readPending();
    if (props.initialId) {
      openDetail(props.initialId, false);
    } else {
      reset();
      tab.value = 'checkout';
    }
  },
  { immediate: true }
);

watch(promoSelectionKey, () => {
  if (suppressPromoWatch) return;
  if (!promoEnabled.value) {
    if (appliedPromoCode.value || promoPreview.value || promoInput.value || promoError.value) {
      clearPromo();
    }
    return;
  }
  if (!visible.value || tab.value !== 'checkout' || detailId.value || pending.value) return;
  if (!appliedPromoCode.value) return;
  if (promoPreview.value && promoPreviewKey.value === promoSelectionKey.value) return;
  if (!baseSelection.value) {
    cancelPendingPromoRequest();
    promoPreview.value = undefined;
    promoPreviewKey.value = '';
    promoLoading.value = false;
    promoError.value = '';
    promoReserveConflict.value = false;
    return;
  }
  schedulePromoRecalc(isCustomMode.value ? PROMO_DEBOUNCE_MS : 0);
});

watch(tab, value => {
  if (value === 'history') {
    cancelPendingPromoRequest();
    if (promoLoading.value) {
      promoLoading.value = false;
    }
    if (visible.value) void loadHistory();
    return;
  }
  if (
    visible.value &&
    !detailId.value &&
    !pending.value &&
    appliedPromoCode.value &&
    promoEnabled.value &&
    baseSelection.value
  ) {
    schedulePromoRecalc(0);
  }
});

onUnmounted(() => {
  stopPollingTimer();
  stopCountdownTimer();
  cancelPendingPromoRequest();
  requestSequence += 1;
  promoPreviewSeq += 1;
});
</script>

<style scoped lang="scss">
.recharge-dialog {
  display: grid;
  gap: var(--saber-space-4);
}

.recharge-tabs {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: var(--saber-space-1);
  padding: var(--saber-space-1);
  border: 1px solid var(--saber-border);
  border-radius: var(--saber-radius-surface);
  background: var(--saber-surface-muted);
}

.recharge-tabs__item {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: var(--saber-space-2);
  min-height: var(--saber-control-height);
  padding: var(--saber-space-2) var(--saber-space-3);
  border: 1px solid transparent;
  border-radius: var(--saber-radius-control);
  background: transparent;
  color: var(--saber-text-secondary);
  font-size: var(--saber-font-size-sm);
  font-weight: 500;
  cursor: pointer;
  transition:
    background-color var(--saber-motion-fast),
    color var(--saber-motion-fast),
    border-color var(--saber-motion-fast),
    box-shadow var(--saber-motion-fast);
}

.recharge-tabs__item:hover:not(:disabled) {
  color: var(--saber-text-primary);
}

.recharge-tabs__item:focus-visible {
  outline: none;
  box-shadow: var(--saber-focus-ring);
}

.recharge-tabs__item:disabled {
  cursor: not-allowed;
  opacity: 0.6;
}

.recharge-tabs__item--active {
  border-color: var(--saber-border);
  background: var(--saber-surface);
  color: var(--saber-text-primary);
  font-weight: 600;
  box-shadow: var(--saber-shadow);
}

.recharge-tabs__icon {
  font-size: var(--saber-font-size-base);
}

.recharge-dialog__content {
  display: grid;
  gap: var(--saber-space-5);
}

.balance-hero {
  display: grid;
  gap: var(--saber-space-2);
  padding: var(--saber-space-4) var(--saber-space-5);
  border: 1px solid var(--saber-border);
  border-radius: var(--saber-radius-surface);
  background: var(--saber-pay-hero-bg);
}

.balance-hero__top {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: var(--saber-space-2);
}

.balance-hero__label {
  color: var(--saber-text-secondary);
  font-size: var(--saber-font-size-sm);
  font-weight: 500;
}

.balance-hero__rate {
  padding: var(--saber-space-1) var(--saber-space-3);
  border: 1px solid var(--saber-border);
  border-radius: var(--saber-radius-round);
  background: var(--saber-surface);
  color: var(--saber-text-secondary);
  font-size: var(--saber-font-size-xs);
}

.balance-hero__main {
  display: flex;
  flex-wrap: wrap;
  align-items: baseline;
  justify-content: space-between;
  gap: var(--saber-space-3);
}

.balance-hero__value-group {
  display: inline-flex;
  align-items: baseline;
  gap: var(--saber-space-2);
  min-width: 0;
}

.balance-hero__balance {
  color: var(--saber-text-primary);
  font-size: var(--saber-font-size-3xl);
  font-weight: 700;
  line-height: var(--saber-line-height-tight);
  overflow-wrap: anywhere;
}

.balance-hero__unit {
  color: var(--saber-text-secondary);
  font-size: var(--saber-font-size-sm);
}

.balance-hero__delta {
  display: inline-flex;
  align-items: center;
  padding: var(--saber-space-1) var(--saber-space-3);
  border-radius: var(--saber-radius-round);
  background: var(--saber-pay-success-soft);
  color: var(--el-color-success);
  font-size: var(--saber-font-size-xs);
  font-weight: 600;
  overflow-wrap: anywhere;
}

.balance-hero__disclaimer {
  margin: 0;
  color: var(--saber-text-tertiary);
  font-size: var(--saber-font-size-xs);
  line-height: var(--saber-line-height-tight);
}

.checkout-section {
  display: grid;
  gap: var(--saber-space-3);
}

.checkout-section__title {
  margin: 0;
  color: var(--saber-text-primary);
  font-size: var(--saber-font-size-sm);
  font-weight: 600;
  line-height: var(--saber-line-height-tight);
}

.offer-grid {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: var(--saber-space-3);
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
  background: var(--saber-pay-selected-bg);
  box-shadow: var(--saber-pay-selected-shadow);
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
  background: var(--saber-pay-success-soft);
  color: var(--el-color-success);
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
  color: var(--el-color-primary);
}

.offer-card__limit {
  color: var(--saber-text-tertiary);
  font-size: var(--saber-font-size-xs);
  overflow-wrap: anywhere;
}

.offer-card__check,
.method-card__radio {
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

.offer-card__check--active,
.method-card__radio--active {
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
  color: var(--el-color-primary);
}

.quick-pill:focus-visible {
  outline: none;
  box-shadow: var(--saber-focus-ring);
}

.quick-pill--active {
  border-color: var(--el-color-primary);
  background: var(--saber-accent-soft);
  color: var(--el-color-primary);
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
  color: var(--el-color-primary);
  font-size: var(--saber-font-size-lg);
  font-weight: 700;
}

.custom-quote__bonus {
  display: flex;
  align-items: center;
  gap: var(--saber-space-2);
  padding: var(--saber-space-2) var(--saber-space-3);
  border-radius: var(--saber-radius-control);
  background: var(--saber-pay-success-soft);
  color: var(--el-color-success);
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
  background: var(--saber-pay-warning-soft);
  color: var(--el-color-warning);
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

.method-grid {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(220px, 1fr));
  gap: var(--saber-space-3);
}

.method-card {
  display: flex;
  align-items: center;
  gap: var(--saber-space-3);
  min-width: 0;
  padding: var(--saber-space-3) var(--saber-space-4);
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

.method-card:hover {
  border-color: var(--el-color-primary-light-3);
  box-shadow: var(--saber-shadow-card-hover);
}

.method-card:focus-visible {
  outline: none;
  box-shadow: var(--saber-focus-ring);
}

.method-card--selected {
  border-color: var(--el-color-primary);
  background: var(--saber-pay-selected-bg);
  box-shadow: var(--saber-pay-selected-shadow);
}

.method-card__body {
  display: grid;
  gap: var(--saber-space-1);
  flex: 1 1 auto;
  min-width: 0;
}

.method-card__name {
  color: var(--saber-text-primary);
  font-size: var(--saber-font-size-base);
  font-weight: 600;
  line-height: var(--saber-line-height-tight);
}

.method-card__delivery {
  color: var(--saber-text-secondary);
  font-size: var(--saber-font-size-xs);
  line-height: var(--saber-line-height-tight);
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
  color: var(--el-color-primary);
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
  border-radius: var(--saber-radius-round);
  background: var(--saber-pay-success-soft);
  color: var(--el-color-success);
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
  color: var(--el-color-success);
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
  border-radius: var(--saber-radius-control);
  background: var(--saber-pay-warning-soft);
  color: var(--el-color-warning);
  font-size: var(--saber-font-size-xs);
  font-weight: 500;
}

.promo-summary__note {
  display: flex;
  align-items: center;
  gap: var(--saber-space-2);
  padding: var(--saber-space-2) var(--saber-space-3);
  border-radius: var(--saber-radius-control);
  background: var(--saber-pay-success-soft);
  color: var(--el-color-success);
  font-size: var(--saber-font-size-xs);
  font-weight: 500;
}

.promo-summary__note--warning {
  background: var(--saber-pay-warning-soft);
  color: var(--el-color-warning);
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
  color: var(--el-color-primary);
  font-size: var(--saber-font-size-lg);
  font-weight: 700;
}

.promo-summary__payable-points {
  color: var(--el-color-success);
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
  border-radius: var(--saber-radius-control);
  background: var(--saber-pay-warning-soft);
  color: var(--el-color-warning);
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

.recharge-dialog__footer-actions {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: flex-end;
  gap: var(--saber-space-2);
  max-width: 100%;
}

.recharge-dialog__footer-actions :deep(.el-button + .el-button) {
  margin-left: 0;
}

.receipt-success {
  display: grid;
  gap: var(--saber-space-3);
  padding: var(--saber-space-5);
  border: 1px solid var(--el-color-success);
  border-radius: var(--saber-radius-surface);
  background: var(--saber-pay-success-soft);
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
  color: var(--el-color-success);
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
  color: var(--el-color-success);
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
  color: var(--el-color-primary);
  font-size: var(--saber-font-size-sm);
  font-weight: 600;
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

.recharge-qr__frame {
  display: inline-flex;
  padding: var(--saber-space-3);
  border: 1px solid var(--saber-border);
  border-radius: var(--saber-radius-surface);
  background: var(--saber-pay-qr-bg);
  box-shadow: var(--saber-shadow);
}

.recharge-qr__svg {
  display: block;
  max-width: 100%;
  height: auto;
}

.recharge-qr__bg {
  fill: var(--saber-pay-qr-bg);
}

.recharge-qr__fg {
  fill: var(--saber-pay-qr-fg);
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
  color: var(--el-color-warning);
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
  animation: recharge-pulse 1.6s ease-in-out infinite;
}

@keyframes recharge-pulse {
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

.history-card__points {
  color: var(--el-color-success);
  font-size: var(--saber-font-size-sm);
  font-weight: 600;
}

.history-card__bonus {
  padding: var(--saber-space-1) var(--saber-space-2);
  border-radius: var(--saber-radius-xs);
  background: var(--saber-pay-success-soft);
  color: var(--el-color-success);
  font-size: var(--saber-font-size-xs);
  font-weight: 500;
}

.history-card__promo {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--saber-space-2);
}

.history-card__actions {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--saber-space-2);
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

.history-panel__pager {
  display: flex;
  justify-content: flex-end;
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
  background: var(--saber-pay-danger-soft);
  color: var(--el-color-danger);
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
  background: var(--saber-pay-success-soft);
  color: var(--el-color-success);
}

.refund-step--finish .refund-step__line {
  background: var(--el-color-success);
}

.refund-step--process .refund-step__node {
  border-color: var(--el-color-primary);
  background: var(--saber-accent-soft);
  color: var(--el-color-primary);
}

.refund-step--error .refund-step__node {
  border-color: var(--el-color-danger);
  background: var(--saber-pay-danger-soft);
  color: var(--el-color-danger);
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
  color: var(--el-color-danger);
}

.refund-step__time {
  color: var(--saber-text-tertiary);
  font-size: var(--saber-font-size-xs);
  overflow-wrap: anywhere;
}

.refund-apply-form {
  margin-top: var(--saber-space-3);
}

@media (max-width: 640px) {
  .balance-hero {
    padding: var(--saber-space-3) var(--saber-space-4);
  }

  .balance-hero__balance {
    font-size: var(--saber-font-size-2xl);
  }

  .offer-grid {
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: var(--saber-space-2);
  }

  .offer-card {
    padding: var(--saber-space-3);
  }

  .offer-card__points-num {
    font-size: var(--saber-font-size-lg);
  }

  .method-grid {
    grid-template-columns: minmax(0, 1fr);
  }

  .promo-panel {
    padding: var(--saber-space-3);
  }

  .promo-input-row {
    flex-direction: column;
    align-items: stretch;
  }

  .cashier-card {
    padding: var(--saber-space-4);
  }

  .cashier-card__amount-box {
    align-items: flex-start;
  }

  .receipt-success {
    padding: var(--saber-space-4);
  }

  .history-card {
    padding: var(--saber-space-3);
  }

  .history-card__actions {
    width: 100%;
    justify-content: flex-start;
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
