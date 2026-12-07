<template>
  <page-container
    layout="content"
    :title="t('commerce.settings.pageTitle')"
    :description="pageDescription"
    :show-breadcrumb="false"
  >
    <template v-if="canViewGeneral" #status>
      <div class="commerce-settings-status">
        <el-tag type="info" effect="plain" class="saber-mono">
          {{ t('commerce.settings.tenantBadge', { tenant: tenantLabel }) }}
        </el-tag>
        <status-tag
          v-if="!canEditGeneral"
          tone="neutral"
          :label="t('commerce.settings.readOnlyBadge')"
        />
      </div>
    </template>

    <template v-if="canViewGeneral" #actions>
      <el-tooltip
        v-if="activeSection === 'general-sales'"
        :content="t('commerce.settings.authoritativeVerifyTooltip')"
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
              : activeSection === 'general-shelf'
                ? shelfSummary.loading
                : salesSummary.loading && !salesSummary.refreshingAuthoritative
        "
        :disabled="
          activeSection === 'general-policy'
            ? policySummary.saving
            : activeSection === 'general-stock'
              ? stockSummary.saving
              : activeSection === 'general-shelf'
                ? shelfSummary.saving
                : salesSummary.loading
        "
        @click="handleGeneralRefresh"
      >
        {{ t('commerce.settings.refreshCurrent') }}
      </el-button>
    </template>

    <el-result
      v-if="!canViewGeneral"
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
        <section v-show="activeSection === 'general-sales'" class="commerce-settings-panel">
          <commerce-sales-switches
            ref="salesSwitchesRef"
            :can-edit="canEditGeneral"
            :can-view-payment="canViewPayment"
            @update:summary="handleSalesSummary"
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

        <section v-show="activeSection === 'general-shelf'" class="commerce-settings-panel">
          <commerce-shelf-display
            ref="shelfDisplayRef"
            :can-edit="canEditGeneral"
            @update:summary="handleShelfSummary"
            @saved="handleShelfDisplaySaved"
          />
        </section>
      </main>
    </div>
  </page-container>
</template>

<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import { useI18n } from 'vue-i18n';
import { onBeforeRouteLeave, useRoute, useRouter } from 'vue-router';
import { Check, Refresh } from '@element-plus/icons-vue';
import type { ShopPolicy } from '@/api/commerce/settings';
import PageContainer from '@/components/page-container/main.vue';
import StatusTag from '@/components/status-tag/main.vue';
import { useUserStore } from '@/store/user';
import { confirmAction } from '@/utils/feedback';
import { useCommerceAction } from './adminSupport';
import CommerceExchangePolicy, {
  type ExchangePolicySummary,
} from './components/commerce-exchange-policy.vue';
import CommerceSalesSwitches, {
  type SalesSwitchesSummary,
} from './components/commerce-sales-switches.vue';
import CommerceSettingsRail from './components/commerce-settings-rail.vue';
import CommerceShelfDisplay, {
  type ShelfDisplaySummary,
} from './components/commerce-shelf-display.vue';
import CommerceStockDisplay, {
  type StockDisplaySummary,
} from './components/commerce-stock-display.vue';
import {
  DEFAULT_LOW_STOCK_THRESHOLD,
  DEFAULT_SHELF_DISPLAY_MODE,
  DEFAULT_STOCK_DISPLAY_MODE,
} from './selfServicePresentation';
import {
  isLegacyPaymentSection,
  isSectionAccessible,
  paymentSectionToTab,
  resolveAccessibleGroups,
  resolveSection,
  type CommerceSettingsHealthSnapshot,
  type CommerceSettingsPermissions,
  type CommerceSettingsSection,
  type CommerceSettingsSectionBadge,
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
const tenantLabel = computed(() => user.tenantId || '—');

const pageDescription = computed(() =>
  canViewGeneral.value ? t('commerce.settings.pageDescGeneral') : t('commerce.settings.pageDesc')
);

const salesSwitchesRef = ref<InstanceType<typeof CommerceSalesSwitches>>();
const exchangePolicyRef = ref<InstanceType<typeof CommerceExchangePolicy>>();
const stockDisplayRef = ref<InstanceType<typeof CommerceStockDisplay>>();
const shelfDisplayRef = ref<InstanceType<typeof CommerceShelfDisplay>>();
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
const shelfSummary = ref<ShelfDisplaySummary>({
  loaded: false,
  loading: false,
  saving: false,
  dirty: false,
  mode: DEFAULT_SHELF_DISPLAY_MODE,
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

const handleShelfSummary = (next: ShelfDisplaySummary) => {
  shelfSummary.value = next;
};

const syncSiblingPolicies = (
  source: 'policy' | 'stock' | 'shelf',
  policy: ShopPolicy
) => {
  if (
    source !== 'policy' &&
    !policySummary.value.dirty &&
    !exchangePolicyRef.value?.hasDirtyDraft?.()
  ) {
    exchangePolicyRef.value?.syncPolicySnapshot(policy);
  }
  if (
    source !== 'stock' &&
    !stockSummary.value.dirty &&
    !stockDisplayRef.value?.hasDirtyDraft?.()
  ) {
    stockDisplayRef.value?.syncPolicySnapshot(policy);
  }
  if (
    source !== 'shelf' &&
    !shelfSummary.value.dirty &&
    !shelfDisplayRef.value?.hasDirtyDraft?.()
  ) {
    shelfDisplayRef.value?.syncPolicySnapshot(policy);
  }
};

const handlePolicySaved = (policy: ShopPolicy) => {
  syncSiblingPolicies('policy', policy);
};

const handleStockDisplaySaved = (policy: ShopPolicy) => {
  syncSiblingPolicies('stock', policy);
};

const handleShelfDisplaySaved = (policy: ShopPolicy) => {
  syncSiblingPolicies('shelf', policy);
};

const dirtySections = computed<Partial<Record<CommerceSettingsSection, boolean>>>(() => ({
  'general-sales': salesSummary.value.dirty,
  'general-policy': policySummary.value.dirty,
  'general-stock': stockSummary.value.dirty,
  'general-shelf': shelfSummary.value.dirty,
}));

const hasUnsavedChanges = computed(() => Object.values(dirtySections.value).some(Boolean));

onBeforeRouteLeave(async () => {
  if (!hasUnsavedChanges.value) return true;
  return confirmAction({
    title: t('common.overlayGuard.title'),
    message: t('common.overlayGuard.message'),
    type: 'warning',
    confirmText: t('common.overlayGuard.confirm'),
    cancelText: t('common.overlayGuard.cancel'),
    danger: true,
  });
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
      if (shelfSummary.value.loaded) {
        badges['general-shelf'] = {
          text: t(
            shelfSummary.value.mode === 'grouped'
              ? 'commerce.settings.rail.shelfGroupedBadge'
              : 'commerce.settings.rail.shelfFlatBadge'
          ),
          tone: shelfSummary.value.dirty
            ? 'warning'
            : shelfSummary.value.mode === 'grouped'
              ? 'primary'
              : 'muted',
        };
      }
    }
    return badges;
  }
);

const healthSnapshot = computed<CommerceSettingsHealthSnapshot>(() => ({
  canViewGeneral: canViewGeneral.value,
  canViewPayment: false,
  salesLoaded: salesSummary.value.loaded,
  salesEnabledCount: salesSummary.value.enabledCount,
  salesTotalCount: salesSummary.value.totalCount,
  policyLoaded: policySummary.value.loaded,
  policyCustomized: policySummary.value.customized,
  policyVersion: policySummary.value.lockVersion,
  stockLoaded: stockSummary.value.loaded,
  stockDisplayMode: stockSummary.value.mode,
  lowStockThreshold: stockSummary.value.threshold,
  shelfLoaded: shelfSummary.value.loaded,
  shelfDisplayMode: shelfSummary.value.mode,
  paymentLoaded: false,
  checkoutEnabled: false,
  merchantCount: 0,
  boundMethodCount: 0,
  totalMethodCount: 2,
  activePackageCount: 0,
  customRechargeEnabled: false,
  wizardDoneCount: 0,
  wizardTotalCount: 4,
  encryptionReady: false,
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

const handleGeneralRefresh = () => {
  if (activeSection.value === 'general-policy') {
    void exchangePolicyRef.value?.loadPolicy();
    return;
  }
  if (activeSection.value === 'general-stock') {
    void stockDisplayRef.value?.loadPolicy();
    return;
  }
  if (activeSection.value === 'general-shelf') {
    void shelfDisplayRef.value?.loadPolicy();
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
    const currentRaw = Array.isArray(requestedSection) ? requestedSection[0] : requestedSection;
    if (isLegacyPaymentSection(currentRaw) && perms.canViewPayment) {
      void router.replace({
        path: '/commerce/payment-settings',
        query: { tab: paymentSectionToTab(currentRaw) },
      });
      return;
    }
    const resolved = resolveSection(requestedSection, perms);
    if (!resolved) return;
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
const loadShelfPolicy = () => shelfDisplayRef.value?.loadPolicy();
const submitShelfPolicy = () => shelfDisplayRef.value?.submitPolicy();
const resetShelfDraft = () => shelfDisplayRef.value?.resetDraft();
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
  loadShelfPolicy,
  submitShelfPolicy,
  resetShelfDraft,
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
