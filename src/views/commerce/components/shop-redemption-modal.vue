<template>
  <app-dialog
    :model-value="modelValue"
    size="lg"
    :title="modalTitle"
    :subtitle="modalSubtitle"
    :loading="detailLoading"
    :failed="detailFailed"
    :submitting="submitting"
    @update:model-value="val => emit('update:modelValue', val)"
    @retry="emit('retry')"
    @close="emit('close')"
  >
    <template v-if="detail" #status>
      <status-tag
        variant="category"
        :label="deliveryTypeMeta(detail.product.delivery_type).label"
      />
      <status-tag
        :type="detail.product.refundable ? 'success' : 'warning'"
        :label="
          t(
            detail.product.refundable
              ? 'commerce.shop.refundableTag'
              : 'commerce.shop.nonRefundableTag'
          )
        "
      />
      <span v-if="categoryName" class="modal-category-tag">{{ categoryName }}</span>
      <el-button
        v-if="!completedOrder"
        link
        type="primary"
        size="small"
        :icon="Share"
        @click="handleCopyShareLink"
      >
        {{ t('commerce.shop.copyShareLink') }}
      </el-button>
    </template>

    <template v-if="detail || completedOrder">
      <div class="modal-stepper" role="list">
        <div
          v-for="item in stepItems"
          :key="item.step"
          role="listitem"
          class="modal-stepper__item"
          :class="{
            'modal-stepper__item--active': activeStep === item.step,
            'modal-stepper__item--done': activeStep > item.step,
          }"
        >
          <span class="modal-stepper__dot saber-mono">
            <el-icon v-if="activeStep > item.step"><Check /></el-icon>
            <template v-else>{{ item.step }}</template>
          </span>
          <span class="modal-stepper__label">{{ item.label }}</span>
        </div>
      </div>

      <template v-if="activeStep === 3 && completedOrder">
        <section class="post-order-banner">
          <div class="post-order-banner__main">
            <div class="post-order-banner__badge">
              <el-icon><Check /></el-icon>
            </div>
            <div class="post-order-banner__body">
              <div class="post-order-banner__title">{{ t('commerce.shop.postOrderHeadline') }}</div>
              <div class="post-order-banner__meta saber-mono">
                {{
                  t('commerce.shop.postOrderSummary', {
                    orderNo: completedOrder.order.order_no,
                    qty: completedOrder.item.quantity,
                    points: formatBalanceMoney(completedOrder.order.total_points),
                  })
                }}
              </div>
              <div class="post-order-banner__breakdown saber-mono">
                {{ completedPaymentMeta.breakdownText }}
              </div>
            </div>
          </div>
          <div class="post-order-banner__actions">
            <el-button size="small" plain @click="copyOrderNo">
              {{ t('common.copy') }}
            </el-button>
            <el-button size="small" type="primary" plain @click="emit('view-orders')">
              {{ t('commerce.shop.viewMyOrders') }}
            </el-button>
          </div>
        </section>

        <card-use-workspace
          v-if="completedOrder.item.delivery_type === 'CARD'"
          :order="completedOrder"
          :can-deliver="canDeliver"
          auto-reveal
          @usage-updated="payload => emit('usage-updated', payload)"
        />

        <div v-else-if="completedOrder.item.delivery_type === 'SERVICE'" class="fulfillment-stage">
          <div class="fulfillment-card">
            <div class="fulfillment-card__head">
              <div>
                <h4 class="fulfillment-card__title">{{ t('commerce.shop.serviceReadyTitle') }}</h4>
                <p class="fulfillment-card__desc">{{ t('commerce.shop.serviceReadyDesc') }}</p>
              </div>
              <status-tag :tone="completedStatusMeta.tagType" :label="completedStatusMeta.label" />
            </div>

            <div v-if="completedSnapshotItems.length" class="snapshot-grid">
              <div v-for="(row, idx) in completedSnapshotItems" :key="idx" class="snapshot-cell">
                <span class="snapshot-cell__label">{{ row.label }}</span>
                <strong class="snapshot-cell__value saber-mono">{{ row.value }}</strong>
              </div>
            </div>

            <detail-section
              v-if="completedOrder.order.reservation || completedOrder.order.renewed_expires_at"
              :columns="2"
              variant="plain"
            >
              <field-value
                v-if="completedOrder.order.reservation"
                :label="t('commerce.renewal.reservationStart')"
                :value="formatEpoch(completedOrder.order.reservation.starts_at)"
                mono
              />
              <field-value
                v-if="completedOrder.order.reservation"
                :label="t('commerce.renewal.reservationEnd')"
                :value="formatEpoch(completedOrder.order.reservation.expires_at)"
                mono
              />
              <field-value
                v-else-if="completedOrder.order.renewed_expires_at"
                :label="t('commerce.renewal.newExpiry')"
                :value="formatEpoch(completedOrder.order.renewed_expires_at)"
                mono
              />
            </detail-section>

            <div class="fulfillment-card__actions">
              <el-button
                v-if="canViewSubscriptions"
                type="primary"
                @click="emit('view-subscriptions')"
              >
                {{ t('commerce.shop.goToVpnSubscriptions') }}
              </el-button>
              <el-button plain @click="emit('view-orders')">
                {{ t('commerce.shop.viewMyOrders') }}
              </el-button>
            </div>
          </div>

          <div v-if="completedGuideSteps.length" class="guide-box">
            <div class="guide-box__title">{{ t('commerce.shop.viewServiceGuide') }}</div>
            <ol class="guide-box__list">
              <li v-for="(step, idx) in completedGuideSteps" :key="idx">{{ step }}</li>
            </ol>
          </div>
        </div>

        <div v-else class="fulfillment-stage">
          <div class="fulfillment-card">
            <div class="fulfillment-card__head">
              <div>
                <h4 class="fulfillment-card__title">{{ t('commerce.shop.fileReadyTitle') }}</h4>
                <p class="fulfillment-card__desc">{{ t('commerce.shop.fileReadyDesc') }}</p>
              </div>
              <status-tag tone="success" :label="completedStatusMeta.label" />
            </div>

            <div class="file-summary-box">
              <el-icon :size="20"><Document /></el-icon>
              <span class="file-summary-box__name saber-mono">
                {{ completedOrder.item.asset_display_name || completedOrder.item.sku_name }}
              </span>
            </div>

            <div class="fulfillment-card__actions">
              <el-button
                type="primary"
                :loading="fileDownloading"
                :disabled="!canDeliver"
                @click="handleDownloadCompletedFile"
              >
                <el-icon><Download /></el-icon>
                <span>{{ t('commerce.shop.downloadFileNow') }}</span>
              </el-button>
              <el-button plain @click="emit('view-orders')">
                {{ t('commerce.shop.viewMyOrders') }}
              </el-button>
            </div>
          </div>

          <div v-if="completedGuideSteps.length" class="guide-box">
            <div class="guide-box__title">{{ t('commerce.shop.viewFileGuide') }}</div>
            <ol class="guide-box__list">
              <li v-for="(step, idx) in completedGuideSteps" :key="idx">{{ step }}</li>
            </ol>
          </div>
        </div>
      </template>

      <div v-else-if="detail" class="modal-plan-a">
        <div class="modal-hero-grid">
          <section class="modal-visual-col">
            <div class="modal-cover-stage">
              <product-cover-thumb
                :cover-url="activeCoverUrl"
                :delivery-type="detail.product.delivery_type"
                :alt="displayTitle"
                size="fluid"
                ratio="4/3"
                frameless
                show-fallback-label
              >
                <template #overlay>
                  <div v-if="isMultiSku && selected" class="modal-cover-stage__footer">
                    <span class="modal-cover-badge modal-cover-badge--name">
                      {{ selected.name }}
                    </span>
                    <span v-if="activeCoverUrl" class="modal-cover-badge">
                      {{
                        activeSkuHasOwnCover
                          ? t('commerce.shop.skuCoverOwnBadge')
                          : t('commerce.shop.skuCoverInheritBadge')
                      }}
                    </span>
                  </div>
                </template>
              </product-cover-thumb>
            </div>

            <div v-if="highlights.length" class="highlights-pills">
              <span v-for="(tag, idx) in highlights" :key="`${tag}-${idx}`" class="highlight-pill">
                <el-icon class="highlight-pill__icon"><Check /></el-icon>
                <span>{{ tag }}</span>
              </span>
            </div>

            <div
              class="checkout-refund-notice"
              :class="
                detail.product.refundable
                  ? 'checkout-refund-notice--ok'
                  : 'checkout-refund-notice--warn'
              "
            >
              <div class="checkout-refund-notice__meta">
                <span>{{ categoryName || t('commerce.shop.featuredFallback') }}</span>
                <span aria-hidden="true">·</span>
                <span>{{ t('commerce.shop.modalPlatformGuarantee') }}</span>
              </div>
              <div class="checkout-refund-notice__row">
                <status-tag
                  :type="detail.product.refundable ? 'success' : 'warning'"
                  :variant="detail.product.refundable ? 'auto' : 'minimal'"
                  :label="
                    t(
                      detail.product.refundable
                        ? 'commerce.shop.refundableTag'
                        : 'commerce.shop.nonRefundableTag'
                    )
                  "
                />
                <span class="checkout-refund-notice__text">
                  {{
                    t(
                      detail.product.refundable
                        ? 'commerce.shop.refundableNoticeLine'
                        : 'commerce.shop.nonRefundableNoticeLine'
                    )
                  }}
                </span>
              </div>
            </div>
          </section>

          <section class="modal-checkout-col">
            <div v-if="directCheckout" class="checkout-panel">
              <div class="direct-cashier-head">
                <div class="direct-cashier-head__copy">
                  <h4 class="direct-cashier-head__title">
                    {{ t('commerce.directPay.checkout.cashierTitle') }}
                  </h4>
                  <p class="direct-cashier-head__subtitle saber-mono">
                    {{
                      t('commerce.directPay.checkout.cashierSubtitle', {
                        id: directCheckout.intent.id,
                      })
                    }}
                  </p>
                </div>
              </div>

              <recharge-cashier-panel
                mode="direct"
                :direct-checkout="directCheckout"
                :has-qr="directHasQr"
                :qr-value="directQrValue"
                :redirect-url="directRedirectUrl"
                :qr-unavailable="directQrUnavailable"
                :is-expired="directIsExpired"
                :poll-failed="directPollFailed"
                :poll-paused="directPollPaused"
                :auto-polling="directAutoPolling"
                :expires-at="directExpiresAt || directCheckout.intent.expires_at"
                :formatted-countdown="directFormattedCountdown"
                :can-cancel-order="canCancelDirectPurchase(directCheckout.intent)"
                :cancelling-order="directCancelling"
                :submitting="submitting"
                :status-type="directStateMeta.tagType"
                :status-label="directStateMeta.label"
                @open-cashier="emit('open-direct-cashier')"
                @cancel-direct-purchase="intent => emit('cancel-direct-purchase', intent)"
                @refresh-status="emit('refresh-direct-status')"
                @reset="emit('reset-direct-checkout')"
                @copy-order-id="copyDirectId"
                @view-direct-records="intent => emit('view-direct-records', intent)"
              />
            </div>

            <div v-else class="checkout-panel">
              <div class="checkout-price-hero">
                <h3 class="checkout-price-hero__title">{{ detail.product.name }}</h3>
                <div class="checkout-price-hero__row">
                  <div class="checkout-price-hero__total saber-mono">
                    <span class="checkout-price-hero__num">{{ formatBalanceMoney(quoteTotal) }}</span>
                    <span
                      v-if="upgradeOriginalPriceText"
                      class="checkout-price-hero__original"
                    >
                      {{ t('commerce.renewal.originalPriceLabel', { price: upgradeOriginalPriceText }) }}
                    </span>
                    <span v-else class="checkout-price-hero__unit">
                      {{ t('commerce.shop.unitPriceLabel') }}: {{ formatBalanceMoney(activeUnitPrice) }}
                    </span>
                  </div>
                  <div class="checkout-price-hero__tags">
                    <el-tag v-if="availabilityTag" :type="availabilityTag.type" size="small" effect="plain">
                      {{ availabilityTag.label }}
                    </el-tag>
                    <el-tooltip v-if="changedQuote" :content="changedQuote" placement="top">
                      <status-tag type="warning" :label="t('commerce.shop.quoteUpdatedTag')" />
                    </el-tooltip>
                  </div>
                </div>
              </div>

              <div v-if="isMultiSku" class="modal-sku-picker">
                <span class="modal-sku-picker__label">{{ t('commerce.shop.modalSelectSkuHint') }}</span>
                <div class="modal-sku-picker__grid" role="radiogroup">
                  <button
                    v-for="sku in detail.skus"
                    :key="sku.id"
                    type="button"
                    role="radio"
                    class="modal-sku-option"
                    :class="{ 'is-active': selected?.id === sku.id }"
                    :aria-checked="selected?.id === sku.id"
                    :disabled="Boolean(pending) || submitting || Boolean(directCheckout)"
                    @click="emit('select-sku', sku.id)"
                  >
                    <div class="modal-sku-option__thumb">
                      <product-cover-thumb
                        :cover-url="resolveEffectiveSkuCover(sku, detail.product)"
                        :delivery-type="detail.product.delivery_type"
                        :alt="sku.name"
                        size="fluid"
                        ratio="4/3"
                        frameless
                      />
                    </div>
                    <div class="modal-sku-option__info">
                      <span class="modal-sku-option__name">{{ sku.name }}</span>
                      <span class="modal-sku-option__price saber-mono">
                        {{ formatBalanceMoney(sku.points_price) }}
                      </span>
                    </div>
                  </button>
                </div>
              </div>

              <detail-section v-if="nodeNames.length" :columns="1" :divided="false">
                <field-value
                  :label="t('commerce.shop.vpnNodes', { count: nodeNames.length })"
                  :value="nodeNames.join(' · ')"
                />
              </detail-section>

              <div v-if="selected && canRedeem" class="checkout-qty-row">
                <span class="checkout-qty-row__label">{{ t('commerce.shop.quantityLabel') }}</span>
                <el-input-number
                  v-if="showQuantityStepper"
                  :model-value="quantity"
                  :min="1"
                  :max="maxQuantity"
                  :disabled="Boolean(pending) || submitting"
                  :precision="0"
                  size="small"
                  @update:model-value="val => emit('update:quantity', Number(val) || 1)"
                />
                <span v-else-if="isCard && maxQuantity <= 0" class="checkout-qty-row__fixed">
                  {{ t('commerce.shop.stockZero') }}
                </span>
                <span v-else class="checkout-qty-row__fixed">
                  {{ t('commerce.shop.limitOnePerOrder') }}
                </span>
              </div>

              <template v-if="isVpnPurchase">
                <p v-if="vpnQuoteLoading" class="vpn-preview-status" role="status">
                  {{ t('commerce.renewal.previewLoading') }}
                </p>
                <inline-hint
                  v-else-if="isPendingRenewalsBlocked"
                  tone="warning"
                  :text="t('commerce.renewal.pendingRenewalsMustRefund')"
                  :action-text="t('commerce.renewal.goToOrdersCancelRenewal')"
                  @action="emit('view-orders')"
                />
                <inline-hint
                  v-else-if="isDowngradePendingBlocked"
                  tone="warning"
                  :text="downgradePendingHintText"
                  :action-text="
                    canViewSubscriptions ? t('commerce.renewal.goToSubscriptionsHandle') : undefined
                  "
                  @action="emit('view-subscriptions')"
                />
                <inline-hint
                  v-else-if="isVpnAccountFrozenBlocked"
                  tone="danger"
                  :text="t('commerce.renewal.accountFrozen')"
                  :action-text="
                    canViewSubscriptions ? t('commerce.renewal.goToSubscriptionsHandle') : undefined
                  "
                  @action="emit('view-subscriptions')"
                />
                <el-alert
                  v-else-if="vpnQuoteFailed || vpnQuote?.reason"
                  :title="vpnQuoteFailed ? t('commerce.renewal.previewFailed') : purchaseReasonText(vpnQuote)"
                  type="warning"
                  :closable="false"
                  show-icon
                >
                  <div
                    v-if="
                      vpnQuote?.committed_until &&
                      ['plan_conflict', 'plan_change_scheduled'].includes(vpnQuote.reason ?? '')
                    "
                  >
                    {{ t('commerce.renewal.changeAfter', { date: formatEpoch(vpnQuote.committed_until) }) }}
                  </div>
                  <el-button link type="primary" :disabled="submitting || Boolean(pending)" @click="emit('refresh-vpn')">
                    {{ t('common.refresh') }}
                  </el-button>
                </el-alert>
                <div v-else-if="vpnQuote?.confirmation" class="vpn-preview-box">
                  <div class="vpn-preview-box__row">
                    <span>{{ t('commerce.renewal.versionAndQuota') }}</span>
                    <strong class="saber-mono">
                      {{
                        t('commerce.renewal.periodQuota', {
                          days: vpnQuote.duration_days,
                          quota: formatVpnAllowance(vpnQuote.quota_bytes),
                        })
                      }}
                    </strong>
                  </div>
                  <div v-if="vpnQuote.action === 'renew'" class="vpn-preview-box__row">
                    <span>{{ t('commerce.renewal.newExpiry') }}</span>
                    <strong class="saber-mono">
                      {{ formatEpoch(vpnQuote.renewed_expires_at ?? vpnQuote.expires_at) }}
                    </strong>
                  </div>
                  <template v-else-if="vpnQuote.action === 'upgrade' && vpnQuote.upgrade_credit">
                    <detail-section
                      :title="t('commerce.renewal.upgradeCreditTitle')"
                      :columns="2"
                      variant="plain"
                    >
                      <field-value
                        :label="t('commerce.renewal.originalPointsLabel')"
                        :value="
                          formatBalanceMoney(
                            vpnQuote.upgrade_credit.original_points ?? vpnQuote.points_price
                          )
                        "
                        mono
                      />
                      <field-value
                        :label="t('commerce.renewal.sourcePaidPointsLabel')"
                        :value="formatBalanceMoney(vpnQuote.upgrade_credit.source_paid_points)"
                        mono
                      />
                      <field-value
                        :label="t('commerce.renewal.timeRatioLabel')"
                        :value="formatBpsPercent(vpnQuote.upgrade_credit.time_ratio_bps)"
                        mono
                      />
                      <field-value
                        :label="t('commerce.renewal.trafficRatioLabel')"
                        :value="formatBpsPercent(vpnQuote.upgrade_credit.traffic_ratio_bps)"
                        mono
                      />
                      <field-value
                        :label="t('commerce.renewal.creditPointsLabel')"
                        :value="formatBalanceMoney(vpnQuote.upgrade_credit.credit_points)"
                        mono
                      />
                      <field-value
                        :label="t('commerce.renewal.payablePointsLabel')"
                        :value="
                          formatBalanceMoney(
                            vpnQuote.payable_points ??
                              vpnQuote.upgrade_credit.payable_points ??
                              vpnQuote.points_price
                          )
                        "
                        mono
                      />
                      <field-value
                        v-if="quoteExpiresAt > 0"
                        :label="t('commerce.renewal.quoteCountdownLabel')"
                        mono
                      >
                        <countdown-text
                          :expires-at="quoteExpiresAt"
                          :active="modelValue"
                          :expired-text="t('commerce.renewal.quoteExpiredBadge')"
                          @expired="quoteExpired = true"
                        />
                      </field-value>
                    </detail-section>
                    <inline-hint
                      v-if="quoteExpired"
                      tone="warning"
                      :text="t('commerce.renewal.upgradeQuoteExpiredHint')"
                      :action-text="t('commerce.renewal.refreshPreview')"
                      :action-loading="vpnQuoteLoading"
                      @action="emit('refresh-vpn')"
                    />
                    <div v-else-if="quoteExpiresAt > 0" class="vpn-preview-box__row">
                      <span>{{ t('commerce.renewal.quoteLockHint') }}</span>
                      <el-button
                        link
                        type="primary"
                        size="small"
                        :disabled="submitting || Boolean(pending)"
                        @click="emit('refresh-vpn')"
                      >
                        {{ t('commerce.renewal.refreshPreview') }}
                      </el-button>
                    </div>
                  </template>
                  <template v-else-if="vpnQuote.action === 'downgrade'">
                    <detail-section :columns="2" variant="plain">
                      <field-value
                        :label="t('commerce.renewal.downgradeEffectiveAt')"
                        :value="formatEpoch(vpnQuote.downgrade_effective_at ?? vpnQuote.starts_at)"
                        mono
                      />
                    </detail-section>
                    <inline-hint
                      tone="info"
                      :text="t('commerce.renewal.downgradeEffectiveHint')"
                    />
                  </template>
                </div>
              </template>

              <div v-if="canRedeem && selected" class="settlement-selector">
                <template v-if="isZeroPayableUpgrade">
                  <inline-hint
                    tone="success"
                    :text="t('commerce.renewal.zeroPayableUpgradeHint')"
                  />
                </template>
                <template v-else>
                  <div class="settlement-selector__label">
                    {{ t('commerce.directPay.checkout.payMethodLabel') }}
                  </div>

                  <el-empty
                    v-if="resolvedPolicy.orderedMethods.length === 0"
                    :image-size="48"
                    :description="t('commerce.shop.noPaymentMethodsAvailable')"
                  />

                  <template v-else>
                    <div class="settlement-options" role="radiogroup">
                    <button
                      v-for="option in resolvedPolicy.orderedMethods"
                      :key="option.method"
                      type="button"
                      role="radio"
                      class="settlement-option"
                      :class="{ 'settlement-option--active': settlementChoice === option.method }"
                      :aria-checked="settlementChoice === option.method"
                      :disabled="Boolean(pending) || submitting || isMethodOptionDisabled(option.method)"
                      @click="emit('update:settlementChoice', option.method)"
                    >
                      <span class="settlement-option__main">
                        <payment-brand-icon
                          v-if="option.method !== 'BALANCE'"
                          :channel="option.method"
                          size="sm"
                        />
                        <span class="settlement-option__name">
                          {{
                            option.method === 'BALANCE'
                              ? t('commerce.directPay.checkout.balanceMethod')
                              : option.method === 'WECHAT'
                                ? t('commerce.directPay.checkout.wechatDirectMethod')
                                : t('commerce.directPay.checkout.alipayDirectMethod')
                          }}
                        </span>
                        <el-tag
                          v-if="isMethodRecommended(option.method)"
                          size="small"
                          type="primary"
                          effect="light"
                        >
                          {{ t('commerce.shop.recommendedTag') }}
                        </el-tag>
                        <span
                          v-if="option.method === 'BALANCE' && balanceDefinitelyInsufficient"
                          class="settlement-option__warn"
                        >
                          {{ t('commerce.shop.balanceInsufficientOption') }}
                        </span>
                        <span
                          v-else-if="option.method === 'BALANCE' && projectedBalance !== null"
                          class="settlement-option__hint saber-mono"
                        >
                          {{ formatBalanceMoney(projectedBalance) }}
                        </span>
                      </span>
                      <span
                        class="settlement-option__dot"
                        :class="{ 'settlement-option__dot--active': settlementChoice === option.method }"
                        aria-hidden="true"
                      >
                        <el-icon v-if="settlementChoice === option.method"><Check /></el-icon>
                      </span>
                    </button>
                  </div>

                  <p
                    v-if="!resolvedPolicy.balancePayEnabled && hasDirectMethods"
                    class="settlement-direct-hint"
                  >
                    {{ t('commerce.shop.balanceDisabledHint') }}
                  </p>

                  <div v-if="showMixedToggle" class="settlement-mixed-toggle">
                    <el-checkbox
                      :model-value="useBalance"
                      :disabled="Boolean(pending) || submitting"
                      @update:model-value="val => emit('update:useBalance', Boolean(val))"
                    >
                      {{
                        t('commerce.directPay.checkout.useBalanceToggle', {
                          balance: formatBalanceMoney(mixedPreviewWhenEnabled.balancePoints),
                          cash: formatRechargeMoney(mixedPreviewWhenEnabled.cashFen),
                        })
                      }}
                    </el-checkbox>
                    <p v-if="!useBalance" class="settlement-mixed-toggle__hint">
                      {{
                        t('commerce.directPay.checkout.useBalanceUncheckedHint', {
                          cash: formatRechargeMoney(mixedBreakdown.cashFen),
                        })
                      }}
                    </p>
                  </div>

                  <p
                    v-else-if="
                      isDirectMethodSelected &&
                      !comboPayEnabled &&
                      availableBalanceBigInt > 0n &&
                      !balanceCoversAll
                    "
                    class="settlement-direct-hint"
                  >
                    {{ t('commerce.shop.comboDisabledHint') }}
                  </p>

                    <p v-else-if="isDirectMethodSelected" class="settlement-direct-hint">
                      {{ t('commerce.directPay.checkout.directPayHint') }}
                    </p>
                  </template>
                </template>
              </div>

              <div class="ledger-card">
                <div v-if="canViewBalance" class="ledger-card__row">
                  <span class="ledger-card__label">{{ t('commerce.shop.currentAvailable') }}</span>
                  <span class="ledger-card__balance">
                    <strong class="saber-mono">
                      {{
                        balanceLoading
                          ? t('commerce.shop.querying')
                          : balance
                            ? formatBalanceMoney(balance.available)
                            : t('commerce.shop.balanceUnavailable')
                      }}
                    </strong>
                    <el-button
                      link
                      type="primary"
                      size="small"
                      :disabled="balanceLoading || submitting"
                      @click="emit('refresh-balance')"
                    >
                      {{ t('commerce.shop.refreshPoints') }}
                    </el-button>
                  </span>
                </div>

                <template v-if="isDirectMethodSelected">
                  <div v-if="hasDeductedBalance" class="ledger-card__row">
                    <span class="ledger-card__label">{{ t('commerce.orders.balanceDeductedLabel') }}</span>
                    <strong class="ledger-card__deduct saber-mono">
                      -{{ formatBalanceMoney(mixedBreakdown.balancePoints) }}
                    </strong>
                  </div>
                  <div class="ledger-card__row ledger-card__row--total">
                    <span class="ledger-card__label">{{ t('commerce.orders.cashPaidLabel') }}</span>
                    <strong class="ledger-card__ok saber-mono">
                      {{ formatRechargeMoney(mixedBreakdown.cashFen) }}
                    </strong>
                  </div>
                </template>

                <template v-else-if="isBalanceMethodSelected">
                  <div class="ledger-card__row">
                    <span class="ledger-card__label">{{ t('commerce.shop.estimatedDeductLabel') }}</span>
                    <strong class="ledger-card__deduct saber-mono">
                      -{{ formatBalanceMoney(quoteTotal) }}
                    </strong>
                  </div>

                  <div
                    v-if="canViewBalance && projectedBalance !== null"
                    class="ledger-card__row ledger-card__row--total"
                  >
                    <span class="ledger-card__label">{{ t('commerce.shop.projectedBalanceLabel') }}</span>
                    <strong
                      class="saber-mono"
                      :class="pointsFeedback ? 'ledger-card__short' : 'ledger-card__ok'"
                    >
                      {{
                        pointsFeedback
                          ? t('commerce.shop.shortfallInline', {
                              shortfall: formatBalanceMoney(pointsShortfall(quoteTotal, balance?.available)),
                            })
                          : formatBalanceMoney(projectedBalance)
                      }}
                    </strong>
                  </div>
                </template>
              </div>

              <inline-hint
                v-if="isDirectMethodSelected && cashOutOfRange && directPayOptions"
                tone="danger"
                :text="
                  t('commerce.directPay.checkout.cashAmountOutOfRange', {
                    min: formatRechargeMoney(directPayOptions.min_amount_fen),
                    max: formatRechargeMoney(directPayOptions.max_amount_fen),
                  })
                "
              />

              <div
                v-if="
                  needsRecovery ||
                  redeemError ||
                  (resolvedPolicy.balancePayEnabled && !hasDirectMethods && pointsFeedback)
                "
                class="checkout-feedback"
                :class="{ 'checkout-feedback--error': !needsRecovery }"
                role="status"
              >
                <span>
                  {{
                    needsRecovery
                      ? directPendingRecovery
                        ? t('commerce.directPay.checkout.pendingRecoveryPrompt')
                        : t('commerce.shop.drawerRecoveryPrompt')
                      : redeemError || pointsFeedback
                  }}
                </span>
                <div
                  v-if="
                    !needsRecovery &&
                    resolvedPolicy.balancePayEnabled &&
                    !hasDirectMethods &&
                    pointsFeedback &&
                    (canRecharge || canViewBalance)
                  "
                  class="checkout-feedback__actions"
                >
                  <el-button
                    v-if="canRecharge"
                    type="primary"
                    size="small"
                    :disabled="submitting"
                    @click="emit('recharge')"
                  >
                    {{ t('commerce.recharge.rechargeNow') }}
                  </el-button>
                  <el-button
                    v-if="canViewBalance"
                    link
                    type="primary"
                    size="small"
                    @click="emit('view-assets')"
                  >
                    {{ t('commerce.shop.pointsLedgerLink') }}
                  </el-button>
                </div>
              </div>

              <div v-if="canRedeem && (selected || needsRecovery)" class="checkout-actions">
                <template v-if="needsRecovery">
                  <el-button
                    type="primary"
                    class="checkout-actions__full"
                    :loading="submitting"
                    @click="emit('retry-pending')"
                  >
                    {{
                      directPendingRecovery
                        ? t('commerce.directPay.checkout.resumePayment')
                        : t('commerce.shop.confirmPendingResult')
                    }}
                  </el-button>
                </template>

                <template v-else-if="isZeroPayableUpgrade">
                  <el-button
                    type="primary"
                    class="checkout-actions__full"
                    :disabled="!canConfirm || quoteExpired"
                    :loading="submitting"
                    @click="emit('confirm')"
                  >
                    {{ t('commerce.renewal.confirmZeroUpgrade') }}
                  </el-button>
                </template>

                <template v-else-if="isDirectMethodSelected">
                  <el-button
                    type="primary"
                    class="checkout-actions__full"
                    :disabled="!canConfirm || cashOutOfRange || quoteExpired"
                    :loading="submitting"
                    @click="emit('confirm')"
                  >
                    {{
                      t('commerce.directPay.checkout.payNowAmount', {
                        amount: formatRechargeMoney(mixedBreakdown.cashFen),
                      })
                    }}
                  </el-button>
                </template>

                <template v-else-if="isBalanceMethodSelected">
                  <el-button
                    type="primary"
                    class="checkout-actions__full"
                    :disabled="!canConfirm || quoteExpired"
                    :loading="submitting"
                    @click="emit('confirm')"
                  >
                    {{ primaryBalancePayLabel }}
                  </el-button>
                </template>

                <template v-else>
                  <el-button type="primary" class="checkout-actions__full" disabled>
                    {{ t('commerce.shop.redeemNow') }}
                  </el-button>
                </template>
              </div>
            </div>
          </section>
        </div>

        <section class="modal-details-section" :aria-label="t('commerce.shop.modalTabsAria')">
          <div class="modal-details-section__bar">
            <span class="modal-details-section__hint">
              {{ t('commerce.shop.modalFullWidthHint') }}
            </span>
          </div>

          <el-tabs v-model="activeTab" class="detail-tabs">
            <el-tab-pane name="detail" :label="t('commerce.shop.tabProductDetail')">
              <div class="detail-pane">
                <div class="detail-pane__block">
                  <div class="detail-pane__heading">{{ t('commerce.shop.descriptionTitle') }}</div>
                  <p v-if="detail.product.description" class="detail-pane__desc">
                    {{ detail.product.description }}
                  </p>
                  <p v-else class="detail-pane__empty">{{ t('commerce.shop.noDescription') }}</p>
                </div>

                <div
                  v-if="isCard && effectiveCardFormat.mode === 'structured'"
                  class="guide-link-preview"
                >
                  <span class="guide-link-preview__label">
                    {{ t('commerce.cardUsage.orderSnapshotFormatLabel') }}
                  </span>
                  <span class="guide-link-preview__url saber-mono">
                    {{ formatCardFormatSummary(effectiveCardFormat) }}
                  </span>
                </div>
              </div>
            </el-tab-pane>

            <el-tab-pane
              v-if="hasUsageTab"
              name="guide"
              :label="t('commerce.shop.tabUsageGuide')"
            >
              <div class="detail-pane">
                <ol v-if="usageSteps.length" class="guide-steps-list">
                  <li v-for="(step, idx) in usageSteps" :key="idx" class="guide-steps-list__item">
                    <span class="guide-steps-list__num">{{ idx + 1 }}</span>
                    <span>{{ step }}</span>
                  </li>
                </ol>

                <div v-if="directRedeemUrl" class="guide-link-preview">
                  <span class="guide-link-preview__label">{{ t('commerce.cardUsage.redeemEntryLabel') }}</span>
                  <div class="guide-link-preview__row">
                    <span class="guide-link-preview__url saber-mono">{{ directRedeemUrl }}</span>
                    <el-button
                      tag="a"
                      :href="directRedeemUrl"
                      target="_blank"
                      rel="noopener noreferrer"
                      link
                      type="primary"
                      size="small"
                    >
                      {{ t('commerce.cardUsage.openOfficialSite') }}
                    </el-button>
                  </div>
                </div>
              </div>
            </el-tab-pane>

            <el-tab-pane name="notice" :label="t('commerce.shop.tabExchangeNotice')">
              <div class="detail-pane">
                <div
                  class="notice-refund-banner"
                  :class="
                    detail.product.refundable
                      ? 'notice-refund-banner--ok'
                      : 'notice-refund-banner--warn'
                  "
                >
                  <status-tag
                    :type="detail.product.refundable ? 'success' : 'warning'"
                    :variant="detail.product.refundable ? 'auto' : 'minimal'"
                    :label="
                      t(
                        detail.product.refundable
                          ? 'commerce.shop.refundableTag'
                          : 'commerce.shop.nonRefundableTag'
                      )
                    "
                  />
                  <span class="notice-refund-banner__text">
                    {{
                      t(
                        detail.product.refundable
                          ? 'commerce.shop.refundableNoticeLine'
                          : 'commerce.shop.nonRefundableNoticeLine'
                      )
                    }}
                  </span>
                </div>
                <ul class="notice-list">
                  <li v-for="(line, idx) in noticeLines" :key="idx" class="notice-list__item">
                    {{ line }}
                  </li>
                </ul>
              </div>
            </el-tab-pane>
          </el-tabs>
        </section>
      </div>
    </template>

    <template v-if="activeStep === 3" #footer>
      <el-button plain @click="emit('view-orders')">
        {{ t('commerce.shop.viewMyOrders') }}
      </el-button>
      <el-button type="primary" @click="emit('update:modelValue', false)">
        {{ t('commerce.cardUsage.continueShopping') }}
      </el-button>
    </template>
  </app-dialog>
</template>

<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import { useI18n } from 'vue-i18n';
import { Check, Document, Download, Share } from '@element-plus/icons-vue';
import type {
  CheckoutMethodOption,
  CheckoutPaymentMethod,
  DefaultCheckoutMethod,
  DirectPayOptions,
  DirectPurchase,
  DirectPurchaseCheckout,
  PaymentMethod,
} from '@/api/commerce/payment';
import {
  getMyDelivery,
  getMyDownload,
  type Account,
  type CardFormat,
  type OrderDetail,
  type ProductDetail,
  type Sku,
  type VpnPurchasePreview,
} from '@/api/commerce/selfService';
import AppDialog from '@/components/app-dialog/main.vue';
import CountdownText from '@/components/countdown-text/main.vue';
import DetailSection from '@/components/detail-section/main.vue';
import FieldValue from '@/components/field-value/main.vue';
import InlineHint from '@/components/inline-hint/main.vue';
import StatusTag from '@/components/status-tag/main.vue';
import { copyWithToast } from '@/utils/clipboard';
import { showErrorMessage } from '@/utils/feedback';
import {
  composeEffectiveNotice,
  formatCardFormatSummary,
  normalizeCardFormat,
  parseNoticeLines,
  parseUsageSteps,
  resolveDirectRedeemUrl,
} from '../cardUsagePresentation';
import { entitlementItems, formatVpnAllowance } from '../entitlementPresentation';
import { formatRechargeMoney } from '../rechargePresentation';
import {
  canCancelDirectPurchase,
  computeMixedPayBreakdown,
  deliveryTypeMeta,
  directPurchaseStateMeta,
  formatBalanceMoney,
  formatBpsPercent,
  formatCardStockTag,
  formatEpoch,
  orderFulfillmentMeta,
  orderPaymentMethodMeta,
  parseBigIntSafe,
  pointsShortfall,
  purchaseActionText,
  purchaseReasonText,
  resolveCheckoutPaymentPolicy,
  resolveDefaultCheckoutMethod,
  resolveEffectiveSkuCover,
  resolveSafeCoverUrl,
  type MixedPayBreakdown,
} from '../selfServicePresentation';
import CardUseWorkspace from './card-use-workspace.vue';
import PaymentBrandIcon from './payment-brand-icon.vue';
import ProductCoverThumb from './product-cover-thumb.vue';
import RechargeCashierPanel from './recharge-cashier-panel.vue';

const props = withDefaults(
  defineProps<{
    modelValue: boolean;
    detail: ProductDetail | null;
    detailLoading: boolean;
    detailFailed: boolean;
    selected: Sku | null;
    categoryName: string;
    defaultNotice: string;
    quantity: number;
    maxQuantity: number;
    activeUnitPrice: string;
    quoteTotal: string;
    projectedBalance: string | null;
    balance: Account | null;
    balanceLoading: boolean;
    canViewBalance: boolean;
    canRecharge?: boolean;
    canRedeem: boolean;
    canDeliver: boolean;
    canViewSubscriptions: boolean;
    isVpnPurchase: boolean;
    vpnQuote: VpnPurchasePreview | null;
    vpnQuoteLoading: boolean;
    vpnQuoteFailed: boolean;
    pointsFeedback: string;
    redeemError: string;
    redeemErrorCode?: number;
    changedQuote: string;
    pending: boolean;
    needsRecovery: boolean;
    submitting: boolean;
    canConfirm: boolean;
    completedOrder: OrderDetail | null;
    directPayOptions?: DirectPayOptions | null;
    balancePayEnabled?: boolean;
    comboPayEnabled?: boolean;
    defaultMethod?: DefaultCheckoutMethod;
    orderedMethods?: CheckoutMethodOption[];
    settlementChoice?: CheckoutPaymentMethod | '';
    useBalance?: boolean;
    mixedBreakdown?: MixedPayBreakdown;
    cashOutOfRange?: boolean;
    directCheckout?: DirectPurchaseCheckout | null;
    directHasQr?: boolean;
    directQrValue?: string;
    directRedirectUrl?: string;
    directQrUnavailable?: boolean;
    directIsExpired?: boolean;
    directPollFailed?: boolean;
    directPollPaused?: boolean;
    directAutoPolling?: boolean;
    directExpiresAt?: string;
    directFormattedCountdown?: string;
    directCancelling?: boolean;
    directPendingRecovery?: boolean;
  }>(),
  {
    canRecharge: false,
    redeemErrorCode: 0,
    directPayOptions: null,
    balancePayEnabled: undefined,
    comboPayEnabled: undefined,
    defaultMethod: undefined,
    orderedMethods: undefined,
    settlementChoice: 'BALANCE',
    useBalance: true,
    mixedBreakdown: () => ({ balancePoints: '0', cashFen: '0', mode: 'BALANCE' }),
    cashOutOfRange: false,
    directCheckout: null,
    directHasQr: false,
    directQrValue: '',
    directRedirectUrl: '',
    directQrUnavailable: false,
    directIsExpired: false,
    directPollFailed: false,
    directPollPaused: false,
    directAutoPolling: false,
    directExpiresAt: '',
    directFormattedCountdown: '',
    directCancelling: false,
    directPendingRecovery: false,
  }
);

const emit = defineEmits<{
  'update:modelValue': [visible: boolean];
  'update:quantity': [qty: number];
  'update:settlementChoice': [choice: CheckoutPaymentMethod | ''];
  'update:useBalance': [value: boolean];
  'select-sku': [skuId: string];
  retry: [];
  close: [];
  confirm: [];
  'retry-pending': [];
  'refresh-balance': [];
  'refresh-vpn': [];
  recharge: [];
  'view-assets': [];
  'view-orders': [];
  'view-subscriptions': [];
  'usage-updated': [payload: { orderId: string; cardUsedCount: number }];
  'open-direct-cashier': [];
  'cancel-direct-purchase': [intent: DirectPurchase];
  'refresh-direct-status': [];
  'reset-direct-checkout': [];
  'view-direct-records': [intent?: DirectPurchase];
}>();

const { t } = useI18n();

const activeTab = ref<'detail' | 'guide' | 'notice'>('detail');
const fileDownloading = ref(false);
const quoteExpired = ref(false);

const quoteExpiresAt = computed(
  () => props.vpnQuote?.quote_expires_at ?? props.vpnQuote?.upgrade_credit?.quote_expires_at ?? 0
);
watch(
  [() => props.modelValue, quoteExpiresAt] as const,
  ([open, expiresAt]) => {
    quoteExpired.value = Boolean(open && expiresAt > 0 && Date.now() >= expiresAt * 1000);
  },
  { immediate: true }
);
const isUpgradePurchase = computed(
  () => props.isVpnPurchase && props.vpnQuote?.action === 'upgrade' && !props.vpnQuote?.reason
);
const isZeroPayableUpgrade = computed(
  () =>
    isUpgradePurchase.value &&
    (props.vpnQuote?.payable_points ?? props.vpnQuote?.upgrade_credit?.payable_points) === '0'
);
const isPendingRenewalsBlocked = computed(
  () => props.vpnQuote?.reason === 'pending_renewals_must_refund' || props.redeemErrorCode === 48241
);
const isDowngradePendingBlocked = computed(
  () => props.vpnQuote?.reason === 'downgrade_pending' || props.redeemErrorCode === 48242
);
const isVpnAccountFrozenBlocked = computed(
  () => props.vpnQuote?.reason === 'account_frozen' || props.redeemErrorCode === 48246
);
const downgradePendingHintText = computed(() => {
  const effectiveAt =
    props.vpnQuote?.pending_downgrade_starts_at ?? props.vpnQuote?.committed_until;
  return effectiveAt
    ? t('commerce.renewal.downgradePendingWithDate', { date: formatEpoch(effectiveAt) })
    : t('commerce.renewal.downgradePending');
});
const upgradeOriginalPriceText = computed(() => {
  if (!isUpgradePurchase.value) return '';
  const credit = parseBigIntSafe(props.vpnQuote?.upgrade_credit?.credit_points) ?? 0n;
  if (credit <= 0n) return '';
  const orig = props.vpnQuote?.upgrade_credit?.original_points ?? props.vpnQuote?.points_price;
  return orig ? formatBalanceMoney(orig) : '';
});

const activeStep = computed<1 | 2 | 3>(() => {
  if (props.completedOrder) return 3;
  if (props.directCheckout) return 2;
  return 1;
});

const stepItems = computed(() => [
  { step: 1 as const, label: t('commerce.shop.stepDetails') },
  { step: 2 as const, label: t('commerce.shop.stepConfirm') },
  { step: 3 as const, label: t('commerce.shop.stepUseNow') },
]);

const isCard = computed(() => props.detail?.product.delivery_type === 'CARD');
const isService = computed(() => props.detail?.product.delivery_type === 'SERVICE');
const isMultiSku = computed(() => (props.detail?.skus?.length ?? 0) > 1);
const nodeNames = computed(() => props.selected?.entitlement_version?.node_names ?? []);
const showQuantityStepper = computed(() => isCard.value && props.maxQuantity > 1);

const activeCoverUrl = computed(() =>
  resolveEffectiveSkuCover(props.selected, props.detail?.product)
);
const activeSkuHasOwnCover = computed(() =>
  Boolean(resolveSafeCoverUrl(props.selected?.cover_url))
);

const displayTitle = computed(() => {
  if (!props.detail) return '';
  const skuCount = props.detail.skus?.length ?? 0;
  if (skuCount > 1 && props.selected?.name) {
    return `${props.detail.product.name} · ${props.selected.name}`;
  }
  return props.detail.product.name;
});

const modalTitle = computed(() => {
  if (activeStep.value === 3) return t('commerce.shop.stepUseNow');
  return displayTitle.value || t('commerce.shop.checkoutTitle');
});

const modalSubtitle = computed(() => {
  if (activeStep.value === 3 && props.completedOrder) {
    return `${props.completedOrder.item.product_name} · ${props.completedOrder.order.order_no}`;
  }
  return props.detail ? t('commerce.shop.checkoutSubtitle') : undefined;
});

const highlights = computed(() => props.detail?.product.highlights ?? []);
const usageSteps = computed(() => {
  if (props.selected) {
    if (props.selected.effective_usage_guide !== undefined) {
      return parseUsageSteps(props.selected.effective_usage_guide);
    }
    if (props.selected.usage_guide_mode === 'custom') {
      return parseUsageSteps(props.selected.usage_guide);
    }
    return parseUsageSteps(props.detail?.product.usage_guide);
  }
  return isMultiSku.value ? [] : parseUsageSteps(props.detail?.product.usage_guide);
});
const directRedeemUrl = computed(() => {
  if (!isCard.value) return '';
  if (props.selected) {
    if (props.selected.effective_redeem_url !== undefined) {
      return resolveDirectRedeemUrl(props.selected.effective_redeem_url);
    }
    return resolveDirectRedeemUrl(
      props.selected.redeem_url?.trim() || props.detail?.product.redeem_url
    );
  }
  return isMultiSku.value ? '' : resolveDirectRedeemUrl(props.detail?.product.redeem_url);
});
const effectiveCardFormat = computed<CardFormat>(() => {
  if (!isCard.value) return { mode: 'plain', delimiter: '', fields: [] };
  if (props.selected) {
    if (props.selected.effective_card_format) {
      return normalizeCardFormat(props.selected.effective_card_format);
    }
    if (props.selected.card_format_mode === 'custom') {
      return normalizeCardFormat(props.selected.card_format);
    }
    return normalizeCardFormat(props.detail?.product.card_format);
  }
  return isMultiSku.value
    ? { mode: 'plain', delimiter: '', fields: [] }
    : normalizeCardFormat(props.detail?.product.card_format);
});
const hasUsageTab = computed(() => usageSteps.value.length > 0 || Boolean(directRedeemUrl.value));

const effectiveNotice = computed(() => {
  const product = props.detail?.product;
  const fallbackDefault = props.defaultNotice || t('commerce.shop.defaultNoticeFallback');
  if (!product) return fallbackDefault;
  const productNotice = product.effective_exchange_notice?.trim()
    ? product.effective_exchange_notice
    : composeEffectiveNotice(product.notice_mode, product.exchange_notice, fallbackDefault);

  if (props.selected) {
    if (
      props.selected.effective_exchange_notice !== undefined &&
      props.selected.effective_exchange_notice.trim() !== ''
    ) {
      return props.selected.effective_exchange_notice;
    }
    if (props.selected.notice_mode === 'override') {
      return (props.selected.exchange_notice ?? '').trim() || productNotice;
    }
    if (props.selected.notice_mode === 'prepend') {
      return composeEffectiveNotice('prepend', props.selected.exchange_notice, productNotice);
    }
  }
  return productNotice;
});
const noticeLines = computed(() => parseNoticeLines(effectiveNotice.value));

const availabilityTag = computed(() => {
  const sku = props.selected;
  if (!sku) return null;
  if (isCard.value) {
    return formatCardStockTag(sku);
  }
  if (isService.value) {
    if (!sku.redeemable || props.vpnQuote?.reason) {
      return { label: t('commerce.shop.unavailable'), type: 'warning' as const };
    }
    return { label: purchaseActionText(props.vpnQuote), type: 'primary' as const };
  }
  return { label: t('commerce.shop.fileImmediateDownload'), type: 'info' as const };
});

const resolvedPolicy = computed(() => {
  const hasExplicitOverrides =
    props.balancePayEnabled !== undefined ||
    props.comboPayEnabled !== undefined ||
    props.defaultMethod !== undefined ||
    props.orderedMethods !== undefined;
  if (!props.directPayOptions && !hasExplicitOverrides) {
    return resolveCheckoutPaymentPolicy(null);
  }
  const baseOptions: DirectPayOptions = props.directPayOptions ?? {
    enabled: (props.orderedMethods ?? []).some(
      item => item.enabled && item.method !== 'BALANCE'
    ),
    methods: (props.orderedMethods ?? [])
      .filter(
        (item): item is CheckoutMethodOption & { method: PaymentMethod } =>
          item.enabled && (item.method === 'WECHAT' || item.method === 'ALIPAY')
      )
      .map(item => item.method),
    min_amount_fen: '1',
    max_amount_fen: '100000000',
    points_per_yuan: '100',
  };
  return resolveCheckoutPaymentPolicy({
    ...baseOptions,
    ...(props.balancePayEnabled !== undefined
      ? { balance_pay_enabled: props.balancePayEnabled }
      : {}),
    ...(props.comboPayEnabled !== undefined
      ? { combo_pay_enabled: props.comboPayEnabled }
      : {}),
    ...(props.defaultMethod !== undefined ? { default_method: props.defaultMethod } : {}),
    ...(props.orderedMethods !== undefined ? { ordered_methods: props.orderedMethods } : {}),
  });
});

const comboPayEnabled = computed(() => resolvedPolicy.value.comboPayEnabled);
const hasDirectMethods = computed(() => resolvedPolicy.value.enabledDirectMethods.length > 0);
const isDirectMethodSelected = computed(
  () => props.settlementChoice === 'WECHAT' || props.settlementChoice === 'ALIPAY'
);
const isBalanceMethodSelected = computed(() => props.settlementChoice === 'BALANCE');

const parsedBalance = computed(() => parseBigIntSafe(props.balance?.available));
const balanceKnown = computed(() => parsedBalance.value !== null);

const availableBalanceBigInt = computed(() =>
  parsedBalance.value !== null && parsedBalance.value > 0n ? parsedBalance.value : 0n
);

const totalQuoteBigInt = computed(() => {
  const parsed = parseBigIntSafe(props.quoteTotal);
  return parsed !== null && parsed > 0n ? parsed : 0n;
});

const balanceCoversAll = computed(
  () => totalQuoteBigInt.value > 0n && availableBalanceBigInt.value >= totalQuoteBigInt.value
);

const balanceDefinitelyInsufficient = computed(
  () =>
    balanceKnown.value &&
    totalQuoteBigInt.value > 0n &&
    availableBalanceBigInt.value < totalQuoteBigInt.value
);

const recommendedMethod = computed(() =>
  resolveDefaultCheckoutMethod(
    resolvedPolicy.value,
    balanceKnown.value
      ? balanceCoversAll.value
      : resolvedPolicy.value.defaultMethod === 'BALANCE'
  )
);

const isMethodOptionDisabled = (method: CheckoutPaymentMethod): boolean =>
  method === 'BALANCE' && balanceDefinitelyInsufficient.value;

const isMethodRecommended = (method: CheckoutPaymentMethod): boolean =>
  !isMethodOptionDisabled(method) && recommendedMethod.value === method;

const showMixedToggle = computed(
  () =>
    comboPayEnabled.value &&
    isDirectMethodSelected.value &&
    totalQuoteBigInt.value > 0n &&
    availableBalanceBigInt.value > 0n &&
    availableBalanceBigInt.value < totalQuoteBigInt.value
);

const mixedPreviewWhenEnabled = computed(() =>
  computeMixedPayBreakdown(props.quoteTotal, props.balance?.available, true)
);

const hasDeductedBalance = computed(() => {
  const parsed = parseBigIntSafe(props.mixedBreakdown.balancePoints);
  return parsed !== null && parsed > 0n;
});

const directStateMeta = computed(() =>
  directPurchaseStateMeta(props.directCheckout?.intent.intent_state)
);

const completedPaymentMeta = computed(() => orderPaymentMethodMeta(props.completedOrder?.order));

const copyDirectId = (id: string) => {
  void copyWithToast(id, { successMessage: t('commerce.orders.orderNoCopied') });
};

const primaryBalancePayLabel = computed(() => {
  if (props.quoteTotal === '—') return t('commerce.shop.redeemNow');
  return t('commerce.shop.payByBalanceBtn', { amount: formatBalanceMoney(props.quoteTotal) });
});

const completedStatusMeta = computed(() =>
  orderFulfillmentMeta(props.completedOrder?.order, true)
);
const completedSnapshotItems = computed(() =>
  props.completedOrder?.fulfillment
    ? entitlementItems(props.completedOrder.fulfillment.entitlement_version)
    : []
);
const completedGuideSteps = computed(() =>
  parseUsageSteps(props.completedOrder?.item.usage_guide)
);

watch(
  () => [props.modelValue, props.detail?.product.id] as const,
  ([open]) => {
    activeTab.value = 'detail';
    if (!open) return;
  }
);

watch(
  () => props.selected?.id,
  () => {
    if (activeTab.value === 'guide' && !hasUsageTab.value) {
      activeTab.value = 'detail';
    }
  }
);

watch(hasUsageTab, available => {
  if (!available && activeTab.value === 'guide') {
    activeTab.value = 'detail';
  }
});

const handleCopyShareLink = async () => {
  if (!props.detail) return;
  const url = new URL(window.location.href);
  url.searchParams.set('product', props.detail.product.id);
  if ((props.detail.skus?.length ?? 0) > 1 && props.selected?.id) {
    url.searchParams.set('sku', props.selected.id);
  } else {
    url.searchParams.delete('sku');
  }
  await copyWithToast(url.toString(), t('commerce.shop.shareLinkCopied'));
};

const copyOrderNo = async () => {
  const orderNo = props.completedOrder?.order.order_no;
  if (!orderNo) return;
  await copyWithToast(orderNo, t('commerce.orders.orderNoCopied'));
};

const handleDownloadCompletedFile = async () => {
  const orderId = props.completedOrder?.order.id;
  if (!orderId || !props.canDeliver || fileDownloading.value) return;
  fileDownloading.value = true;
  try {
    const delivery = await getMyDelivery(orderId);
    const unit = delivery.records?.find(item => item.entitlement_id);
    if (!unit?.entitlement_id) {
      showErrorMessage(t('commerce.orders.deliveryLoadFailed'));
      return;
    }
    const res = await getMyDownload(unit.entitlement_id);
    const parsed = new URL(res.url, window.location.origin);
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
      window.open(parsed.href, '_blank', 'noopener,noreferrer');
    } else {
      showErrorMessage(t('commerce.orders.invalidDownloadUrl'));
    }
  } catch {
    return;
  } finally {
    fileDownloading.value = false;
  }
};

defineExpose({
  activeTab,
  usageSteps,
  directRedeemUrl,
  noticeLines,
  effectiveCardFormat,
});
</script>

<style scoped lang="scss">
@use '@/views/commerce/styles/cover-tokens';

.modal-category-tag {
  color: var(--saber-text-tertiary);
  font-size: var(--saber-font-size-xs);
}

.modal-stepper {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: var(--saber-space-2);
  padding: var(--saber-space-3);
  margin-bottom: var(--saber-space-4);
  border: 1px solid var(--saber-border);
  border-radius: var(--saber-radius-surface);
  background: var(--saber-surface-muted);
}

.modal-stepper__item {
  display: flex;
  align-items: center;
  gap: var(--saber-space-2);
  color: var(--saber-text-tertiary);
  font-size: var(--saber-font-size-xs);
  font-weight: 500;
}

.modal-stepper__item--active {
  color: var(--saber-accent-text);
  font-weight: 600;
}

.modal-stepper__item--done {
  color: var(--saber-status-success-text);
}

.modal-stepper__dot {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: var(--saber-space-5);
  height: var(--saber-space-5);
  flex-shrink: 0;
  border-radius: var(--saber-radius-round);
  border: 1px solid var(--saber-border-strong);
  background: var(--saber-surface);
  font-size: var(--saber-font-size-xs);
}

.modal-stepper__item--active .modal-stepper__dot {
  border-color: var(--el-color-primary);
  background: var(--el-color-primary);
  color: var(--saber-text-on-accent);
}

.modal-stepper__item--done .modal-stepper__dot {
  border-color: var(--el-color-success);
  background: var(--el-color-success);
  color: var(--saber-text-on-accent);
}

.modal-plan-a {
  display: grid;
  gap: var(--saber-space-5);
}

.modal-hero-grid {
  display: grid;
  grid-template-columns: minmax(0, 44fr) minmax(0, 56fr);
  gap: var(--saber-space-5);
  align-items: start;
}

.modal-visual-col,
.modal-checkout-col {
  display: grid;
  gap: var(--saber-space-3);
  min-width: 0;
}

.modal-cover-stage {
  overflow: hidden;
  border: 1px solid var(--saber-border);
  border-radius: var(--saber-radius-overlay);
  background: var(--saber-commerce-cover-surface);
}

.modal-cover-stage__footer {
  position: absolute;
  left: var(--saber-space-2);
  right: var(--saber-space-2);
  bottom: var(--saber-space-2);
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: var(--saber-space-2);
  pointer-events: none;
}

.modal-cover-badge {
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
}

.modal-cover-badge--name {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.modal-sku-picker {
  display: grid;
  gap: var(--saber-space-2);
}

.modal-sku-picker__label {
  font-size: var(--saber-font-size-xs);
  font-weight: 600;
  color: var(--saber-text-secondary);
}

.modal-sku-picker__grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: var(--saber-space-2);
}

.modal-sku-option {
  display: flex;
  align-items: center;
  gap: var(--saber-space-2);
  min-width: 0;
  padding: var(--saber-space-2);
  border: 1px solid var(--saber-border);
  border-radius: var(--saber-radius-surface);
  background: var(--saber-surface);
  color: var(--saber-text-primary);
  text-align: left;
  cursor: pointer;
  transition:
    border-color var(--saber-motion-fast) ease,
    background-color var(--saber-motion-fast) ease,
    box-shadow var(--saber-motion-fast) ease;
}

.modal-sku-option:hover:not(:disabled) {
  border-color: var(--el-color-primary-light-5);
}

.modal-sku-option.is-active {
  border-color: var(--saber-commerce-cover-thumb-active-border);
  background: var(--saber-accent-soft);
  box-shadow: var(--saber-commerce-cover-thumb-active-ring);
}

.modal-sku-option:disabled {
  opacity: 0.6;
  cursor: not-allowed;
}

.modal-sku-option__thumb {
  width: var(--saber-space-9);
  aspect-ratio: 4 / 3;
  flex-shrink: 0;
  overflow: hidden;
  border: 1px solid var(--saber-border);
  border-radius: var(--saber-radius-xs);
  background: var(--saber-commerce-cover-surface);
}

.modal-sku-option__info {
  display: grid;
  gap: var(--saber-space-1);
  min-width: 0;
  flex: 1 1 auto;
}

.modal-sku-option__name {
  color: var(--saber-text-primary);
  font-size: var(--saber-font-size-xs);
  font-weight: 500;
  line-height: var(--saber-line-height-tight);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.modal-sku-option.is-active .modal-sku-option__name {
  font-weight: 600;
}

.modal-sku-option__price {
  color: var(--saber-text-secondary);
  font-size: var(--saber-font-size-xs);
  line-height: var(--saber-line-height-tight);
}

.modal-sku-option.is-active .modal-sku-option__price {
  color: var(--saber-accent-text);
  font-weight: 600;
}

.modal-details-section {
  position: relative;
  display: grid;
  gap: var(--saber-space-2);
  padding: var(--saber-space-4);
  border: 1px solid var(--saber-border);
  border-radius: var(--saber-radius-surface);
  background: var(--saber-surface-muted);
}

.modal-details-section__bar {
  display: flex;
  justify-content: flex-end;
}

.modal-details-section__hint {
  color: var(--saber-text-tertiary);
  font-size: var(--saber-font-size-xs);
}

.detail-pane {
  display: grid;
  gap: var(--saber-space-4);
  padding-top: var(--saber-space-2);
}

.detail-pane__block {
  display: grid;
  gap: var(--saber-space-2);
}

.detail-pane__heading {
  font-size: var(--saber-font-size-xs);
  font-weight: 600;
  color: var(--saber-text-tertiary);
}

.highlights-pills {
  display: flex;
  flex-wrap: wrap;
  gap: var(--saber-space-2);
}

.highlight-pill {
  display: inline-flex;
  align-items: center;
  gap: var(--saber-space-1);
  padding: var(--saber-space-1) var(--saber-space-2);
  border: 1px solid var(--saber-border);
  border-radius: var(--saber-radius-control);
  background: var(--saber-surface-muted);
  color: var(--saber-text-secondary);
  font-size: var(--saber-font-size-xs);
}

.highlight-pill__icon {
  color: var(--saber-status-success-text);
}

.detail-pane__desc {
  margin: 0;
  color: var(--saber-text-secondary);
  font-size: var(--saber-font-size-sm);
  line-height: var(--saber-line-height-relaxed);
  white-space: pre-line;
  overflow-wrap: anywhere;
}

.detail-pane__empty {
  margin: 0;
  color: var(--saber-text-tertiary);
  font-size: var(--saber-font-size-sm);
}

.guide-steps-list {
  margin: 0;
  padding: 0;
  list-style: none;
  display: grid;
  gap: var(--saber-space-2);
}

.guide-steps-list__item {
  display: grid;
  grid-template-columns: var(--saber-space-5) minmax(0, 1fr);
  align-items: start;
  gap: var(--saber-space-2);
  color: var(--saber-text-secondary);
  font-size: var(--saber-font-size-sm);
  line-height: var(--saber-line-height-normal);
}

.guide-steps-list__num {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: var(--saber-space-5);
  height: var(--saber-space-5);
  border-radius: var(--saber-radius-round);
  background: var(--el-color-primary-light-9);
  color: var(--saber-accent-text);
  font-size: var(--saber-font-size-xs);
  font-weight: 600;
}

.guide-link-preview {
  display: grid;
  gap: var(--saber-space-1);
  padding: var(--saber-space-3);
  border: 1px solid var(--saber-border);
  border-radius: var(--saber-radius-control);
  background: var(--saber-surface);
}

.guide-link-preview__label {
  font-size: var(--saber-font-size-xs);
  color: var(--saber-text-tertiary);
}

.guide-link-preview__row {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: var(--saber-space-2);
}

.guide-link-preview__url {
  font-size: var(--saber-font-size-xs);
  color: var(--saber-text-secondary);
  word-break: break-all;
}

.notice-list {
  margin: 0;
  padding-left: var(--saber-space-4);
  display: grid;
  gap: var(--saber-space-2);
  color: var(--saber-text-secondary);
  font-size: var(--saber-font-size-sm);
  line-height: var(--saber-line-height-normal);
}

.notice-refund-banner {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--saber-space-2);
  padding: var(--saber-space-2) var(--saber-space-3);
  border: 1px solid var(--saber-border);
  border-radius: var(--saber-radius-control);
  background: var(--saber-surface);
  font-size: var(--saber-font-size-xs);
  line-height: var(--saber-line-height-normal);
}

.checkout-refund-notice {
  display: grid;
  gap: var(--saber-space-2);
  padding: var(--saber-space-3);
  border: 1px solid var(--saber-border);
  border-radius: var(--saber-radius-surface);
  background: var(--saber-surface);
  font-size: var(--saber-font-size-xs);
  line-height: var(--saber-line-height-normal);
}

.checkout-refund-notice__meta {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--saber-space-1);
  color: var(--saber-text-tertiary);
}

.checkout-refund-notice__row {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--saber-space-2);
}

.notice-refund-banner--warn,
.checkout-refund-notice--warn {
  border-color: var(--saber-border);
  border-left: 3px solid var(--saber-status-warning-dot);
  background: var(--saber-status-warning-soft);
}

.notice-refund-banner--ok,
.checkout-refund-notice--ok {
  border-color: var(--saber-border);
  background: var(--saber-surface-muted);
}

.notice-refund-banner__text,
.checkout-refund-notice__text {
  color: var(--saber-text-primary);
  flex: 1 1 180px;
}

.checkout-panel {
  display: grid;
  gap: var(--saber-space-3);
  padding: var(--saber-space-4);
  border: 1px solid var(--saber-border);
  border-radius: var(--saber-radius-surface);
  background: var(--saber-surface-muted);
}

.checkout-price-hero {
  display: grid;
  gap: var(--saber-space-2);
  padding-bottom: var(--saber-space-3);
  border-bottom: 1px solid var(--saber-border);
}

.checkout-price-hero__title {
  margin: 0;
  color: var(--saber-text-primary);
  font-size: var(--saber-font-size-md);
  font-weight: 600;
  line-height: var(--saber-line-height-tight);
  overflow-wrap: anywhere;
}

.checkout-price-hero__row {
  display: flex;
  flex-wrap: wrap;
  align-items: baseline;
  justify-content: space-between;
  gap: var(--saber-space-2);
}

.checkout-price-hero__total {
  display: flex;
  flex-wrap: wrap;
  align-items: baseline;
  gap: var(--saber-space-2);
}

.checkout-price-hero__num {
  font-size: var(--saber-font-size-3xl);
  font-weight: 700;
  line-height: var(--saber-line-height-tight);
  color: var(--saber-text-primary);
}

.checkout-price-hero__unit {
  font-size: var(--saber-font-size-xs);
  color: var(--saber-text-secondary);
}

.checkout-price-hero__original {
  font-size: var(--saber-font-size-xs);
  color: var(--saber-text-tertiary);
  text-decoration: line-through;
}

.checkout-price-hero__tags {
  display: inline-flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--saber-space-1);
}

.checkout-qty-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--saber-space-2);
}

.checkout-qty-row__label {
  font-size: var(--saber-font-size-sm);
  color: var(--saber-text-secondary);
}

.checkout-qty-row__fixed {
  font-size: var(--saber-font-size-xs);
  color: var(--saber-text-tertiary);
}

.vpn-preview-status {
  margin: 0;
  font-size: var(--saber-font-size-xs);
  color: var(--saber-text-secondary);
}

.vpn-preview-box {
  display: grid;
  gap: var(--saber-space-2);
  padding: var(--saber-space-3);
  border: 1px solid var(--saber-border);
  border-radius: var(--saber-radius-control);
  background: var(--saber-surface);
}

.vpn-preview-box__row {
  display: flex;
  flex-wrap: wrap;
  justify-content: space-between;
  gap: var(--saber-space-2);
  font-size: var(--saber-font-size-xs);
  color: var(--saber-text-secondary);
}

.vpn-preview-box__row strong {
  color: var(--saber-text-primary);
}

.ledger-card {
  display: grid;
  gap: var(--saber-space-2);
  padding: var(--saber-space-3);
  border: 1px solid var(--saber-border);
  border-radius: var(--saber-radius-control);
  background: var(--saber-surface);
}

.ledger-card__row {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: var(--saber-space-2);
  padding: var(--saber-space-1) var(--saber-space-2);
  border-radius: var(--saber-radius-xs);
  transition: background-color var(--saber-motion-fast) ease;
}

.ledger-card__row--total {
  padding-top: var(--saber-space-2);
  border-top: 1px solid var(--saber-border);
}

.ledger-card__label {
  font-size: var(--saber-font-size-xs);
  color: var(--saber-text-secondary);
}

.ledger-card__balance {
  display: inline-flex;
  align-items: center;
  gap: var(--saber-space-1);
}

.ledger-card__deduct {
  color: var(--saber-text-primary);
}

.ledger-card__ok {
  color: var(--saber-status-success-text);
}

.ledger-card__short {
  color: var(--saber-status-danger-text);
}

.checkout-feedback {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: var(--saber-space-2);
  font-size: var(--saber-font-size-xs);
  color: var(--saber-text-secondary);
}

.checkout-feedback--error {
  color: var(--saber-status-danger-text);
}

.checkout-feedback__actions {
  display: inline-flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--saber-space-2);
}

.checkout-feedback__actions .el-button + .el-button {
  margin-left: 0;
}

.checkout-actions {
  display: grid;
  gap: var(--saber-space-2);
}

.checkout-actions__full {
  width: 100%;
}

.post-order-banner {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: var(--saber-space-3);
  padding: var(--saber-space-4);
  margin-bottom: var(--saber-space-4);
  border: 1px solid var(--saber-border);
  border-radius: var(--saber-radius-control);
  background: var(--saber-surface-muted);
}

.post-order-banner__main {
  display: flex;
  align-items: center;
  gap: var(--saber-space-3);
  min-width: 0;
}

.post-order-banner__badge {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: var(--saber-control-height-small);
  height: var(--saber-control-height-small);
  flex-shrink: 0;
  border-radius: var(--saber-radius-round);
  background: var(--saber-status-success-soft);
  color: var(--saber-status-success-text);
}

.post-order-banner__body {
  display: grid;
  gap: var(--saber-space-1);
}

.post-order-banner__title {
  font-size: var(--saber-font-size-base);
  font-weight: 600;
  color: var(--saber-text-primary);
}

.post-order-banner__meta {
  font-size: var(--saber-font-size-xs);
  color: var(--saber-text-secondary);
}

.post-order-banner__breakdown {
  font-size: var(--saber-font-size-xs);
  color: var(--saber-text-secondary);
  font-weight: 500;
}

.direct-cashier-head {
  display: grid;
  gap: var(--saber-space-1);
}

.direct-cashier-head__copy {
  display: grid;
  gap: var(--saber-space-1);
}

.direct-cashier-head__title {
  margin: 0;
  color: var(--saber-text-primary);
  font-size: var(--saber-font-size-base);
  font-weight: 600;
}

.direct-cashier-head__subtitle {
  margin: 0;
  color: var(--saber-text-secondary);
  font-size: var(--saber-font-size-xs);
  word-break: break-all;
}

.settlement-selector {
  display: grid;
  gap: var(--saber-space-2);
}

.settlement-selector__label {
  font-size: var(--saber-font-size-xs);
  font-weight: 600;
  color: var(--saber-text-secondary);
}

.settlement-options {
  display: grid;
  gap: var(--saber-space-2);
}

.settlement-option {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--saber-space-2);
  width: 100%;
  padding: var(--saber-space-2) var(--saber-space-3);
  border: 1px solid var(--saber-border);
  border-radius: var(--saber-radius-control);
  background: var(--saber-surface);
  color: var(--saber-text-primary);
  cursor: pointer;
  text-align: left;
  transition:
    border-color var(--saber-motion-fast) ease,
    background-color var(--saber-motion-fast) ease;
}

.settlement-option:hover:not(:disabled) {
  border-color: var(--el-color-primary-light-5);
}

.settlement-option:disabled {
  cursor: not-allowed;
  opacity: 0.6;
}

.settlement-option--active {
  border-color: var(--el-color-primary);
  background: var(--saber-accent-soft);
}

.settlement-option__main {
  display: inline-flex;
  align-items: center;
  gap: var(--saber-space-2);
  min-width: 0;
}

.settlement-option__name {
  font-size: var(--saber-font-size-sm);
  font-weight: 500;
  color: var(--saber-text-primary);
}

.settlement-option__hint {
  font-size: var(--saber-font-size-xs);
  color: var(--saber-text-secondary);
}

.settlement-option__warn {
  font-size: var(--saber-font-size-xs);
  color: var(--saber-status-danger-text);
}

.settlement-option__dot {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: var(--saber-space-4);
  height: var(--saber-space-4);
  flex-shrink: 0;
  border: 1px solid var(--saber-border-strong);
  border-radius: var(--saber-radius-round);
  background: var(--saber-surface);
  color: var(--saber-surface);
  font-size: var(--saber-font-size-xs);
}

.settlement-option__dot--active {
  border-color: var(--el-color-primary);
  background: var(--el-color-primary);
}

.settlement-mixed-toggle {
  display: grid;
  gap: var(--saber-space-1);
  padding: var(--saber-space-2) var(--saber-space-3);
  border: 1px solid var(--saber-border);
  border-radius: var(--saber-radius-control);
  background: var(--saber-surface);
}

.settlement-mixed-toggle__hint,
.settlement-direct-hint {
  margin: 0;
  font-size: var(--saber-font-size-xs);
  color: var(--saber-text-secondary);
  line-height: var(--saber-line-height-normal);
}

.post-order-banner__actions {
  display: flex;
  flex-wrap: wrap;
  gap: var(--saber-space-2);
}

.post-order-banner__actions .el-button + .el-button {
  margin-left: 0;
}

.fulfillment-stage {
  display: grid;
  gap: var(--saber-space-4);
}

.fulfillment-card {
  display: grid;
  gap: var(--saber-space-4);
  padding: var(--saber-space-4);
  border: 1px solid var(--saber-border);
  border-radius: var(--saber-radius-surface);
  background: var(--saber-surface-muted);
}

.fulfillment-card__head {
  display: flex;
  flex-wrap: wrap;
  align-items: flex-start;
  justify-content: space-between;
  gap: var(--saber-space-2);
}

.fulfillment-card__title {
  margin: 0;
  font-size: var(--saber-font-size-md);
  font-weight: 600;
  color: var(--saber-text-primary);
}

.fulfillment-card__desc {
  margin: var(--saber-space-1) 0 0;
  font-size: var(--saber-font-size-xs);
  color: var(--saber-text-secondary);
}

.fulfillment-card__actions {
  display: flex;
  flex-wrap: wrap;
  gap: var(--saber-space-2);
}

.fulfillment-card__actions .el-button + .el-button {
  margin-left: 0;
}

.snapshot-grid {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(140px, 1fr));
  gap: var(--saber-space-3);
}

.snapshot-cell {
  display: grid;
  gap: var(--saber-space-1);
  padding: var(--saber-space-3);
  border: 1px solid var(--saber-border);
  border-radius: var(--saber-radius-control);
  background: var(--saber-surface);
}

.snapshot-cell__label {
  font-size: var(--saber-font-size-xs);
  color: var(--saber-text-tertiary);
}

.snapshot-cell__value {
  font-size: var(--saber-font-size-sm);
  color: var(--saber-text-primary);
}

.file-summary-box {
  display: flex;
  align-items: center;
  gap: var(--saber-space-2);
  padding: var(--saber-space-3);
  border: 1px solid var(--saber-border);
  border-radius: var(--saber-radius-control);
  background: var(--saber-surface);
  color: var(--saber-accent-text);
}

.file-summary-box__name {
  color: var(--saber-text-primary);
  font-size: var(--saber-font-size-sm);
  font-weight: 500;
  word-break: break-all;
}

.guide-box {
  display: grid;
  gap: var(--saber-space-2);
  padding: var(--saber-space-4);
  border: 1px solid var(--saber-border);
  border-radius: var(--saber-radius-surface);
  background: var(--saber-surface);
}

.guide-box__title {
  font-size: var(--saber-font-size-sm);
  font-weight: 600;
  color: var(--saber-text-primary);
}

.guide-box__list {
  margin: 0;
  padding-left: var(--saber-space-4);
  display: grid;
  gap: var(--saber-space-1);
  color: var(--saber-text-secondary);
  font-size: var(--saber-font-size-xs);
  line-height: var(--saber-line-height-normal);
}

@media (max-width: 820px) {
  .modal-hero-grid {
    grid-template-columns: minmax(0, 1fr);
  }
}

@media (max-width: 560px) {
  .modal-stepper {
    grid-template-columns: minmax(0, 1fr);
  }

  .modal-sku-picker__grid {
    grid-template-columns: minmax(0, 1fr);
  }
}
</style>
