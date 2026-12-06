<template>
  <page-container
    layout="content"
    :title="t('commerce.settings.pageTitle')"
    :description="pageDescription"
    :show-breadcrumb="false"
  >
    <template v-if="activeGroup" #status>
      <div class="commerce-settings-status">
        <template v-if="activeGroup === 'general'">
          <el-tag type="info" effect="plain" class="saber-mono">
            {{ t('commerce.settings.tenantBadge', { tenant: tenantLabel }) }}
          </el-tag>
          <el-tag v-if="!canEditGeneral" type="warning" effect="light">
            {{ t('commerce.settings.readOnlyBadge') }}
          </el-tag>
        </template>

        <template v-else-if="activeGroup === 'payment' && paymentHeaderState.hasSettings">
          <el-tag :type="paymentHeaderState.enabled ? 'success' : 'info'" effect="light" round>
            {{
              t(
                paymentHeaderState.enabled
                  ? 'commerce.payment.statusOpen'
                  : 'commerce.payment.statusClosed'
              )
            }}
          </el-tag>
          <el-tag
            :type="paymentHeaderState.directPayEnabled ? 'success' : 'info'"
            effect="plain"
            round
          >
            {{
              t(
                paymentHeaderState.directPayEnabled
                  ? 'commerce.payment.directPay.statusOpen'
                  : 'commerce.payment.directPay.statusClosed'
              )
            }}
          </el-tag>
          <el-tag type="info" effect="plain" class="saber-mono">
            {{ t('commerce.payment.revisionBadge', { revision: paymentHeaderState.revision }) }}
          </el-tag>
        </template>
      </div>
    </template>

    <template v-if="activeGroup" #actions>
      <template v-if="activeGroup === 'general'">
        <el-tooltip
          v-if="activeSection === 'general-sales'"
          :content="t('commerce.settings.authoritativeVerifyTooltip', { seconds: 30 })"
          placement="bottom"
        >
          <el-button
            plain
            :icon="Check"
            :loading="salesSummary.refreshingAuthoritative"
            :disabled="salesSummary.loading"
            @click="handleGeneralAuthoritativeRefresh"
          >
            {{ t('commerce.settings.authoritativeVerify') }}
          </el-button>
        </el-tooltip>
        <el-button
          :icon="Refresh"
          :loading="
            activeSection === 'general-policy'
              ? policySummary.loading
              : activeSection === 'general-stock'
                ? stockSummary.loading
                : salesSummary.loading && !salesSummary.refreshingAuthoritative
          "
          :disabled="
            activeSection === 'general-policy'
              ? policySummary.saving
              : activeSection === 'general-stock'
                ? stockSummary.saving
                : salesSummary.loading
          "
          @click="handleGeneralRefresh"
        >
          {{ t('commerce.settings.refreshCurrent') }}
        </el-button>
      </template>

      <template v-else-if="activeGroup === 'payment'">
        <el-button
          v-if="paymentHeaderState.hasSettings"
          :icon="View"
          :disabled="paymentHeaderState.loading"
          @click="paymentConfigRef?.openPreview()"
        >
          {{ t('commerce.payment.previewBuyerCheckout') }}
        </el-button>
        <el-button
          v-if="canEditPayment && paymentHeaderState.hasSettings"
          :type="paymentHeaderState.enabled ? 'warning' : 'primary'"
          :plain="paymentHeaderState.enabled"
          :disabled="paymentHeaderState.toggleDisabled"
          :loading="paymentHeaderState.toggling"
          @click="paymentConfigRef?.changeCheckoutAvailability()"
        >
          {{
            t(
              paymentHeaderState.enabled
                ? 'commerce.payment.pauseCheckout'
                : 'commerce.payment.openCheckout'
            )
          }}
        </el-button>
        <el-button
          :icon="Refresh"
          :loading="paymentHeaderState.loading"
          :disabled="paymentHeaderState.busy"
          @click="paymentConfigRef?.load()"
        >
          {{ t('commerce.settings.refreshCurrent') }}
        </el-button>
      </template>
    </template>

    <el-result
      v-if="!canViewGeneral && !canViewPayment"
      icon="warning"
      :title="t('commerce.settings.noPermissionTitle')"
      :sub-title="t('commerce.settings.noPermissionDesc')"
    />

    <div v-else class="commerce-settings-shell">
      <commerce-settings-rail
        :groups="accessibleGroups"
        :active-section="activeSection"
        :dirty-sections="dirtySections"
        :section-badges="sectionBadges"
        :health="healthSnapshot"
        @select="handleSelectSection"
      />

      <main class="commerce-settings-main">
        <template v-if="canViewGeneral">
          <section v-show="activeSection === 'general-sales'" class="commerce-settings-panel">
            <commerce-sales-switches
              ref="salesSwitchesRef"
              :can-edit="canEditGeneral"
              :can-view-payment="canViewPayment"
              :payment-summary="paymentSummaryForBridge"
              @update:summary="handleSalesSummary"
              @navigate-section="handleSelectSection"
            />
          </section>

          <section v-show="activeSection === 'general-policy'" class="commerce-settings-panel">
            <commerce-exchange-policy
              ref="exchangePolicyRef"
              :can-edit="canEditGeneral"
              @update:summary="handlePolicySummary"
              @saved="handlePolicySaved"
            />
          </section>

          <section v-show="activeSection === 'general-stock'" class="commerce-settings-panel">
            <commerce-stock-display
              ref="stockDisplayRef"
              :can-edit="canEditGeneral"
              @update:summary="handleStockSummary"
              @saved="handleStockDisplaySaved"
            />
          </section>
        </template>

        <template v-if="canViewPayment">
          <section v-show="activeGroup === 'payment'" class="commerce-settings-panel">
            <payment-configuration
              ref="paymentConfigRef"
              :active-tab="sectionToPaymentTab(activeSection)"
              hide-tabs
              @update:active-tab="handlePaymentTabChange"
              @update:header-state="handlePaymentHeaderState"
            />
          </section>
        </template>
      </main>
    </div>
  </page-container>
</template>

<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import { ElMessageBox } from 'element-plus';
import { useI18n } from 'vue-i18n';
import { onBeforeRouteLeave, useRoute, useRouter } from 'vue-router';
import { Check, Refresh, View } from '@element-plus/icons-vue';
import type { ShopPolicy } from '@/api/commerce/settings';
import PageContainer from '@/components/page-container/main.vue';
import { useUserStore } from '@/store/user';
import { useCommerceAction } from './adminSupport';
import CommerceExchangePolicy, {
  type ExchangePolicySummary,
} from './components/commerce-exchange-policy.vue';
import CommerceSalesSwitches, {
  type PaymentBridgeSummary,
  type SalesSwitchesSummary,
} from './components/commerce-sales-switches.vue';
import CommerceSettingsRail from './components/commerce-settings-rail.vue';
import CommerceStockDisplay, {
  type StockDisplaySummary,
} from './components/commerce-stock-display.vue';
import PaymentConfiguration, {
  type PaymentHeaderState,
} from './components/payment-configuration.vue';
import {
  DEFAULT_LOW_STOCK_THRESHOLD,
  DEFAULT_STOCK_DISPLAY_MODE,
} from './selfServicePresentation';
import {
  getSectionGroup,
  isSectionAccessible,
  paymentTabToSection,
  resolveAccessibleGroups,
  resolveSection,
  sectionToPaymentTab,
  type CommerceSettingsHealthSnapshot,
  type CommerceSettingsPermissions,
  type CommerceSettingsSection,
  type CommerceSettingsSectionBadge,
  type PaymentTabKey,
} from './settingsNavigation';

const { t } = useI18n();
const route = useRoute();
const router = useRouter();
const user = useUserStore();

const canViewGeneral = useCommerceAction('settings:view');
const canEditGeneral = useCommerceAction('settings:edit');
const canViewPayment = computed(() => user.permission['commerce:payment:settings:view'] === true);
const canEditPayment = computed(() => user.permission['commerce:payment:settings:edit'] === true);

const permissions = computed<CommerceSettingsPermissions>(() => ({
  canViewGeneral: canViewGeneral.value,
  canEditGeneral: canEditGeneral.value,
  canViewPayment: canViewPayment.value,
  canEditPayment: canEditPayment.value,
}));

const accessibleGroups = computed(() => resolveAccessibleGroups(permissions.value));
const activeSection = computed(() => resolveSection(route.query.section, permissions.value));
const activeGroup = computed(() => getSectionGroup(activeSection.value));
const tenantLabel = computed(() => user.tenantId || '—');

const pageDescription = computed(() => {
  if (!canViewGeneral.value && !canViewPayment.value) {
    return t('commerce.settings.pageDesc');
  }
  return activeGroup.value === 'payment'
    ? t('commerce.settings.pageDescPayment')
    : t('commerce.settings.pageDescGeneral');
});

const salesSwitchesRef = ref<InstanceType<typeof CommerceSalesSwitches>>();
const exchangePolicyRef = ref<InstanceType<typeof CommerceExchangePolicy>>();
const stockDisplayRef = ref<InstanceType<typeof CommerceStockDisplay>>();
const salesSummary = ref<SalesSwitchesSummary>({
  loaded: false,
  loading: false,
  refreshingAuthoritative: false,
  enabledCount: 0,
  totalCount: 0,
  dirtyCount: 0,
  dirty: false,
  hasConflict: false,
  lastSyncMode: null,
  lastSyncAt: '',
});
const policySummary = ref<ExchangePolicySummary>({
  loaded: false,
  loading: false,
  saving: false,
  dirty: false,
  customized: false,
  lockVersion: '0',
  hasConflict: false,
});
const stockSummary = ref<StockDisplaySummary>({
  loaded: false,
  loading: false,
  saving: false,
  dirty: false,
  mode: DEFAULT_STOCK_DISPLAY_MODE,
  threshold: DEFAULT_LOW_STOCK_THRESHOLD,
  lockVersion: '0',
  hasConflict: false,
});

const handleSalesSummary = (next: SalesSwitchesSummary) => {
  salesSummary.value = next;
};

const handlePolicySummary = (next: ExchangePolicySummary) => {
  policySummary.value = next;
};

const handleStockSummary = (next: StockDisplaySummary) => {
  stockSummary.value = next;
};

const handlePolicySaved = (policy: ShopPolicy) => {
  if (!stockSummary.value.dirty) {
    stockDisplayRef.value?.syncPolicySnapshot(policy);
  }
};

const handleStockDisplaySaved = (policy: ShopPolicy) => {
  if (!policySummary.value.dirty) {
    exchangePolicyRef.value?.syncPolicySnapshot(policy);
  }
};

const paymentConfigRef = ref<InstanceType<typeof PaymentConfiguration>>();
const paymentHeaderState = ref<PaymentHeaderState>({
  hasSettings: false,
  enabled: false,
  revision: '0',
  directPayEnabled: false,
  directPayRevision: '0',
  directPayToggling: false,
  directPayReadinessCount: 0,
  canEdit: false,
  loading: false,
  toggling: false,
  busy: false,
  toggleDisabled: true,
  merchantCount: 0,
  boundMethodCount: 0,
  totalMethodCount: 2,
  activePackageCount: 0,
  customRechargeEnabled: false,
  wizardDoneCount: 0,
  wizardTotalCount: 4,
  webhookReady: false,
  encryptionReady: false,
});

const handlePaymentHeaderState = (next: PaymentHeaderState) => {
  paymentHeaderState.value = next;
};

const paymentSummaryForBridge = computed<PaymentBridgeSummary | null>(() => {
  if (!canViewPayment.value) return null;
  const header = paymentHeaderState.value;
  return {
    hasSettings: header.hasSettings,
    loaded: header.hasSettings,
    enabled: header.enabled,
    merchantCount: header.merchantCount ?? 0,
    boundMethodCount: header.boundMethodCount ?? 0,
    totalMethodCount: header.totalMethodCount ?? 2,
    activePackageCount: header.activePackageCount ?? 0,
    customRechargeEnabled: header.customRechargeEnabled ?? false,
    wizardDoneCount: header.wizardDoneCount ?? 0,
    wizardTotalCount: header.wizardTotalCount ?? 4,
  };
});

const dirtySections = computed<Partial<Record<CommerceSettingsSection, boolean>>>(() => ({
  'general-sales': salesSummary.value.dirty,
  'general-policy': policySummary.value.dirty,
  'general-stock': stockSummary.value.dirty,
  'payment-routing': Boolean(paymentHeaderState.value.routingDirty),
  'payment-pricing': Boolean(paymentHeaderState.value.pricingDirty),
  'payment-webhooks': Boolean(paymentHeaderState.value.webhooksDirty),
}));

const hasUnsavedChanges = computed(() => Object.values(dirtySections.value).some(Boolean));

onBeforeRouteLeave(async () => {
  if (!hasUnsavedChanges.value) return true;
  try {
    await ElMessageBox.confirm(
      t('common.overlayGuard.message'),
      t('common.overlayGuard.title'),
      {
        type: 'warning',
        confirmButtonText: t('common.overlayGuard.confirm'),
        cancelButtonText: t('common.overlayGuard.cancel'),
      }
    );
    return true;
  } catch {
    return false;
  }
});

const sectionBadges = computed<Partial<Record<CommerceSettingsSection, CommerceSettingsSectionBadge>>>(
  () => {
    const badges: Partial<Record<CommerceSettingsSection, CommerceSettingsSectionBadge>> = {};
    if (canViewGeneral.value) {
      if (salesSummary.value.loaded) {
        badges['general-sales'] = {
          text: t('commerce.settings.rail.enabledBadge', {
            enabled: salesSummary.value.enabledCount,
            total: salesSummary.value.totalCount,
          }),
          tone: salesSummary.value.dirty
            ? 'warning'
            : salesSummary.value.enabledCount > 0
              ? 'success'
              : 'muted',
        };
      }
      if (policySummary.value.loaded) {
        badges['general-policy'] = {
          text: t('commerce.settings.rail.versionBadge', {
            version: policySummary.value.lockVersion,
          }),
          tone: policySummary.value.dirty ? 'warning' : 'muted',
        };
      }
      if (stockSummary.value.loaded) {
        badges['general-stock'] = {
          text: t(
            stockSummary.value.mode === 'level'
              ? 'commerce.settings.rail.stockLevelBadge'
              : 'commerce.settings.rail.stockExactBadge',
            { threshold: stockSummary.value.threshold }
          ),
          tone: stockSummary.value.dirty
            ? 'warning'
            : stockSummary.value.mode === 'level'
              ? 'primary'
              : 'muted',
        };
      }
    }
    if (canViewPayment.value && paymentHeaderState.value.hasSettings) {
      const merchantCount = paymentHeaderState.value.merchantCount ?? 0;
      const boundMethodCount = paymentHeaderState.value.boundMethodCount ?? 0;
      const totalMethodCount = paymentHeaderState.value.totalMethodCount ?? 2;
      const activePackageCount = paymentHeaderState.value.activePackageCount ?? 0;
      const customRechargeEnabled = paymentHeaderState.value.customRechargeEnabled ?? false;
      const webhookReady = paymentHeaderState.value.webhookReady ?? false;

      badges['payment-providers'] = {
        text: t('commerce.settings.rail.providerCountBadge', { count: merchantCount }),
        tone: merchantCount > 0 ? 'primary' : 'muted',
      };
      badges['payment-routing'] = {
        text: t('commerce.settings.rail.routingCountBadge', {
          bound: boundMethodCount,
          total: totalMethodCount,
        }),
        tone: boundMethodCount > 0 ? 'success' : 'warning',
      };
      badges['payment-pricing'] = {
        text: t(
          customRechargeEnabled
            ? 'commerce.settings.rail.pricingCustomBadge'
            : 'commerce.settings.rail.pricingPackagesBadge',
          { count: activePackageCount }
        ),
        tone: activePackageCount > 0 || customRechargeEnabled ? 'success' : 'warning',
      };
      badges['payment-webhooks'] = {
        text: t(
          webhookReady
            ? 'commerce.settings.rail.webhookReadyBadge'
            : 'commerce.settings.rail.webhookPendingBadge'
        ),
        tone: webhookReady ? 'success' : 'warning',
      };
    }
    return badges;
  }
);

const healthSnapshot = computed<CommerceSettingsHealthSnapshot>(() => ({
  canViewGeneral: canViewGeneral.value,
  canViewPayment: canViewPayment.value,
  salesLoaded: salesSummary.value.loaded,
  salesEnabledCount: salesSummary.value.enabledCount,
  salesTotalCount: salesSummary.value.totalCount,
  policyLoaded: policySummary.value.loaded,
  policyCustomized: policySummary.value.customized,
  policyVersion: policySummary.value.lockVersion,
  stockLoaded: stockSummary.value.loaded,
  stockDisplayMode: stockSummary.value.mode,
  lowStockThreshold: stockSummary.value.threshold,
  paymentLoaded: paymentHeaderState.value.hasSettings,
  checkoutEnabled: paymentHeaderState.value.enabled,
  merchantCount: paymentHeaderState.value.merchantCount ?? 0,
  boundMethodCount: paymentHeaderState.value.boundMethodCount ?? 0,
  totalMethodCount: paymentHeaderState.value.totalMethodCount ?? 2,
  activePackageCount: paymentHeaderState.value.activePackageCount ?? 0,
  customRechargeEnabled: paymentHeaderState.value.customRechargeEnabled ?? false,
  wizardDoneCount: paymentHeaderState.value.wizardDoneCount ?? 0,
  wizardTotalCount: paymentHeaderState.value.wizardTotalCount ?? 4,
  encryptionReady: paymentHeaderState.value.encryptionReady ?? false,
}));

const handleSelectSection = (section: CommerceSettingsSection) => {
  if (!isSectionAccessible(section, permissions.value)) return;
  const currentRaw = Array.isArray(route.query.section)
    ? route.query.section[0]
    : route.query.section;
  if (currentRaw === section) return;
  void router.replace({
    query: {
      ...route.query,
      section,
    },
  });
};

const handlePaymentTabChange = (tab: PaymentTabKey) => {
  handleSelectSection(paymentTabToSection(tab));
};

const handleGeneralRefresh = () => {
  if (activeSection.value === 'general-policy') {
    void exchangePolicyRef.value?.loadPolicy();
    return;
  }
  if (activeSection.value === 'general-stock') {
    void stockDisplayRef.value?.loadPolicy();
    return;
  }
  void salesSwitchesRef.value?.load('cached');
};

const handleGeneralAuthoritativeRefresh = () => {
  void salesSwitchesRef.value?.refreshAuthoritative();
};

watch(
  [() => route.query.section, permissions],
  ([requestedSection, perms]) => {
    const resolved = resolveSection(requestedSection, perms);
    if (!resolved) return;
    const currentRaw = Array.isArray(requestedSection) ? requestedSection[0] : requestedSection;
    if (currentRaw !== resolved) {
      void router.replace({
        query: {
          ...route.query,
          section: resolved,
        },
      });
    }
  },
  { immediate: true }
);

const loadPolicy = () => exchangePolicyRef.value?.loadPolicy();
const submitPolicy = () => exchangePolicyRef.value?.submitPolicy();
const resetPolicyDraft = () => exchangePolicyRef.value?.resetPolicyDraft();
const loadStockPolicy = () => stockDisplayRef.value?.loadPolicy();
const submitStockPolicy = () => stockDisplayRef.value?.submitPolicy();
const resetStockDraft = () => stockDisplayRef.value?.resetDraft();
const draftNotice = computed({
  get: () => exchangePolicyRef.value?.draftNotice ?? '',
  set: (value: string) => {
    if (exchangePolicyRef.value) exchangePolicyRef.value.draftNotice = value;
  },
});
const savedNotice = computed(() => exchangePolicyRef.value?.savedNotice ?? '');
const lockVersion = computed(() => exchangePolicyRef.value?.lockVersion ?? '0');
const policyConflict = computed(() => exchangePolicyRef.value?.policyConflict ?? false);
const policyDirty = computed(() => exchangePolicyRef.value?.policyDirty ?? false);

defineExpose({
  loadPolicy,
  submitPolicy,
  resetPolicyDraft,
  loadStockPolicy,
  submitStockPolicy,
  resetStockDraft,
  draftNotice,
  savedNotice,
  lockVersion,
  policyConflict,
  policyDirty,
});
</script>

<style scoped lang="scss">
.commerce-settings-status {
  display: inline-flex;
  align-items: center;
  flex-wrap: wrap;
  gap: var(--saber-space-2);
}

.commerce-settings-shell {
  display: grid;
  grid-template-columns: 260px minmax(0, 1fr);
  gap: var(--saber-space-6);
  align-items: start;
  min-width: 0;
}

.commerce-settings-main {
  min-width: 0;
  display: grid;
  gap: var(--saber-space-5);
}

.commerce-settings-panel {
  min-width: 0;
}

@media (max-width: 1023px) {
  .commerce-settings-shell {
    grid-template-columns: minmax(0, 1fr);
    gap: var(--saber-space-4);
  }
}
</style>
