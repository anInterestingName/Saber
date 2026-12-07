<template>
  <page-container
    layout="content"
    :title="t('commerce.payment.pageTitle')"
    :description="t('commerce.payment.pageDesc')"
    :show-breadcrumb="false"
  >
    <template v-if="canView && headerState.hasSettings" #status>
      <div class="payment-settings-status-summary">
        <span class="payment-settings-status-summary__item">
          <span
            class="payment-settings-status-summary__dot"
            :class="`payment-settings-status-summary__dot--${rechargeStatusDot}`"
            aria-hidden="true"
          />
          <span>
            {{
              t(
                headerState.enabled
                  ? 'commerce.payment.statusRechargeOpen'
                  : 'commerce.payment.statusRechargeClosed'
              )
            }}
          </span>
        </span>
        <span class="payment-settings-status-summary__sep" aria-hidden="true">·</span>
        <span class="payment-settings-status-summary__item">
          <span
            class="payment-settings-status-summary__dot"
            :class="`payment-settings-status-summary__dot--${directPayStatusDot}`"
            aria-hidden="true"
          />
          <span>
            {{
              t(
                headerState.directPayEnabled
                  ? 'commerce.payment.statusDirectPayOpen'
                  : 'commerce.payment.statusDirectPayClosed'
              )
            }}
          </span>
        </span>
        <span class="payment-settings-status-summary__sep" aria-hidden="true">·</span>
        <span class="payment-settings-status-summary__item">
          <span
            class="payment-settings-status-summary__dot"
            :class="`payment-settings-status-summary__dot--${balancePayStatusDot}`"
            aria-hidden="true"
          />
          <span>
            {{
              t(
                headerState.balancePayEnabled
                  ? 'commerce.payment.statusBalancePayOpen'
                  : 'commerce.payment.statusBalancePayClosed'
              )
            }}
          </span>
        </span>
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
              <status-tag
                v-if="dirtyByTab[tab.key]"
                tone="warning"
                round
                :label="t('commerce.settings.rail.unsavedBadge')"
              />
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
import { useI18n } from 'vue-i18n';
import {
  onBeforeRouteLeave,
  useRoute,
  useRouter,
  type LocationQueryValue,
} from 'vue-router';
import { Refresh, View } from '@element-plus/icons-vue';
import PageContainer from '@/components/page-container/main.vue';
import StatusTag from '@/components/status-tag/main.vue';
import { useUserStore } from '@/store/user';
import { confirmAction } from '@/utils/feedback';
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

type StatusDotTone = 'ok' | 'warn' | 'off';

const rechargeStatusDot = computed<StatusDotTone>(() => {
  if (headerState.value.enabled) {
    return (headerState.value.directPayReadinessCount ?? 0) > 0 ? 'warn' : 'ok';
  }
  return 'off';
});

const directPayStatusDot = computed<StatusDotTone>(() => {
  if ((headerState.value.directPayReadinessCount ?? 0) > 0) return 'warn';
  return headerState.value.directPayEnabled ? 'ok' : 'off';
});

const balancePayStatusDot = computed<StatusDotTone>(() =>
  headerState.value.balancePayEnabled ? 'ok' : 'off'
);

const dirtyByTab = computed<Record<PaymentTabKey, boolean>>(() => ({
  providers: false,
  routing: Boolean(headerState.value.routingDirty),
  pricing: Boolean(headerState.value.pricingDirty),
  webhooks: Boolean(headerState.value.webhooksDirty),
}));

const hasUnsavedChanges = computed(() => Object.values(dirtyByTab.value).some(Boolean));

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
.payment-settings-status-summary {
  display: inline-flex;
  align-items: center;
  flex-wrap: wrap;
  gap: var(--saber-space-2);
  padding: var(--saber-space-1) var(--saber-space-3);
  border: 1px solid var(--saber-border);
  border-radius: var(--saber-radius-control);
  background: var(--saber-surface);
  color: var(--saber-text-secondary);
  font-size: var(--saber-font-size-xs);
  line-height: var(--saber-line-height-tight);
}

.payment-settings-status-summary__item {
  display: inline-flex;
  align-items: center;
  gap: var(--saber-space-1);
  white-space: nowrap;
}

.payment-settings-status-summary__dot {
  width: 6px;
  height: 6px;
  border-radius: var(--saber-radius-round);
  flex-shrink: 0;
}

.payment-settings-status-summary__dot--ok {
  background: var(--saber-status-success-dot);
}

.payment-settings-status-summary__dot--warn {
  background: var(--saber-status-warning-dot);
}

.payment-settings-status-summary__dot--off {
  background: var(--saber-text-tertiary);
}

.payment-settings-status-summary__sep {
  color: var(--saber-text-tertiary);
}

.payment-settings-tab-label {
  display: inline-flex;
  align-items: center;
  gap: var(--saber-space-2);
}
</style>
