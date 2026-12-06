<template>
  <page-container
    layout="content"
    :title="t('commerce.payment.pageTitle')"
    :description="t('commerce.payment.pageDesc')"
    :show-breadcrumb="false"
  >
    <template v-if="canView && headerState.hasSettings" #status>
      <div class="payment-settings-status">
        <el-tag :type="headerState.enabled ? 'success' : 'info'" effect="light" round>
          {{
            t(
              headerState.enabled
                ? 'commerce.payment.statusRechargeOpen'
                : 'commerce.payment.statusRechargeClosed'
            )
          }}
        </el-tag>
        <el-tag :type="headerState.directPayEnabled ? 'success' : 'info'" effect="light" round>
          {{
            t(
              headerState.directPayEnabled
                ? 'commerce.payment.statusDirectPayOpen'
                : 'commerce.payment.statusDirectPayClosed'
            )
          }}
        </el-tag>
        <el-tag :type="headerState.balancePayEnabled ? 'success' : 'info'" effect="light" round>
          {{
            t(
              headerState.balancePayEnabled
                ? 'commerce.payment.statusBalancePayOpen'
                : 'commerce.payment.statusBalancePayClosed'
            )
          }}
        </el-tag>
      </div>
    </template>

    <template v-if="canView" #actions>
      <el-button
        v-if="headerState.hasSettings"
        :icon="View"
        :disabled="headerState.loading"
        @click="paymentConfigRef?.openPreview()"
      >
        {{ t('commerce.payment.previewBuyerCheckout') }}
      </el-button>
      <el-button
        v-if="canEdit && headerState.hasSettings"
        :type="headerState.directPayEnabled ? 'warning' : 'primary'"
        :plain="headerState.directPayEnabled"
        :disabled="headerState.directPayToggleDisabled"
        :loading="headerState.directPayToggling"
        @click="paymentConfigRef?.changeDirectPayAvailability()"
      >
        {{
          t(
            headerState.directPayEnabled
              ? 'commerce.payment.disableDirectPayAction'
              : 'commerce.payment.enableDirectPayAction'
          )
        }}
      </el-button>
      <el-button
        v-if="canEdit && headerState.hasSettings"
        :type="headerState.enabled ? 'warning' : 'default'"
        :plain="headerState.enabled"
        :disabled="headerState.toggleDisabled"
        :loading="headerState.toggling"
        @click="paymentConfigRef?.changeCheckoutAvailability()"
      >
        {{
          t(
            headerState.enabled
              ? 'commerce.payment.pauseRecharge'
              : 'commerce.payment.openRecharge'
          )
        }}
      </el-button>
      <el-button
        :icon="Refresh"
        :loading="headerState.loading"
        :disabled="headerState.busy"
        @click="paymentConfigRef?.load()"
      >
        {{ t('commerce.payment.refreshAction') }}
      </el-button>
    </template>

    <template v-if="canView" #tabs>
      <el-tabs :model-value="activeTab" @update:model-value="handleTabModelChange">
        <el-tab-pane
          v-for="tab in TAB_ITEMS"
          :key="tab.key"
          :name="tab.key"
        >
          <template #label>
            <span class="payment-settings-tab-label">
              <span>{{ t(tab.labelKey) }}</span>
              <el-tag
                v-if="dirtyByTab[tab.key]"
                size="small"
                type="warning"
                effect="light"
                round
              >
                {{ t('commerce.settings.rail.unsavedBadge') }}
              </el-tag>
            </span>
          </template>
        </el-tab-pane>
      </el-tabs>
    </template>

    <el-result
      v-if="!canView"
      icon="warning"
      :title="t('commerce.payment.viewRequired')"
    />

    <payment-configuration
      v-else
      ref="paymentConfigRef"
      :active-tab="activeTab"
      hide-tabs
      @update:active-tab="handleTabChange"
      @update:header-state="handleHeaderState"
    />
  </page-container>
</template>

<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import { ElMessageBox } from 'element-plus';
import { useI18n } from 'vue-i18n';
import {
  onBeforeRouteLeave,
  useRoute,
  useRouter,
  type LocationQueryValue,
} from 'vue-router';
import { Refresh, View } from '@element-plus/icons-vue';
import PageContainer from '@/components/page-container/main.vue';
import { useUserStore } from '@/store/user';
import PaymentConfiguration, {
  type PaymentHeaderState,
} from './components/payment-configuration.vue';
import type { PaymentTabKey } from './settingsNavigation';

const TAB_ITEMS: readonly { key: PaymentTabKey; labelKey: string }[] = [
  { key: 'providers', labelKey: 'commerce.payment.tabs.providers' },
  { key: 'routing', labelKey: 'commerce.payment.tabs.routing' },
  { key: 'pricing', labelKey: 'commerce.payment.tabs.pricing' },
  { key: 'webhooks', labelKey: 'commerce.payment.tabs.webhooks' },
];

const VALID_TABS = new Set<PaymentTabKey>(TAB_ITEMS.map(item => item.key));

const resolveTab = (raw: LocationQueryValue | LocationQueryValue[] | undefined): PaymentTabKey => {
  const candidate = Array.isArray(raw) ? raw[0] : raw;
  if (typeof candidate === 'string' && VALID_TABS.has(candidate as PaymentTabKey)) {
    return candidate as PaymentTabKey;
  }
  return 'providers';
};

const { t } = useI18n();
const route = useRoute();
const router = useRouter();
const user = useUserStore();

const canView = computed(() => user.permission['commerce:payment:settings:view'] === true);
const canEdit = computed(() => user.permission['commerce:payment:settings:edit'] === true);

const activeTab = ref<PaymentTabKey>(resolveTab(route.query.tab));

const paymentConfigRef = ref<InstanceType<typeof PaymentConfiguration>>();
const headerState = ref<PaymentHeaderState>({
  hasSettings: false,
  enabled: false,
  revision: '0',
  directPayEnabled: false,
  directPayRevision: '0',
  directPayToggling: false,
  directPayToggleDisabled: true,
  directPayReadinessCount: 0,
  balancePayEnabled: true,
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
  wizardTotalCount: 3,
  webhookReady: false,
  encryptionReady: false,
});

const handleHeaderState = (next: PaymentHeaderState) => {
  headerState.value = next;
};

const dirtyByTab = computed<Record<PaymentTabKey, boolean>>(() => ({
  providers: false,
  routing: Boolean(headerState.value.routingDirty),
  pricing: Boolean(headerState.value.pricingDirty),
  webhooks: Boolean(headerState.value.webhooksDirty),
}));

const hasUnsavedChanges = computed(() => Object.values(dirtyByTab.value).some(Boolean));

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

const handleTabChange = (nextTab: PaymentTabKey) => {
  if (!VALID_TABS.has(nextTab)) return;
  activeTab.value = nextTab;
  const currentRaw = Array.isArray(route.query.tab) ? route.query.tab[0] : route.query.tab;
  if (currentRaw === nextTab) return;
  void router.replace({
    query: {
      ...route.query,
      tab: nextTab,
    },
  });
};

const handleTabModelChange = (value: string | number) => {
  if (typeof value === 'string' && VALID_TABS.has(value as PaymentTabKey)) {
    handleTabChange(value as PaymentTabKey);
  }
};

watch(
  () => route.query.tab,
  raw => {
    const resolved = resolveTab(raw);
    activeTab.value = resolved;
    const currentRaw = Array.isArray(raw) ? raw[0] : raw;
    if (currentRaw !== undefined && currentRaw !== resolved) {
      void router.replace({
        query: {
          ...route.query,
          tab: resolved,
        },
      });
    }
  },
  { immediate: true }
);
</script>

<style scoped lang="scss">
.payment-settings-status {
  display: inline-flex;
  align-items: center;
  flex-wrap: wrap;
  gap: var(--saber-space-2);
}

.payment-settings-tab-label {
  display: inline-flex;
  align-items: center;
  gap: var(--saber-space-2);
}
</style>
