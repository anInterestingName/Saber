<template>
  <section class="payment-configuration" :aria-label="t('commerce.payment.title')">
    <!-- 初次加载失败错误态 -->
    <el-result
      v-if="!settings && loadError"
      status="error"
      :title="t('commerce.payment.loadFailed')"
      :sub-title="t('common.loadFailedHint')"
    >
      <template #extra>
        <el-button type="primary" :loading="loading" :disabled="busy" @click="load">
          {{ t('commerce.payment.reloadNow') }}
        </el-button>
      </template>
    </el-result>

    <!-- 初次加载骨架屏 -->
    <div v-else-if="!settings && loading" class="payment-configuration__skeleton">
      <el-skeleton :rows="6" animated />
    </div>

    <template v-if="settings">
      <div
        v-if="!canEdit || reloadRequired || loadError"
        class="payment-configuration__status-bar"
      >
        <el-tooltip v-if="!canEdit" :content="t('commerce.payment.readOnly')" placement="top">
          <status-tag tone="neutral" :label="t('common.readOnly')" />
        </el-tooltip>
        <inline-hint
          v-if="reloadRequired || loadError"
          tone="danger"
          compact
          :text="
            t(reloadRequired ? 'commerce.payment.versionConflict' : 'commerce.payment.loadFailed')
          "
          :action-text="t('commerce.payment.reloadNow')"
          :action-loading="loading"
          :action-disabled="busy"
          @action="load"
        />
      </div>

      <!-- 3 步直付开店上线向导（聚焦直付核心前置项，充值档位作为可选拓展不阻塞进度） -->
      <section
        v-if="currentTab === 'providers'"
        class="launch-wizard"
        :class="{
          'launch-wizard--compact': allReady && wizardCollapsed,
        }"
        :aria-label="t('commerce.payment.wizard.title')"
      >
        <!-- 全部就绪且折叠态：L2 中性状态摘要栏 -->
        <div v-if="allReady && wizardCollapsed" class="launch-wizard__compact-bar">
          <div class="launch-wizard__compact-info">
            <span class="launch-wizard__status-badge launch-wizard__status-badge--ok">
              <el-icon><CircleCheckFilled /></el-icon>
            </span>
            <span class="launch-wizard__compact-title">
              {{ t('commerce.payment.wizard.directReadyBanner') }}
            </span>
            <span class="launch-wizard__compact-desc">
              {{ t('commerce.payment.wizard.allDirectReadyTitle') }}
            </span>
            <span v-if="hideTabs" class="launch-wizard__enc-pill">
              <span class="launch-wizard__enc-dot launch-wizard__enc-dot--ok" aria-hidden="true" />
              <span>{{ t('commerce.payment.webhooks.encryptionReady') }}</span>
            </span>
          </div>
          <el-button link type="primary" size="small" @click="wizardCollapsed = false">
            {{ t('commerce.payment.wizard.expand') }}
          </el-button>
        </div>

        <!-- 展开态：头部进度 + 3 步核心交互卡片 + 底部可选充值入口 -->
        <template v-else>
          <header class="launch-wizard__header">
            <div class="launch-wizard__heading">
              <span
                class="launch-wizard__status-badge"
                :class="
                  allReady
                    ? 'launch-wizard__status-badge--ok'
                    : 'launch-wizard__status-badge--warn'
                "
              >
                <el-icon>
                  <CircleCheckFilled v-if="allReady" />
                  <WarningFilled v-else />
                </el-icon>
              </span>
              <div class="launch-wizard__titles">
                <div class="launch-wizard__title-row">
                  <h2 class="launch-wizard__title">{{ t('commerce.payment.wizard.title') }}</h2>
                  <status-tag
                    :tone="allReady ? 'success' : 'warning'"
                    class="saber-mono"
                    :label="
                      t('commerce.payment.wizard.progress', {
                        done: completedWizardCount,
                        total: wizardSteps.length,
                      })
                    "
                  />
                  <span v-if="hideTabs" class="launch-wizard__enc-pill">
                    <span
                      class="launch-wizard__enc-dot"
                      :class="
                        settings.encryption_ready
                          ? 'launch-wizard__enc-dot--ok'
                          : 'launch-wizard__enc-dot--warn'
                      "
                      aria-hidden="true"
                    />
                    <span>
                      {{
                        t(
                          settings.encryption_ready
                            ? 'commerce.payment.webhooks.encryptionReady'
                            : 'commerce.payment.webhooks.encryptionMissing'
                        )
                      }}
                    </span>
                  </span>
                </div>
                <p class="launch-wizard__subtitle">
                  {{
                    t(
                      allReady
                        ? 'commerce.payment.wizard.allDirectReadyTitle'
                        : 'commerce.payment.wizard.directReadinessDesc'
                    )
                  }}
                </p>
              </div>
            </div>

            <div class="launch-wizard__progress-wrap">
              <div class="launch-wizard__progress-bar">
                <el-progress
                  :percentage="wizardPercentage"
                  :status="allReady ? 'success' : undefined"
                  :show-text="false"
                  :stroke-width="8"
                />
              </div>
              <el-button
                v-if="allReady"
                link
                size="small"
                @click="wizardCollapsed = true"
              >
                {{ t('commerce.payment.wizard.collapse') }}
              </el-button>
            </div>
          </header>

          <div class="launch-wizard__steps">
            <button
              v-for="step in wizardSteps"
              :key="step.id"
              type="button"
              class="wizard-step"
              :class="step.done ? 'wizard-step--done' : 'wizard-step--pending'"
              @click="handleWizardStepClick(step.id)"
            >
              <div class="wizard-step__top">
                <span class="wizard-step__title">{{ step.title }}</span>
                <status-tag
                  :tone="step.done ? 'success' : 'warning'"
                  :label="
                    t(
                      step.done
                        ? 'commerce.payment.wizard.doneTag'
                        : 'commerce.payment.wizard.pendingTag'
                    )
                  "
                />
              </div>
              <p class="wizard-step__desc">{{ step.desc }}</p>
              <span class="wizard-step__action">
                <span>{{ t('commerce.payment.wizard.goConfigure') }}</span>
                <el-icon><ArrowRight /></el-icon>
              </span>
            </button>
          </div>

          <footer class="launch-wizard__recharge-note">
            <span class="launch-wizard__recharge-note-text">
              {{ t('commerce.payment.wizard.optionalRechargeNote') }}
            </span>
            <el-button link type="primary" size="small" @click="selectTab('pricing')">
              {{ t('commerce.payment.wizard.optionalRechargeAction') }}
            </el-button>
          </footer>
        </template>
      </section>

      <!-- 独立「允许商品在线直付」总开关与就绪检查卡片（与余额充值及档位完全正交） -->
      <section
        v-if="currentTab === 'providers'"
        class="direct-pay-card"
        :aria-label="t('commerce.payment.directPay.title')"
      >
        <div class="direct-pay-card__header">
          <div class="direct-pay-card__heading">
            <span
              class="launch-wizard__status-badge"
              :class="
                settings.direct_pay_enabled
                  ? 'launch-wizard__status-badge--ok'
                  : directPayReadinessIssues.length === 0
                    ? 'launch-wizard__status-badge--muted'
                    : 'launch-wizard__status-badge--warn'
              "
            >
              <el-icon>
                <CircleCheckFilled v-if="settings.direct_pay_enabled || directPayReadinessIssues.length === 0" />
                <WarningFilled v-else />
              </el-icon>
            </span>
            <div class="direct-pay-card__titles">
              <div class="direct-pay-card__title-row">
                <h2 class="direct-pay-card__title">{{ t('commerce.payment.directPay.title') }}</h2>
                <status-tag
                  :tone="settings.direct_pay_enabled ? 'success' : 'neutral'"
                  :label="
                    t(
                      settings.direct_pay_enabled
                        ? 'commerce.payment.directPay.statusOpen'
                        : 'commerce.payment.directPay.statusClosed'
                    )
                  "
                />
              </div>
              <p class="direct-pay-card__desc">{{ t('commerce.payment.directPay.desc') }}</p>
            </div>
          </div>

          <div class="direct-pay-card__control">
            <span class="direct-pay-card__switch-label">
              {{ t('commerce.payment.directPay.switchLabel') }}
            </span>
            <el-switch
              :model-value="Boolean(settings.direct_pay_enabled)"
              :loading="directPayToggling"
              :disabled="directPayToggleDisabled"
              :aria-label="t('commerce.payment.directPay.switchLabel')"
              @change="val => changeDirectPayAvailability(Boolean(val))"
            />
          </div>
        </div>

        <div
          v-if="directPayReadinessIssues.length > 0"
          class="direct-pay-card__readiness direct-pay-card__readiness--pending"
        >
          <div class="direct-pay-card__readiness-title">
            {{ t('commerce.payment.directPay.readinessTitle') }}
          </div>
          <ul class="direct-pay-card__issues">
            <li
              v-for="issueCode in directPayReadinessIssues"
              :key="issueCode"
              class="direct-pay-card__issue"
            >
              <span class="direct-pay-card__issue-text">{{ directPayIssueText(issueCode) }}</span>
              <el-button
                link
                type="primary"
                size="small"
                @click="handleDirectPayIssueClick(issueCode)"
              >
                {{ t('commerce.payment.wizard.goConfigure') }}
              </el-button>
            </li>
          </ul>
        </div>

        <div v-else class="direct-pay-card__ready-footer">
          <inline-hint tone="success" :text="t('commerce.payment.directPay.readyHint')" />
        </div>
      </section>

      <!-- 独立「开放余额充值」总开关与就绪检查卡片（与商品在线直付卡片视觉对称） -->
      <section
        v-if="currentTab === 'pricing'"
        class="direct-pay-card recharge-availability-card"
        :aria-label="t('commerce.payment.openRecharge')"
      >
        <div class="direct-pay-card__header">
          <div class="direct-pay-card__heading">
            <span
              class="launch-wizard__status-badge"
              :class="
                settings.enabled
                  ? 'launch-wizard__status-badge--ok'
                  : readinessIssues.length === 0
                    ? 'launch-wizard__status-badge--muted'
                    : 'launch-wizard__status-badge--warn'
              "
            >
              <el-icon>
                <CircleCheckFilled v-if="settings.enabled || readinessIssues.length === 0" />
                <WarningFilled v-else />
              </el-icon>
            </span>
            <div class="direct-pay-card__titles">
              <div class="direct-pay-card__title-row">
                <h2 class="direct-pay-card__title">{{ t('commerce.payment.openRecharge') }}</h2>
                <status-tag
                  :tone="settings.enabled ? 'success' : 'neutral'"
                  :label="
                    t(
                      settings.enabled
                        ? 'commerce.payment.statusRechargeOpen'
                        : 'commerce.payment.statusRechargeClosed'
                    )
                  "
                />
              </div>
              <p class="direct-pay-card__desc">{{ t('commerce.payment.newOrdersHint') }}</p>
            </div>
          </div>

          <div class="direct-pay-card__control">
            <span class="direct-pay-card__switch-label">
              {{ t('commerce.payment.openCheckout') }}
            </span>
            <el-switch
              :model-value="Boolean(settings.enabled)"
              :loading="toggling"
              :disabled="rechargeToggleDisabled"
              :aria-label="t('commerce.payment.openRecharge')"
              @change="val => changeCheckoutAvailability(Boolean(val))"
            />
          </div>
        </div>

        <div
          v-if="readinessIssues.length > 0"
          class="direct-pay-card__readiness direct-pay-card__readiness--pending"
        >
          <div class="direct-pay-card__readiness-title">
            {{ t('commerce.payment.readiness') }}
          </div>
          <ul class="direct-pay-card__issues">
            <li
              v-for="issueCode in readinessIssues"
              :key="issueCode"
              class="direct-pay-card__issue"
            >
              <span class="direct-pay-card__issue-text">{{ directPayIssueText(issueCode) }}</span>
              <el-button
                link
                type="primary"
                size="small"
                @click="handleReadinessIssueClick(issueCode)"
              >
                {{ t('commerce.payment.wizard.goConfigure') }}
              </el-button>
            </li>
          </ul>
        </div>

        <div v-else class="direct-pay-card__ready-footer">
          <inline-hint tone="success" :text="t('commerce.payment.wizard.allReadyTitle')" />
        </div>
      </section>

      <!-- 四域工作区内容（使用 v-show 保活子面板草稿并汇总脏状态） -->
      <div ref="workspaceRef" class="payment-configuration__workspace" role="tabpanel">
        <payment-provider-hub
          v-if="visitedTabs.providers"
          v-show="currentTab === 'providers'"
          :settings="settings"
          :can-edit="canEdit"
          :busy="busy"
          :reload-required="reloadRequired"
          :diagnosing-merchant-id="diagnosingMerchantId"
          :toggling-merchant-id="togglingMerchantId"
          :deleting-merchant-id="deletingMerchantId"
          @create="openCreateMerchant"
          @edit="openEditMerchant"
          @delete="handleDeleteMerchant"
          @toggle-enabled="handleToggleMerchantEnabled"
          @diagnose="handleRunDiagnostic"
          @navigate-webhooks="selectTab('webhooks')"
        />

        <payment-routing-panel
          v-if="visitedTabs.routing"
          v-show="currentTab === 'routing'"
          :settings="settings"
          :can-edit="canEdit"
          :busy="busy"
          :reload-required="reloadRequired"
          @saved="handleBindingSaved"
          @saved-settings="handleSettingsSaved"
          @reordered="handleMethodsReordered"
          @conflict="handleConflict"
          @navigate-providers="selectTab('providers')"
          @update:dirty="val => (routingDirty = val)"
        />

        <payment-pricing-panel
          v-if="visitedTabs.pricing"
          v-show="currentTab === 'pricing'"
          :settings="settings"
          :can-edit="canEdit"
          :busy="busy"
          :loading="loading"
          :load-error="loadError"
          :reload-required="reloadRequired"
          @saved-policy="handlePolicySaved"
          @saved-package="handlePackageSaved"
          @conflict="handleConflict"
          @reload="load"
          @update:dirty="val => (pricingDirty = val)"
        />

        <payment-webhooks-panel
          v-if="visitedTabs.webhooks"
          v-show="currentTab === 'webhooks'"
          :settings="settings"
          :can-edit="canEdit"
          :busy="busy"
          :reload-required="reloadRequired"
          @saved-addresses="handleAddressesSaved"
          @conflict="handleConflict"
          @update:dirty="val => (webhooksDirty = val)"
        />
      </div>
    </template>

    <!-- 侧滑商户参数与凭据轮换抽屉 -->
    <payment-merchant-drawer
      v-if="merchantDrawerMounted"
      v-model="merchantDrawerOpen"
      :merchant="editingMerchant"
      :initial-channel="createChannel"
      :notify-origin="settings?.addresses?.notify_origin ?? ''"
      :encryption-ready="settings?.encryption_ready === true"
      :reload-required="reloadRequired"
      @saved="handleMerchantSaved"
      @conflict="handleConflict"
      @reload="handleReloadFromConflict"
    />

    <!-- 买家收银台实时预览弹窗 -->
    <app-dialog
      v-model="previewDialogOpen"
      size="md"
      :title="t('commerce.payment.previewBuyerCheckout')"
      :subtitle="t('commerce.payment.preview.hint')"
      destroy-on-close
    >
      <payment-buyer-preview
        v-if="settings && previewDialogOpen"
        :settings="settings"
        initial-terminal="DESKTOP"
        initial-scene="checkout"
      />
    </app-dialog>

    <!-- 服务商只读连通性诊断弹窗 -->
    <app-dialog
      v-model="diagnosticDialogOpen"
      size="sm"
      :title="t('commerce.payment.diagnostic.title')"
      :subtitle="t('commerce.payment.diagnostic.subtitle')"
      :loading="diagnosticLoading"
      destroy-on-close
      @close="handleDiagnosticClosed"
    >
      <template v-if="diagnosticMerchant" #status>
        <div class="diagnostic-modal__merchant-pill">
          <payment-brand-icon :channel="diagnosticMerchant.channel" size="sm" />
          <span>{{ diagnosticMerchant.name }}</span>
        </div>
      </template>

      <div class="diagnostic-modal__body">
        <p v-if="diagnosticLoading && !diagnosticResult && !diagnosticError" class="diagnostic-modal__running">
          {{ t('commerce.payment.diagnostic.running') }}
        </p>

        <el-result v-if="diagnosticError" status="error" :title="diagnosticError" />

        <template v-if="diagnosticResult">
          <div
            class="diagnostic-summary"
            :class="
              diagnosticResult.healthy
                ? 'diagnostic-summary--healthy'
                : 'diagnostic-summary--unhealthy'
            "
          >
            <div class="diagnostic-summary__main">
              <el-icon class="diagnostic-summary__icon">
                <CircleCheckFilled v-if="diagnosticResult.healthy" />
                <CircleCloseFilled v-else />
              </el-icon>
              <span class="diagnostic-summary__title">
                {{
                  t(
                    diagnosticResult.healthy
                      ? 'commerce.payment.diagnostic.healthyTitle'
                      : 'commerce.payment.diagnostic.unhealthyTitle'
                  )
                }}
              </span>
            </div>
            <status-tag
              variant="category"
              class="saber-mono"
              :label="
                t('commerce.payment.diagnostic.latency', {
                  ms: diagnosticResult.latency_ms,
                })
              "
            />
          </div>

          <ul class="diagnostic-checks">
            <li v-for="check in diagnosticChecks" :key="check.code" class="diagnostic-check">
              <el-icon
                class="diagnostic-check__icon"
                :class="check.ok ? 'diagnostic-check__icon--ok' : 'diagnostic-check__icon--fail'"
              >
                <CircleCheckFilled v-if="check.ok" />
                <CircleCloseFilled v-else />
              </el-icon>
              <div class="diagnostic-check__content">
                <div class="diagnostic-check__header">
                  <span class="diagnostic-check__name">
                    {{ t(`commerce.payment.diagnostic.checkName.${check.code}`) }}
                  </span>
                  <status-tag
                    :tone="check.ok ? 'success' : 'danger'"
                    :label="
                      t(
                        check.ok
                          ? 'commerce.payment.diagnostic.passed'
                          : 'commerce.payment.diagnostic.failed'
                      )
                    "
                  />
                </div>
                <p v-if="check.detail" class="diagnostic-check__detail">{{ check.detail }}</p>
              </div>
            </li>
          </ul>
        </template>
      </div>

      <template #footer="{ close }">
        <el-button :disabled="diagnosticLoading" @click="close">
          {{ t('common.close') }}
        </el-button>
        <el-button
          v-if="diagnosticMerchant && canEdit"
          type="primary"
          :loading="diagnosticLoading"
          @click="handleRunDiagnostic(diagnosticMerchant)"
        >
          {{ t('commerce.payment.diagnostic.retest') }}
        </el-button>
      </template>
    </app-dialog>
  </section>
</template>

<script setup lang="ts">
import { computed, defineAsyncComponent, onMounted, ref, watch } from 'vue';
import { useI18n } from 'vue-i18n';
import {
  ArrowRight,
  CircleCheckFilled,
  CircleCloseFilled,
  WarningFilled,
} from '@element-plus/icons-vue';
import { BladeBusinessError } from '@/axios';
import {
  deletePaymentMerchant,
  getPaymentSettings,
  savePaymentMerchant,
  savePaymentSettings,
  testPaymentMerchant,
  type CustomRechargePolicy,
  type DiagnosticCheck,
  type DiagnosticCheckCode,
  type PaymentBinding,
  type PaymentChannel,
  type PaymentMerchant,
  type PaymentMerchantDiagnostic,
  type PaymentSettings,
  type RechargePackage,
  type ReorderPaymentMethodsReply,
} from '@/api/commerce/payment';
import AppDialog from '@/components/app-dialog/main.vue';
import InlineHint from '@/components/inline-hint/main.vue';
import StatusTag from '@/components/status-tag/main.vue';
import { useUserStore } from '@/store/user';
import {
  confirmAction,
  notifyConflictReload,
  showErrorMessage,
  showSuccessMessage,
} from '@/utils/feedback';
import { getAuthSession, isSessionCurrent } from '@/utils/session';
import { versionConflict } from '../adminSupport';
import type { PaymentTabKey } from '../settingsNavigation';
import PaymentBrandIcon from './payment-brand-icon.vue';
import PaymentProviderHub from './payment-provider-hub.vue';

const PaymentBuyerPreview = defineAsyncComponent(() => import('./payment-buyer-preview.vue'));
const PaymentMerchantDrawer = defineAsyncComponent(() => import('./payment-merchant-drawer.vue'));
const PaymentPricingPanel = defineAsyncComponent(() => import('./payment-pricing-panel.vue'));
const PaymentRoutingPanel = defineAsyncComponent(() => import('./payment-routing-panel.vue'));
const PaymentWebhooksPanel = defineAsyncComponent(() => import('./payment-webhooks-panel.vue'));

export interface PaymentHeaderState {
  hasSettings: boolean;
  enabled: boolean;
  revision: string;
  directPayEnabled?: boolean;
  directPayRevision?: string;
  directPayToggling?: boolean;
  directPayToggleDisabled?: boolean;
  directPayReadinessCount?: number;
  balancePayEnabled?: boolean;
  canEdit: boolean;
  loading: boolean;
  toggling: boolean;
  busy: boolean;
  toggleDisabled: boolean;
  merchantCount?: number;
  boundMethodCount?: number;
  totalMethodCount?: number;
  activePackageCount?: number;
  customRechargeEnabled?: boolean;
  wizardDoneCount?: number;
  wizardTotalCount?: number;
  webhookReady?: boolean;
  encryptionReady?: boolean;
  routingDirty?: boolean;
  pricingDirty?: boolean;
  webhooksDirty?: boolean;
}

type WizardStepId = 'CRYPTO_WEBHOOK' | 'MERCHANT_CRED' | 'PAYMENT_METHOD';
type DirectPayIssueId = 'ENCRYPTION' | 'NOTIFY_ORIGIN' | 'PAYMENT_METHOD';
type RechargeReadinessIssueId = DirectPayIssueId | 'RECHARGE_PACKAGE';

interface WizardStepItem {
  id: WizardStepId;
  done: boolean;
  title: string;
  desc: string;
}

const DIAGNOSTIC_ORDER: DiagnosticCheckCode[] = ['CREDENTIAL', 'GATEWAY', 'WEBHOOK', 'PROTOCOL'];

const props = withDefaults(
  defineProps<{
    activeTab?: PaymentTabKey;
    hideTabs?: boolean;
  }>(),
  {
    activeTab: undefined,
    hideTabs: false,
  }
);

const emit = defineEmits<{
  'update:headerState': [state: PaymentHeaderState];
  'update:activeTab': [tab: PaymentTabKey];
}>();

const { t, te } = useI18n();
const user = useUserStore();
const canEdit = computed(() => user.permission['commerce:payment:settings:edit'] === true);

const settings = ref<PaymentSettings>();
const internalTab = ref<PaymentTabKey>(props.activeTab ?? 'providers');
const currentTab = computed<PaymentTabKey>(() =>
  props.activeTab !== undefined ? props.activeTab : internalTab.value
);

watch(
  () => props.activeTab,
  next => {
    if (next !== undefined) {
      internalTab.value = next;
    }
  }
);

const selectTab = (nextTab: PaymentTabKey) => {
  internalTab.value = nextTab;
  emit('update:activeTab', nextTab);
};

const visitedTabs = ref<Record<PaymentTabKey, boolean>>({
  providers: false,
  routing: false,
  pricing: false,
  webhooks: false,
});

watch(
  currentTab,
  tab => {
    visitedTabs.value[tab] = true;
  },
  { immediate: true }
);

const workspaceRef = ref<HTMLElement>();
const loading = ref(false);
const loadError = ref(false);
const reloadRequired = ref(false);
const toggling = ref(false);
const directPayToggling = ref(false);
const togglingMerchantId = ref('');
const deletingMerchantId = ref('');
const wizardCollapsed = ref(false);
const wizardInitialized = ref(false);
const routingDirty = ref(false);
const pricingDirty = ref(false);
const webhooksDirty = ref(false);

// 商户抽屉状态
const merchantDrawerOpen = ref(false);
const merchantDrawerMounted = ref(false);
watch(
  merchantDrawerOpen,
  open => {
    if (open) merchantDrawerMounted.value = true;
  },
  { immediate: true }
);
const editingMerchant = ref<PaymentMerchant | null>(null);
const createChannel = ref<PaymentChannel>('ALIPAY');

// 买家预览弹窗状态
const previewDialogOpen = ref(false);

// 连通性诊断弹窗状态（独立按商户锁定，防重复点击）
const diagnosticDialogOpen = ref(false);
const diagnosticMerchant = ref<PaymentMerchant | null>(null);
const diagnosingMerchantId = ref('');
const diagnosticLoading = computed(() => Boolean(diagnosingMerchantId.value));
const diagnosticResult = ref<PaymentMerchantDiagnostic | null>(null);
const diagnosticError = ref('');
let diagnosticSeq = 0;

const busy = computed(
  () =>
    toggling.value ||
    directPayToggling.value ||
    Boolean(togglingMerchantId.value) ||
    Boolean(deletingMerchantId.value)
);
const canChange = computed(
  () =>
    Boolean(settings.value) &&
    !busy.value &&
    !loading.value &&
    !loadError.value &&
    !reloadRequired.value
);

const isMerchantActivatable = (merchant?: PaymentMerchant) =>
  Boolean(merchant && merchant.enabled && merchant.credential_configured);

const computeDirectPayReadinessIssues = (current?: PaymentSettings): DirectPayIssueId[] => {
  if (!current) return [];
  const issues: DirectPayIssueId[] = [];
  if (!current.encryption_ready) issues.push('ENCRYPTION');
  const activeMerchantMap = new Map<string, PaymentMerchant>();
  for (const merchant of current.merchants) {
    if (isMerchantActivatable(merchant)) {
      activeMerchantMap.set(merchant.id, merchant);
    }
  }
  const activeBindings = current.bindings.filter(
    binding => binding.enabled && activeMerchantMap.has(binding.merchant_id)
  );
  const hasGlobalOrigin = Boolean(current.addresses?.notify_origin?.trim());
  const missingBoundNotify = activeBindings.some(
    binding => !activeMerchantMap.get(binding.merchant_id)?.notify_url?.trim()
  );
  if (!hasGlobalOrigin && (activeBindings.length === 0 || missingBoundNotify)) {
    issues.push('NOTIFY_ORIGIN');
  }
  if (activeBindings.length === 0) {
    issues.push('PAYMENT_METHOD');
  }
  return issues;
};

const computeReadinessIssues = (current?: PaymentSettings): RechargeReadinessIssueId[] => {
  if (!current) return [];
  const issues: RechargeReadinessIssueId[] = [...computeDirectPayReadinessIssues(current)];
  const hasPricing =
    current.packages.some(item => item.enabled) || current.custom_policy?.enabled === true;
  if (!hasPricing) issues.push('RECHARGE_PACKAGE');
  return issues;
};

const readinessIssues = computed<RechargeReadinessIssueId[]>(() =>
  computeReadinessIssues(settings.value)
);
const directPayReadinessIssues = computed<string[]>(() => {
  const current = settings.value;
  if (!current) return [];
  const raw = Array.isArray(current.direct_pay_readiness_issues)
    ? current.direct_pay_readiness_issues
    : computeDirectPayReadinessIssues(current);
  return raw.filter(issue => issue !== 'RECHARGE_PACKAGE');
});

const wizardSteps = computed<WizardStepItem[]>(() => {
  const current = settings.value;
  const issues = new Set(directPayReadinessIssues.value);
  const cryptoWebhookDone = Boolean(current?.encryption_ready) && !issues.has('ENCRYPTION') && !issues.has('NOTIFY_ORIGIN');
  const merchantCredDone = Boolean(current?.merchants.some(isMerchantActivatable));
  const paymentMethodDone = Boolean(current) && !issues.has('PAYMENT_METHOD');
  return [
    {
      id: 'CRYPTO_WEBHOOK',
      done: cryptoWebhookDone,
      title: t('commerce.payment.wizard.stepCryptoWebhookTitle'),
      desc: t('commerce.payment.wizard.stepCryptoWebhookDesc'),
    },
    {
      id: 'MERCHANT_CRED',
      done: merchantCredDone,
      title: t('commerce.payment.wizard.stepMerchantCredTitle'),
      desc: t('commerce.payment.wizard.stepMerchantCredDesc'),
    },
    {
      id: 'PAYMENT_METHOD',
      done: paymentMethodDone,
      title: t('commerce.payment.wizard.stepMethodEnableTitle'),
      desc: t('commerce.payment.wizard.stepMethodEnableDesc'),
    },
  ];
});

const allReady = computed(
  () => Boolean(settings.value) && wizardSteps.value.every(step => step.done)
);

const completedWizardCount = computed(() => wizardSteps.value.filter(step => step.done).length);
const wizardPercentage = computed(() =>
  Math.round((completedWizardCount.value / wizardSteps.value.length) * 100)
);

const activeMethodsCount = computed(() => {
  const current = settings.value;
  if (!current) return 0;
  return current.bindings.filter(
    binding =>
      binding.enabled &&
      current.merchants.some(
        merchant => merchant.id === binding.merchant_id && isMerchantActivatable(merchant)
      )
  ).length;
});

const activePackagesCount = computed(() =>
  settings.value ? settings.value.packages.filter(pkg => pkg.enabled).length : 0
);

const customRechargeEnabled = computed(() => settings.value?.custom_policy?.enabled === true);

const webhookReady = computed(() =>
  Boolean(settings.value?.encryption_ready && !readinessIssues.value.includes('NOTIFY_ORIGIN'))
);

const diagnosticChecks = computed<DiagnosticCheck[]>(() => {
  const checks = diagnosticResult.value?.checks ?? [];
  return [...checks].sort(
    (left, right) => DIAGNOSTIC_ORDER.indexOf(left.code) - DIAGNOSTIC_ORDER.indexOf(right.code)
  );
});

const directPayToggleDisabled = computed(
  () =>
    !canEdit.value ||
    busy.value ||
    loading.value ||
    loadError.value ||
    reloadRequired.value ||
    (!settings.value?.direct_pay_enabled && directPayReadinessIssues.value.length > 0)
);

const rechargeToggleDisabled = computed(
  () =>
    !canEdit.value ||
    busy.value ||
    loading.value ||
    loadError.value ||
    reloadRequired.value ||
    (!settings.value?.enabled && readinessIssues.value.length > 0)
);

const headerState = computed<PaymentHeaderState>(() => ({
  hasSettings: Boolean(settings.value),
  enabled: settings.value?.enabled === true,
  revision: settings.value?.revision ?? '0',
  directPayEnabled: settings.value?.direct_pay_enabled === true,
  directPayRevision: settings.value?.direct_pay_revision ?? '0',
  directPayToggling: directPayToggling.value,
  directPayToggleDisabled: directPayToggleDisabled.value,
  directPayReadinessCount: directPayReadinessIssues.value.length,
  balancePayEnabled: settings.value?.platform_policy?.balance_pay_enabled ?? true,
  canEdit: canEdit.value,
  loading: loading.value,
  toggling: toggling.value,
  busy: busy.value,
  toggleDisabled: rechargeToggleDisabled.value,
  merchantCount: settings.value?.merchants.length ?? 0,
  boundMethodCount: activeMethodsCount.value,
  totalMethodCount: 2,
  activePackageCount: activePackagesCount.value,
  customRechargeEnabled: customRechargeEnabled.value,
  wizardDoneCount: settings.value ? completedWizardCount.value : 0,
  wizardTotalCount: wizardSteps.value.length,
  webhookReady: webhookReady.value,
  encryptionReady: settings.value?.encryption_ready === true,
  routingDirty: routingDirty.value,
  pricingDirty: pricingDirty.value,
  webhooksDirty: webhooksDirty.value,
}));

const updateRow = <T, K extends keyof T>(rows: T[], field: K, value: T) => {
  const index = rows.findIndex(row => row[field] === value[field]);
  if (index === -1) rows.push(value);
  else rows[index] = value;
};

const isPaymentSettings = (value: object): value is PaymentSettings =>
  'addresses' in value && 'merchants' in value && 'bindings' in value && 'packages' in value;

const writeError = (error: object) => {
  if (versionConflict(error) || (error instanceof BladeBusinessError && error.code === 48302)) {
    reloadRequired.value = true;
    void notifyConflictReload({
      title: t('common.conflictTitle'),
      message: t('commerce.payment.versionConflict'),
      reloadLabel: t('commerce.payment.reloadNow'),
      onReload: load,
    });
    return;
  }
  showErrorMessage(
    error instanceof BladeBusinessError ? error.message : t('commerce.payment.saveUnconfirmed')
  );
};

const load = async () => {
  if (loading.value || busy.value) return;
  const generation = getAuthSession()?.generation;
  loading.value = true;
  loadError.value = false;
  try {
    const next = await getPaymentSettings();
    if (generation && !isSessionCurrent(generation)) return;
    settings.value = next;
    reloadRequired.value = false;
    if (!wizardInitialized.value) {
      wizardCollapsed.value =
        (next.direct_pay_enabled === true || next.enabled === true) &&
        computeDirectPayReadinessIssues(next).length === 0;
      wizardInitialized.value = true;
    }
  } catch {
    if (!generation || isSessionCurrent(generation)) loadError.value = true;
  } finally {
    loading.value = false;
  }
};

const handleWizardStepClick = (stepId: WizardStepId) => {
  const current = settings.value;
  if (!current) return;
  switch (stepId) {
    case 'CRYPTO_WEBHOOK':
      selectTab('webhooks');
      return;
    case 'MERCHANT_CRED':
      selectTab('providers');
      workspaceRef.value?.scrollIntoView?.({ behavior: 'smooth', block: 'start' });
      return;
    case 'PAYMENT_METHOD': {
      const hasReadyMerchant = current.merchants.some(isMerchantActivatable);
      selectTab(hasReadyMerchant ? 'routing' : 'providers');
      return;
    }
  }
};

const openCreateMerchant = (channel?: PaymentChannel) => {
  if (!canEdit.value || !canChange.value) return;
  editingMerchant.value = null;
  createChannel.value = channel ?? 'ALIPAY';
  merchantDrawerOpen.value = true;
};

const openEditMerchant = (merchant: PaymentMerchant) => {
  if (!canEdit.value || !canChange.value) return;
  editingMerchant.value = merchant;
  createChannel.value = merchant.channel;
  merchantDrawerOpen.value = true;
};

const handleDirectPayIssueClick = (issueCode: string) => {
  if (issueCode === 'ENCRYPTION' || issueCode === 'NOTIFY_ORIGIN') {
    selectTab('webhooks');
    return;
  }
  const current = settings.value;
  if (!current) return;
  const hasReadyMerchant = current.merchants.some(isMerchantActivatable);
  selectTab(hasReadyMerchant ? 'routing' : 'providers');
};

const handleReadinessIssueClick = (issueCode: string) => {
  if (issueCode === 'RECHARGE_PACKAGE') {
    workspaceRef.value?.scrollIntoView?.({ behavior: 'smooth', block: 'start' });
    return;
  }
  handleDirectPayIssueClick(issueCode);
};

const directPayIssueText = (issueCode: string) => {
  const key = `commerce.payment.issue.${issueCode}`;
  return te(key) ? t(key) : issueCode;
};

const syncLocalReadiness = (current: PaymentSettings) => {
  current.readiness_issues = computeReadinessIssues(current);
  current.direct_pay_readiness_issues = computeDirectPayReadinessIssues(current);
};

const handleMerchantSaved = (merchant: PaymentMerchant) => {
  const current = settings.value;
  if (!current) {
    void load();
    return;
  }
  updateRow(current.merchants, 'id', merchant);
  syncLocalReadiness(current);
};

const handleDeleteMerchant = async (merchant: PaymentMerchant) => {
  const current = settings.value;
  const generation = getAuthSession()?.generation;
  if (!canEdit.value || !canChange.value || !current || !generation || deletingMerchantId.value) {
    return;
  }
  try {
    const accepted = await confirmAction({
      title: t('commerce.common.confirmAction'),
      message: t('commerce.payment.providerHub.confirmDelete', { name: merchant.name }),
      type: 'warning',
      danger: true,
    });
    if (!accepted || !isSessionCurrent(generation)) return;

    deletingMerchantId.value = merchant.id;
    await deletePaymentMerchant({ id: merchant.id, revision: merchant.revision });
    if (!isSessionCurrent(generation)) return;
    current.merchants = current.merchants.filter(item => item.id !== merchant.id);
    current.bindings = current.bindings.filter(
      binding => !(binding.merchant_id === merchant.id && !binding.enabled)
    );
    syncLocalReadiness(current);
    if (editingMerchant.value?.id === merchant.id) {
      merchantDrawerOpen.value = false;
      editingMerchant.value = null;
    }
    showSuccessMessage(t('common.operationSuccess'));
  } catch (error) {
    if (isSessionCurrent(generation)) writeError(error as object);
  } finally {
    deletingMerchantId.value = '';
  }
};

const handleToggleMerchantEnabled = async (merchant: PaymentMerchant, nextEnabled: boolean) => {
  const current = settings.value;
  const generation = getAuthSession()?.generation;
  if (!canEdit.value || !canChange.value || !current || !generation || togglingMerchantId.value) {
    return;
  }
  togglingMerchantId.value = merchant.id;
  try {
    const allowRefund = Boolean(merchant.allow_refund);
    const allowUserRefund = allowRefund && Boolean(merchant.allow_user_refund);
    const saved = await savePaymentMerchant({
      id: merchant.id,
      channel: merchant.channel,
      merchant_ref: merchant.merchant_ref,
      app_ref: merchant.app_ref,
      gateway_url: merchant.gateway_url,
      notify_url: merchant.notify_url ?? '',
      name: merchant.name,
      enabled: nextEnabled,
      allow_refund: allowRefund,
      allow_user_refund: allowUserRefund,
      revision: merchant.revision,
    });
    if (!isSessionCurrent(generation)) return;
    updateRow(current.merchants, 'id', saved);
    syncLocalReadiness(current);
    showSuccessMessage(t('common.operationSuccess'));
  } catch (error) {
    if (isSessionCurrent(generation)) writeError(error as object);
  } finally {
    togglingMerchantId.value = '';
  }
};

const handleRunDiagnostic = async (merchant: PaymentMerchant) => {
  const generation = getAuthSession()?.generation;
  if (!canEdit.value || !generation || diagnosingMerchantId.value) return;
  const seq = ++diagnosticSeq;
  diagnosticMerchant.value = merchant;
  diagnosticResult.value = null;
  diagnosticError.value = '';
  diagnosticDialogOpen.value = true;
  diagnosingMerchantId.value = merchant.id;
  try {
    const result = await testPaymentMerchant(merchant.id);
    if (!isSessionCurrent(generation) || seq !== diagnosticSeq) return;
    diagnosticResult.value = result;
  } catch (error) {
    if (!isSessionCurrent(generation) || seq !== diagnosticSeq) return;
    diagnosticError.value =
      error instanceof BladeBusinessError
        ? error.message
        : t('commerce.payment.diagnostic.requestFailed');
  } finally {
    if (seq === diagnosticSeq) {
      diagnosingMerchantId.value = '';
    }
  }
};

const handleDiagnosticClosed = () => {
  diagnosticSeq += 1;
  diagnosingMerchantId.value = '';
  diagnosticMerchant.value = null;
  diagnosticResult.value = null;
  diagnosticError.value = '';
};

const handleBindingSaved = (binding?: PaymentBinding) => {
  const current = settings.value;
  if (!current || !binding) {
    void load();
    return;
  }
  updateRow(current.bindings, 'method', binding);
  current.bindings.sort(
    (left, right) => left.sort - right.sort || left.method.localeCompare(right.method)
  );
  syncLocalReadiness(current);
};

const handleSettingsSaved = (next?: PaymentSettings) => {
  if (next && isPaymentSettings(next)) {
    settings.value = next;
    reloadRequired.value = false;
    syncLocalReadiness(next);
    return;
  }
  void load();
};

const handleMethodsReordered = (reply?: ReorderPaymentMethodsReply) => {
  const current = settings.value;
  if (!current || !reply) {
    void load();
    return;
  }
  if (reply.platform_policy) {
    current.platform_policy = reply.platform_policy;
  }
  for (const binding of reply.bindings ?? []) {
    updateRow(current.bindings, 'method', binding);
  }
  current.bindings.sort(
    (left, right) => left.sort - right.sort || left.method.localeCompare(right.method)
  );
  syncLocalReadiness(current);
};

const handlePolicySaved = (policy?: CustomRechargePolicy) => {
  const current = settings.value;
  if (!current || !policy) {
    void load();
    return;
  }
  current.custom_policy = policy;
  syncLocalReadiness(current);
};

const handlePackageSaved = (item?: RechargePackage) => {
  const current = settings.value;
  if (!current || !item) {
    void load();
    return;
  }
  updateRow(current.packages, 'id', item);
  current.packages.sort(
    (left, right) =>
      left.sort - right.sort || left.id.localeCompare(right.id, undefined, { numeric: true })
  );
  syncLocalReadiness(current);
};

const handleAddressesSaved = (next?: PaymentSettings) => {
  if (next && isPaymentSettings(next)) {
    settings.value = next;
    reloadRequired.value = false;
    return;
  }
  void load();
};

const handleConflict = () => {
  reloadRequired.value = true;
  if (!merchantDrawerOpen.value) {
    void notifyConflictReload({
      title: t('common.conflictTitle'),
      message: t('commerce.payment.versionConflict'),
      reloadLabel: t('commerce.payment.reloadNow'),
      onReload: load,
    });
  }
};

const handleReloadFromConflict = () => {
  merchantDrawerOpen.value = false;
  void load();
};

const openPreview = () => {
  if (!settings.value) return;
  previewDialogOpen.value = true;
};

const changeCheckoutAvailability = async (requestedEnabled?: boolean) => {
  const current = settings.value;
  const generation = getAuthSession()?.generation;
  if (!canEdit.value || !canChange.value || !current || !generation) return;
  const enabled = typeof requestedEnabled === 'boolean' ? requestedEnabled : !current.enabled;
  if (enabled === Boolean(current.enabled)) return;
  if (enabled && readinessIssues.value.length > 0) return;

  toggling.value = true;
  try {
    const accepted = await confirmAction({
      title: t('commerce.common.confirmAction'),
      message: t(enabled ? 'commerce.payment.confirmOpen' : 'commerce.payment.confirmClose'),
      type: 'warning',
      danger: !enabled,
    });
    if (!accepted || !isSessionCurrent(generation)) return;
    const next = await savePaymentSettings({
      scope: 'RECHARGE',
      enabled,
      revision: current.revision,
    });
    if (isSessionCurrent(generation)) {
      settings.value = next;
      showSuccessMessage(t('common.operationSuccess'));
    }
  } catch (error) {
    if (isSessionCurrent(generation)) writeError(error as object);
  } finally {
    toggling.value = false;
  }
};

const changeDirectPayAvailability = async (requestedEnabled?: boolean) => {
  const current = settings.value;
  const generation = getAuthSession()?.generation;
  if (!canEdit.value || !canChange.value || !current || !generation) return;
  const nextEnabled =
    typeof requestedEnabled === 'boolean' ? requestedEnabled : !current.direct_pay_enabled;
  if (nextEnabled === Boolean(current.direct_pay_enabled)) return;
  if (nextEnabled && directPayReadinessIssues.value.length > 0) return;

  directPayToggling.value = true;
  try {
    const accepted = await confirmAction({
      title: t('commerce.common.confirmAction'),
      message: t(
        nextEnabled
          ? 'commerce.payment.directPay.confirmEnable'
          : 'commerce.payment.directPay.confirmDisable'
      ),
      type: 'warning',
      danger: !nextEnabled,
    });
    if (!accepted || !isSessionCurrent(generation)) return;
    const next = await savePaymentSettings({
      scope: 'DIRECT_PAY',
      direct_pay_enabled: nextEnabled,
      direct_pay_revision: current.direct_pay_revision ?? '0',
    });
    if (isSessionCurrent(generation)) {
      settings.value = next;
      showSuccessMessage(
        t(
          next.direct_pay_enabled
            ? 'commerce.payment.directPay.savedEnabled'
            : 'commerce.payment.directPay.savedDisabled'
        )
      );
    }
  } catch (error) {
    if (isSessionCurrent(generation)) writeError(error as object);
  } finally {
    directPayToggling.value = false;
  }
};

watch(allReady, ready => {
  if (!ready) wizardCollapsed.value = false;
});
watch(headerState, value => emit('update:headerState', value), { immediate: true });

defineExpose({
  load,
  changeCheckoutAvailability,
  changeDirectPayAvailability,
  openPreview,
});
onMounted(load);
</script>

<style scoped lang="scss">
@use '@/views/commerce/styles/pay-tokens';

.payment-configuration {
  display: flex;
  flex-direction: column;
  gap: var(--saber-space-5);
  min-width: 0;
}

.payment-configuration__status-bar {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--saber-space-3);
}

.payment-configuration__skeleton {
  padding: var(--saber-space-5);
  border: 1px solid var(--saber-border);
  border-radius: var(--saber-radius-surface);
  background: var(--saber-surface);
}

.launch-wizard {
  border: 1px solid var(--saber-border);
  border-radius: var(--saber-radius-surface);
  background: var(--saber-surface);
  overflow: hidden;
}

.launch-wizard__compact-bar {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: var(--saber-space-3);
  padding: var(--saber-space-3) var(--saber-space-4);
  background: var(--saber-surface);
}

.launch-wizard__compact-info {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--saber-space-2);
  min-width: 0;
}

.launch-wizard__compact-title {
  color: var(--saber-text-primary);
  font-size: var(--saber-font-size-sm);
  font-weight: 600;
}

.launch-wizard__compact-desc {
  color: var(--saber-text-secondary);
  font-size: var(--saber-font-size-xs);
}

.launch-wizard__header {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: var(--saber-space-4);
  padding: var(--saber-space-4);
  border-bottom: 1px solid var(--saber-border);
}

.launch-wizard__heading {
  display: flex;
  align-items: flex-start;
  gap: var(--saber-space-3);
  min-width: 0;
  flex: 1 1 auto;
}

.launch-wizard__status-badge {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 30px;
  height: 30px;
  border-radius: var(--saber-radius-control);
  flex-shrink: 0;
  font-size: var(--saber-font-size-md);
}

.launch-wizard__status-badge--ok {
  background: var(--saber-pay-success-soft);
  color: var(--saber-status-success-text);
}

.launch-wizard__status-badge--warn {
  background: var(--saber-pay-warning-soft);
  color: var(--saber-status-warning-text);
}

.launch-wizard__status-badge--muted {
  background: var(--saber-surface-muted);
  color: var(--saber-text-secondary);
}

.launch-wizard__titles {
  display: flex;
  flex-direction: column;
  gap: var(--saber-space-1);
  min-width: 0;
}

.launch-wizard__title-row {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--saber-space-2);
}

.launch-wizard__title {
  margin: 0;
  color: var(--saber-text-primary);
  font-size: var(--saber-font-size-base);
  font-weight: 600;
  line-height: var(--saber-line-height-tight);
}

.launch-wizard__subtitle {
  margin: 0;
  color: var(--saber-text-secondary);
  font-size: var(--saber-font-size-xs);
  line-height: var(--saber-line-height-normal);
}

.launch-wizard__progress-wrap {
  display: flex;
  align-items: center;
  gap: var(--saber-space-3);
  flex-shrink: 0;
}

.launch-wizard__progress-bar {
  width: 140px;
}

.launch-wizard__steps {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
}

.launch-wizard__recharge-note {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: var(--saber-space-2);
  padding: var(--saber-space-3) var(--saber-space-4);
  border-top: 1px solid var(--saber-border);
  background: var(--saber-surface-muted);
}

.launch-wizard__recharge-note-text {
  color: var(--saber-text-secondary);
  font-size: var(--saber-font-size-xs);
  line-height: var(--saber-line-height-normal);
}

.wizard-step {
  display: flex;
  flex-direction: column;
  justify-content: space-between;
  gap: var(--saber-space-2);
  padding: var(--saber-space-4);
  border: 0;
  border-right: 1px solid var(--saber-border);
  background: transparent;
  text-align: left;
  cursor: pointer;
  transition: background-color var(--saber-motion-fast);

  &:last-child {
    border-right: 0;
  }

  &:hover {
    background: var(--saber-surface-muted);
  }

  &:focus-visible {
    outline: none;
    box-shadow: var(--saber-focus-ring);
  }
}

.wizard-step__top {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: var(--saber-space-2);
}

.wizard-step__title {
  color: var(--saber-text-primary);
  font-size: var(--saber-font-size-sm);
  font-weight: 600;
  line-height: var(--saber-line-height-tight);
}

.wizard-step__desc {
  margin: 0;
  color: var(--saber-text-secondary);
  font-size: var(--saber-font-size-xs);
  line-height: var(--saber-line-height-normal);
}

.wizard-step__action {
  display: inline-flex;
  align-items: center;
  gap: var(--saber-space-1);
  color: var(--saber-accent-text);
  font-size: var(--saber-font-size-xs);
  font-weight: 500;
}

.wizard-step--done .wizard-step__action {
  color: var(--saber-text-secondary);
}

.direct-pay-card {
  display: flex;
  flex-direction: column;
  gap: var(--saber-space-3);
  padding: var(--saber-space-4);
  border: 1px solid var(--saber-border);
  border-radius: var(--saber-radius-surface);
  background: var(--saber-surface);
}

.direct-pay-card__header {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: var(--saber-space-4);
}

.direct-pay-card__heading {
  display: flex;
  align-items: flex-start;
  gap: var(--saber-space-3);
  min-width: 0;
  flex: 1 1 280px;
}

.direct-pay-card__titles {
  display: flex;
  flex-direction: column;
  gap: var(--saber-space-1);
  min-width: 0;
}

.direct-pay-card__title-row {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--saber-space-2);
}

.direct-pay-card__title {
  margin: 0;
  color: var(--saber-text-primary);
  font-size: var(--saber-font-size-base);
  font-weight: 600;
  line-height: var(--saber-line-height-tight);
}

.direct-pay-card__desc {
  margin: 0;
  color: var(--saber-text-secondary);
  font-size: var(--saber-font-size-xs);
  line-height: var(--saber-line-height-normal);
}

.direct-pay-card__control {
  display: inline-flex;
  align-items: center;
  gap: var(--saber-space-3);
  flex-shrink: 0;
}

.direct-pay-card__switch-label {
  color: var(--saber-text-primary);
  font-size: var(--saber-font-size-sm);
  font-weight: 500;
}

.direct-pay-card__readiness {
  padding: var(--saber-space-3);
  border: 1px solid var(--saber-border);
  border-radius: var(--saber-radius-control);
  font-size: var(--saber-font-size-xs);
  line-height: var(--saber-line-height-normal);
}

.direct-pay-card__readiness--pending {
  border: 1px solid var(--saber-border);
  border-left: 3px solid var(--saber-status-warning-dot);
  background: var(--saber-status-warning-soft);
}

.direct-pay-card__ready-footer {
  padding-top: var(--saber-space-3);
  border-top: 1px solid var(--saber-border);
}

.direct-pay-card__readiness-title {
  margin-bottom: var(--saber-space-2);
  color: var(--saber-text-primary);
  font-weight: 600;
}

.direct-pay-card__issues {
  display: flex;
  flex-direction: column;
  gap: var(--saber-space-1);
  margin: 0;
  padding-left: var(--saber-space-4);
}

.direct-pay-card__issue {
  color: var(--saber-text-secondary);
}

.direct-pay-card__issue-text {
  margin-right: var(--saber-space-2);
}

.launch-wizard__enc-dot {
  width: 6px;
  height: 6px;
  border-radius: var(--saber-radius-round);
  flex-shrink: 0;
}

.launch-wizard__enc-dot--ok {
  background: var(--saber-status-success-dot);
}

.launch-wizard__enc-dot--warn {
  background: var(--saber-status-warning-dot);
}

.launch-wizard__enc-pill {
  display: inline-flex;
  align-items: center;
  gap: var(--saber-space-1);
  padding: 0 var(--saber-space-2);
  border: 1px solid var(--saber-border);
  border-radius: var(--saber-radius-round);
  background: var(--saber-surface-muted);
  color: var(--saber-text-secondary);
  font-size: var(--saber-font-size-xs);
  line-height: var(--saber-line-height-normal);
  white-space: nowrap;
}

.payment-configuration__workspace {
  min-width: 0;
}

.diagnostic-modal__merchant-pill {
  display: inline-flex;
  align-items: center;
  gap: var(--saber-space-2);
  color: var(--saber-text-secondary);
  font-size: var(--saber-font-size-xs);
  font-weight: 500;
}

.diagnostic-modal__body {
  display: flex;
  flex-direction: column;
  gap: var(--saber-space-4);
}

.diagnostic-modal__running {
  margin: 0;
  padding: var(--saber-space-4) 0;
  color: var(--saber-text-secondary);
  font-size: var(--saber-font-size-sm);
  text-align: center;
}

.diagnostic-summary {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: var(--saber-space-3);
  padding: var(--saber-space-3) var(--saber-space-4);
  border: 1px solid var(--saber-border);
  border-radius: var(--saber-radius-surface);
}

.diagnostic-summary--healthy {
  border-color: var(--saber-border);
  background: var(--saber-surface-muted);
}

.diagnostic-summary--unhealthy {
  border-color: var(--saber-border);
  border-left: 3px solid var(--saber-status-danger-dot);
  background: var(--saber-status-danger-soft);
}

.diagnostic-summary__main {
  display: flex;
  align-items: center;
  gap: var(--saber-space-2);
}

.diagnostic-summary__icon {
  font-size: var(--saber-font-size-lg);
  flex-shrink: 0;
}

.diagnostic-summary--healthy .diagnostic-summary__icon {
  color: var(--saber-status-success-text);
}

.diagnostic-summary--unhealthy .diagnostic-summary__icon {
  color: var(--saber-status-danger-text);
}

.diagnostic-summary__title {
  color: var(--saber-text-primary);
  font-size: var(--saber-font-size-sm);
  font-weight: 600;
}

.diagnostic-checks {
  display: flex;
  flex-direction: column;
  gap: var(--saber-space-2);
  margin: 0;
  padding: 0;
  list-style: none;
}

.diagnostic-check {
  display: flex;
  align-items: flex-start;
  gap: var(--saber-space-3);
  padding: var(--saber-space-3);
  border: 1px solid var(--saber-border);
  border-radius: var(--saber-radius-control);
  background: var(--saber-surface-muted);
}

.diagnostic-check__icon {
  margin-top: var(--saber-space-1);
  font-size: var(--saber-font-size-md);
  flex-shrink: 0;
}

.diagnostic-check__icon--ok {
  color: var(--saber-status-success-text);
}

.diagnostic-check__icon--fail {
  color: var(--saber-status-danger-text);
}

.diagnostic-check__content {
  display: flex;
  flex-direction: column;
  gap: var(--saber-space-1);
  min-width: 0;
  flex: 1 1 auto;
}

.diagnostic-check__header {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: var(--saber-space-2);
}

.diagnostic-check__name {
  color: var(--saber-text-primary);
  font-size: var(--saber-font-size-sm);
  font-weight: 600;
}

.diagnostic-check__detail {
  margin: 0;
  color: var(--saber-text-secondary);
  font-size: var(--saber-font-size-xs);
  line-height: var(--saber-line-height-normal);
  overflow-wrap: anywhere;
}

@media (max-width: 900px) {
  .launch-wizard__steps {
    grid-template-columns: minmax(0, 1fr);
  }

  .wizard-step {
    border-right: 0;
    border-bottom: 1px solid var(--saber-border);

    &:last-child {
      border-bottom: 0;
    }
  }
}

@media (max-width: 640px) {
  .launch-wizard__progress-wrap {
    width: 100%;
    justify-content: space-between;
  }

  .launch-wizard__progress-bar {
    flex: 1 1 auto;
    width: auto;
  }
}
</style>
