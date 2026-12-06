<template>
  <section class="payment-routing-panel" :aria-label="t('commerce.payment.routing.title')">
    <div class="payment-routing-panel__main">
      <header class="payment-routing-panel__head">
        <h2 class="payment-routing-panel__title">{{ t('commerce.payment.routing.title') }}</h2>
        <p class="payment-routing-panel__desc">{{ t('commerce.payment.routing.desc') }}</p>
      </header>

      <!-- 统一支付策略区：余额支付 / 在线直付 / 组合抵扣 / 默认推荐方式 -->
      <section
        class="payment-policy-card"
        :aria-label="t('commerce.payment.routing.policySectionTitle')"
      >
        <header class="payment-policy-card__head">
          <div class="payment-policy-card__title-row">
            <h3 class="payment-policy-card__title">
              {{ t('commerce.payment.routing.policySectionTitle') }}
            </h3>
            <span class="payment-routing-card__revision saber-mono">
              {{ t('commerce.payment.revisionBadge', { revision: serverPolicy.revision }) }}
            </span>
          </div>
          <p class="payment-policy-card__desc">
            {{ t('commerce.payment.routing.policySectionDesc') }}
          </p>
        </header>

        <div class="payment-policy-card__switches">
          <div class="payment-policy-row">
            <div class="payment-policy-row__info">
              <span class="payment-policy-row__label">
                {{ t('commerce.payment.routing.balancePayEnabledLabel') }}
              </span>
              <p class="payment-policy-row__hint">
                {{ t('commerce.payment.routing.balancePayEnabledHint') }}
              </p>
            </div>
            <el-switch
              v-model="draftPolicy.balance_pay_enabled"
              :disabled="!canEdit || busy || reloadRequired || savingPolicy || sorting"
              :aria-label="t('commerce.payment.routing.balancePayEnabledLabel')"
            />
          </div>

          <div class="payment-policy-row">
            <div class="payment-policy-row__info">
              <div class="payment-policy-row__label-line">
                <span class="payment-policy-row__label">
                  {{ t('commerce.payment.routing.directPayEnabledLabel') }}
                </span>
                <el-tag
                  size="small"
                  :type="draftDirectPayEnabled ? 'success' : 'info'"
                  effect="light"
                  round
                >
                  {{
                    t(
                      draftDirectPayEnabled
                        ? 'commerce.payment.directPay.statusOpen'
                        : 'commerce.payment.directPay.statusClosed'
                    )
                  }}
                </el-tag>
              </div>
              <p class="payment-policy-row__hint">
                {{ t('commerce.payment.directPay.desc') }}
              </p>
            </div>
            <el-switch
              v-model="draftDirectPayEnabled"
              :disabled="
                !canEdit ||
                busy ||
                reloadRequired ||
                savingPolicy ||
                sorting ||
                (!draftDirectPayEnabled && directPayReadinessIssues.length > 0)
              "
              :aria-label="t('commerce.payment.routing.directPayEnabledLabel')"
            />
          </div>

          <div
            v-if="directPayReadinessIssues.length > 0"
            class="payment-routing-direct-pay__issues-box"
          >
            <span class="payment-routing-direct-pay__issues-title">
              {{ t('commerce.payment.directPay.readinessTitle') }}
            </span>
            <ul class="payment-routing-direct-pay__issues">
              <li v-for="code in directPayReadinessIssues" :key="code">
                {{ directPayIssueText(code) }}
              </li>
            </ul>
          </div>
          <p v-else class="payment-routing-direct-pay__ready">
            {{ t('commerce.payment.directPay.readyHint') }}
          </p>

          <div class="payment-policy-row">
            <div class="payment-policy-row__info">
              <span class="payment-policy-row__label">
                {{ t('commerce.payment.routing.comboPayEnabledLabel') }}
              </span>
              <p class="payment-policy-row__hint">
                {{ t('commerce.payment.routing.comboPayEnabledHint') }}
              </p>
            </div>
            <el-switch
              v-model="draftPolicy.combo_pay_enabled"
              :disabled="!canEdit || busy || reloadRequired || savingPolicy || sorting"
              :aria-label="t('commerce.payment.routing.comboPayEnabledLabel')"
            />
          </div>

          <el-alert
            v-if="!draftPolicy.combo_pay_enabled"
            :title="t('commerce.payment.routing.comboDisabledNotice')"
            type="info"
            show-icon
            :closable="false"
          />

          <div class="payment-policy-default">
            <label class="payment-policy-row__label" for="payment-default-method-select">
              {{ t('commerce.payment.routing.defaultMethodLabel') }}
            </label>
            <el-select
              id="payment-default-method-select"
              v-model="draftPolicy.default_method"
              class="payment-policy-default__select"
              :disabled="!canEdit || busy || reloadRequired || savingPolicy || sorting"
            >
              <el-option
                v-for="opt in DEFAULT_METHOD_OPTIONS"
                :key="opt"
                :label="t(`commerce.payment.routing.defaultMethodOption.${opt}`)"
                :value="opt"
              >
                <div class="payment-routing-card__option">
                  <span class="payment-routing-card__option-name">
                    {{ t(`commerce.payment.routing.defaultMethodOption.${opt}`) }}
                  </span>
                  <el-tag
                    v-if="!isDefaultMethodOptionSavedReady(opt)"
                    size="small"
                    effect="light"
                    type="warning"
                  >
                    {{
                      opt === 'BALANCE'
                        ? t('commerce.payment.routing.defaultMethodBalanceDisabledTag')
                        : t('commerce.payment.routing.defaultMethodNotSavedTag')
                    }}
                  </el-tag>
                </div>
              </el-option>
            </el-select>
            <p v-if="!isDefaultMethodValid" class="payment-routing-card__error">
              {{ defaultMethodErrorText }}
            </p>
            <p v-else class="payment-policy-row__hint">
              {{ t('commerce.payment.routing.defaultMethodHint') }}
            </p>
          </div>
        </div>

        <footer v-if="canEdit" class="payment-policy-card__footer">
          <span class="payment-routing-card__revision saber-mono">
            {{ t('commerce.payment.revisionBadge', { revision: serverPolicy.revision }) }}
          </span>
          <el-button
            type="primary"
            size="small"
            :loading="savingPolicy"
            :disabled="!canSavePolicy"
            @click="savePolicy"
          >
            {{ t('commerce.payment.routing.savePolicy') }}
          </el-button>
        </footer>
      </section>

      <!-- 三方式统一排序与通道绑定列表 -->
      <section
        class="payment-routing-order-section"
        :aria-label="t('commerce.payment.routing.orderSectionTitle')"
      >
        <header class="payment-routing-order-section__head">
          <h3 class="payment-routing-order-section__title">
            {{ t('commerce.payment.routing.orderSectionTitle') }}
          </h3>
          <p class="payment-routing-order-section__desc">
            {{ t('commerce.payment.routing.orderSectionDesc') }}
          </p>
        </header>

        <div class="payment-routing-panel__cards">
          <article
            v-for="(item, index) in orderedCards"
            :key="item.method"
            class="payment-routing-card"
          >
            <header class="payment-routing-card__header">
              <div class="payment-routing-card__identity">
                <span
                  v-if="item.method === 'BALANCE'"
                  class="payment-routing-card__balance-icon"
                  aria-hidden="true"
                >
                  <el-icon><Wallet /></el-icon>
                </span>
                <payment-brand-icon v-else :channel="item.method" size="md" />

                <div class="payment-routing-card__meta">
                  <div class="payment-routing-card__title-row">
                    <h3 class="payment-routing-card__name">
                      {{
                        item.method === 'BALANCE'
                          ? t('commerce.payment.routing.balanceMethodName')
                          : t(`commerce.payment.channelName.${item.method}`)
                      }}
                    </h3>
                    <el-tag
                      :type="item.effectiveVisible ? 'success' : 'info'"
                      size="small"
                      :effect="item.effectiveVisible ? 'light' : 'plain'"
                    >
                      {{
                        t(
                          item.effectiveVisible
                            ? 'commerce.payment.routing.visibleTag'
                            : 'commerce.payment.routing.hiddenTag'
                        )
                      }}
                    </el-tag>
                    <el-tag
                      v-if="draftPolicy.default_method === item.method"
                      size="small"
                      type="primary"
                      effect="light"
                    >
                      {{ t('commerce.payment.preview.defaultBadge') }}
                    </el-tag>
                    <span class="payment-routing-card__order saber-mono">
                      {{ t('commerce.payment.routing.sortOrder', { order: index + 1 }) }}
                    </span>
                  </div>
                </div>
              </div>

              <div class="payment-routing-card__controls">
                <div v-if="canEdit" class="payment-routing-card__sort-group">
                  <el-tooltip :content="t('commerce.payment.routing.moveUp')" placement="top">
                    <el-button
                      size="small"
                      :icon="ArrowUp"
                      :disabled="
                        index === 0 ||
                        busy ||
                        reloadRequired ||
                        Boolean(savingMethod) ||
                        sorting ||
                        savingPolicy
                      "
                      :aria-label="t('commerce.payment.routing.moveUp')"
                      @click="moveMethod(item.method, -1)"
                    />
                  </el-tooltip>
                  <el-tooltip :content="t('commerce.payment.routing.moveDown')" placement="top">
                    <el-button
                      size="small"
                      :icon="ArrowDown"
                      :disabled="
                        index === orderedCards.length - 1 ||
                        busy ||
                        reloadRequired ||
                        Boolean(savingMethod) ||
                        sorting ||
                        savingPolicy
                      "
                      :aria-label="t('commerce.payment.routing.moveDown')"
                      @click="moveMethod(item.method, 1)"
                    />
                  </el-tooltip>
                </div>

                <el-switch
                  v-if="item.kind === 'GATEWAY'"
                  v-model="drafts[item.method].enabled"
                  :disabled="
                    !canEdit ||
                    busy ||
                    reloadRequired ||
                    Boolean(savingMethod) ||
                    sorting ||
                    savingPolicy ||
                    (!drafts[item.method].enabled && !isMerchantActivatable(item.boundMerchant))
                  "
                  :aria-label="t(`commerce.payment.channelName.${item.method}`)"
                />
              </div>
            </header>

            <div v-if="item.kind === 'BALANCE'" class="payment-routing-card__body">
              <div class="payment-routing-card__balance-summary">
                <p class="payment-routing-card__hint">
                  {{ t('commerce.payment.routing.balanceMethodDesc') }}
                </p>
                <el-tag size="small" type="info" effect="plain">
                  {{ t('commerce.payment.routing.balanceAlwaysBound') }}
                </el-tag>
              </div>
            </div>

            <template v-else>
              <div class="payment-routing-card__body">
                <div class="payment-routing-card__field">
                  <label class="payment-routing-card__label">
                    {{ t('commerce.payment.routing.primaryMerchant') }}
                  </label>

                  <div
                    v-if="!item.eligibleMerchants.length"
                    class="payment-routing-card__empty-merchants"
                  >
                    <span>{{ t('commerce.payment.routing.noEligibleMerchants') }}</span>
                    <el-button type="primary" link @click="emit('navigateProviders')">
                      {{ t('commerce.payment.wizard.goConfigure') }}
                    </el-button>
                  </div>

                  <template v-else>
                    <el-select
                      v-model="drafts[item.method].merchant_id"
                      class="payment-routing-card__select"
                      :placeholder="t('commerce.payment.routing.selectMerchantPlaceholder')"
                      :disabled="
                        !canEdit ||
                        busy ||
                        reloadRequired ||
                        Boolean(savingMethod) ||
                        sorting ||
                        savingPolicy
                      "
                      filterable
                    >
                      <el-option
                        v-for="merchant in item.eligibleMerchants"
                        :key="merchant.id"
                        :label="merchantOptionLabel(merchant)"
                        :value="merchant.id"
                        :disabled="drafts[item.method].enabled && !isMerchantActivatable(merchant)"
                      >
                        <div class="payment-routing-card__option">
                          <span class="payment-routing-card__option-name">{{ merchant.name }}</span>
                          <span class="payment-routing-card__option-tags">
                            <el-tag size="small" effect="plain" type="info">
                              {{ t(`commerce.payment.channelName.${merchant.channel}`) }}
                            </el-tag>
                            <el-tag
                              v-if="!isMerchantActivatable(merchant)"
                              size="small"
                              effect="light"
                              type="warning"
                            >
                              {{ t('commerce.payment.unconfigured') }}
                            </el-tag>
                          </span>
                        </div>
                      </el-option>
                    </el-select>

                    <p
                      v-if="drafts[item.method].enabled && !isMerchantActivatable(item.boundMerchant)"
                      class="payment-routing-card__error"
                    >
                      {{ t('commerce.payment.bindingMerchantDisabled') }}
                    </p>
                    <p
                      v-else-if="item.boundMerchant && isEpayChannel(item.boundMerchant.channel)"
                      class="payment-routing-card__hint"
                    >
                      {{ t('commerce.payment.routing.epayMethodsHint') }}
                    </p>
                  </template>
                </div>

                <div class="payment-routing-card__traffic">
                  <div class="payment-routing-card__traffic-head">
                    <span class="payment-routing-card__traffic-title">
                      {{ t('commerce.payment.routing.trafficPathTitle') }}
                    </span>
                    <div class="payment-routing-card__flow">
                      <span class="payment-routing-card__flow-chip">
                        {{ t(`commerce.payment.channelName.${item.method}`) }}
                      </span>
                      <el-icon class="payment-routing-card__flow-arrow"><Right /></el-icon>
                      <span
                        class="payment-routing-card__flow-chip"
                        :class="
                          item.boundMerchant && isMerchantActivatable(item.boundMerchant)
                            ? 'payment-routing-card__flow-chip--ready'
                            : 'payment-routing-card__flow-chip--warn'
                        "
                      >
                        {{
                          item.boundMerchant
                            ? item.boundMerchant.name
                            : t('commerce.payment.routing.unboundMerchant')
                        }}
                      </span>
                    </div>
                  </div>

                  <div v-if="item.boundMerchant" class="payment-routing-card__terminals">
                    <div class="payment-routing-card__terminal-row">
                      <div class="payment-routing-card__terminal-head">
                        <span class="payment-routing-card__terminal-name">
                          <el-icon><Monitor /></el-icon>
                          <span>{{ t('commerce.payment.capability.pc') }}</span>
                        </span>
                        <el-tag
                          :type="item.desktopDelivery.supported ? 'success' : 'warning'"
                          size="small"
                          effect="light"
                        >
                          {{ t(item.desktopDelivery.labelKey) }}
                        </el-tag>
                      </div>
                      <p class="payment-routing-card__terminal-hint">
                        {{ t(item.desktopDelivery.hintKey) }}
                      </p>
                    </div>

                    <div class="payment-routing-card__terminal-row">
                      <div class="payment-routing-card__terminal-head">
                        <span class="payment-routing-card__terminal-name">
                          <el-icon><Iphone /></el-icon>
                          <span>{{ t('commerce.payment.capability.h5') }}</span>
                        </span>
                        <el-tag
                          :type="item.mobileDelivery.supported ? 'success' : 'warning'"
                          size="small"
                          effect="light"
                        >
                          {{ t(item.mobileDelivery.labelKey) }}
                        </el-tag>
                      </div>
                      <p class="payment-routing-card__terminal-hint">
                        {{ t(item.mobileDelivery.hintKey) }}
                      </p>
                    </div>
                  </div>
                </div>
              </div>

              <footer v-if="canEdit" class="payment-routing-card__footer">
                <span class="payment-routing-card__revision saber-mono">
                  {{ t('commerce.payment.revisionBadge', { revision: item.serverBinding.revision }) }}
                </span>
                <el-button
                  type="primary"
                  size="small"
                  :loading="savingMethod === item.method"
                  :disabled="!canSaveCard(item)"
                  @click="saveCard(item.method)"
                >
                  {{ t('commerce.payment.routing.saveRouting') }}
                </el-button>
              </footer>
            </template>
          </article>
        </div>
      </section>
    </div>

    <div class="payment-routing-panel__preview">
      <payment-buyer-preview :settings="previewSettings" initial-scene="checkout" />
    </div>
  </section>
</template>

<script setup lang="ts">
import { computed, nextTick, ref, watch } from 'vue';
import { useI18n } from 'vue-i18n';
import { ElMessage } from 'element-plus';
import { ArrowDown, ArrowUp, Iphone, Monitor, Right, Wallet } from '@element-plus/icons-vue';
import { BladeBusinessError } from '@/axios';
import {
  reorderPaymentMethods,
  savePaymentBinding,
  savePaymentSettings,
  type CheckoutPaymentMethod,
  type DefaultCheckoutMethod,
  type PaymentBinding,
  type PaymentMerchant,
  type PaymentMethod,
  type PaymentMethodOrderItem,
  type PaymentPlatformPolicy,
  type PaymentSettings,
  type ReorderPaymentMethodsReply,
} from '@/api/commerce/payment';
import { getAuthSession, isSessionCurrent } from '@/utils/session';
import { versionConflict } from '../adminSupport';
import {
  channelSupportsMethod,
  getTerminalDeliveryInfo,
  isEpayChannel,
  type TerminalDeliverySummary,
} from '../rechargePresentation';
import PaymentBrandIcon from './payment-brand-icon.vue';
import PaymentBuyerPreview from './payment-buyer-preview.vue';

interface BalanceRoutingCardView {
  kind: 'BALANCE';
  method: 'BALANCE';
  sort: number;
  effectiveVisible: boolean;
}

interface GatewayRoutingCardView {
  kind: 'GATEWAY';
  method: PaymentMethod;
  sort: number;
  draft: PaymentBinding;
  serverBinding: PaymentBinding;
  eligibleMerchants: PaymentMerchant[];
  boundMerchant?: PaymentMerchant;
  effectiveVisible: boolean;
  dirty: boolean;
  desktopDelivery: TerminalDeliverySummary;
  mobileDelivery: TerminalDeliverySummary;
}

type UnifiedRoutingCardView = BalanceRoutingCardView | GatewayRoutingCardView;

const GATEWAY_METHODS: PaymentMethod[] = ['ALIPAY', 'WECHAT'];
const DEFAULT_METHOD_OPTIONS: DefaultCheckoutMethod[] = ['AUTO', 'BALANCE', 'WECHAT', 'ALIPAY'];
const METHOD_TIE_ORDER: Record<CheckoutPaymentMethod, number> = {
  BALANCE: 0,
  ALIPAY: 1,
  WECHAT: 2,
};

const props = defineProps<{
  settings: PaymentSettings;
  canEdit: boolean;
  busy: boolean;
  reloadRequired: boolean;
}>();

const emit = defineEmits<{
  saved: [binding: PaymentBinding];
  savedSettings: [settings: PaymentSettings];
  reordered: [reply: ReorderPaymentMethodsReply];
  conflict: [];
  navigateProviders: [];
  'update:dirty': [dirty: boolean];
}>();

const { t, te } = useI18n();

const savingMethod = ref<PaymentMethod | null>(null);
const savingPolicy = ref(false);
const sorting = ref(false);

const normalizePolicy = (policy?: PaymentPlatformPolicy): PaymentPlatformPolicy => ({
  balance_pay_enabled: policy?.balance_pay_enabled ?? true,
  balance_pay_sort: typeof policy?.balance_pay_sort === 'number' ? policy.balance_pay_sort : 0,
  combo_pay_enabled: policy?.combo_pay_enabled ?? true,
  default_method: policy?.default_method || 'AUTO',
  revision: policy?.revision ?? '0',
});

const serverPolicy = computed<PaymentPlatformPolicy>(() =>
  normalizePolicy(props.settings.platform_policy)
);
const serverDirectPayEnabled = computed(() => Boolean(props.settings.direct_pay_enabled));

const draftPolicy = ref<PaymentPlatformPolicy>(normalizePolicy(props.settings.platform_policy));
const draftDirectPayEnabled = ref<boolean>(Boolean(props.settings.direct_pay_enabled));
const lastSyncedPolicySnapshot = ref('');
const lastSyncedDirectPaySnapshot = ref('');

watch(
  [serverPolicy, () => props.settings.direct_pay_enabled, () => props.settings.direct_pay_revision],
  ([nextPolicy, nextDirectPay, nextDirectRev]) => {
    const serializedPolicy = JSON.stringify(nextPolicy);
    if (serializedPolicy !== lastSyncedPolicySnapshot.value) {
      draftPolicy.value = { ...nextPolicy };
      lastSyncedPolicySnapshot.value = serializedPolicy;
    }
    const serializedDirectPay = `${Boolean(nextDirectPay)}:${nextDirectRev ?? '0'}`;
    if (serializedDirectPay !== lastSyncedDirectPaySnapshot.value) {
      draftDirectPayEnabled.value = Boolean(nextDirectPay);
      lastSyncedDirectPaySnapshot.value = serializedDirectPay;
    }
  },
  { immediate: true }
);

const normalizeBinding = (
  method: PaymentMethod,
  idx: number,
  binding?: PaymentBinding
): PaymentBinding => ({
  method,
  merchant_id: binding?.merchant_id ?? '',
  enabled: Boolean(binding?.enabled),
  revision: binding?.revision ?? '0',
  sort: typeof binding?.sort === 'number' ? binding.sort : idx + 1,
});

const buildServerBindings = (bindings: PaymentBinding[]): Record<PaymentMethod, PaymentBinding> => {
  const result = {} as Record<PaymentMethod, PaymentBinding>;
  GATEWAY_METHODS.forEach((method, idx) => {
    const found = bindings.find(item => item.method === method);
    result[method] = normalizeBinding(method, idx, found);
  });
  return result;
};

const serverBindings = computed(() => buildServerBindings(props.settings.bindings ?? []));

const drafts = ref<Record<PaymentMethod, PaymentBinding>>(
  buildServerBindings(props.settings.bindings ?? [])
);

const localReorderRefreshing = ref(false);

const lastSyncedSnapshots = ref<Record<PaymentMethod, string>>({
  ALIPAY: '',
  WECHAT: '',
});

watch(
  serverBindings,
  nextMap => {
    const preserveDirtyDraft = localReorderRefreshing.value;
    for (const method of GATEWAY_METHODS) {
      const serialized = JSON.stringify(nextMap[method]);
      if (serialized !== lastSyncedSnapshots.value[method]) {
        if (preserveDirtyDraft && isBindingDirty(method)) {
          drafts.value[method] = {
            ...drafts.value[method],
            revision: nextMap[method].revision,
            sort: nextMap[method].sort,
          };
        } else {
          drafts.value[method] = { ...nextMap[method] };
        }
        lastSyncedSnapshots.value[method] = serialized;
      }
    }
    if (localReorderRefreshing.value) {
      localReorderRefreshing.value = false;
    }
  },
  { immediate: true }
);

const isMerchantActivatable = (merchant?: PaymentMerchant) =>
  Boolean(merchant && merchant.enabled && merchant.credential_configured);

const directPayReadinessIssues = computed<string[]>(() => {
  if (Array.isArray(props.settings.direct_pay_readiness_issues)) {
    return props.settings.direct_pay_readiness_issues.filter(
      code => code !== 'RECHARGE_PACKAGE'
    );
  }
  const issues: string[] = [];
  if (!props.settings.encryption_ready) issues.push('ENCRYPTION');
  const activeMerchants = new Map<string, PaymentMerchant>();
  for (const merchant of props.settings.merchants ?? []) {
    if (isMerchantActivatable(merchant)) {
      activeMerchants.set(merchant.id, merchant);
    }
  }
  const activeBindings = (props.settings.bindings ?? []).filter(
    binding => binding.enabled && activeMerchants.has(binding.merchant_id)
  );
  const hasGlobalOrigin = Boolean(props.settings.addresses?.notify_origin?.trim());
  const missingBoundNotify = activeBindings.some(
    binding => !activeMerchants.get(binding.merchant_id)?.notify_url?.trim()
  );
  if (!hasGlobalOrigin && (activeBindings.length === 0 || missingBoundNotify)) {
    issues.push('NOTIFY_ORIGIN');
  }
  if (activeBindings.length === 0) {
    issues.push('PAYMENT_METHOD');
  }
  return issues;
});

const directPayIssueText = (code: string) => {
  const key = `commerce.payment.issue.${code}`;
  return te(key) ? t(key) : code;
};

const isBindingDirty = (method: PaymentMethod) => {
  const current = drafts.value[method];
  const saved = serverBindings.value[method];
  return current.merchant_id !== saved.merchant_id || current.enabled !== saved.enabled;
};

const platformPolicyDirty = computed(
  () =>
    draftPolicy.value.balance_pay_enabled !== serverPolicy.value.balance_pay_enabled ||
    draftPolicy.value.combo_pay_enabled !== serverPolicy.value.combo_pay_enabled ||
    draftPolicy.value.default_method !== serverPolicy.value.default_method
);

const directPayDirty = computed(
  () => draftDirectPayEnabled.value !== serverDirectPayEnabled.value
);

const policyDirty = computed(() => platformPolicyDirty.value || directPayDirty.value);

const panelDirty = computed(
  () => policyDirty.value || GATEWAY_METHODS.some(method => isBindingDirty(method))
);
watch(panelDirty, value => emit('update:dirty', value), { immediate: true });

const isDefaultMethodOptionSavedReady = (preferred: DefaultCheckoutMethod): boolean => {
  if (preferred === 'AUTO') return true;
  if (preferred === 'BALANCE') return draftPolicy.value.balance_pay_enabled;
  const binding = serverBindings.value[preferred];
  const merchant = (props.settings.merchants ?? []).find(item => item.id === binding.merchant_id);
  return binding.enabled && isMerchantActivatable(merchant);
};

const isDefaultMethodValid = computed(() =>
  isDefaultMethodOptionSavedReady(draftPolicy.value.default_method)
);

const defaultMethodErrorText = computed(() =>
  draftPolicy.value.default_method === 'BALANCE'
    ? t('commerce.payment.routing.defaultMethodUnavailableError')
    : t('commerce.payment.routing.defaultMethodBindingRequiredError')
);

const canSavePolicy = computed(() => {
  if (!props.canEdit || props.busy || props.reloadRequired || sorting.value || savingPolicy.value) {
    return false;
  }
  if (!policyDirty.value) return false;
  if (!isDefaultMethodValid.value) return false;
  if (draftDirectPayEnabled.value && directPayReadinessIssues.value.length > 0) return false;
  return true;
});

const orderedCards = computed<UnifiedRoutingCardView[]>(() => {
  const allMerchants = props.settings.merchants ?? [];
  const gatewayItems: GatewayRoutingCardView[] = GATEWAY_METHODS.map(method => {
    const draft = drafts.value[method];
    const serverBinding = serverBindings.value[method];
    const eligibleMerchants = allMerchants.filter(merchant =>
      channelSupportsMethod(merchant.channel, method)
    );
    const boundMerchant = allMerchants.find(merchant => merchant.id === draft.merchant_id);
    const fallbackChannel = boundMerchant?.channel ?? method;
    return {
      kind: 'GATEWAY',
      method,
      sort: draft.sort,
      draft,
      serverBinding,
      eligibleMerchants,
      boundMerchant,
      effectiveVisible:
        draftDirectPayEnabled.value && draft.enabled && isMerchantActivatable(boundMerchant),
      dirty: isBindingDirty(method),
      desktopDelivery: getTerminalDeliveryInfo(fallbackChannel, 'DESKTOP', boundMerchant),
      mobileDelivery: getTerminalDeliveryInfo(fallbackChannel, 'MOBILE', boundMerchant),
    };
  });

  const balanceCard: BalanceRoutingCardView = {
    kind: 'BALANCE',
    method: 'BALANCE',
    sort: draftPolicy.value.balance_pay_sort,
    effectiveVisible: draftPolicy.value.balance_pay_enabled,
  };

  return [balanceCard, ...gatewayItems].sort(
    (left, right) =>
      left.sort - right.sort || METHOD_TIE_ORDER[left.method] - METHOD_TIE_ORDER[right.method]
  );
});

const previewSettings = computed<PaymentSettings>(() => ({
  ...props.settings,
  direct_pay_enabled: draftDirectPayEnabled.value,
  platform_policy: { ...draftPolicy.value },
  bindings: orderedCards.value
    .filter((item): item is GatewayRoutingCardView => item.kind === 'GATEWAY')
    .map(item => ({ ...item.draft })),
}));

const merchantOptionLabel = (merchant: PaymentMerchant) => {
  const channelText = t(`commerce.payment.channelName.${merchant.channel}`);
  const suffix = isMerchantActivatable(merchant)
    ? ''
    : t('commerce.payment.routing.merchantNotReadySuffix');
  return `${merchant.name} · ${channelText}${suffix}`;
};

const canSaveCard = (item: GatewayRoutingCardView) => {
  if (!props.canEdit || props.busy || props.reloadRequired || sorting.value || savingPolicy.value) {
    return false;
  }
  if (savingMethod.value !== null) return false;
  if (!item.dirty) return false;
  if (!item.draft.merchant_id) return false;
  if (item.draft.enabled && !isMerchantActivatable(item.boundMerchant)) return false;
  return true;
};

const handleWriteError = (error: object) => {
  if (versionConflict(error) || (error instanceof BladeBusinessError && error.code === 48302)) {
    emit('conflict');
    ElMessage.warning(t('commerce.payment.versionConflict'));
    return;
  }
  ElMessage.error(
    error instanceof BladeBusinessError ? error.message : t('commerce.payment.saveUnconfirmed')
  );
};

const savePolicy = async () => {
  const generation = getAuthSession()?.generation;
  if (!canSavePolicy.value || !generation) return;
  savingPolicy.value = true;
  let latestSettings: PaymentSettings | undefined;
  let hadConflict = false;
  try {
    if (directPayDirty.value) {
      latestSettings = await savePaymentSettings({
        scope: 'DIRECT_PAY',
        direct_pay_enabled: draftDirectPayEnabled.value,
        direct_pay_revision: props.settings.direct_pay_revision ?? '0',
      });
      if (!isSessionCurrent(generation)) return;
      draftDirectPayEnabled.value = Boolean(latestSettings.direct_pay_enabled);
      lastSyncedDirectPaySnapshot.value = `${Boolean(latestSettings.direct_pay_enabled)}:${latestSettings.direct_pay_revision ?? '0'}`;
    }
    if (platformPolicyDirty.value) {
      const nextPolicyPayload: PaymentPlatformPolicy = {
        balance_pay_enabled: draftPolicy.value.balance_pay_enabled,
        balance_pay_sort: draftPolicy.value.balance_pay_sort,
        combo_pay_enabled: draftPolicy.value.combo_pay_enabled,
        default_method: draftPolicy.value.default_method,
        revision: serverPolicy.value.revision,
      };
      latestSettings = await savePaymentSettings({
        scope: 'PLATFORM_POLICY',
        platform_policy: nextPolicyPayload,
      });
      if (!isSessionCurrent(generation)) return;
      const synced = normalizePolicy(latestSettings.platform_policy);
      draftPolicy.value = { ...synced };
      lastSyncedPolicySnapshot.value = JSON.stringify(synced);
    }
    if (latestSettings) {
      ElMessage.success(t('commerce.payment.routing.policySaved'));
    }
  } catch (error) {
    if (isSessionCurrent(generation)) {
      hadConflict =
        versionConflict(error as object) ||
        (error instanceof BladeBusinessError && error.code === 48302);
      handleWriteError(error as object);
    }
  } finally {
    if (latestSettings && isSessionCurrent(generation)) {
      emit('savedSettings', latestSettings);
      if (hadConflict) {
        emit('conflict');
      }
    }
    savingPolicy.value = false;
  }
};

const saveCard = async (method: PaymentMethod) => {
  const card = orderedCards.value.find(
    (item): item is GatewayRoutingCardView => item.kind === 'GATEWAY' && item.method === method
  );
  const generation = getAuthSession()?.generation;
  if (!card || !canSaveCard(card) || !generation) return;
  savingMethod.value = method;
  try {
    const saved = await savePaymentBinding({
      method,
      merchant_id: card.draft.merchant_id,
      enabled: card.draft.enabled,
      revision: card.serverBinding.revision,
      sort: card.draft.sort,
    });
    if (!isSessionCurrent(generation)) return;
    const methodIdx = GATEWAY_METHODS.indexOf(method);
    const normalizedSaved = normalizeBinding(method, methodIdx === -1 ? 0 : methodIdx, saved);
    drafts.value[method] = { ...normalizedSaved };
    lastSyncedSnapshots.value[method] = JSON.stringify(normalizedSaved);
    emit('saved', normalizedSaved);
    ElMessage.success(t('commerce.payment.routing.routingSaved'));
  } catch (error) {
    if (isSessionCurrent(generation)) handleWriteError(error as object);
  } finally {
    savingMethod.value = null;
  }
};

const moveMethod = async (method: CheckoutPaymentMethod, delta: -1 | 1) => {
  const generation = getAuthSession()?.generation;
  if (
    !props.canEdit ||
    props.busy ||
    props.reloadRequired ||
    savingMethod.value !== null ||
    savingPolicy.value ||
    sorting.value ||
    !generation
  ) {
    return;
  }
  const list = [...orderedCards.value];
  const index = list.findIndex(item => item.method === method);
  const targetIndex = index + delta;
  if (index === -1 || targetIndex < 0 || targetIndex >= list.length) return;

  const swapped = [...list];
  [swapped[index], swapped[targetIndex]] = [swapped[targetIndex], swapped[index]];

  const orderItems: PaymentMethodOrderItem[] = [];
  const localUnboundSorts: Array<{ method: PaymentMethod; sort: number }> = [];

  swapped.forEach((entry, nextSort) => {
    if (entry.kind === 'BALANCE') {
      orderItems.push({
        method: 'BALANCE',
        sort: nextSort,
        revision: serverPolicy.value.revision,
      });
      return;
    }
    if (entry.serverBinding.merchant_id) {
      orderItems.push({
        method: entry.method,
        sort: nextSort,
        revision: entry.serverBinding.revision,
      });
    } else {
      localUnboundSorts.push({ method: entry.method, sort: nextSort });
    }
  });

  sorting.value = true;
  try {
    const reply = await reorderPaymentMethods({ items: orderItems });
    if (!isSessionCurrent(generation)) return;

    if (reply.platform_policy) {
      const synced = normalizePolicy(reply.platform_policy);
      draftPolicy.value = {
        ...draftPolicy.value,
        balance_pay_sort: synced.balance_pay_sort,
        revision: synced.revision,
      };
      lastSyncedPolicySnapshot.value = JSON.stringify(synced);
    }

    for (const saved of reply.bindings ?? []) {
      const gatewayMethod = saved.method;
      const methodIdx = GATEWAY_METHODS.indexOf(gatewayMethod);
      if (methodIdx === -1) continue;
      const normalizedSaved = normalizeBinding(gatewayMethod, methodIdx, saved);
      const prevSnapshot = lastSyncedSnapshots.value[gatewayMethod]
        ? (JSON.parse(lastSyncedSnapshots.value[gatewayMethod]) as PaymentBinding)
        : serverBindings.value[gatewayMethod];
      const updatedSnapshot = normalizeBinding(gatewayMethod, methodIdx, {
        ...prevSnapshot,
        revision: normalizedSaved.revision,
        sort: normalizedSaved.sort,
      });
      drafts.value[gatewayMethod] = {
        ...drafts.value[gatewayMethod],
        revision: normalizedSaved.revision,
        sort: normalizedSaved.sort,
      };
      lastSyncedSnapshots.value[gatewayMethod] = JSON.stringify(updatedSnapshot);
    }

    for (const entry of localUnboundSorts) {
      drafts.value[entry.method] = {
        ...drafts.value[entry.method],
        sort: entry.sort,
      };
    }

    localReorderRefreshing.value = true;
    emit('reordered', reply);
    await nextTick();
    localReorderRefreshing.value = false;
    ElMessage.success(t('commerce.payment.routing.sortSaved'));
  } catch (error) {
    if (isSessionCurrent(generation)) handleWriteError(error as object);
  } finally {
    sorting.value = false;
  }
};
</script>

<style scoped lang="scss">
@use '@/views/commerce/styles/pay-tokens';

.payment-routing-panel {
  display: grid;
  grid-template-columns: minmax(0, 1.15fr) minmax(340px, 0.85fr);
  gap: var(--saber-space-5);
  align-items: start;
  min-width: 0;
}

.payment-routing-panel__main {
  display: flex;
  flex-direction: column;
  gap: var(--saber-space-4);
  min-width: 0;
}

.payment-routing-panel__head,
.payment-routing-order-section__head {
  display: flex;
  flex-direction: column;
  gap: var(--saber-space-1);
}

.payment-routing-panel__title {
  margin: 0;
  color: var(--saber-text-primary);
  font-size: var(--saber-font-size-lg);
  font-weight: 600;
  line-height: var(--saber-line-height-tight);
}

.payment-routing-panel__desc,
.payment-routing-order-section__desc {
  margin: 0;
  color: var(--saber-text-secondary);
  font-size: var(--saber-font-size-sm);
  line-height: var(--saber-line-height-normal);
}

.payment-policy-card {
  display: flex;
  flex-direction: column;
  gap: var(--saber-space-4);
  padding: var(--saber-space-4) var(--saber-space-5);
  border: 1px solid var(--saber-border);
  border-radius: var(--saber-radius-overlay);
  background: var(--saber-surface);
}

.payment-policy-card__head {
  display: flex;
  flex-direction: column;
  gap: var(--saber-space-1);
}

.payment-policy-card__title-row {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: var(--saber-space-2);
}

.payment-policy-card__title,
.payment-routing-order-section__title {
  margin: 0;
  color: var(--saber-text-primary);
  font-size: var(--saber-font-size-md);
  font-weight: 600;
  line-height: var(--saber-line-height-tight);
}

.payment-policy-card__desc {
  margin: 0;
  color: var(--saber-text-secondary);
  font-size: var(--saber-font-size-xs);
  line-height: var(--saber-line-height-normal);
}

.payment-policy-card__switches {
  display: flex;
  flex-direction: column;
  gap: var(--saber-space-3);
}

.payment-policy-row {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: var(--saber-space-4);
  padding: var(--saber-space-3);
  border: 1px solid var(--saber-border);
  border-radius: var(--saber-radius-surface);
  background: var(--saber-surface-muted);
}

.payment-policy-row__info {
  display: flex;
  flex-direction: column;
  gap: var(--saber-space-1);
  min-width: 0;
  flex: 1 1 auto;
}

.payment-policy-row__label-line {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--saber-space-2);
}

.payment-policy-row__label {
  color: var(--saber-text-primary);
  font-size: var(--saber-font-size-sm);
  font-weight: 600;
}

.payment-policy-row__hint {
  margin: 0;
  color: var(--saber-text-secondary);
  font-size: var(--saber-font-size-xs);
  line-height: var(--saber-line-height-normal);
}

.payment-policy-default {
  display: flex;
  flex-direction: column;
  gap: var(--saber-space-2);
  padding: var(--saber-space-3);
  border: 1px solid var(--saber-border);
  border-radius: var(--saber-radius-surface);
  background: var(--saber-surface-muted);
}

.payment-policy-default__select {
  width: 100%;
}

.payment-policy-card__footer {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--saber-space-3);
  padding-top: var(--saber-space-3);
  border-top: 1px solid var(--saber-border);
}

.payment-routing-order-section {
  display: flex;
  flex-direction: column;
  gap: var(--saber-space-3);
}

.payment-routing-direct-pay__issues-box {
  display: flex;
  flex-direction: column;
  gap: var(--saber-space-1);
  padding: var(--saber-space-2) var(--saber-space-3);
  border: 1px solid var(--el-color-warning-light-5);
  border-radius: var(--saber-radius-control);
  background: var(--saber-pay-warning-soft);
  font-size: var(--saber-font-size-xs);
}

.payment-routing-direct-pay__issues-title {
  color: var(--saber-text-primary);
  font-weight: 600;
}

.payment-routing-direct-pay__issues {
  margin: 0;
  padding-left: var(--saber-space-4);
  color: var(--saber-text-secondary);
}

.payment-routing-direct-pay__ready {
  margin: 0;
  padding: var(--saber-space-2) var(--saber-space-3);
  border: 1px solid var(--el-color-success-light-5);
  border-radius: var(--saber-radius-control);
  background: var(--saber-pay-success-soft);
  color: var(--saber-text-primary);
  font-size: var(--saber-font-size-xs);
}

.payment-routing-panel__cards {
  display: flex;
  flex-direction: column;
  gap: var(--saber-space-4);
}

.payment-routing-panel__preview {
  position: sticky;
  top: var(--saber-space-4);
  min-width: 0;
}

.payment-routing-card {
  display: flex;
  flex-direction: column;
  min-width: 0;
  border: 1px solid var(--saber-border);
  border-radius: var(--saber-radius-overlay);
  background: var(--saber-surface);
  overflow: hidden;
}

.payment-routing-card__header {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: var(--saber-space-3);
  padding: var(--saber-space-4) var(--saber-space-5);
  border-bottom: 1px solid var(--saber-border);
}

.payment-routing-card__identity {
  display: flex;
  align-items: center;
  gap: var(--saber-space-3);
  min-width: 0;
}

.payment-routing-card__balance-icon {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 34px;
  height: 34px;
  flex-shrink: 0;
  border-radius: var(--saber-radius-surface);
  background: var(--saber-settings-accent-soft);
  color: var(--el-color-primary);
  font-size: var(--saber-font-size-md);
}

.payment-routing-card__meta {
  min-width: 0;
}

.payment-routing-card__title-row {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--saber-space-2);
}

.payment-routing-card__name {
  margin: 0;
  color: var(--saber-text-primary);
  font-size: var(--saber-font-size-md);
  font-weight: 600;
  line-height: var(--saber-line-height-tight);
}

.payment-routing-card__order {
  padding: 0 var(--saber-space-2);
  border: 1px solid var(--saber-border);
  border-radius: var(--saber-radius-xs);
  background: var(--saber-surface-muted);
  color: var(--saber-text-tertiary);
  font-size: var(--saber-font-size-xs);
  line-height: var(--saber-line-height-relaxed);
}

.payment-routing-card__controls {
  display: flex;
  align-items: center;
  gap: var(--saber-space-3);
  flex-shrink: 0;
}

.payment-routing-card__sort-group {
  display: inline-flex;
  align-items: center;
  gap: var(--saber-space-1);
}

.payment-routing-card__body {
  display: flex;
  flex-direction: column;
  gap: var(--saber-space-4);
  padding: var(--saber-space-4) var(--saber-space-5);
}

.payment-routing-card__balance-summary {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: var(--saber-space-2);
}

.payment-routing-card__field {
  display: flex;
  flex-direction: column;
  gap: var(--saber-space-2);
}

.payment-routing-card__label {
  color: var(--saber-text-secondary);
  font-size: var(--saber-font-size-sm);
  font-weight: 500;
}

.payment-routing-card__select {
  width: 100%;
}

.payment-routing-card__option {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--saber-space-2);
  width: 100%;
}

.payment-routing-card__option-name {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.payment-routing-card__option-tags {
  display: inline-flex;
  align-items: center;
  gap: var(--saber-space-1);
  flex-shrink: 0;
}

.payment-routing-card__empty-merchants {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: var(--saber-space-2);
  padding: var(--saber-space-3);
  border: 1px dashed var(--saber-border-strong);
  border-radius: var(--saber-radius-control);
  background: var(--saber-surface-muted);
  color: var(--saber-text-secondary);
  font-size: var(--saber-font-size-xs);
}

.payment-routing-card__error {
  margin: 0;
  color: var(--el-color-danger);
  font-size: var(--saber-font-size-xs);
}

.payment-routing-card__hint {
  margin: 0;
  color: var(--saber-text-secondary);
  font-size: var(--saber-font-size-xs);
  line-height: var(--saber-line-height-normal);
}

.payment-routing-card__traffic {
  display: flex;
  flex-direction: column;
  gap: var(--saber-space-3);
  padding: var(--saber-space-3) var(--saber-space-4);
  border: 1px solid var(--saber-border);
  border-radius: var(--saber-radius-surface);
  background: var(--saber-surface-muted);
}

.payment-routing-card__traffic-head {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: var(--saber-space-2);
}

.payment-routing-card__traffic-title {
  color: var(--saber-text-secondary);
  font-size: var(--saber-font-size-xs);
  font-weight: 600;
}

.payment-routing-card__flow {
  display: inline-flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--saber-space-2);
}

.payment-routing-card__flow-chip {
  padding: var(--saber-space-1) var(--saber-space-2);
  border: 1px solid var(--saber-border);
  border-radius: var(--saber-radius-control);
  background: var(--saber-surface);
  color: var(--saber-text-primary);
  font-size: var(--saber-font-size-xs);
  font-weight: 500;
}

.payment-routing-card__flow-chip--ready {
  border-color: var(--el-color-success-light-5);
  background: var(--saber-pay-success-soft);
  color: var(--el-color-success);
}

.payment-routing-card__flow-chip--warn {
  border-color: var(--el-color-warning-light-5);
  background: var(--saber-pay-warning-soft);
  color: var(--el-color-warning);
}

.payment-routing-card__flow-arrow {
  color: var(--saber-text-tertiary);
}

.payment-routing-card__terminals {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: var(--saber-space-3);
}

.payment-routing-card__terminal-row {
  display: flex;
  flex-direction: column;
  gap: var(--saber-space-1);
  min-width: 0;
  padding: var(--saber-space-2) var(--saber-space-3);
  border: 1px solid var(--saber-border);
  border-radius: var(--saber-radius-control);
  background: var(--saber-surface);
}

.payment-routing-card__terminal-head {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: var(--saber-space-2);
}

.payment-routing-card__terminal-name {
  display: inline-flex;
  align-items: center;
  gap: var(--saber-space-1);
  color: var(--saber-text-primary);
  font-size: var(--saber-font-size-xs);
  font-weight: 600;
}

.payment-routing-card__terminal-hint {
  margin: 0;
  color: var(--saber-text-tertiary);
  font-size: var(--saber-font-size-xs);
  line-height: var(--saber-line-height-normal);
}

.payment-routing-card__footer {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--saber-space-3);
  padding: var(--saber-space-3) var(--saber-space-5);
  border-top: 1px solid var(--saber-border);
  background: var(--saber-surface-muted);
}

.payment-routing-card__revision {
  color: var(--saber-text-tertiary);
  font-size: var(--saber-font-size-xs);
}

@media (max-width: 1099px) {
  .payment-routing-panel {
    grid-template-columns: minmax(0, 1fr);
  }

  .payment-routing-panel__preview {
    position: static;
  }
}

@media (max-width: 640px) {
  .payment-policy-card,
  .payment-routing-card__header,
  .payment-routing-card__body,
  .payment-routing-card__footer {
    padding-left: var(--saber-space-4);
    padding-right: var(--saber-space-4);
  }

  .payment-routing-card__terminals {
    grid-template-columns: minmax(0, 1fr);
  }
}
</style>
