<template>
  <page-container
    layout="content"
    :title="t('route.vpnMySubscriptions')"
    :description="t('vpn.subscription.pageDesc')"
    :show-breadcrumb="false"
  >
    <template v-if="canView" #actions>
      <el-button :icon="Refresh" :loading="loading" @click="refresh">
        {{ t('common.refresh') }}
      </el-button>
    </template>

    <el-result v-if="!canView" icon="warning" :title="t('vpn.subscription.viewDenied')" />

    <div v-else class="subscription-shell">
      <section
        v-if="summary?.pendingDowngrade && !isAdminDeletedSubscription(summary.pendingDowngrade)"
        class="pending-downgrade-card"
      >
        <div class="pending-downgrade-card__body">
          <div class="pending-downgrade-card__head">
            <status-tag tone="info" :label="t('vpn.subscription.pendingDowngradeTag')" />
            <strong class="pending-downgrade-card__title">
              {{ planLabel(summary.pendingDowngrade) }}
            </strong>
            <status-tag
              v-if="subscriptionTierLabel(summary.pendingDowngrade.planTier)"
              variant="category"
              :label="subscriptionTierLabel(summary.pendingDowngrade.planTier)"
              class="saber-mono"
            />
          </div>
          <p class="pending-downgrade-card__meta saber-mono">
            {{
              t('vpn.subscription.pendingDowngradeEffective', {
                date: dateText(summary.pendingDowngrade.startsAt),
              })
            }}
          </p>
          <p class="pending-downgrade-card__hint">
            {{ t('vpn.subscription.pendingDowngradeHint') }}
          </p>
        </div>
        <div class="pending-downgrade-card__actions">
          <el-button
            plain
            :loading="cancellingDowngrade"
            :disabled="loading || cancellingDowngrade"
            @click="handleCancelPendingDowngrade(summary.pendingDowngrade)"
          >
            {{ t('vpn.subscription.cancelDowngradeButton') }}
          </el-button>
        </div>
      </section>

      <section v-if="loading && !featured && !rows.length" class="subscription-hero">
        <el-skeleton :rows="4" animated />
      </section>

      <section v-else-if="featured" v-loading="loading" class="subscription-hero">
        <header class="subscription-hero__header">
          <div class="subscription-hero__heading">
            <div class="subscription-hero__eyebrow">
              <span>
                {{
                  isCurrent(featured)
                    ? t('vpn.subscription.currentSubscription')
                    : t('vpn.subscription.recentSubscription')
                }}
              </span>
              <status-tag variant="category" :label="versionLabel(featured)" class="saber-mono" />
              <status-tag
                v-if="subscriptionTierLabel(featured.planTier)"
                variant="category"
                :label="subscriptionTierLabel(featured.planTier)"
                class="saber-mono"
              />
              <status-tag
                :tone="tones[featured.state]"
                :label="t(`vpn.subscription.states.${featured.state}`)"
              />
            </div>
            <h2 class="subscription-hero__title">{{ planLabel(featured) }}</h2>
          </div>

          <div
            v-if="
              canGetLink(featured) ||
              (isFeaturedFrozen && canView && canLink) ||
              featured.state === 'not_delivered' ||
              canViewShop
            "
            class="subscription-actions"
          >
            <el-button
              v-if="canViewShop"
              plain
              :disabled="isFeaturedFrozen"
              @click="goToShop"
            >
              {{ t('vpn.subscription.renewOrUpgrade') }}
            </el-button>
            <el-button
              v-if="canGetLink(featured) || (isFeaturedFrozen && canView && canLink)"
              type="primary"
              :icon="Link"
              :disabled="isFeaturedFrozen"
              @click="showLink(featured)"
            >
              {{ t('vpn.subscription.getLink') }}
            </el-button>
            <el-button
              v-if="canResetLink(featured) || (isFeaturedFrozen && canView && canLink)"
              plain
              :icon="RefreshRight"
              :loading="resettingLink"
              :disabled="isFeaturedFrozen || resettingLink"
              @click="handleResetLink(featured)"
            >
              {{ t('vpn.subscription.resetLinkButton') }}
            </el-button>
            <el-button
              v-else-if="featured.state === 'not_delivered'"
              type="danger"
              plain
              @click="showFailure(featured)"
            >
              {{ t('vpn.subscription.viewReason') }}
            </el-button>
          </div>
        </header>

        <inline-hint
          v-if="isAdminDeletedSubscription(featured)"
          tone="warning"
          :text="t('vpn.subscription.adminAccountDeletedHint')"
        />
        <inline-hint
          v-else-if="isFeaturedFrozen"
          tone="warning"
          :text="frozenHintText(featured)"
        />

        <div class="subscription-hero__metrics">
          <div class="subscription-metric-box subscription-metric-box--traffic">
            <div class="subscription-metric-box__head">
              <span class="subscription-metric-box__label">{{
                t('vpn.subscription.usedTrafficLabel')
              }}</span>
              <span
                v-if="remainingInfo"
                class="subscription-metric-box__remain saber-mono"
                :class="{ 'subscription-metric-box__remain--exhausted': remainingInfo.exhausted }"
              >
                {{ remainingInfo.label }}
              </span>
            </div>
            <vpn-traffic-meter
              :used-bytes="featured.usedBytes"
              :quota-bytes="featured.quotaBytes"
              :unavailable="featured.usageState !== 'available'"
              :aria-label="t('vpn.subscription.progressAria')"
            />
          </div>

          <div class="subscription-metric-box">
            <div class="subscription-metric-box__head">
              <span class="subscription-metric-box__label">
                {{ t('vpn.subscription.expiryCountdownLabel') }}
              </span>
              <status-tag
                v-if="featuredCountdown"
                :tone="featuredCountdown.tone"
                :label="featuredCountdown.label"
              />
            </div>
            <div class="subscription-metric-box__date saber-mono">
              {{
                dateText(featured.state === 'scheduled' ? featured.startsAt : featuredServiceExpiry)
              }}
            </div>
          </div>
        </div>

        <detail-section :columns="2" :divided="false">
          <field-value
            :label="t('vpn.subscription.versionLabel')"
            :value="versionLabel(featured)"
            mono
          />
          <field-value
            :label="
              t(
                featured.state === 'scheduled'
                  ? 'vpn.subscription.startsLabel'
                  : summary?.currentPeriodEndsAt
                    ? 'vpn.subscription.currentPeriodEnds'
                    : 'vpn.subscription.expiryLabel'
              )
            "
            :value="
              dateText(featured.state === 'scheduled' ? featured.startsAt : summary?.currentPeriodEndsAt ?? featured.expiresAt)
            "
            mono
          />
          <field-value
            :label="t('vpn.subscription.totalQuotaLabel')"
            :value="formatQuota(featured.quotaBytes)"
            mono
          />
          <field-value
            v-if="summary?.purchasedUntil && summary.purchasedUntil !== featuredServiceExpiry"
            :label="t('vpn.subscription.purchasedUntil')"
            :value="dateText(summary.purchasedUntil)"
            mono
          />
          <field-value
            v-if="summary?.nextTrafficResetAt || summary?.trafficResetPending"
            :label="t('vpn.subscription.nextTrafficReset')"
            :value="summary.nextTrafficResetAt
              ? dateText(summary.nextTrafficResetAt)
              : t('vpn.subscription.resetPending')"
            mono
          />
          <field-value
            v-if="(summary?.pendingRenewalCount ?? 0) > 0"
            :label="t('vpn.subscription.pendingRenewalCountLabel')"
            :value="t('vpn.subscription.pendingRenewalCountValue', { count: summary?.pendingRenewalCount ?? 0 })"
            mono
          />
          <field-value
            v-if="featured.nodeState === 'confirmed'"
            :label="t('vpn.subscription.confirmedNodes', { count: featured.nodeNames?.length ?? 0 })"
            :value="featured.nodeNames?.join(' · ')"
          />
          <field-value
            v-else-if="featured.nodeState"
            :label="t('vpn.subscription.nodesLabel')"
            :value="t(`vpn.subscription.nodeStates.${featured.nodeState}`)"
          />
          <field-value
            v-if="summary?.nodeChangeFailureCode"
            :label="t('vpn.subscription.nodeChangeLabel')"
            :value="subscriptionFailureText(summary.nodeChangeFailureCode)"
          />
        </detail-section>

        <footer class="subscription-hero__clients">
          <span class="subscription-note">{{ t('vpn.subscription.clientsLabel') }}</span>
          <div class="subscription-hero__client-tags">
            <template v-if="canGetLink(featured)">
              <el-button
                v-for="client in supportedClients"
                :key="client.name"
                size="small"
                plain
                class="saber-mono"
                @click="showLink(featured, client.mode)"
              >
                {{ client.name }}
              </el-button>
            </template>
            <template v-else>
              <status-tag
                v-for="client in supportedClients"
                :key="client.name"
                variant="category"
                :label="client.name"
                class="saber-mono"
              />
            </template>
          </div>
        </footer>
      </section>

      <el-result
        v-else-if="listFailed"
        status="error"
        :title="t('vpn.subscription.loadFailed')"
        :sub-title="t('common.loadFailedHint')"
      >
        <template #extra>
          <el-button type="primary" :disabled="loading" @click="refresh">
            {{ t('common.reload') }}
          </el-button>
        </template>
      </el-result>

      <el-empty v-else-if="!loading" :description="t('vpn.subscription.empty')">
        <el-button v-if="canViewShop" type="primary" @click="goToShop">
          {{ t('vpn.subscription.goToShop') }}
        </el-button>
      </el-empty>

      <list-panel
        v-if="history.length || historyTotal > 0"
        :title="t('vpn.subscription.historyTitle')"
        :failed="listFailed"
        :loading="loading"
        :error-text="t('vpn.subscription.loadFailed')"
        @retry="subscriptions.load"
      >
        <ul class="subscription-history">
          <li v-for="row in history" :key="row.id" class="subscription-history__row">
            <div class="subscription-history__main">
              <div class="subscription-history__title-row">
                <strong>{{ planLabel(row) }}</strong>
                <status-tag variant="category" :label="versionLabel(row)" class="saber-mono" />
                <status-tag
                  v-if="subscriptionTierLabel(row.planTier)"
                  variant="category"
                  :label="subscriptionTierLabel(row.planTier)"
                  class="saber-mono"
                />
                <status-tag
                  v-if="subscriptionChangeTypeLabel(row.changeType)"
                  variant="category"
                  :label="subscriptionChangeTypeLabel(row.changeType)"
                />
                <status-tag
                  :tone="tones[row.state]"
                  :label="t(`vpn.subscription.states.${row.state}`)"
                />
              </div>
              <div class="subscription-note saber-mono">
                {{
                  row.state === 'scheduled'
                    ? t('vpn.subscription.historyStarts', { date: dateText(row.startsAt) })
                    : t('vpn.subscription.historyExpiry', { date: dateText(row.serviceExpiresAt ?? row.expiresAt) })
                }}
              </div>
              <inline-hint
                v-if="isAdminDeletedSubscription(row)"
                tone="warning"
                compact
                :text="t('vpn.subscription.adminAccountDeletedHint')"
              />
              <inline-hint
                v-else-if="isFrozenSubscription(row)"
                tone="warning"
                compact
                :text="frozenHintText(row)"
              />
            </div>
            <div class="subscription-history__quota saber-mono">
              {{ usageLabel(row) }} / {{ formatQuota(row.quotaBytes) }}
            </div>
            <div class="subscription-history__action">
              <el-button
                v-if="row.state === 'not_delivered'"
                link
                type="danger"
                @click="showFailure(row)"
              >
                {{ t('vpn.subscription.viewReason') }}
              </el-button>
              <el-button v-else-if="canGetLink(row)" link type="primary" @click="showLink(row)">
                {{ t('vpn.subscription.getLink') }}
              </el-button>
              <span v-else class="subscription-note">—</span>
            </div>
          </li>
        </ul>

        <template v-if="historyTotal > 0" #footer>
          <list-pagination
            v-model:current-page="page.currentPage"
            v-model:page-size="page.pageSize"
            :page-sizes="[10, 20, 50]"
            :total="historyTotal"
            @change="subscriptions.load"
          />
        </template>
      </list-panel>
    </div>

    <app-dialog
      :model-value="!!linkTarget"
      :title="t('vpn.subscription.linkDialogTitle')"
      size="sm"
      destroy-on-close
      :loading="loadingLink"
      :failed="!!linkError"
      @update:model-value="value => !value && clearLink()"
      @retry="loadLink"
    >
      <template #failed="{ retry }">
        <el-result status="error" :title="linkError">
          <template #extra>
            <el-button type="primary" :disabled="loadingLink" @click="retry">
              {{ t('vpn.subscription.retryLink') }}
            </el-button>
          </template>
        </el-result>
      </template>
      <div v-if="link" class="link-dialog-body">
        <template v-if="linkViewMode === 'url'">
          <div class="link-dialog-toolbar">
            <div class="link-dialog-toolbar__meta">
              <span class="subscription-note">{{ t('vpn.subscription.linkSecurityHint') }}</span>
              <status-tag
                :tone="revealLink ? 'warning' : 'neutral'"
                :label="
                  revealLink
                    ? t('vpn.subscription.linkRevealedStatus')
                    : t('vpn.subscription.linkMaskedStatus')
                "
              />
            </div>
            <el-button
              link
              type="primary"
              :icon="revealLink ? Hide : View"
              @click="revealLink = !revealLink"
            >
              {{ revealLink ? t('vpn.subscription.maskLink') : t('vpn.subscription.revealLink') }}
            </el-button>
          </div>
          <el-input
            ref="linkInput"
            :model-value="displayedLink"
            type="textarea"
            :rows="3"
            readonly
            class="saber-mono"
            :aria-label="t('vpn.subscription.linkDialogTitle')"
          />
          <p v-if="manualCopy" role="status" class="subscription-note">
            {{ t('vpn.subscription.manualCopyHint') }}
          </p>

          <div class="link-import-section">
            <span class="subscription-note">{{ t('vpn.subscription.quickImportLabel') }}</span>
            <div class="link-import-grid">
              <a
                :href="clientImportUrls.flclash"
                class="link-import-action link-import-action--primary"
              >
                <el-icon><Lightning /></el-icon>
                <span>{{ t('vpn.subscription.importFlClash') }}</span>
              </a>
              <a :href="clientImportUrls.clash" class="link-import-action">
                <el-icon><Aim /></el-icon>
                <span>{{ t('vpn.subscription.importClash') }}</span>
              </a>
              <a :href="clientImportUrls.singbox" class="link-import-action">
                <el-icon><Box /></el-icon>
                <span>{{ t('vpn.subscription.importSingBox') }}</span>
              </a>
              <button type="button" class="link-import-action" @click="linkViewMode = 'qr'">
                <el-icon><Grid /></el-icon>
                <span>{{ t('vpn.subscription.scanQrImport') }}</span>
              </button>
            </div>
          </div>
        </template>

        <template v-else>
          <div class="link-qr-header">
            <el-button link type="primary" :icon="ArrowLeft" @click="linkViewMode = 'url'">
              {{ t('vpn.subscription.backToLink') }}
            </el-button>
          </div>
          <div class="link-qr-wrap">
            <qr-code :value="link" :label="t('vpn.subscription.tabQr')" />
            <p class="subscription-note">{{ t('vpn.subscription.qrHint') }}</p>
            <div class="link-qr-ios">
              <span class="subscription-note">{{ t('vpn.subscription.iosQuickImportLabel') }}</span>
              <a :href="clientImportUrls.shadowrocket" class="link-import-inline">
                {{ t('vpn.subscription.importShadowrocket') }}
              </a>
            </div>
          </div>
        </template>
      </div>
      <template #footer="{ close }">
        <el-button @click="close">{{ t('common.close') }}</el-button>
        <el-button
          v-if="link && manualCopy && linkViewMode === 'url'"
          type="primary"
          @click="selectLink"
        >
          {{ t('vpn.subscription.selectLink') }}
        </el-button>
        <el-button v-else-if="link" type="primary" :loading="copying" @click="copyLink">
          {{ t('vpn.subscription.copyLink') }}
        </el-button>
      </template>
    </app-dialog>
  </page-container>
</template>

<script setup lang="ts">
import {
  Aim,
  ArrowLeft,
  Box,
  Grid,
  Hide,
  Lightning,
  Link,
  Refresh,
  RefreshRight,
  View,
} from '@element-plus/icons-vue';
import type { InputInstance } from 'element-plus';
import { computed, nextTick, onDeactivated, onScopeDispose, ref, watch } from 'vue';
import { useI18n } from 'vue-i18n';
import { useRouter } from 'vue-router';
import { BladeBusinessError } from '@/axios';
import { cancelMyVpnOrder } from '@/api/commerce/selfService';
import {
  cancelMyPendingDowngrade,
  getMySubscriptionLink,
  listMySubscriptions,
  revokeMySubscriptionLink,
  type SubscriptionSummary,
  type VpnSubscription,
} from '@/api/vpn/subscriptions';
import AppDialog from '@/components/app-dialog/main.vue';
import DetailSection from '@/components/detail-section/main.vue';
import FieldValue from '@/components/field-value/main.vue';
import InlineHint from '@/components/inline-hint/main.vue';
import ListPagination from '@/components/list-pagination/main.vue';
import ListPanel from '@/components/list-panel/main.vue';
import PageContainer from '@/components/page-container/main.vue';
import QrCode from '@/components/qr-code/main.vue';
import StatusTag from '@/components/status-tag/main.vue';
import { usePagedList } from '@/composables/usePagedList';
import { useMyAssetStore } from '@/store/myAsset';
import { useUserStore } from '@/store/user';
import type { StatusTone } from '@/types/primitives';
import { copyText } from '@/utils/clipboard';
import {
  confirmAction,
  showErrorMessage,
  showInfoMessage,
  showSuccessMessage,
} from '@/utils/feedback';
import { useCommerceAction } from '@/views/commerce/adminSupport';
import {
  dateText,
  expiryCountdown,
  formatBytes,
  formatQuota,
  usagePercent,
} from './accountPresentation';
import VpnTrafficMeter from './components/vpn-traffic-meter.vue';
import {
  buildClientImportUrls,
  hasOrderBackedDowngrade,
  maskSubscriptionLink,
  subscriptionCancelOutcome,
  subscriptionChangeTypeLabel,
  subscriptionFailureText,
  subscriptionTierLabel,
} from './subscriptionPresentation';

const { t } = useI18n();
const router = useRouter();
const canViewShop = useCommerceAction('shop:view');
const isFrozenSubscription = (row?: VpnSubscription | null) =>
  Boolean(row && (row.state === 'disabled' || Boolean(row.freezeReason?.trim())));
const isAdminDeletedSubscription = (row?: VpnSubscription | null) =>
  Boolean(row && row.state === 'cancelled' && row.cancelReason === 'admin_account_deleted');
const frozenHintText = (row?: VpnSubscription | null) => {
  const reason = row?.freezeReason?.trim();
  return reason
    ? t('vpn.subscription.frozenNoticeWithReason', { reason })
    : t('vpn.subscription.frozenNotice');
};
const goToShop = () => {
  if (isFeaturedFrozen.value) return;
  void router.push('/commerce/shop');
};
const supportedClients = [
  { name: 'FlClash', mode: 'url' as const },
  { name: 'Clash Verge', mode: 'url' as const },
  { name: 'Sing-box', mode: 'url' as const },
  { name: 'Shadowrocket', mode: 'qr' as const },
  { name: 'v2rayN', mode: 'url' as const },
];
const tones: Record<VpnSubscription['state'], StatusTone> = {
  processing: 'info',
  scheduled: 'info',
  uncertain: 'warning',
  active: 'success',
  disabled: 'neutral',
  limited: 'warning',
  expired: 'neutral',
  not_delivered: 'danger',
  superseded: 'neutral',
  cancelled: 'neutral',
};
const isCurrent = (row: VpnSubscription) =>
  row.state !== 'expired' &&
  row.state !== 'not_delivered' &&
  row.state !== 'superseded' &&
  row.state !== 'cancelled';
const isActivePeriod = (row: VpnSubscription) =>
  row.state === 'active' || row.state === 'disabled' || row.state === 'limited';
const planLabel = (row: VpnSubscription) => row.planName || t('vpn.subscription.defaultPlanName');
const versionLabel = (row: VpnSubscription) =>
  row.versionNo ? `V${row.versionNo}` : t('vpn.subscription.versionUnavailable');
const usageLabel = (row: VpnSubscription) =>
  row.usageState === 'available' && row.usedBytes != null
    ? formatBytes(row.usedBytes)
    : t('vpn.subscription.usageUnavailable');

const user = useUserStore();
const myAssetStore = useMyAssetStore();
const canView = computed(() => user.permission['vpn:subscription:self'] === true);
const canLink = computed(() => user.permission['vpn:subscription:link'] === true);
const featured = ref<VpnSubscription>();
const summary = ref<SubscriptionSummary>();
const isFeaturedFrozen = computed(() => isFrozenSubscription(featured.value));
const selfLinkPaused = ref(false);
const listFailed = ref(false);
let listing: AbortController | undefined;
let refreshFeatured = false;

const readPage = async (current: number, size: number, signal: AbortSignal) => {
  const { data } = await listMySubscriptions(current, size, signal);
  return data.data;
};

const subscriptions = usePagedList({
  createInitialQuery: () => ({}),
  fetcher: async (current, size) => {
    listing?.abort();
    listFailed.value = false;
    if (!canView.value) return { records: [], total: 0 };
    const controller = new AbortController();
    listing = controller;
    const { signal } = controller;
    const updateFeatured = current === 1 || refreshFeatured || !featured.value;
    refreshFeatured = false;
    try {
      const result = await readPage(current, size, signal);
      if (!signal.aborted) summary.value = result.summary;
      if (updateFeatured && !signal.aborted) {
        let batch = current === 1 ? result : await readPage(1, size, signal);
        const latest = batch.records[0];
        let candidate = batch.records.find(isCurrent);
        let batchNumber = 1;
        // 已预约的周期和失败记录都可能排在当前生效周期之前。
        while (
          !signal.aborted &&
          !result.summary &&
          batch.records.length &&
          !batch.records.some(isActivePeriod) &&
          !batch.records.some(row => row.state === 'expired') &&
          batchNumber * size < batch.total
        ) {
          batchNumber += 1;
          batch = batchNumber === current ? result : await readPage(batchNumber, size, signal);
          candidate ??= batch.records.find(isCurrent);
        }
        if (!signal.aborted) {
          featured.value = result.summary?.currentPeriod ?? batch.records.find(isActivePeriod) ?? candidate ?? latest;
        }
      } else if (!signal.aborted && result.summary?.currentPeriod) {
        featured.value = result.summary.currentPeriod;
      }
      return result;
    } catch (error) {
      if (!signal.aborted) {
        listFailed.value = true;
        if (featured.value && !history.value.length && historyTotal.value === 0) {
          showErrorMessage(t('vpn.subscription.loadFailed'));
        }
      }
      throw error;
    }
  },
  resolveResponse: result => result,
});
const { data: rows, page, loading } = subscriptions;
const history = computed(() => rows.value.filter(row => row.id !== featured.value?.id));
const historyTotal = computed(() => {
  if (!featured.value || page.value.total <= 0) return page.value.total;
  if (page.value.total === 1 && history.value.length === 0) return 0;
  return page.value.total;
});
const subscriptionsForLink = computed(() =>
  featured.value ? [featured.value, ...history.value] : history.value
);

const remainingInfo = computed(() => {
  const row = featured.value;
  if (
    row?.usageState !== 'available' ||
    !/^\d+$/.test(row.usedBytes ?? '') ||
    !/^[1-9]\d*$/.test(row.quotaBytes)
  ) {
    return undefined;
  }
  const quota = BigInt(row.quotaBytes);
  const used = BigInt(row.usedBytes ?? '0');
  if (used >= quota) return { label: t('vpn.subscription.trafficExhausted'), exhausted: true };
  const left = quota - used;
  const pct = usagePercent(row.usedBytes, row.quotaBytes) ?? 0;
  const remainPct = Math.max(0, Math.round((100 - pct) * 10) / 10);
  return {
    label: t('vpn.subscription.remainingLabel', {
      amount: formatBytes(left.toString()),
      percent: remainPct,
    }),
    exhausted: false,
  };
});

const featuredServiceExpiry = computed(() =>
  featured.value?.serviceExpiresAt ?? featured.value?.expiresAt
);

const featuredCountdown = computed<{ label: string; tone: StatusTone } | undefined>(() => {
  const row = featured.value;
  if (!row) return undefined;
  const target = row.state === 'scheduled' ? row.startsAt : featuredServiceExpiry.value;
  const info = expiryCountdown(target);
  if (!info) return undefined;
  if (info.state === 'unlimited') return { label: t('vpn.accountRecords.permanent'), tone: 'neutral' };
  if (info.state === 'expired') {
    return {
      label: t('vpn.accountRecords.expiredDays', { days: info.days ?? 0 }),
      tone: 'danger',
    };
  }
  if (info.state === 'soon') {
    return {
      label: t('vpn.accountRecords.remainingDays', { days: info.days ?? 0 }),
      tone: 'warning',
    };
  }
  return {
    label: t('vpn.accountRecords.remainingDays', { days: info.days ?? 0 }),
    tone: 'success',
  };
});

const refresh = () => {
  clearLink();
  selfLinkPaused.value = false;
  refreshFeatured = true;
  void subscriptions.refresh();
};
const canGetLink = (row: VpnSubscription) =>
  canView.value && canLink.value && row.state === 'active' && !isFrozenSubscription(row);
const canResetLink = (row: VpnSubscription) => canGetLink(row) && !selfLinkPaused.value;
const linkTarget = ref('');
const linkPlanName = ref('');
const link = ref('');
const linkError = ref('');
const loadingLink = ref(false);
const copying = ref(false);
const manualCopy = ref(false);
const linkViewMode = ref<'url' | 'qr'>('url');
const revealLink = ref(false);
const linkInput = ref<InputInstance>();
let readingLink: AbortController | undefined;

const displayedLink = computed(() =>
  !link.value || revealLink.value ? link.value : maskSubscriptionLink(link.value)
);

const clearLink = () => {
  readingLink?.abort();
  readingLink = undefined;
  linkTarget.value = '';
  linkPlanName.value = '';
  loadingLink.value = false;
  copying.value = false;
  manualCopy.value = false;
  linkViewMode.value = 'url';
  revealLink.value = false;
  linkError.value = '';
  link.value = '';
};

const loadLink = async () => {
  const id = linkTarget.value;
  if (
    loadingLink.value ||
    !subscriptionsForLink.value.some(row => row.id === id && canGetLink(row))
  )
    return;
  const controller = new AbortController();
  readingLink = controller;
  loadingLink.value = true;
  linkError.value = '';
  try {
    const result = await getMySubscriptionLink(id, controller.signal);
    if (readingLink !== controller) return;
    link.value = result.data.data.url;
    if (!link.value) linkError.value = t('vpn.subscription.errors.linkUnavailable');
    manualCopy.value = false;
  } catch (error) {
    if (readingLink === controller) {
      const businessError = error instanceof BladeBusinessError ? error : undefined;
      if (businessError?.code === 48305) {
        selfLinkPaused.value = true;
        linkError.value = t('vpn.subscription.errors.linkPaused');
      } else if (businessError?.code === 48601) {
        linkError.value = t('errors.48601');
        refreshFeatured = true;
        void subscriptions.refresh();
      } else {
        linkError.value = businessError?.message || t('vpn.subscription.errors.linkLoadFailed');
      }
    }
  } finally {
    if (readingLink === controller) loadingLink.value = false;
  }
};

const showLink = (row: VpnSubscription, mode: 'url' | 'qr' = 'url') => {
  if (!canGetLink(row)) return;
  clearLink();
  linkViewMode.value = mode;
  linkPlanName.value = planLabel(row);
  linkTarget.value = row.id;
  void loadLink();
};
const clientImportUrls = computed(() => buildClientImportUrls(link.value, linkPlanName.value));
const selectLink = () => {
  revealLink.value = true;
  void nextTick(() => {
    linkInput.value?.focus();
    linkInput.value?.select();
  });
};
const copyLink = async () => {
  if (!link.value || !canView.value || !canLink.value || copying.value) return;
  const controller = readingLink;
  copying.value = true;
  try {
    const ok = await copyText(link.value);
    if (readingLink !== controller) return;
    if (ok) {
      manualCopy.value = false;
      showSuccessMessage(t('vpn.subscription.linkCopied'));
      return;
    }
  } finally {
    if (readingLink === controller) copying.value = false;
  }
  linkViewMode.value = 'url';
  manualCopy.value = true;
  await nextTick();
  if (readingLink === controller) selectLink();
};

const showFailure = (row: VpnSubscription) => {
  if (canView.value && row.state === 'not_delivered') {
    showErrorMessage(`${planLabel(row)}: ${subscriptionFailureText(row.failureCode)}`);
  }
};
const cancellingDowngrade = ref(false);
let cancelSession = 0;
let cancelController: AbortController | undefined;

const generateCancelRequestId = (): string => {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  const timePart = Date.now().toString(36);
  const randPart = Math.random().toString(36).slice(2, 14);
  return `cvpn_${timePart}_${randPart}`.padEnd(16, '0').slice(0, 64);
};

const handleCancelPendingDowngrade = async (pending: VpnSubscription) => {
  if (!canView.value || cancellingDowngrade.value || !pending?.id) return;
  const startedIn = cancelSession;
  const hasOrder = hasOrderBackedDowngrade(pending);
  const confirmed = await confirmAction({
    title: t('vpn.subscription.cancelDowngradeConfirmTitle'),
    message: hasOrder
      ? t('vpn.subscription.cancelDowngradeRefundConfirmMessage', {
          plan: planLabel(pending),
          date: dateText(pending.startsAt),
        })
      : t('vpn.subscription.cancelDowngradeConfirmMessage', {
          plan: planLabel(pending),
          date: dateText(pending.startsAt),
        }),
    type: 'warning',
    confirmText: t('vpn.subscription.cancelDowngradeConfirmBtn'),
    cancelText: t('common.cancel'),
    danger: true,
  });
  if (!confirmed || startedIn !== cancelSession || !canView.value) return;
  cancelController?.abort();
  const controller = new AbortController();
  cancelController = controller;
  cancellingDowngrade.value = true;
  try {
    if (hasOrder && pending.orderId) {
      const result = await cancelMyVpnOrder(
        { order_id: pending.orderId, request_id: generateCancelRequestId() },
        controller.signal
      );
      if (startedIn !== cancelSession) return;
      const outcome = subscriptionCancelOutcome(result);
      if (outcome.tone === 'info') {
        showInfoMessage(outcome.message);
      } else {
        showSuccessMessage(outcome.message);
      }
      void myAssetStore.refresh();
    } else {
      await cancelMyPendingDowngrade(pending.id, controller.signal);
      if (startedIn !== cancelSession) return;
      showSuccessMessage(t('vpn.subscription.cancelDowngradeSuccess'));
    }
    refreshFeatured = true;
    await subscriptions.refresh();
  } catch (error) {
    if (controller.signal.aborted || startedIn !== cancelSession) return;
    const businessError = error instanceof BladeBusinessError ? error : undefined;
    showErrorMessage(
      businessError?.code === 48247
        ? t('errors.48247')
        : businessError?.message.trim() || t('vpn.subscription.cancelDowngradeFailed')
    );
    if (businessError?.code === 48247) {
      refreshFeatured = true;
      void subscriptions.refresh();
    }
  } finally {
    if (cancelController === controller) {
      cancelController = undefined;
      cancellingDowngrade.value = false;
    }
  }
};
const resettingLink = ref(false);
let resetSession = 0;
let resetController: AbortController | undefined;

const handleResetLink = async (row: VpnSubscription) => {
  if (!canResetLink(row) || resettingLink.value) return;
  const startedIn = resetSession;
  const confirmed = await confirmAction({
    title: t('vpn.subscription.resetLinkConfirmTitle'),
    message: t('vpn.subscription.resetLinkConfirmMessage'),
    type: 'warning',
    confirmText: t('vpn.subscription.resetLinkConfirmButton'),
    cancelText: t('common.cancel'),
    danger: true,
  });
  if (!confirmed || startedIn !== resetSession || !canResetLink(row)) return;
  resetController?.abort();
  const controller = new AbortController();
  resetController = controller;
  resettingLink.value = true;
  try {
    const response = await revokeMySubscriptionLink(controller.signal);
    if (controller.signal.aborted || startedIn !== resetSession) return;
    const nextUrl = response.data.data?.url ?? '';
    showSuccessMessage(t('vpn.subscription.resetLinkSuccess'));
    clearLink();
    linkPlanName.value = planLabel(row);
    linkTarget.value = row.id;
    if (nextUrl) {
      link.value = nextUrl;
    } else {
      void loadLink();
    }
  } catch (error) {
    if (controller.signal.aborted || startedIn !== resetSession) return;
    const businessError = error instanceof BladeBusinessError ? error : undefined;
    if (businessError?.code === 48603) {
      showErrorMessage(t('errors.48603'));
    } else if (businessError?.code === 48601) {
      showErrorMessage(t('errors.48601'));
      refreshFeatured = true;
      void subscriptions.refresh();
    } else if (businessError?.code === 48305) {
      selfLinkPaused.value = true;
      showErrorMessage(t('vpn.subscription.errors.linkPaused'));
    } else {
      showErrorMessage(businessError?.message || t('vpn.subscription.resetLinkFailed'));
    }
  } finally {
    if (resetController === controller) {
      resetController = undefined;
      resettingLink.value = false;
    }
  }
};

const clearOverlays = () => {
  clearLink();
};
watch(
  [
    canView,
    () => user.userInfo?.userId,
    () => user.userInfo?.tenantId,
    () => user.userInfo?.roleId,
  ],
  () => {
    cancelSession += 1;
    cancelController?.abort();
    cancelController = undefined;
    cancellingDowngrade.value = false;
    resetSession += 1;
    resetController?.abort();
    resetController = undefined;
    resettingLink.value = false;
    selfLinkPaused.value = false;
    clearOverlays();
    featured.value = undefined;
    summary.value = undefined;
    rows.value = [];
    page.value.total = 0;
    void subscriptions.reset();
  },
  { immediate: true, flush: 'sync' }
);
watch(canLink, clearLink, { flush: 'sync' });
onDeactivated(clearOverlays);
onScopeDispose(() => {
  cancelSession += 1;
  cancelController?.abort();
  cancelController = undefined;
  resetSession += 1;
  resetController?.abort();
  resetController = undefined;
  clearOverlays();
  listing?.abort();
});
</script>

<style scoped>
.subscription-shell {
  display: grid;
  min-height: 8rem;
  gap: var(--saber-space-5);
}

.pending-downgrade-card {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: var(--saber-space-4);
  padding: var(--saber-space-4);
  border: 1px solid var(--saber-border);
  border-left: 3px solid var(--saber-status-info-dot);
  border-radius: var(--saber-radius-surface);
  background: var(--saber-surface-muted);
}

.pending-downgrade-card__body {
  display: grid;
  gap: var(--saber-space-1);
  min-width: 0;
  flex: 1 1 240px;
}

.pending-downgrade-card__head {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--saber-space-2);
}

.pending-downgrade-card__title {
  color: var(--saber-text-primary);
  font-size: var(--saber-font-size-md);
  font-weight: 600;
}

.pending-downgrade-card__meta {
  margin: 0;
  color: var(--saber-text-primary);
  font-size: var(--saber-font-size-xs);
}

.pending-downgrade-card__hint {
  margin: 0;
  color: var(--saber-text-secondary);
  font-size: var(--saber-font-size-xs);
}

.pending-downgrade-card__actions {
  flex: 0 0 auto;
}

.subscription-hero {
  display: grid;
  gap: var(--saber-space-5);
  padding: var(--saber-space-6);
  border: 1px solid var(--saber-border);
  border-radius: var(--saber-radius-surface);
  background: var(--saber-surface-hero);
  overflow-wrap: anywhere;
}

.subscription-hero__header {
  display: flex;
  flex-wrap: wrap;
  align-items: flex-start;
  justify-content: space-between;
  gap: var(--saber-space-4);
}

.subscription-hero__heading {
  display: grid;
  gap: var(--saber-space-2);
  min-width: 0;
}

.subscription-hero__eyebrow {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--saber-space-2);
  color: var(--saber-accent-text);
  font-size: var(--saber-font-size-xs);
  font-weight: 600;
}

.subscription-hero__title {
  margin: 0;
  color: var(--saber-text-primary);
  font-size: var(--saber-font-size-2xl);
  font-weight: 600;
  line-height: var(--saber-line-height-tight);
}

.subscription-hero__metrics {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: var(--saber-space-4);
}

.subscription-metric-box {
  display: flex;
  flex-direction: column;
  justify-content: space-between;
  gap: var(--saber-space-3);
  padding: var(--saber-space-4);
  border: 1px solid var(--saber-border);
  border-radius: var(--saber-radius-control);
  background: var(--saber-surface-muted);
}

.subscription-metric-box--traffic {
  grid-column: span 2;
}

.subscription-metric-box__head {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: var(--saber-space-2);
}

.subscription-metric-box__label {
  color: var(--saber-text-secondary);
  font-size: var(--saber-font-size-xs);
}

.subscription-metric-box__remain {
  color: var(--saber-status-success-text);
  font-size: var(--saber-font-size-xs);
  font-weight: 600;
}

.subscription-metric-box__remain--exhausted {
  color: var(--saber-status-danger-text);
}

.subscription-metric-box__date {
  color: var(--saber-text-primary);
  font-size: var(--saber-font-size-md);
  font-weight: 600;
}

.subscription-hero__clients {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: var(--saber-space-3);
  padding-top: var(--saber-space-4);
  border-top: 1px solid var(--saber-border);
}

.subscription-actions {
  display: flex;
  flex-wrap: wrap;
  gap: var(--saber-space-2);
}

.subscription-actions .el-button + .el-button {
  margin-left: 0;
}

.subscription-hero__client-tags {
  display: flex;
  flex-wrap: wrap;
  gap: var(--saber-space-2);
}

.subscription-hero__client-tags .el-button + .el-button {
  margin-left: 0;
}

.subscription-history {
  margin: 0;
  padding: 0;
  list-style: none;
}

.subscription-history__row {
  display: grid;
  grid-template-columns: minmax(220px, 1fr) minmax(150px, auto) 110px;
  align-items: center;
  gap: var(--saber-space-4);
  padding: var(--saber-space-3) 0;
  border-bottom: 1px solid var(--saber-border);
  overflow-wrap: anywhere;
}

.subscription-history__row:last-child {
  border-bottom: 0;
}

.subscription-history__main {
  display: grid;
  gap: var(--saber-space-1);
  min-width: 0;
}

.subscription-history__title-row {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--saber-space-2);
  color: var(--saber-text-primary);
}

.subscription-history__quota {
  color: var(--saber-text-secondary);
  font-size: var(--saber-font-size-xs);
}

.subscription-history__action {
  display: flex;
  justify-content: flex-end;
}

.subscription-note {
  margin: 0;
  color: var(--saber-text-secondary);
  font-size: var(--saber-font-size-xs);
}

.link-dialog-body {
  display: grid;
  gap: var(--saber-space-3);
}

.link-dialog-toolbar {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: var(--saber-space-2);
}

.link-dialog-toolbar__meta {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--saber-space-2);
}

.link-import-section {
  display: grid;
  gap: var(--saber-space-2);
  padding-top: var(--saber-space-3);
  border-top: 1px solid var(--saber-border);
}

.link-import-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: var(--saber-space-2);
}

.link-import-action {
  box-sizing: border-box;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: var(--saber-space-2);
  min-height: var(--saber-control-height);
  padding: var(--saber-space-1) var(--saber-space-3);
  border: 1px solid var(--saber-border-strong);
  border-radius: var(--saber-radius-control);
  background: var(--saber-surface-muted);
  color: var(--saber-text-primary);
  font: inherit;
  font-size: var(--saber-font-size-sm);
  font-weight: 500;
  text-decoration: none;
  cursor: pointer;
  transition:
    background-color var(--saber-motion-fast),
    border-color var(--saber-motion-fast),
    box-shadow var(--saber-motion-fast);
}

.link-import-action:hover {
  background: var(--saber-surface-subtle);
  border-color: var(--el-color-primary);
}

.link-import-action:focus-visible {
  outline: none;
  box-shadow: var(--saber-focus-ring);
}

.link-import-action--primary {
  border-color: transparent;
  background: var(--el-color-primary);
  color: var(--saber-text-on-primary);
  box-shadow: var(--saber-shadow-auth-action);
}

.link-import-action--primary:hover {
  border-color: transparent;
  background: var(--el-color-primary-dark-2);
}

.link-qr-header {
  display: flex;
  align-items: center;
  justify-content: flex-start;
}

.link-qr-wrap {
  display: grid;
  justify-items: center;
  gap: var(--saber-space-3);
  padding-block: var(--saber-space-2);
  text-align: center;
}

.link-qr-ios {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: center;
  gap: var(--saber-space-2);
}

.link-import-inline {
  box-sizing: border-box;
  display: inline-flex;
  align-items: center;
  min-height: var(--saber-control-height-small);
  padding: 0 var(--saber-space-3);
  border: 1px solid var(--saber-border-strong);
  border-radius: var(--saber-radius-control);
  background: var(--saber-surface-muted);
  color: var(--saber-text-primary);
  font-size: var(--saber-font-size-xs);
  font-weight: 500;
  text-decoration: none;
  transition:
    background-color var(--saber-motion-fast),
    border-color var(--saber-motion-fast);
}

.link-import-inline:hover {
  background: var(--saber-surface-subtle);
  border-color: var(--el-color-primary);
}

@media (max-width: 767px) {
  .subscription-hero {
    padding: var(--saber-space-4);
  }

  .subscription-hero__metrics {
    grid-template-columns: minmax(0, 1fr);
  }

  .subscription-metric-box--traffic {
    grid-column: span 1;
  }

  .subscription-history__row {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: var(--saber-space-3);
  }

  .subscription-history__main {
    flex: 1 1 14rem;
  }

  .subscription-history__action {
    justify-content: flex-start;
  }
}

@media (max-width: 480px) {
  .subscription-actions {
    width: 100%;
  }

  .subscription-actions .el-button {
    width: 100%;
  }

  .link-import-grid {
    grid-template-columns: minmax(0, 1fr);
  }
}
</style>
