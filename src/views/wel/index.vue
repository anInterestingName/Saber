<template>
  <page-container
    layout="content"
    :title="workspaceTitle"
    :show-breadcrumb="false"
  >
    <template #actions>
      <el-button :icon="Refresh" :loading="refreshing" @click="loadWorkspace">
        {{ t('common.refresh') }}
      </el-button>
    </template>

    <div class="workspace-shell">
      <section class="workspace-hero">
        <div class="workspace-hero__main">
          <div class="workspace-hero__eyebrow">
            <status-tag variant="category" :label="roleLabel" />
            <span v-if="userStore.tenantId" class="workspace-hero__tenant saber-mono">
              {{ t('wel.workspace.tenantLabel', { tenant: userStore.tenantId }) }}
            </span>
          </div>
          <h2 class="workspace-hero__title">
            {{ t('wel.workspace.greetingLine', { greeting: greetingText, name: displayName }) }}
          </h2>
          <p class="workspace-hero__subtitle">
            {{ isAdminView ? t('wel.workspace.adminHeroSubtitle') : t('wel.workspace.userHeroSubtitle') }}
          </p>
        </div>

        <div class="workspace-hero__actions">
          <template v-if="!isAdminView">
            <el-button v-if="canViewShop" type="primary" :icon="ShoppingBag" @click="goTo('/commerce/shop')">
              {{ t('wel.workspace.goShop') }}
            </el-button>
            <el-button
              v-if="canViewSubscriptions"
              :icon="Connection"
              @click="goTo('/vpn/my-subscriptions')"
            >
              {{ t('wel.workspace.goSubscriptions') }}
            </el-button>
          </template>
          <template v-else>
            <el-button
              v-if="canViewRefundReviews"
              type="primary"
              :icon="Tickets"
              @click="goTo('/commerce/orders', { tab: 'refund-review' })"
            >
              {{ t('wel.workspace.goRefundReviews') }}
            </el-button>
            <el-button
              v-if="canViewPaymentDiscrepancies"
              :type="canViewRefundReviews ? undefined : 'primary'"
              :icon="DocumentChecked"
              @click="goTo('/commerce/reconciliation')"
            >
              {{ t('wel.workspace.goReconciliation') }}
            </el-button>
            <el-button
              v-if="canManageNotices"
              :icon="Bell"
              @click="goTo('/desk/notice')"
            >
              {{ t('wel.workspace.goManageNotices') }}
            </el-button>
          </template>
          <el-button :icon="User" @click="goTo('/info/index')">
            {{ t('wel.workspace.goProfile') }}
          </el-button>
        </div>
      </section>

      <div class="workspace-cards">
        <template v-if="!isAdminView">
          <!-- 我的可用余额卡 -->
          <section v-if="canViewAssets" class="workspace-card">
            <header class="workspace-card__header">
              <span class="workspace-card__label">{{ t('wel.workspace.pointsTitle') }}</span>
              <status-tag
                v-if="!assetLoading && assetAccount"
                :tone="assetStatusTone"
                :label="assetStatusText"
              />
            </header>

            <el-skeleton v-if="assetLoading" :rows="2" animated />
            <template v-else>
              <div class="workspace-card__metric-row">
                <strong class="workspace-card__metric saber-mono">
                  {{ assetFailed ? '—' : formatBalanceMoney(assetAccount?.available) }}
                </strong>
              </div>
              <p class="workspace-card__hint">
                {{ assetFailed ? t('commerce.myAssets.loadFailed') : t('wel.workspace.pointsHint') }}
              </p>
            </template>

            <footer class="workspace-card__footer">
              <el-button link type="primary" @click="goTo('/commerce/my-assets')">
                {{ t('wel.workspace.viewAssets') }}
              </el-button>
              <el-button v-if="canViewShop" link type="primary" @click="goTo('/commerce/shop')">
                {{ t('wel.workspace.redeemPoints') }}
              </el-button>
            </footer>
          </section>

          <!-- 当前有效订阅卡 -->
          <section v-if="canViewSubscriptions" class="workspace-card">
            <header class="workspace-card__header">
              <span class="workspace-card__label">{{ t('wel.workspace.subscriptionTitle') }}</span>
              <status-tag
                v-if="!subscriptionLoading && activeSubscription"
                :tone="subscriptionTones[activeSubscription.state]"
                :label="t(`vpn.subscription.states.${activeSubscription.state}`)"
              />
            </header>

            <el-skeleton v-if="subscriptionLoading" :rows="2" animated />
            <template v-else-if="activeSubscription">
              <div class="workspace-sub__title-row">
                <strong class="workspace-sub__name">
                  {{ activeSubscription.planName || t('vpn.subscription.defaultPlanName') }}
                </strong>
                <status-tag
                  v-if="subscriptionCountdown"
                  :tone="subscriptionCountdown.tone"
                  :label="subscriptionCountdown.label"
                />
              </div>
              <vpn-traffic-meter
                compact
                :used-bytes="activeSubscription.usedBytes"
                :quota-bytes="activeSubscription.quotaBytes"
                :unavailable="activeSubscription.usageState !== 'available'"
              />
              <p class="workspace-card__hint saber-mono">
                {{
                  t('wel.workspace.expiryDate', {
                    date: dateText(
                      activeSubscription.state === 'scheduled'
                        ? activeSubscription.startsAt
                        : activeSubscription.serviceExpiresAt ?? activeSubscription.expiresAt
                    ),
                  })
                }}
              </p>
            </template>
            <div v-else class="workspace-sub__empty">
              <p class="workspace-card__hint">
                {{ subscriptionFailed ? t('vpn.subscription.loadFailed') : t('wel.workspace.noSubscription') }}
              </p>
            </div>

            <footer class="workspace-card__footer">
              <el-button link type="primary" @click="goTo('/vpn/my-subscriptions')">
                {{ t('wel.workspace.manageSubscription') }}
              </el-button>
              <el-button
                v-if="canViewShop && !activeSubscription"
                link
                type="primary"
                @click="goTo('/commerce/shop')"
              >
                {{ t('wel.workspace.activateSubscription') }}
              </el-button>
            </footer>
          </section>
        </template>

        <template v-else>
          <!-- 管理端：待办与消息摘要卡 -->
          <section class="workspace-card">
            <header class="workspace-card__header">
              <span class="workspace-card__label">{{ t('wel.workspace.adminInboxTitle') }}</span>
              <status-tag
                v-if="inboxOpenCount > 0"
                tone="warning"
                :label="t('wel.workspace.inbox.pendingBadge', { count: inboxOpenCount })"
              />
            </header>

            <el-skeleton v-if="inboxLoading" :rows="2" animated />
            <template v-else>
              <div class="workspace-card__metric-row">
                <strong class="workspace-card__metric saber-mono">{{ inboxOpenCount }}</strong>
              </div>
              <p class="workspace-card__hint">
                {{
                  inboxOpenCount > 0 || inboxUnreadCount > 0
                    ? t('wel.workspace.adminInboxHint', {
                        open: inboxOpenCount,
                        unread: inboxUnreadCount,
                      })
                    : t('wel.workspace.adminInboxClear')
                }}
              </p>
            </template>

            <footer class="workspace-card__footer">
              <el-button link type="primary" @click="openInboxCenter">
                {{ t('wel.workspace.inbox.openCenter') }}
              </el-button>
            </footer>
          </section>

          <!-- 管理端：退款待审核计数卡 -->
          <section v-if="canViewRefundReviews" class="workspace-card">
            <header class="workspace-card__header">
              <span class="workspace-card__label">{{ t('wel.workspace.refundReviewTitle') }}</span>
              <status-tag
                v-if="!refundReviewLoading && !refundReviewFailed && pendingRefundCount > 0"
                tone="warning"
                :label="t('wel.workspace.inbox.pendingBadge', { count: pendingRefundCount })"
              />
            </header>

            <el-skeleton v-if="refundReviewLoading" :rows="2" animated />
            <template v-else>
              <div class="workspace-card__metric-row">
                <strong class="workspace-card__metric saber-mono">
                  {{ refundReviewFailed ? '—' : pendingRefundCount }}
                </strong>
              </div>
              <p class="workspace-card__hint">
                {{
                  refundReviewFailed
                    ? t('wel.workspace.refundReviewLoadFailed')
                    : pendingRefundCount > 0
                      ? t('wel.workspace.refundReviewHint')
                      : t('wel.workspace.refundReviewClear')
                }}
              </p>
              <p
                v-if="!refundReviewFailed && manualConfirmCount > 0"
                class="workspace-card__hint workspace-card__hint--warning"
              >
                {{ t('wel.workspace.refundReviewManualHint', { count: manualConfirmCount }) }}
              </p>
            </template>

            <footer class="workspace-card__footer">
              <el-button
                link
                type="primary"
                @click="goTo('/commerce/orders', { tab: 'refund-review' })"
              >
                {{ t('wel.workspace.refundReviewAction') }}
              </el-button>
            </footer>
          </section>

          <!-- 管理端：支付对账未解决差异计数卡 -->
          <section v-if="canViewPaymentDiscrepancies" class="workspace-card">
            <header class="workspace-card__header">
              <span class="workspace-card__label">
                {{ t('wel.workspace.paymentDiscrepancyTitle') }}
              </span>
              <status-tag
                v-if="!discrepancyLoading && !discrepancyFailed && openDiscrepancyCount > 0"
                tone="danger"
                :dot="false"
                :label="String(openDiscrepancyCount)"
                class="saber-mono"
              />
            </header>

            <el-skeleton v-if="discrepancyLoading" :rows="2" animated />
            <template v-else>
              <div class="workspace-card__metric-row">
                <strong class="workspace-card__metric saber-mono">
                  {{ discrepancyFailed ? '—' : openDiscrepancyCount }}
                </strong>
              </div>
              <p class="workspace-card__hint">
                {{
                  discrepancyFailed
                    ? t('wel.workspace.paymentDiscrepancyLoadFailed')
                    : openDiscrepancyCount > 0
                      ? t('wel.workspace.paymentDiscrepancyHint')
                      : t('wel.workspace.paymentDiscrepancyClear')
                }}
              </p>
            </template>

            <footer class="workspace-card__footer">
              <el-button link type="primary" @click="goTo('/commerce/reconciliation')">
                {{ t('wel.workspace.paymentDiscrepancyAction') }}
              </el-button>
            </footer>
          </section>
        </template>

        <!-- 快捷导航卡 -->
        <section class="workspace-card workspace-card--links">
          <header class="workspace-card__header">
            <span class="workspace-card__label">
              {{
                isAdminView
                  ? t('wel.workspace.adminQuickLinksTitle')
                  : t('wel.workspace.quickLinksTitle')
              }}
            </span>
            <span class="workspace-card__meta">
              {{ t('wel.workspace.quickLinksCount', { count: quickLinks.length }) }}
            </span>
          </header>

          <div v-if="quickLinks.length" class="quick-links-grid">
            <button
              v-for="item in quickLinks"
              :key="item.path"
              type="button"
              class="quick-link-tile"
              @click="goTo(item.path, item.query)"
            >
              <el-icon v-if="item.elIcon" class="quick-link-tile__icon">
                <component :is="item.elIcon" />
              </el-icon>
              <i v-else-if="item.iconClass" :class="[item.iconClass, 'quick-link-tile__icon']" />
              <el-icon v-else class="quick-link-tile__icon"><Grid /></el-icon>
              <span class="quick-link-tile__label">{{ item.title }}</span>
            </button>
          </div>
          <p v-else class="workspace-card__hint">{{ t('wel.workspace.noQuickLinks') }}</p>
        </section>
      </div>

      <div class="workspace-panels">
        <!-- 待办与消息（个人定向通知，独立于公共公告） -->
        <section class="workspace-panel workspace-panel--inbox">
          <header class="workspace-panel__header">
            <div class="workspace-panel__title-group">
              <h3 class="workspace-panel__title">
                {{
                  isAdminView ? t('wel.workspace.adminInboxTitle') : t('wel.workspace.inbox.title')
                }}
              </h3>
              <status-tag
                v-if="inboxOpenCount > 0"
                tone="warning"
                :label="t('wel.workspace.inbox.pendingBadge', { count: inboxOpenCount })"
              />
              <status-tag
                v-if="inboxUnreadCount > 0"
                tone="primary"
                :dot="false"
                :label="t('wel.workspace.inbox.unreadBadge', { count: inboxUnreadCount })"
              />
            </div>
            <el-button link type="primary" @click="openInboxCenter">
              {{ t('wel.workspace.inbox.openCenter') }}
            </el-button>
          </header>

          <el-skeleton v-if="inboxLoading" :rows="3" animated />
          <div v-else-if="inboxItems.length" class="workspace-list">
            <component
              :is="resolveAuthorizedInboxTarget(item) ? 'button' : 'div'"
              v-for="item in inboxItems"
              :key="item.id"
              :type="resolveAuthorizedInboxTarget(item) ? 'button' : undefined"
              class="workspace-list__item"
              :class="{
                'workspace-list__item--static': !resolveAuthorizedInboxTarget(item),
                'workspace-list__item--unread': !item.is_read,
              }"
              @click="resolveAuthorizedInboxTarget(item) ? openInboxItem(item) : undefined"
            >
              <div class="workspace-list__main">
                <div class="workspace-list__title-row">
                  <span v-if="!item.is_read" class="workspace-list__dot" aria-hidden="true" />
                  <strong class="workspace-list__title">{{ item.title }}</strong>
                </div>
                <span v-if="item.summary" class="workspace-list__sub">
                  {{ item.summary }}
                </span>
                <span
                  v-if="item.action_status === 'HANDLED' || item.handle_result || item.handled_by_name"
                  class="workspace-list__sub"
                >
                  {{ formatInboxResolved(item.handled_by_name, item.handle_result) }}
                </span>
                <span class="workspace-list__sub saber-mono">
                  {{ formatDateTime(item.create_time) }}
                </span>
              </div>
              <div class="workspace-list__aside">
                <status-tag
                  :tone="inboxStatusTone(item.action_status)"
                  :label="inboxStatusLabel(item.action_status)"
                />
                <span v-if="resolveAuthorizedInboxTarget(item)" class="workspace-list__action">
                  {{
                    item.action_status === 'OPEN'
                      ? t('wel.workspace.inbox.goToHandle')
                      : t('wel.workspace.inbox.viewResult')
                  }}
                </span>
              </div>
            </component>
          </div>
          <el-empty v-else :description="t('wel.workspace.inbox.empty')" :image-size="72" />
        </section>

        <!-- 最近订单（仅用户端展示） -->
        <section v-if="!isAdminView && canViewOrders" class="workspace-panel">
          <header class="workspace-panel__header">
            <h3 class="workspace-panel__title">{{ t('wel.workspace.recentOrdersTitle') }}</h3>
            <el-button link type="primary" @click="goTo('/commerce/my-orders')">
              {{ t('wel.workspace.viewAll') }}
            </el-button>
          </header>

          <el-skeleton v-if="ordersLoading" :rows="3" animated />
          <div v-else-if="recentOrders.length" class="workspace-list">
            <button
              v-for="order in recentOrders"
              :key="order.id"
              type="button"
              class="workspace-list__item"
              @click="goTo('/commerce/my-orders', { orderId: order.id })"
            >
              <div class="workspace-list__main">
                <strong class="workspace-list__title">
                  {{ order.product_name || order.order_no }}
                </strong>
                <span class="workspace-list__sub saber-mono">
                  {{ order.sku_name ? `${order.sku_name} · ` : '' }}{{ formatDateTime(order.completed_time) }}
                </span>
              </div>
              <div class="workspace-list__aside">
                <span class="workspace-list__points saber-mono">
                  {{ formatBalanceMoney(order.total_points) }}
                </span>
                <status-tag
                  :tone="orderFulfillmentMeta(order, true).tagType"
                  :label="orderFulfillmentMeta(order, true).label"
                />
              </div>
            </button>
          </div>
          <el-empty v-else :description="t('wel.workspace.noRecentOrders')" :image-size="72">
            <el-button v-if="canViewShop" type="primary" plain @click="goTo('/commerce/shop')">
              {{ t('wel.workspace.goShop') }}
            </el-button>
          </el-empty>
        </section>

        <!-- 最新公告（双角色均可点击原地打开只读抽屉） -->
        <section v-if="notices.length" class="workspace-panel">
          <header class="workspace-panel__header">
            <div class="workspace-panel__title-group">
              <h3 class="workspace-panel__title">{{ t('wel.workspace.noticesTitle') }}</h3>
              <status-tag
                v-if="noticeUnreadCount > 0"
                tone="primary"
                :dot="false"
                :label="t('desk.notice.unreadBadge', { count: noticeUnreadCount })"
              />
            </div>
            <div class="workspace-panel__actions">
              <el-button
                v-if="noticeUnreadCount > 0"
                link
                type="primary"
                :loading="markingAllNoticesRead"
                @click="handleMarkAllNoticesRead"
              >
                {{ t('desk.notice.markAllRead') }}
              </el-button>
              <el-button v-if="canManageNotices" link type="primary" @click="goTo('/desk/notice')">
                {{ t('wel.workspace.manageNoticesAction') }}
              </el-button>
            </div>
          </header>

          <div class="workspace-list">
            <button
              v-for="notice in notices"
              :key="notice.id"
              type="button"
              class="workspace-list__item"
              :class="{ 'workspace-list__item--unread': notice.is_read === false }"
              @click="openNoticeReader(notice)"
            >
              <div class="workspace-list__main">
                <div class="workspace-list__title-row">
                  <span
                    v-if="notice.is_read === false"
                    class="workspace-list__dot"
                    aria-hidden="true"
                  />
                  <strong class="workspace-list__title">{{ notice.title }}</strong>
                </div>
                <span class="workspace-list__sub saber-mono">
                  {{ notice.releaseTime || notice.createTime || '—' }}
                </span>
              </div>
              <div class="workspace-list__aside">
                <status-tag
                  v-if="notice.is_read === false"
                  tone="info"
                  :label="t('desk.notice.unread')"
                />
                <status-tag v-else variant="category" :label="t('wel.workspace.noticeTag')" />
                <span class="workspace-list__action">
                  {{ t('wel.workspace.readNoticeAction') }}
                </span>
              </div>
            </button>
          </div>
        </section>
      </div>
    </div>

    <notice-reader-drawer
      v-model="noticeDrawerVisible"
      :notice-id="selectedNoticeId"
      :is-read="selectedNoticeIsRead"
      :can-manage-notices="canManageNotices"
      @read="handleNoticeRead"
      @deleted="handleNoticeReaderDeleted"
      @manage="goTo('/desk/notice')"
    />
  </page-container>
</template>

<script setup lang="ts">
import { computed, onActivated, onDeactivated, onScopeDispose, ref, watch, type Component } from 'vue';
import { storeToRefs } from 'pinia';
import { useI18n } from 'vue-i18n';
import { useRoute, useRouter, type RouteLocationRaw } from 'vue-router';
import {
  Bell,
  Connection,
  DocumentChecked,
  Grid,
  Refresh,
  ShoppingBag,
  Tickets,
  User,
} from '@element-plus/icons-vue';
import { getPaymentDiscrepancies, listRefundReviews } from '@/api/commerce/payment';
import { getMyAsset, getOrders, type Account, type Order } from '@/api/commerce/selfService';
import {
  listMyInbox,
  type InboxActionStatus,
  type InboxItem,
} from '@/api/desk/inbox';
import {
  getList as getNoticeList,
  getNoticeUnreadSummary,
  markAllNoticesRead,
  type NoticeRecord,
} from '@/api/desk/notice';
import { listMySubscriptions, type VpnSubscription } from '@/api/vpn/subscriptions';
import PageContainer from '@/components/page-container/main.vue';
import StatusTag from '@/components/status-tag/main.vue';
import { isElementMenuIcon } from '@/router/menu';
import { resolveElementMenuIcon } from '@/router/menuIcons';
import { useInboxStore } from '@/store/inbox';
import { useMyAssetStore } from '@/store/myAsset';
import { useRealtimeStore, type NoticeDeletedPayload } from '@/store/realtime';
import { useUserStore } from '@/store/user';
import type { MenuItem } from '@/types/menu';
import type { StatusTone } from '@/types/primitives';
import { showSuccessMessage } from '@/utils/feedback';
import { resolveInboxTarget } from '@/utils/inboxRoute';
import { validateNull } from '@/utils/validate';
import {
  collectAuthorizedRoutePaths,
  hasAuthorizedRoute,
  isAdminWorkspace,
  isWorkspaceHomePath,
  resolveWorkspaceHomeTitle,
} from '@/utils/workspaceView';
import {
  formatBalanceMoney,
  formatDateTime,
  orderFulfillmentMeta,
} from '@/views/commerce/selfServicePresentation';
import { dateText, expiryCountdown } from '@/views/vpn/accountPresentation';
import VpnTrafficMeter from '@/views/vpn/components/vpn-traffic-meter.vue';
import NoticeReaderDrawer from '@/views/wel/components/notice-reader-drawer.vue';

defineOptions({ name: 'wel' });

interface QuickLinkEntry {
  path: string;
  query?: Record<string, string>;
  title: string;
  elIcon?: Component;
  iconClass?: string;
}

const { t, te } = useI18n();
const route = useRoute();
const router = useRouter();
const userStore = useUserStore();
const inboxStore = useInboxStore();
const myAssetStore = useMyAssetStore();
const realtimeStore = useRealtimeStore();
const { unreadCount: inboxUnreadCount, openCount: inboxOpenCount } = storeToRefs(inboxStore);

const isAdminView = computed(() =>
  isAdminWorkspace({ isAdmin: userStore.isAdmin, permission: userStore.permission })
);
const workspaceTitle = computed(() => resolveWorkspaceHomeTitle(t, isAdminView.value));

watch(
  [workspaceTitle, () => route.path],
  ([title, path]) => {
    if (isWorkspaceHomePath(path)) {
      router.$dynamicRouter?.setTitle(title);
    }
  },
  { immediate: true }
);

const authorizedMenus = computed(() =>
  userStore.menuAll.length ? userStore.menuAll : userStore.menu
);
const authorizedPaths = computed(() => collectAuthorizedRoutePaths(authorizedMenus.value));

const canViewShop = computed(() =>
  hasAuthorizedRoute(
    userStore.permission,
    authorizedPaths.value,
    'commerce:shop:view',
    '/commerce/shop'
  )
);
const canViewAssets = computed(() =>
  hasAuthorizedRoute(
    userStore.permission,
    authorizedPaths.value,
    'commerce:me:assets',
    '/commerce/my-assets'
  )
);
const canViewOrders = computed(() =>
  hasAuthorizedRoute(
    userStore.permission,
    authorizedPaths.value,
    'commerce:me:orders',
    '/commerce/my-orders'
  )
);
const canViewSubscriptions = computed(() =>
  hasAuthorizedRoute(
    userStore.permission,
    authorizedPaths.value,
    'vpn:subscription:self',
    '/vpn/my-subscriptions'
  )
);

const canViewRefundReviews = computed(() =>
  hasAuthorizedRoute(
    userStore.permission,
    authorizedPaths.value,
    ['commerce:payment:recharge:view', 'commerce:payment:refund'],
    '/commerce/orders'
  )
);
const canViewPaymentDiscrepancies = computed(() =>
  hasAuthorizedRoute(
    userStore.permission,
    authorizedPaths.value,
    'commerce:payment:reconcile:view',
    '/commerce/reconciliation'
  )
);
const canManageNotices = computed(() => authorizedPaths.value.has('/desk/notice'));

const displayName = computed(
  () => userStore.userInfo?.userName || userStore.userInfo?.account || '-'
);
const roleLabel = computed(() =>
  userStore.roles.length ? userStore.roles.join(' / ') : t('userProfile.noRoles')
);
const greetingText = computed(() => {
  const hour = new Date().getHours();
  if (hour < 12) return t('wel.workspace.greetingMorning');
  if (hour < 18) return t('wel.workspace.greetingAfternoon');
  return t('wel.workspace.greetingEvening');
});

const goTo = (path: string, query?: Record<string, string>) => {
  void router.push({ path, query });
};

const quickLinksAll = computed<QuickLinkEntry[]>(() => {
  const result: QuickLinkEntry[] = [];
  const walk = (nodes: MenuItem[]) => {
    for (const node of nodes) {
      if (validateNull(node.children)) {
        if (!node.path || isWorkspaceHomePath(node.path) || node.meta?.target) continue;
        const title = router.$dynamicRouter?.generateTitle(node) || node.name || node.path;
        const iconName = node.source || '';
        result.push({
          path: node.path,
          query: node.query,
          title,
          elIcon: resolveElementMenuIcon(iconName),
          iconClass: !isElementMenuIcon(iconName) && iconName ? iconName : undefined,
        });
      } else if (node.children?.length) {
        walk(node.children);
      }
    }
  };
  walk(authorizedMenus.value);
  return result;
});

const quickLinks = computed(() => quickLinksAll.value.slice(0, 6));

const subscriptionTones: Record<VpnSubscription['state'], StatusTone> = {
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

const refreshing = ref(false);
const assetLoading = ref(false);
const assetFailed = ref(false);
const assetAccount = ref<Account | null>(null);

const subscriptionLoading = ref(false);
const subscriptionFailed = ref(false);
const activeSubscription = ref<VpnSubscription | null>(null);

const ordersLoading = ref(false);
const recentOrders = ref<Order[]>([]);

const refundReviewLoading = ref(false);
const refundReviewFailed = ref(false);
const pendingRefundCount = ref(0);
const manualConfirmCount = ref(0);

const discrepancyLoading = ref(false);
const discrepancyFailed = ref(false);
const openDiscrepancyCount = ref(0);

const inboxLoading = ref(false);
const inboxItems = ref<InboxItem[]>([]);

const notices = ref<NoticeRecord[]>([]);
const noticeUnreadCount = ref(0);
const markingAllNoticesRead = ref(false);
const noticeDrawerVisible = ref(false);
const selectedNoticeId = ref<string>();
const selectedNoticeIsRead = ref<boolean | undefined>();
let activeAbort: AbortController | undefined;

const toUnreadCount = (value: string | number | undefined): number => {
  const num = Number(value ?? 0);
  return Number.isFinite(num) && num > 0 ? Math.trunc(num) : 0;
};

const fetchNoticeUnreadSummary = async (signal?: AbortSignal) => {
  try {
    const res = await getNoticeUnreadSummary(true, signal);
    noticeUnreadCount.value = toUnreadCount(res?.unread_count);
  } catch {
    // 静默失败不干扰首页其他面板。
  }
};

const openNoticeReader = (target: NoticeRecord | string) => {
  const id = typeof target === 'string' ? target : target.id;
  if (!id) return;
  selectedNoticeId.value = id;
  selectedNoticeIsRead.value = typeof target === 'string' ? undefined : target.is_read;
  noticeDrawerVisible.value = true;
};

const handleNoticeRead = (payload: { id: string; unreadCount?: number }) => {
  notices.value = notices.value.map(item =>
    item.id === payload.id ? { ...item, is_read: true } : item
  );
  if (payload.unreadCount !== undefined) {
    noticeUnreadCount.value = toUnreadCount(payload.unreadCount);
  } else {
    noticeUnreadCount.value = Math.max(0, noticeUnreadCount.value - 1);
  }
};

const handleNoticeReaderDeleted = (id: string) => {
  notices.value = notices.value.filter(item => item.id !== id);
};

const handleMarkAllNoticesRead = async () => {
  if (markingAllNoticesRead.value || noticeUnreadCount.value === 0) return;
  markingAllNoticesRead.value = true;
  try {
    const res = await markAllNoticesRead(false);
    noticeUnreadCount.value = toUnreadCount(res?.unread_count);
    notices.value = notices.value.map(item =>
      item.is_read === false ? { ...item, is_read: true } : item
    );
    showSuccessMessage(t('desk.notice.markAllReadSuccess'));
  } catch {
    // Axios 已统一提示错误。
  } finally {
    markingAllNoticesRead.value = false;
  }
};

watch(noticeDrawerVisible, visible => {
  if (!visible) {
    selectedNoticeId.value = undefined;
    selectedNoticeIsRead.value = undefined;
  }
});

const mergeInboxPreview = (openList: InboxItem[], allList: InboxItem[]): InboxItem[] => {
  const merged: InboxItem[] = [];
  const seenIds = new Set<string>();
  const pushUnique = (item: InboxItem) => {
    if (seenIds.has(item.id) || merged.length >= 5) return;
    seenIds.add(item.id);
    merged.push(item);
  };
  openList.forEach(pushUnique);
  allList.forEach(pushUnique);
  return merged;
};

const extractTargetPathname = (target: RouteLocationRaw): string => {
  const rawPath = typeof target === 'string' ? target : target.path ?? '';
  const pathname = rawPath.split(/[?#]/, 1)[0].trim();
  return pathname.replace(/\/+$/, '') || '/';
};

const isSafeInboxTarget = (target: RouteLocationRaw): boolean => {
  const pathname = extractTargetPathname(target);
  if (isWorkspaceHomePath(pathname) || pathname === '/info/index') {
    return true;
  }
  return authorizedPaths.value.has(pathname);
};

const resolveAuthorizedInboxTarget = (item: InboxItem): RouteLocationRaw | null => {
  const target = resolveInboxTarget(item);
  if (!target) return null;
  return isSafeInboxTarget(target) ? target : null;
};

const inboxStatusLabel = (status: InboxActionStatus) => {
  const key = `desk.inbox.actionStatus.${status}`;
  return te(key) ? t(key) : status;
};

const inboxStatusTone = (status: InboxActionStatus): StatusTone => {
  if (status === 'OPEN') return 'warning';
  if (status === 'HANDLED') return 'success';
  return 'neutral';
};

const formatInboxResolved = (name?: string, result?: string) => {
  const resultKey = result ? `desk.inbox.handleResult.${result}` : '';
  const resultLabel =
    resultKey && te(resultKey) ? t(resultKey) : result || t('desk.inbox.actionStatus.HANDLED');
  if (name && name.trim()) {
    return t('desk.inbox.handledBySummary', { name: name.trim(), result: resultLabel });
  }
  return t('desk.inbox.handledGenericSummary', { result: resultLabel });
};

const openInboxCenter = () => {
  window.dispatchEvent(new CustomEvent('saber:open-inbox'));
};

const openInboxItem = (item: InboxItem) => {
  const target = resolveAuthorizedInboxTarget(item);
  if (!item.is_read && item.id) {
    item.is_read = true;
    void inboxStore.markRead(item.id).catch(() => undefined);
  }
  if (!target) return;
  void router.push(target);
};

const assetStatusText = computed(() => {
  if (!assetAccount.value?.id) return t('commerce.myAssets.statusUnopened');
  return assetAccount.value.status === 1
    ? t('common.normal')
    : t('commerce.myAssets.statusFrozen');
});

const assetStatusTone = computed<StatusTone>(() => {
  if (!assetAccount.value?.id) return 'neutral';
  return assetAccount.value.status === 1 ? 'success' : 'danger';
});

const subscriptionCountdown = computed<{ label: string; tone: StatusTone } | undefined>(() => {
  const sub = activeSubscription.value;
  if (!sub) return undefined;
  const target = sub.state === 'scheduled' ? sub.startsAt : sub.serviceExpiresAt ?? sub.expiresAt;
  const info = expiryCountdown(target);
  if (!info) return undefined;
  if (info.state === 'unlimited') return { label: t('vpn.accountRecords.permanent'), tone: 'neutral' };
  if (info.state === 'expired') {
    return { label: t('vpn.accountRecords.expiredDays', { days: info.days ?? 0 }), tone: 'danger' };
  }
  return {
    label: t('vpn.accountRecords.remainingDays', { days: info.days ?? 0 }),
    tone: info.state === 'soon' ? 'warning' : 'success',
  };
});

const loadWorkspace = async () => {
  activeAbort?.abort();
  const controller = new AbortController();
  activeAbort = controller;
  const { signal } = controller;
  const generation = userStore.sessionGeneration;
  const isStale = () => signal.aborted || generation !== userStore.sessionGeneration;

  refreshing.value = true;
  const tasks: Array<Promise<void>> = [];

  if (!isAdminView.value && canViewAssets.value) {
    assetLoading.value = true;
    assetFailed.value = false;
    tasks.push(
      getMyAsset(true, signal)
        .then(data => {
          if (!isStale()) {
            assetAccount.value = data;
            myAssetStore.syncFromAccount(data);
          }
        })
        .catch(() => {
          if (!isStale()) assetFailed.value = true;
        })
        .finally(() => {
          if (!isStale()) assetLoading.value = false;
        })
    );
  } else {
    assetLoading.value = false;
    assetFailed.value = false;
    assetAccount.value = null;
  }

  if (!isAdminView.value && canViewSubscriptions.value) {
    subscriptionLoading.value = true;
    subscriptionFailed.value = false;
    tasks.push(
      listMySubscriptions(1, 5, signal)
        .then(res => {
          if (isStale()) return;
          const payload = res.data.data;
          const records = payload.records ?? [];
          activeSubscription.value =
            payload.summary?.currentPeriod ??
            records.find(item => item.state === 'active' || item.state === 'limited') ??
            records.find(item => item.state !== 'expired' && item.state !== 'not_delivered') ??
            records[0] ??
            null;
        })
        .catch(() => {
          if (!isStale()) subscriptionFailed.value = true;
        })
        .finally(() => {
          if (!isStale()) subscriptionLoading.value = false;
        })
    );
  } else {
    subscriptionLoading.value = false;
    subscriptionFailed.value = false;
    activeSubscription.value = null;
  }

  if (!isAdminView.value && canViewOrders.value) {
    ordersLoading.value = true;
    tasks.push(
      getOrders(true, 1, 5, { order_no: '', from_time: '', to_time: '' }, signal)
        .then(res => {
          if (!isStale()) recentOrders.value = res.records ?? [];
        })
        .catch(() => {
          if (!isStale()) recentOrders.value = [];
        })
        .finally(() => {
          if (!isStale()) ordersLoading.value = false;
        })
    );
  } else {
    ordersLoading.value = false;
    recentOrders.value = [];
  }

  if (isAdminView.value && canViewRefundReviews.value) {
    refundReviewLoading.value = true;
    refundReviewFailed.value = false;
    tasks.push(
      listRefundReviews(1, 1, {}, true, signal)
        .then(res => {
          if (isStale()) return;
          pendingRefundCount.value = Number(res.pending_count ?? 0) || 0;
          manualConfirmCount.value = Number(res.manual_confirm_count ?? 0) || 0;
        })
        .catch(() => {
          if (!isStale()) refundReviewFailed.value = true;
        })
        .finally(() => {
          if (!isStale()) refundReviewLoading.value = false;
        })
    );
  } else {
    refundReviewLoading.value = false;
    refundReviewFailed.value = false;
    pendingRefundCount.value = 0;
    manualConfirmCount.value = 0;
  }

  if (isAdminView.value && canViewPaymentDiscrepancies.value) {
    discrepancyLoading.value = true;
    discrepancyFailed.value = false;
    tasks.push(
      getPaymentDiscrepancies(1, 1, { merchant_id: '', state: 'OPEN' }, true, signal)
        .then(res => {
          if (isStale()) return;
          openDiscrepancyCount.value = Number(res.total ?? 0) || 0;
        })
        .catch(() => {
          if (!isStale()) discrepancyFailed.value = true;
        })
        .finally(() => {
          if (!isStale()) discrepancyLoading.value = false;
        })
    );
  } else {
    discrepancyLoading.value = false;
    discrepancyFailed.value = false;
    openDiscrepancyCount.value = 0;
  }

  inboxLoading.value = true;
  tasks.push(
    Promise.allSettled([
      listMyInbox(1, 5, { action_status: 'OPEN' }, true, signal),
      listMyInbox(1, 5, {}, true, signal),
    ])
      .then(([openRes, allRes]) => {
        if (isStale()) return;
        const openRecords = openRes.status === 'fulfilled' ? openRes.value.records ?? [] : [];
        const allRecords = allRes.status === 'fulfilled' ? allRes.value.records ?? [] : [];
        if (
          allRes.status === 'fulfilled' &&
          allRes.value &&
          (allRes.value.unread_count !== undefined || allRes.value.open_action_count !== undefined)
        ) {
          inboxStore.syncSummaryCounts?.({
            unread_count: allRes.value.unread_count,
            open_action_count: allRes.value.open_action_count,
          });
        }
        inboxItems.value = mergeInboxPreview(openRecords, allRecords);
      })
      .finally(() => {
        if (!isStale()) inboxLoading.value = false;
      })
  );

  tasks.push(
    getNoticeList(1, 5, {}, true, signal)
      .then(res => {
        if (!isStale()) notices.value = res.data.data.records ?? [];
      })
      .catch(() => {
        if (!isStale()) notices.value = [];
      })
  );

  tasks.push(
    getNoticeUnreadSummary(true, signal)
      .then(res => {
        if (!isStale()) noticeUnreadCount.value = toUnreadCount(res?.unread_count);
      })
      .catch(() => {
        if (!isStale()) noticeUnreadCount.value = 0;
      })
  );

  await Promise.allSettled(tasks);
  if (!isStale()) refreshing.value = false;
};

let welDeactivated = false;

watch(
  () => myAssetStore.account,
  next => {
    if (!next || isAdminView.value || !canViewAssets.value) return;
    if (assetAccount.value !== next) {
      assetAccount.value = next;
    }
    assetFailed.value = false;
  }
);

onDeactivated(() => {
  welDeactivated = true;
});

onActivated(() => {
  if (!welDeactivated) return;
  welDeactivated = false;
  if (isAdminView.value || !canViewAssets.value) return;
  if (myAssetStore.account && assetAccount.value !== myAssetStore.account) {
    assetAccount.value = myAssetStore.account;
    assetFailed.value = false;
  }
  void myAssetStore.ensureLoaded();
});

watch(
  [
    () => userStore.sessionGeneration,
    () => userStore.userInfo?.userId,
    isAdminView,
    canViewAssets,
    canViewSubscriptions,
    canViewOrders,
    canViewRefundReviews,
    canViewPaymentDiscrepancies,
  ],
  () => {
    void loadWorkspace();
  },
  { immediate: true }
);

const unsubInboxMessage = inboxStore.onMessage(item => {
  const next = inboxItems.value.filter(
    existing =>
      existing.id !== item.id &&
      !(
        existing.event_type === item.event_type &&
        existing.biz_type === item.biz_type &&
        existing.biz_id === item.biz_id
      )
  );
  const combined = [item, ...next];
  combined.sort((a, b) => {
    const aOpen = a.action_status === 'OPEN' ? 0 : 1;
    const bOpen = b.action_status === 'OPEN' ? 0 : 1;
    return aOpen - bOpen;
  });
  inboxItems.value = combined.slice(0, 5);
});

const unsubInboxResolved = inboxStore.onResolved(resolved => {
  const resolvedAt = resolved.handled_at || new Date().toISOString();
  const updated = inboxItems.value.map(item => {
    if (item.action_status !== 'OPEN') return item;
    const matchesIds =
      Array.isArray(resolved.item_ids) &&
      resolved.item_ids.length > 0 &&
      resolved.item_ids.includes(item.id);
    const matchesBiz = item.biz_type === resolved.biz_type && item.biz_id === resolved.biz_id;
    if (!matchesIds && !matchesBiz) return item;
    return {
      ...item,
      action_status: 'HANDLED' as const,
      is_read: true,
      read_time: item.read_time || resolvedAt,
      handled_by: resolved.handled_by || item.handled_by,
      handled_by_name: resolved.handled_by_name ?? item.handled_by_name,
      handled_at: resolved.handled_at || item.handled_at || resolvedAt,
      handle_result: resolved.handle_result ?? item.handle_result,
    };
  });
  updated.sort((a, b) => {
    const aOpen = a.action_status === 'OPEN' ? 0 : 1;
    const bOpen = b.action_status === 'OPEN' ? 0 : 1;
    return aOpen - bOpen;
  });
  inboxItems.value = updated;
});

const unsubNoticeDeleted = realtimeStore.onEvent<NoticeDeletedPayload>(
  'notice.deleted',
  payload => {
    const deletedIds = Array.isArray(payload?.notice_ids) ? payload.notice_ids.map(String) : [];
    if (deletedIds.length === 0) return;
    const deletedSet = new Set(deletedIds);
    notices.value = notices.value.filter(item => !deletedSet.has(item.id));
    void fetchNoticeUnreadSummary();
  }
);

const unsubNoticePublished = realtimeStore.onEvent('notice.published', () => {
  void fetchNoticeUnreadSummary();
});

onScopeDispose(() => {
  unsubInboxMessage();
  unsubInboxResolved();
  unsubNoticeDeleted();
  unsubNoticePublished();
  activeAbort?.abort();
});
</script>

<style scoped lang="scss">
.workspace-shell {
  display: grid;
  gap: var(--saber-space-5);
}

.workspace-hero {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: var(--saber-space-4);
  padding: var(--saber-space-6);
  border: 1px solid var(--saber-border);
  border-radius: var(--saber-radius-surface);
  background: var(--saber-surface-hero);
}

.workspace-hero__main {
  display: grid;
  gap: var(--saber-space-2);
  min-width: 0;
}

.workspace-hero__eyebrow {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--saber-space-2);
}

.workspace-hero__tenant {
  color: var(--saber-text-tertiary);
  font-size: var(--saber-font-size-xs);
}

.workspace-hero__title {
  margin: 0;
  color: var(--saber-text-primary);
  font-size: var(--saber-font-size-2xl);
  font-weight: 600;
  line-height: var(--saber-line-height-tight);
}

.workspace-hero__subtitle {
  margin: 0;
  color: var(--saber-text-secondary);
  font-size: var(--saber-font-size-sm);
}

.workspace-hero__actions {
  display: flex;
  flex-wrap: wrap;
  gap: var(--saber-space-2);

  :deep(.el-button + .el-button) {
    margin-left: 0;
  }
}

.workspace-cards {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(min(100%, 280px), 1fr));
  gap: var(--saber-space-4);
}

.workspace-card,
.workspace-panel {
  display: flex;
  flex-direction: column;
  gap: var(--saber-space-3);
  min-width: 0;
  padding: var(--saber-space-5);
  border: 1px solid var(--saber-border);
  border-radius: var(--saber-radius-surface);
  background: var(--saber-surface);
}

.workspace-card__header,
.workspace-panel__header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--saber-space-2);
}

.workspace-card__label {
  color: var(--saber-text-secondary);
  font-size: var(--saber-font-size-sm);
  font-weight: 500;
}

.workspace-card__meta {
  color: var(--saber-text-tertiary);
  font-size: var(--saber-font-size-xs);
}

.workspace-card__metric-row {
  display: flex;
  align-items: baseline;
  gap: var(--saber-space-2);
}

.workspace-card__metric {
  color: var(--saber-text-primary);
  font-size: var(--saber-font-size-3xl);
  font-weight: 700;
  line-height: var(--saber-line-height-tight);
}

.workspace-card__hint {
  margin: 0;
  color: var(--saber-text-tertiary);
  font-size: var(--saber-font-size-xs);
  line-height: var(--saber-line-height-normal);
}

.workspace-card__hint--warning {
  color: var(--saber-status-warning-text);
}

.workspace-card__footer {
  display: flex;
  flex-wrap: wrap;
  gap: var(--saber-space-4);
  margin-top: auto;
  padding-top: var(--saber-space-3);
  border-top: 1px solid var(--saber-border);
}

.workspace-sub__title-row {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: var(--saber-space-2);
}

.workspace-sub__name {
  color: var(--saber-text-primary);
  font-size: var(--saber-font-size-lg);
  font-weight: 600;
}

.workspace-sub__empty {
  display: flex;
  flex: 1 1 auto;
  align-items: center;
}

.quick-links-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: var(--saber-space-2);
}

.quick-link-tile {
  display: flex;
  align-items: center;
  gap: var(--saber-space-2);
  min-width: 0;
  padding: var(--saber-space-2) var(--saber-space-3);
  border: 1px solid var(--saber-border);
  border-radius: var(--saber-radius-control);
  color: var(--saber-text-primary);
  font-size: var(--saber-font-size-sm);
  text-align: left;
  background: var(--saber-surface-muted);
  cursor: pointer;
  transition:
    border-color var(--saber-motion-fast),
    background-color var(--saber-motion-fast),
    color var(--saber-motion-fast);

  &:hover {
    border-color: var(--el-color-primary-light-5);
    color: var(--saber-accent-text);
    background: var(--saber-accent-soft);
  }
}

.quick-link-tile__icon {
  flex: none;
  font-size: var(--saber-font-size-md);
}

.quick-link-tile__label {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  font-weight: 500;
}

.workspace-panels {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(min(100%, 340px), 1fr));
  gap: var(--saber-space-4);
}

.workspace-panel__title {
  margin: 0;
  color: var(--saber-text-primary);
  font-size: var(--saber-font-size-md);
  font-weight: 600;
}

.workspace-panel__title-group {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--saber-space-2);
  min-width: 0;
}

.workspace-panel__actions {
  display: inline-flex;
  align-items: center;
  gap: var(--saber-space-3);
  flex: none;
}

.workspace-list {
  display: grid;
  gap: var(--saber-space-2);
}

.workspace-list__item {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--saber-space-3);
  width: 100%;
  padding: var(--saber-space-3);
  border: 1px solid var(--saber-border);
  border-radius: var(--saber-radius-control);
  text-align: left;
  background: var(--saber-surface-muted);
  cursor: pointer;
  transition: border-color var(--saber-motion-fast), background-color var(--saber-motion-fast);

  &:hover:not(&--static) {
    border-color: var(--el-color-primary-light-5);
    background: var(--saber-accent-soft);
  }

  &--static {
    cursor: default;
  }

  &--unread {
    border-color: var(--el-color-primary-light-5);
    background: var(--saber-accent-soft);
  }
}

.workspace-list__title-row {
  display: flex;
  align-items: center;
  gap: var(--saber-space-2);
  min-width: 0;
}

.workspace-list__dot {
  flex: none;
  width: 8px;
  height: 8px;
  border-radius: var(--saber-radius-round);
  background: var(--el-color-primary);
}

.workspace-list__action {
  color: var(--saber-accent-text);
  font-size: var(--saber-font-size-xs);
  font-weight: 500;
}

.workspace-list__main {
  display: grid;
  gap: var(--saber-space-1);
  min-width: 0;
}

.workspace-list__title {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  color: var(--saber-text-primary);
  font-size: var(--saber-font-size-sm);
  font-weight: 500;
}

.workspace-list__sub {
  color: var(--saber-text-tertiary);
  font-size: var(--saber-font-size-xs);
}

.workspace-list__aside {
  display: flex;
  flex: none;
  flex-direction: column;
  align-items: flex-end;
  gap: var(--saber-space-1);
}

.workspace-list__points {
  color: var(--saber-text-primary);
  font-size: var(--saber-font-size-sm);
  font-weight: 600;
}

@media (max-width: 767px) {
  .workspace-hero {
    padding: var(--saber-space-4);
  }

  .quick-links-grid {
    grid-template-columns: 1fr;
  }

  .workspace-list__item {
    flex-wrap: wrap;
  }

  .workspace-list__aside {
    width: 100%;
    flex-direction: row;
    align-items: center;
    justify-content: space-between;
  }
}
</style>
