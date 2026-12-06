<template>
  <page-container
    layout="content"
    :title="t('wel.workspace.pageTitle')"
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
            <el-tag size="small" effect="plain" type="primary">
              {{ roleLabel }}
            </el-tag>
            <span v-if="userStore.tenantId" class="workspace-hero__tenant saber-mono">
              {{ t('wel.workspace.tenantLabel', { tenant: userStore.tenantId }) }}
            </span>
          </div>
          <h2 class="workspace-hero__title">
            {{ t('wel.workspace.greetingLine', { greeting: greetingText, name: displayName }) }}
          </h2>
          <p class="workspace-hero__subtitle">{{ t('wel.workspace.heroSubtitle') }}</p>
        </div>

        <div class="workspace-hero__actions">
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
          <el-button :icon="User" @click="goTo('/info/index')">
            {{ t('wel.workspace.goProfile') }}
          </el-button>
        </div>
      </section>

      <div class="workspace-cards">
        <!-- 我的积分卡 -->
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
                {{ assetFailed ? '—' : formatPoints(assetAccount?.available) }}
              </strong>
              <span class="workspace-card__unit">{{ t('commerce.common.pointsUnit') }}</span>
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
              <el-tag
                v-if="subscriptionCountdown"
                size="small"
                :type="subscriptionCountdown.type"
                effect="light"
              >
                {{ subscriptionCountdown.label }}
              </el-tag>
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

        <!-- 快捷导航卡 -->
        <section class="workspace-card workspace-card--links">
          <header class="workspace-card__header">
            <span class="workspace-card__label">{{ t('wel.workspace.quickLinksTitle') }}</span>
            <span class="workspace-card__meta">{{ t('wel.workspace.quickLinksCount', { count: quickLinks.length }) }}</span>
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
        <!-- 我的待办与消息（个人定向通知，独立于公共公告） -->
        <section class="workspace-panel workspace-panel--inbox">
          <header class="workspace-panel__header">
            <div class="workspace-panel__title-group">
              <h3 class="workspace-panel__title">{{ t('wel.workspace.inbox.title') }}</h3>
              <el-tag v-if="inboxOpenCount > 0" size="small" type="warning" effect="light">
                {{ t('wel.workspace.inbox.pendingBadge', { count: inboxOpenCount }) }}
              </el-tag>
              <el-tag v-if="inboxUnreadCount > 0" size="small" type="primary" effect="plain">
                {{ t('wel.workspace.inbox.unreadBadge', { count: inboxUnreadCount }) }}
              </el-tag>
            </div>
            <el-button link type="primary" @click="openInboxCenter">
              {{ t('wel.workspace.inbox.openCenter') }}
            </el-button>
          </header>

          <el-skeleton v-if="inboxLoading" :rows="3" animated />
          <div v-else-if="inboxItems.length" class="workspace-list">
            <component
              :is="resolveInboxTarget(item) ? 'button' : 'div'"
              v-for="item in inboxItems"
              :key="item.id"
              :type="resolveInboxTarget(item) ? 'button' : undefined"
              class="workspace-list__item"
              :class="{
                'workspace-list__item--static': !resolveInboxTarget(item),
                'workspace-list__item--unread': !item.is_read,
              }"
              @click="resolveInboxTarget(item) ? openInboxItem(item) : undefined"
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
                <el-tag size="small" :type="inboxStatusTagType(item.action_status)" effect="light">
                  {{ inboxStatusLabel(item.action_status) }}
                </el-tag>
                <span v-if="resolveInboxTarget(item)" class="workspace-list__action">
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

        <!-- 最近订单 -->
        <section v-if="canViewOrders" class="workspace-panel">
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
                  {{ formatPoints(order.total_points) }} {{ t('commerce.common.pointsUnit') }}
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

        <!-- 最新公告 -->
        <section v-if="notices.length" class="workspace-panel">
          <header class="workspace-panel__header">
            <h3 class="workspace-panel__title">{{ t('wel.workspace.noticesTitle') }}</h3>
            <el-button v-if="canViewNoticePage" link type="primary" @click="goTo('/desk/notice')">
              {{ t('wel.workspace.viewAll') }}
            </el-button>
          </header>

          <div class="workspace-list">
            <component
              :is="canViewNoticePage ? 'button' : 'div'"
              v-for="notice in notices"
              :key="notice.id"
              :type="canViewNoticePage ? 'button' : undefined"
              class="workspace-list__item"
              :class="{ 'workspace-list__item--static': !canViewNoticePage }"
              @click="canViewNoticePage ? goTo('/desk/notice') : undefined"
            >
              <div class="workspace-list__main">
                <strong class="workspace-list__title">{{ notice.title }}</strong>
                <span class="workspace-list__sub saber-mono">
                  {{ notice.releaseTime || notice.createTime || '—' }}
                </span>
              </div>
              <div class="workspace-list__aside">
                <el-tag size="small" type="info" effect="plain">
                  {{ t('wel.workspace.noticeTag') }}
                </el-tag>
                <span v-if="canViewNoticePage" class="workspace-list__action">
                  {{ t('wel.workspace.inbox.viewResult') }}
                </span>
              </div>
            </component>
          </div>
        </section>
      </div>
    </div>
  </page-container>
</template>

<script setup lang="ts">
import { computed, onScopeDispose, ref, watch } from 'vue';
import { storeToRefs } from 'pinia';
import { useI18n } from 'vue-i18n';
import { useRouter, type RouteLocationRaw } from 'vue-router';
import { Connection, Grid, Refresh, ShoppingBag, User } from '@element-plus/icons-vue';
import type { TagProps } from 'element-plus';
import { getMyAsset, getOrders, type Account, type Order } from '@/api/commerce/selfService';
import {
  listMyInbox,
  type InboxActionStatus,
  type InboxItem,
} from '@/api/desk/inbox';
import { getList as getNoticeList, type NoticeRecord } from '@/api/desk/notice';
import { listMySubscriptions, type VpnSubscription } from '@/api/vpn/subscriptions';
import PageContainer from '@/components/page-container/main.vue';
import StatusTag from '@/components/status-tag/main.vue';
import { isElementMenuIcon } from '@/router/menu';
import { useInboxStore } from '@/store/inbox';
import { useUserStore } from '@/store/user';
import type { MenuItem } from '@/types/menu';
import type { StatusTone } from '@/types/primitives';
import { validateNull } from '@/utils/validate';
import { useCommerceAction } from '@/views/commerce/adminSupport';
import {
  formatDateTime,
  formatPoints,
  orderFulfillmentMeta,
} from '@/views/commerce/selfServicePresentation';
import { dateText, expiryCountdown } from '@/views/vpn/accountPresentation';
import VpnTrafficMeter from '@/views/vpn/components/vpn-traffic-meter.vue';

defineOptions({ name: 'wel' });

interface QuickLinkEntry {
  path: string;
  query?: Record<string, string>;
  title: string;
  elIcon?: string;
  iconClass?: string;
}

const { t, te } = useI18n();
const router = useRouter();
const userStore = useUserStore();
const inboxStore = useInboxStore();
const { unreadCount: inboxUnreadCount, openCount: inboxOpenCount } = storeToRefs(inboxStore);

const canViewShop = useCommerceAction('shop:view');
const canViewAssets = useCommerceAction('me:assets');
const canViewOrders = useCommerceAction('me:orders');
const canViewSubscriptions = computed(() => userStore.permission?.['vpn:subscription:self'] === true);
const canViewNoticePage = computed(() =>
  quickLinksAll.value.some(item => item.path === '/desk/notice')
);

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
        if (!node.path || node.path === '/wel/index' || node.meta?.target) continue;
        const title = router.$dynamicRouter.generateTitle(node) || node.name || node.path;
        const iconName = node.source || '';
        result.push({
          path: node.path,
          query: node.query,
          title,
          elIcon: isElementMenuIcon(iconName) ? iconName : undefined,
          iconClass: !isElementMenuIcon(iconName) && iconName ? iconName : undefined,
        });
      } else if (node.children?.length) {
        walk(node.children);
      }
    }
  };
  walk(userStore.menu);
  return result;
});

const quickLinks = computed(() => quickLinksAll.value.slice(0, 6));

const subscriptionTones: Record<VpnSubscription['state'], StatusTone> = {
  processing: 'info',
  scheduled: 'info',
  uncertain: 'warning',
  active: 'success',
  disabled: 'info',
  limited: 'warning',
  expired: 'info',
  not_delivered: 'danger',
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

const inboxLoading = ref(false);
const inboxItems = ref<InboxItem[]>([]);

const notices = ref<NoticeRecord[]>([]);
let activeAbort: AbortController | undefined;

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

const resolveInboxTarget = (item: InboxItem): RouteLocationRaw | null => {
  const raw = (item.action_url || '').trim();
  if (raw.startsWith('/') && !raw.startsWith('//')) {
    if (item.event_type === 'PAYMENT_REFUND_PENDING') {
      const parsed = new URL(raw, 'http://localhost');
      if (parsed.pathname === '/commerce/orders') {
        const query: Record<string, string> = {};
        parsed.searchParams.forEach((value, key) => {
          query[key] = value;
        });
        if (!query.tab) query.tab = 'refund-review';
        if (!query.refund_id && item.biz_id) query.refund_id = item.biz_id;
        return { path: parsed.pathname, query };
      }
    }
    return raw;
  }
  if (!raw && item.event_type === 'PAYMENT_REFUND_PENDING' && item.biz_id) {
    return {
      path: '/commerce/orders',
      query: { tab: 'refund-review', refund_id: item.biz_id },
    };
  }
  return null;
};

const inboxStatusLabel = (status: InboxActionStatus) => {
  const key = `desk.inbox.actionStatus.${status}`;
  return te(key) ? t(key) : status;
};

const inboxStatusTagType = (status: InboxActionStatus): TagProps['type'] => {
  if (status === 'OPEN') return 'warning';
  if (status === 'HANDLED') return 'success';
  return 'info';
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
  const target = resolveInboxTarget(item);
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
  if (!assetAccount.value?.id) return 'info';
  return assetAccount.value.status === 1 ? 'success' : 'danger';
});

const subscriptionCountdown = computed<{ label: string; type: TagProps['type'] } | undefined>(() => {
  const sub = activeSubscription.value;
  if (!sub) return undefined;
  const target = sub.state === 'scheduled' ? sub.startsAt : sub.serviceExpiresAt ?? sub.expiresAt;
  const info = expiryCountdown(target);
  if (!info) return undefined;
  if (info.state === 'unlimited') return { label: t('vpn.accountRecords.permanent'), type: 'info' };
  if (info.state === 'expired') {
    return { label: t('vpn.accountRecords.expiredDays', { days: info.days ?? 0 }), type: 'danger' };
  }
  return {
    label: t('vpn.accountRecords.remainingDays', { days: info.days ?? 0 }),
    type: info.state === 'soon' ? 'warning' : 'success',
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

  if (canViewAssets.value) {
    assetLoading.value = true;
    assetFailed.value = false;
    tasks.push(
      getMyAsset(true)
        .then(data => {
          if (!isStale()) assetAccount.value = data;
        })
        .catch(() => {
          if (!isStale()) assetFailed.value = true;
        })
        .finally(() => {
          if (!isStale()) assetLoading.value = false;
        })
    );
  } else {
    assetAccount.value = null;
  }

  if (canViewSubscriptions.value) {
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
    activeSubscription.value = null;
  }

  if (canViewOrders.value) {
    ordersLoading.value = true;
    tasks.push(
      getOrders(true, 1, 5, { order_no: '', from_time: '', to_time: '' })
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
    recentOrders.value = [];
  }

  inboxLoading.value = true;
  tasks.push(
    Promise.allSettled([
      inboxStore.fetchSummary(true),
      listMyInbox(1, 5, { action_status: 'OPEN' }, true),
      listMyInbox(1, 5, {}, true),
    ])
      .then(([, openRes, allRes]) => {
        if (isStale()) return;
        const openRecords = openRes.status === 'fulfilled' ? openRes.value.records ?? [] : [];
        const allRecords = allRes.status === 'fulfilled' ? allRes.value.records ?? [] : [];
        inboxItems.value = mergeInboxPreview(openRecords, allRecords);
      })
      .finally(() => {
        if (!isStale()) inboxLoading.value = false;
      })
  );

  tasks.push(
    getNoticeList(1, 5, {}, true)
      .then(res => {
        if (!isStale()) notices.value = res.data.data.records ?? [];
      })
      .catch(() => {
        if (!isStale()) notices.value = [];
      })
  );

  await Promise.allSettled(tasks);
  if (!isStale()) refreshing.value = false;
};

watch(
  [
    () => userStore.sessionGeneration,
    () => userStore.userInfo?.userId,
    canViewAssets,
    canViewSubscriptions,
    canViewOrders,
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

onScopeDispose(() => {
  unsubInboxMessage();
  unsubInboxResolved();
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

.workspace-card__unit {
  color: var(--saber-text-secondary);
  font-size: var(--saber-font-size-sm);
}

.workspace-card__hint {
  margin: 0;
  color: var(--saber-text-tertiary);
  font-size: var(--saber-font-size-xs);
  line-height: var(--saber-line-height-normal);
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
    color: var(--el-color-primary);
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
  color: var(--el-color-primary);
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
