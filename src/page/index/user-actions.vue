<template>
  <div class="nav-user-actions" :class="`nav-user-actions--${placement}`">
    <div
      v-if="placement === 'sidebar' && showBalanceTrigger"
      class="nav-user-actions__balance-wrap"
    >
      <el-tooltip :content="balanceTooltip" :placement="tooltipPlacement">
        <button
          type="button"
          class="nav-user-actions__balance-bar"
          :class="{
            'is-frozen': isFrozen,
            'is-loading': balanceLoading && !account,
          }"
          :aria-label="balanceTooltip"
          @click="openMyAssets"
        >
          <span class="nav-user-actions__balance-lead">
            <el-icon class="nav-user-actions__balance-icon"><Wallet /></el-icon>
            <span v-if="isFrozen" class="nav-user-actions__balance-dot" aria-hidden="true" />
            <span class="nav-user-actions__balance-label">{{ t('layout.balanceLabel') }}</span>
          </span>
          <span class="nav-user-actions__balance-tail">
            <span class="nav-user-actions__balance-amount saber-mono">{{ displayAmount }}</span>
            <el-icon class="nav-user-actions__balance-chevron"><ArrowRight /></el-icon>
          </span>
        </button>
      </el-tooltip>
    </div>

    <div class="nav-user-actions__bar">
      <div class="nav-user-actions__tools">
        <el-tooltip v-if="setting.search" :content="searchTooltip" :placement="tooltipPlacement">
          <button
            type="button"
            class="nav-user-actions__tool"
            :aria-label="t('layout.searchTitle')"
            @click="openSearch"
          >
            <el-icon><Search /></el-icon>
          </button>
        </el-tooltip>
        <el-tooltip
          :content="t(isDark ? 'login.switchToLight' : 'login.switchToDark')"
          :placement="tooltipPlacement"
        >
          <button
            type="button"
            class="nav-user-actions__tool"
            :aria-label="t(isDark ? 'login.switchToLight' : 'login.switchToDark')"
            @click="toggleTheme"
          >
            <el-icon><Sunny v-if="isDark" /><Moon v-else /></el-icon>
          </button>
        </el-tooltip>
        <el-tooltip
          v-if="setting.lock"
          :content="t('layout.lockTooltip')"
          :placement="tooltipPlacement"
        >
          <div class="nav-user-actions__tool">
            <top-lock />
          </div>
        </el-tooltip>
        <el-tooltip :content="t('desk.inbox.bellTooltip')" :placement="tooltipPlacement">
          <div class="nav-user-actions__tool">
            <top-inbox :primary="isPrimaryInboxHost" />
          </div>
        </el-tooltip>
        <el-tooltip :content="t('navbar.language')" :placement="tooltipPlacement">
          <div class="nav-user-actions__tool">
            <top-lang />
          </div>
        </el-tooltip>
        <el-tooltip
          v-if="setting.debug"
          :content="t('layout.logsTitle')"
          :placement="tooltipPlacement"
        >
          <div class="nav-user-actions__tool">
            <top-logs />
          </div>
        </el-tooltip>
        <div class="nav-user-actions__tool">
          <top-setting trigger-mode="inline" />
        </div>
      </div>

      <div
        v-if="placement === 'header' && showBalanceTrigger"
        class="nav-user-actions__balance-wrap"
      >
        <el-tooltip :content="balanceTooltip" :placement="tooltipPlacement">
          <button
            type="button"
            class="nav-user-actions__balance-pill"
            :class="{
              'is-frozen': isFrozen,
              'is-loading': balanceLoading && !account,
            }"
            :aria-label="balanceTooltip"
            @click="openMyAssets"
          >
            <el-icon class="nav-user-actions__balance-icon"><Wallet /></el-icon>
            <span v-if="isFrozen" class="nav-user-actions__balance-dot" aria-hidden="true" />
            <span class="nav-user-actions__balance-amount saber-mono">{{ displayAmount }}</span>
          </button>
        </el-tooltip>
      </div>

      <div class="nav-user-actions__identity">
        <el-dropdown
          ref="dropdownRef"
          :placement="dropdownPlacement"
          popper-class="nav-user-actions__dropdown"
          @command="handleDropdownCommand"
        >
          <button type="button" class="nav-user-actions__account">
            <user-avatar
              class="top-bar__img"
              :src="avatarUrl"
              :load-error="avatarLoadError"
              :real-name="userInfo?.realName"
              :nick-name="userInfo?.userName"
              :account="userInfo?.account"
              :size="placement === 'sidebar' ? 'xs' : 'sm'"
              @error="handleAvatarError"
            />
            <span class="nav-user-actions__name">{{ displayName }}</span>
            <el-icon class="nav-user-actions__arrow"><ArrowDown /></el-icon>
          </button>
          <template #dropdown>
            <el-dropdown-menu>
              <li class="nav-user-actions__profile-head" role="presentation">
                <strong class="nav-user-actions__profile-name">{{ displayName }}</strong>
                <span v-if="accountSubtitle" class="nav-user-actions__profile-account">
                  {{ accountSubtitle }}
                </span>
              </li>
              <li
                v-if="showBalance"
                class="nav-user-actions__balance-card"
                :class="{ 'is-frozen': isFrozen }"
                role="presentation"
              >
                <div class="nav-user-actions__balance-card-head">
                  <span class="nav-user-actions__balance-card-label">
                    {{ t('layout.balanceLabel') }}
                  </span>
                  <status-tag
                    v-if="balanceStatusMeta"
                    :tone="balanceStatusMeta.tone"
                    :label="balanceStatusMeta.label"
                  />
                </div>
                <div class="nav-user-actions__balance-card-value saber-mono">
                  {{ displayAmount }}
                </div>
                <p v-if="isFrozen" class="nav-user-actions__balance-card-hint">
                  {{ t('layout.balanceFrozenHint') }}
                </p>
                <div class="nav-user-actions__balance-card-actions">
                  <button
                    v-if="canRecharge"
                    type="button"
                    class="nav-user-actions__balance-action nav-user-actions__balance-action--primary"
                    :disabled="isFrozen"
                    :aria-label="
                      isFrozen ? t('layout.balanceFrozenHint') : t('layout.balanceRecharge')
                    "
                    @click.stop="openRecharge"
                  >
                    <el-icon><Plus /></el-icon>
                    <span>{{ t('layout.balanceRecharge') }}</span>
                  </button>
                  <button
                    type="button"
                    class="nav-user-actions__balance-action"
                    :aria-label="t('layout.balanceDetails')"
                    @click.stop="openMyAssets"
                  >
                    <el-icon><Tickets /></el-icon>
                    <span>{{ t('layout.balanceDetails') }}</span>
                  </button>
                </div>
              </li>
              <el-dropdown-item command="dashboard">
                <el-icon class="nav-user-actions__item-icon">
                  <component :is="homeIcon" />
                </el-icon>
                <span>{{ homeTitle }}</span>
              </el-dropdown-item>
              <el-dropdown-item command="profile">
                <el-icon class="nav-user-actions__item-icon"><User /></el-icon>
                <span>{{ t('navbar.userinfo') }}</span>
              </el-dropdown-item>
              <el-dropdown-item
                divided
                class="nav-user-actions__item--danger"
                :disabled="loggingOut"
                command="logout"
              >
                <el-icon class="nav-user-actions__item-icon"><SwitchButton /></el-icon>
                <span>{{ t('navbar.logOut') }}</span>
              </el-dropdown-item>
              <el-dropdown-item
                v-if="remembered"
                class="nav-user-actions__item--danger"
                :disabled="loggingOut"
                command="logout-forget"
              >
                <el-icon class="nav-user-actions__item-icon"><CircleClose /></el-icon>
                <span>{{ t('login.cancelRememberSession') }}</span>
              </el-dropdown-item>
            </el-dropdown-menu>
          </template>
        </el-dropdown>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed, onBeforeUnmount, ref, watch } from 'vue';
import { storeToRefs } from 'pinia';
import { useI18n } from 'vue-i18n';
import { useRouter } from 'vue-router';
import {
  ArrowDown,
  ArrowRight,
  CircleClose,
  DataBoard,
  House,
  Moon,
  Plus,
  Search,
  Sunny,
  SwitchButton,
  Tickets,
  User,
  Wallet,
} from '@element-plus/icons-vue';
import { confirmAction, showWarningMessage } from '@/utils/feedback';
import { getAuthSession, StaleSessionError } from '@/utils/session';
import { clearRememberLoginPreference } from '@/utils/rememberLogin';
import { applyTheme, resolveThemeMode } from '@/utils/theme';
import {
  collectAuthorizedRoutePaths,
  hasExactPermission,
  isAdminWorkspace,
  resolveWorkspaceHomeMeta,
  resolveWorkspaceHomeTitle,
  shouldShowNavBalance,
  WORKSPACE_HOME_PATH,
} from '@/utils/workspaceView';
import type { StatusTone } from '@/types/primitives';
import { useCommonStore } from '@/store/common';
import { useMyAssetStore } from '@/store/myAsset';
import { useUserStore } from '@/store/user';
import UserAvatar from '@/components/user-avatar/main.vue';
import StatusTag from '@/components/status-tag/main.vue';
import topInbox from './top/top-inbox.vue';
import topLang from './top/top-lang.vue';
import topLock from './top/top-lock.vue';
import topLogs from './top/top-logs.vue';
import topSetting from './setting.vue';

type UserActionsPlacement = 'header' | 'sidebar';

const props = withDefaults(
  defineProps<{
    placement?: UserActionsPlacement;
  }>(),
  {
    placement: 'header',
  }
);

const router = useRouter();
const { t } = useI18n();
const commonStore = useCommonStore();
const myAssetStore = useMyAssetStore();
const userStore = useUserStore();
const { setting } = storeToRefs(commonStore);
const { userInfo, isAdmin, permission, menu, menuAll } = storeToRefs(userStore);
const {
  account,
  loading: balanceLoading,
  failed: balanceFailed,
  isFrozen,
  isUnopened,
  displayAmount,
} = storeToRefs(myAssetStore);
const dropdownRef = ref<{ handleClose?: () => void } | null>(null);
const loggingOut = ref(false);
const remembered = computed(() => Boolean(userStore.token && getAuthSession()?.remembered));
const isAdminView = computed(() =>
  isAdminWorkspace({ isAdmin: isAdmin.value, permission: permission.value })
);
const authorizedMenus = computed(() =>
  menuAll?.value?.length ? menuAll.value : menu?.value ?? []
);
const authorizedPaths = computed(() => collectAuthorizedRoutePaths(authorizedMenus.value));
const showBalance = computed(() =>
  shouldShowNavBalance({
    permission: permission.value,
    authorizedPaths: authorizedPaths.value,
  })
);
const canRecharge = computed(() => hasExactPermission(permission.value, 'commerce:me:recharge'));
const showBalanceTrigger = computed(
  () => showBalance.value && !(account.value === null && balanceFailed.value)
);
const balanceTooltip = computed(() =>
  isFrozen.value
    ? t('layout.balanceFrozenTooltip', { amount: displayAmount.value })
    : t('layout.balanceTooltip', { amount: displayAmount.value })
);
const balanceStatusMeta = computed<{ label: string; tone: StatusTone } | null>(() => {
  if (!account.value) return null;
  if (isFrozen.value) {
    return { label: t('layout.balanceStatusFrozen'), tone: 'danger' };
  }
  if (isUnopened.value) {
    return { label: t('layout.balanceStatusUnopened'), tone: 'neutral' };
  }
  return { label: t('layout.balanceStatusNormal'), tone: 'success' };
});
const homeMeta = computed(() => resolveWorkspaceHomeMeta(isAdminView.value));
const homeTitle = computed(() => resolveWorkspaceHomeTitle(t, isAdminView.value));
const homeIcon = computed(() => (homeMeta.value.icon === 'DataBoard' ? DataBoard : House));

watch(
  [showBalance, permission, authorizedMenus],
  ([visible], prev) => {
    if (!visible) {
      if (prev?.[0] === true) {
        myAssetStore.deactivate?.();
      }
      return;
    }
    myAssetStore.startRealtimeSync();
    void myAssetStore.ensureLoaded();
  },
  { immediate: true }
);

const displayName = computed(() => userInfo.value?.userName || userInfo.value?.account || '-');
const accountSubtitle = computed(() => {
  const account = userInfo.value?.account?.trim() || '';
  return account && account !== displayName.value ? account : '';
});
const avatarUrl = computed(() => userInfo.value?.avatar || '');
const rawAvatar = computed(() => userStore.rawAvatar || '');
const avatarLoadError = ref(false);
const retriedRawAvatar = ref('');
let avatarRetrySeq = 0;

watch(avatarUrl, () => {
  avatarLoadError.value = false;
});

watch(rawAvatar, next => {
  avatarRetrySeq += 1;
  avatarLoadError.value = false;
  if (retriedRawAvatar.value && retriedRawAvatar.value !== next) {
    retriedRawAvatar.value = '';
  }
});

onBeforeUnmount(() => {
  avatarRetrySeq += 1;
});

const handleAvatarError = async () => {
  const currentRaw = rawAvatar.value;
  const failedUrl = avatarUrl.value;
  if (
    !currentRaw ||
    retriedRawAvatar.value === currentRaw ||
    typeof userStore.refreshAvatarLink !== 'function'
  ) {
    avatarLoadError.value = true;
    return;
  }
  retriedRawAvatar.value = currentRaw;
  const seq = ++avatarRetrySeq;
  try {
    const refreshed = await userStore.refreshAvatarLink();
    if (seq !== avatarRetrySeq || rawAvatar.value !== currentRaw) return;
    if (
      !avatarUrl.value ||
      refreshed === failedUrl ||
      (!refreshed && avatarUrl.value === failedUrl)
    ) {
      avatarLoadError.value = true;
    }
  } catch {
    if (seq === avatarRetrySeq && rawAvatar.value === currentRaw) {
      avatarLoadError.value = true;
    }
  }
};
const isDark = computed(() => resolveThemeMode(setting.value.theme) === 'dark');
const searchTooltip = computed(() => t('layout.searchShortcutTooltip'));
const isCollapsedSidebar = computed(
  () => props.placement === 'sidebar' && commonStore.isCollapse && !commonStore.isMobile
);
const tooltipPlacement = computed(() =>
  isCollapsedSidebar.value ? 'right' : props.placement === 'sidebar' ? 'top' : 'bottom'
);
const dropdownPlacement = computed(() =>
  isCollapsedSidebar.value
    ? 'right-end'
    : props.placement === 'sidebar'
      ? 'top-start'
      : 'bottom-end'
);
const isPrimaryInboxHost = computed(() => {
  const expectedPlacement: UserActionsPlacement =
    commonStore.layoutMode === 'side' && !commonStore.isMobile ? 'sidebar' : 'header';
  return props.placement === expectedPlacement;
});

const openSearch = () => {
  commonStore.setSearch(true);
};

const toggleTheme = () => {
  commonStore.setSetting({ theme: isDark.value ? 'light' : 'dark' });
  applyTheme(setting.value, { transition: true });
};

const openMyAssets = () => {
  dropdownRef.value?.handleClose?.();
  void router.push('/commerce/my-assets');
};

const openRecharge = () => {
  if (!canRecharge.value || isFrozen.value) return;
  dropdownRef.value?.handleClose?.();
  void router.push({ path: '/commerce/my-assets', query: { action: 'recharge' } });
};

type UserDropdownCommand =
  | 'dashboard'
  | 'profile'
  | 'assets'
  | 'recharge'
  | 'logout'
  | 'logout-forget';

const handleDropdownCommand = (command: UserDropdownCommand) => {
  if (command === 'dashboard') {
    void router.push(WORKSPACE_HOME_PATH);
    return;
  }
  if (command === 'profile') {
    void router.push('/info/index');
    return;
  }
  if (command === 'assets') {
    openMyAssets();
    return;
  }
  if (command === 'recharge') {
    openRecharge();
    return;
  }
  if (command === 'logout') {
    void logout(false);
    return;
  }
  if (command === 'logout-forget') {
    void logout(true);
  }
};

const logout = async (cancelRememberLogin = false) => {
  if (loggingOut.value) return;
  loggingOut.value = true;
  const confirmTitle = cancelRememberLogin
    ? t('login.cancelRememberSession')
    : t('navbar.logOut');
  const confirmMessage = cancelRememberLogin
    ? t('login.cancelRememberSessionConfirm')
    : t('logoutTip');
  const confirmed = await confirmAction({
    title: confirmTitle,
    message: confirmMessage,
    type: 'warning',
    confirmText: t('navbar.logOut'),
    cancelText: t('common.cancel'),
  });
  if (!confirmed) {
    loggingOut.value = false;
    return;
  }

  try {
    if (cancelRememberLogin && userInfo.value?.account) {
      clearRememberLoginPreference(userStore.tenantId, userInfo.value.account);
    }
    await userStore.LogOut();
  } catch (error) {
    if (!(error instanceof StaleSessionError) && !getAuthSession()) {
      showWarningMessage(t('logoutUnconfirmed'));
    }
  } finally {
    loggingOut.value = false;
    // 本地会话已清理时仍离开受保护页面；不能把网络失败当作已确认远端吊销。
    if (!getAuthSession()) await router.replace('/login');
  }
};
</script>
