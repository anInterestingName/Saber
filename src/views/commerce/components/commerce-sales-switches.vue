<template>
  <div class="sales-switches">
    <el-alert
      v-if="!canEdit"
      :title="t('commerce.settings.sales.readOnlyAlert')"
      type="info"
      show-icon
      :closable="false"
    />

    <!-- 顶部精简状态条 -->
    <section class="sales-ribbon" role="status">
      <div class="sales-ribbon__left">
        <span
          class="sales-ribbon__dot"
          :class="
            loadError
              ? 'sales-ribbon__dot--danger'
              : dirtyCount > 0
                ? 'sales-ribbon__dot--warning'
                : 'sales-ribbon__dot--success'
          "
          aria-hidden="true"
        />
        <span class="sales-ribbon__status-text">
          {{
            loadError
              ? t('commerce.settings.sales.loadFailed')
              : dirtyCount > 0
                ? t('commerce.settings.sales.statusDirty', { count: dirtyCount })
                : t('commerce.settings.sales.statusSteady', {
                    enabled: enabledCount,
                    total: items.length,
                  })
          }}
        </span>
      </div>

      <div class="sales-ribbon__meta saber-mono">
        <span v-if="cacheWindowSeconds > 0">
          {{ t('commerce.settings.sales.cacheWindow', { seconds: cacheWindowSeconds }) }}
        </span>
        <span v-if="cacheWindowSeconds > 0 && lastSyncAt" aria-hidden="true">·</span>
        <span v-if="lastSyncAt">
          {{
            t('commerce.settings.sales.syncTimestamp', {
              time: lastSyncAt,
              mode: t(
                lastSyncMode === 'authoritative'
                  ? 'commerce.settings.sales.syncModeAuthoritative'
                  : 'commerce.settings.sales.syncModeCached'
              ),
            })
          }}
        </span>
      </div>
    </section>

    <el-alert v-if="loadError" :title="loadError" type="warning" show-icon :closable="false">
      <template #default>
        <el-button link type="primary" :disabled="loading || saving" @click="load('cached')">
          {{ t('commerce.settings.sales.reloadBtn') }}
        </el-button>
      </template>
    </el-alert>

    <!-- 区段标题 -->
    <div class="sales-switches__head">
      <div class="sales-switches__title-group">
        <h2 class="sales-switches__title">{{ t('commerce.settings.sales.sectionTitle') }}</h2>
        <span class="sales-switches__count saber-mono">
          {{ t('commerce.settings.sales.sectionCount', { count: items.length }) }}
        </span>
      </div>
      <span class="sales-switches__hint">{{ t('commerce.settings.sales.sectionHint') }}</span>
    </div>

    <div v-if="loading && items.length === 0" class="sales-switches__skeleton">
      <el-skeleton :rows="4" animated />
    </div>

    <div
      v-else-if="!loading && !loadError && items.length === 0"
      class="sales-switches__empty"
    >
      <el-empty :description="t('commerce.settings.sales.empty')" />
    </div>

    <!-- 1~2 列通道卡片网格 -->
    <div v-else v-loading="loading && items.length > 0" class="sales-grid">
      <article
        v-for="item in items"
        :key="item.value.key"
        class="sales-card"
        :class="{
          'sales-card--dirty': isItemDirty(item) && !item.conflict,
          'sales-card--conflict': item.conflict,
        }"
      >
        <div class="sales-card__top">
          <div class="sales-card__header">
            <div class="sales-card__identity">
              <div class="sales-card__icon" aria-hidden="true">
                <el-icon><CircleCheck /></el-icon>
              </div>
              <div class="sales-card__heading">
                <div class="sales-card__title-row">
                  <h3 class="sales-card__name">{{ item.value.displayName }}</h3>
                  <span
                    class="sales-pill"
                    :class="item.value.enabled ? 'sales-pill--success' : 'sales-pill--muted'"
                  >
                    {{
                      t(
                        item.value.enabled
                          ? 'commerce.settings.sales.statusActive'
                          : 'commerce.settings.sales.statusDisabled'
                      )
                    }}
                  </span>
                  <span v-if="isItemDirty(item)" class="sales-pill sales-pill--warning">
                    {{
                      t(
                        item.draftEnabled
                          ? 'commerce.settings.sales.draftEnableBadge'
                          : 'commerce.settings.sales.draftDisableBadge'
                      )
                    }}
                  </span>
                </div>
                <p class="sales-card__desc">{{ item.value.description }}</p>
              </div>
            </div>

            <el-switch
              v-model="item.draftEnabled"
              class="sales-card__switch"
              :aria-label="item.value.displayName"
              :disabled="!canEdit || loading || item.submitting || item.conflict"
              @change="item.error = ''"
            />
          </div>

          <!-- 已知开关：4 格结构化影响范围矩阵 -->
          <div v-if="hasImpactMatrix(item.value.key)" class="sales-matrix">
            <div class="sales-matrix__title">
              {{
                t(
                  isItemDirty(item)
                    ? 'commerce.settings.sales.impactPreviewTitle'
                    : 'commerce.settings.sales.impactCurrentTitle'
                )
              }}
            </div>
            <div class="sales-matrix__grid">
              <div
                v-for="cell in getImpactCells(item)"
                :key="cell.label"
                class="sales-matrix__cell"
              >
                <span class="sales-matrix__label">{{ cell.label }}</span>
                <span class="sales-matrix__value" :class="`sales-matrix__value--${cell.tone}`">
                  {{ cell.text }}
                </span>
              </div>
            </div>
          </div>

          <!-- 未知未来布尔开关：优雅降级说明块 -->
          <div v-else class="sales-matrix sales-matrix--fallback">
            <div class="sales-matrix__fallback-text">
              {{ t('commerce.settings.sales.unknownSwitchNote') }}
            </div>
          </div>

          <el-alert
            v-if="item.conflict"
            :title="t('commerce.settings.sales.conflictAlert')"
            type="warning"
            show-icon
            :closable="false"
          >
            <template #default>
              <el-button
                link
                type="primary"
                :disabled="loading || saving"
                @click="refreshAuthoritative(item.value.key)"
              >
                {{ t('commerce.settings.sales.loadAuthoritativeBtn') }}
              </el-button>
            </template>
          </el-alert>
          <el-alert
            v-else-if="item.error"
            :title="item.error"
            type="warning"
            show-icon
            :closable="false"
          />
          <el-alert
            v-else-if="item.notice"
            :title="item.notice"
            type="info"
            show-icon
            :closable="false"
          />
        </div>

        <footer class="sales-card__footer">
          <div class="sales-card__meta saber-mono">
            <el-tooltip :content="t('commerce.settings.sales.copyKeyTooltip')" placement="top">
              <button
                type="button"
                class="sales-card__key-btn saber-mono"
                @click="copySettingKey(item.value.key)"
              >
                <span class="sales-card__key-text">{{ item.value.key }}</span>
                <el-icon class="sales-card__copy-icon"><CopyDocument /></el-icon>
              </button>
            </el-tooltip>
            <span aria-hidden="true">·</span>
            <span>{{ t('commerce.settings.sales.versionTag', { version: item.value.version }) }}</span>
            <span aria-hidden="true">·</span>
            <span>
              {{
                t(
                  item.value.source === 'tenant'
                    ? 'commerce.settings.sales.sourceTenant'
                    : 'commerce.settings.sales.sourceDefault'
                )
              }}
            </span>
          </div>

          <div
            v-if="canEdit && (isItemDirty(item) || item.submitting)"
            class="sales-card__actions"
          >
            <el-button
              size="small"
              :disabled="loading || item.submitting"
              @click="revertItem(item)"
            >
              {{ t('commerce.settings.sales.revertBtn') }}
            </el-button>
            <el-button
              size="small"
              type="primary"
              :loading="item.submitting"
              :disabled="loading || item.conflict || !isItemDirty(item)"
              @click="saveItem(item)"
            >
              {{ t('commerce.settings.sales.saveApplyBtn') }}
            </el-button>
          </div>
          <span v-else class="sales-card__footer-hint">
            {{
              t(
                canEdit
                  ? 'commerce.settings.sales.toggleHintEditable'
                  : 'commerce.settings.sales.toggleHintReadOnly'
              )
            }}
          </span>
        </footer>
      </article>

      <!-- 仅在具备支付查看权限且已加载摘要时渲染支付收银台跳板卡 -->
      <article
        v-if="canViewPayment && paymentSummary?.hasSettings"
        class="sales-card sales-card--bridge"
      >
        <div class="sales-card__top">
          <div class="sales-card__header">
            <div class="sales-card__identity">
              <div
                class="sales-card__icon"
                :class="paymentSummary.enabled ? 'sales-card__icon--success' : 'sales-card__icon--muted'"
                aria-hidden="true"
              >
                <el-icon><Connection /></el-icon>
              </div>
              <div class="sales-card__heading">
                <div class="sales-card__title-row">
                  <h3 class="sales-card__name">{{ t('commerce.settings.sales.bridge.title') }}</h3>
                  <span
                    class="sales-pill"
                    :class="paymentSummary.enabled ? 'sales-pill--success' : 'sales-pill--muted'"
                  >
                    {{
                      t(
                        paymentSummary.enabled
                          ? 'commerce.settings.sales.bridge.statusOpen'
                          : 'commerce.settings.sales.bridge.statusPaused'
                      )
                    }}
                  </span>
                </div>
                <p class="sales-card__desc">{{ t('commerce.settings.sales.bridge.subtitle') }}</p>
              </div>
            </div>
          </div>

          <div class="sales-bridge__stats">
            <div class="sales-bridge__stat">
              <span class="sales-bridge__stat-label">
                {{ t('commerce.settings.sales.bridge.merchantsLabel') }}
              </span>
              <span class="sales-bridge__stat-value saber-mono">
                {{
                  t('commerce.settings.sales.bridge.merchantsValue', {
                    count: paymentSummary.merchantCount,
                  })
                }}
              </span>
            </div>
            <div class="sales-bridge__stat">
              <span class="sales-bridge__stat-label">
                {{ t('commerce.settings.sales.bridge.readinessLabel') }}
              </span>
              <span
                class="sales-bridge__stat-value saber-mono"
                :class="
                  paymentSummary.wizardDoneCount === paymentSummary.wizardTotalCount
                    ? 'sales-bridge__stat-value--success'
                    : ''
                "
              >
                {{
                  t('commerce.settings.sales.bridge.readinessValue', {
                    done: paymentSummary.wizardDoneCount,
                    total: paymentSummary.wizardTotalCount,
                  })
                }}
              </span>
            </div>
            <div class="sales-bridge__stat">
              <span class="sales-bridge__stat-label">
                {{ t('commerce.settings.sales.bridge.pricingModeLabel') }}
              </span>
              <span class="sales-bridge__stat-value saber-mono">
                {{
                  t(
                    paymentSummary.customRechargeEnabled
                      ? 'commerce.settings.sales.bridge.pricingModeCustomAndFixed'
                      : 'commerce.settings.sales.bridge.pricingModeFixedOnly'
                  )
                }}
              </span>
            </div>
          </div>
        </div>

        <footer class="sales-card__footer">
          <span class="sales-card__footer-hint">
            {{ t('commerce.settings.sales.bridge.sensitiveNote') }}
          </span>
          <el-button
            link
            type="primary"
            class="sales-bridge__cta"
            @click="emit('navigate-section', 'payment-providers')"
          >
            {{ t('commerce.settings.sales.bridge.manageBtn') }}
          </el-button>
        </footer>
      </article>
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed, onScopeDispose, ref, watch } from 'vue';
import { useI18n } from 'vue-i18n';
import dayjs from 'dayjs';
import { ElMessage } from 'element-plus';
import { CircleCheck, Connection, CopyDocument } from '@element-plus/icons-vue';
import { BladeBusinessError } from '@/axios';
import { commerceSettings } from '@/api/commerce/settings';
import type { RuntimeSetting, SettingReadMode } from '@/api/runtimeSettings';
import { useUserStore } from '@/store/user';
import { getAuthSession, isSessionCurrent } from '@/utils/session';
import { copyCommerceText } from '../clipboard';
import type { CommerceSettingsSection } from '../settingsNavigation';

export interface PaymentBridgeSummary {
  hasSettings: boolean;
  loaded: boolean;
  enabled: boolean;
  merchantCount: number;
  boundMethodCount: number;
  totalMethodCount: number;
  activePackageCount: number;
  customRechargeEnabled: boolean;
  wizardDoneCount: number;
  wizardTotalCount: number;
}

export interface SalesSwitchesSummary {
  loaded: boolean;
  loading: boolean;
  refreshingAuthoritative: boolean;
  enabledCount: number;
  totalCount: number;
  dirtyCount: number;
  dirty: boolean;
  hasConflict: boolean;
  lastSyncMode: SettingReadMode | null;
  lastSyncAt: string;
}

export interface SalesSwitchItem {
  value: RuntimeSetting;
  draftEnabled: boolean;
  submitting: boolean;
  conflict: boolean;
  error: string;
  notice: string;
}

type ImpactTone = 'positive' | 'accent' | 'warning' | 'muted';

interface ImpactCell {
  label: string;
  text: string;
  tone: ImpactTone;
}

interface SessionSnapshot {
  tenantId: string | undefined;
  userId: string | undefined;
  sessionGeneration: string | undefined;
  authGeneration: string | undefined;
}

const VPN_SALES_KEY = 'commerce.fulfillment.vpn.sales_enabled';

const props = withDefaults(
  defineProps<{
    canEdit: boolean;
    canViewPayment?: boolean;
    paymentSummary?: PaymentBridgeSummary | null;
  }>(),
  {
    canViewPayment: false,
    paymentSummary: null,
  }
);

const emit = defineEmits<{
  'update:summary': [summary: SalesSwitchesSummary];
  'navigate-section': [section: CommerceSettingsSection];
}>();

const { t } = useI18n();
const user = useUserStore();

const items = ref<SalesSwitchItem[]>([]);
const loaded = ref(false);
const loading = ref(false);
const activeReadMode = ref<SettingReadMode | null>(null);
const lastSyncMode = ref<SettingReadMode | null>(null);
const lastSyncAt = ref('');
const loadError = ref('');

let readController: AbortController | undefined;
const writeControllers = new Map<string, AbortController>();

const captureSessionContext = (): SessionSnapshot => ({
  tenantId: user.tenantId,
  userId: user.userInfo?.userId,
  sessionGeneration: user.sessionGeneration,
  authGeneration: getAuthSession()?.generation,
});

const isSessionContextCurrent = (snapshot: SessionSnapshot) => {
  if (
    snapshot.tenantId !== user.tenantId ||
    snapshot.userId !== user.userInfo?.userId ||
    snapshot.sessionGeneration !== user.sessionGeneration
  ) {
    return false;
  }
  if (snapshot.authGeneration && !isSessionCurrent(snapshot.authGeneration)) {
    return false;
  }
  return true;
};

const isItemDirty = (item: SalesSwitchItem) => item.value.enabled !== item.draftEnabled;

const createItem = (value: RuntimeSetting): SalesSwitchItem => ({
  value,
  draftEnabled: value.enabled,
  submitting: false,
  conflict: false,
  error: '',
  notice: '',
});

const saving = computed(() => items.value.some(item => item.submitting));
const enabledCount = computed(() => items.value.filter(item => item.value.enabled).length);
const dirtyCount = computed(() => items.value.filter(item => isItemDirty(item)).length);
const hasConflict = computed(() => items.value.some(item => item.conflict));
const cacheWindowSeconds = computed(() =>
  items.value.reduce((max, item) => Math.max(max, item.value.cacheMaxAgeSeconds || 0), 0)
);

const summaryState = computed<SalesSwitchesSummary>(() => ({
  loaded: loaded.value,
  loading: loading.value,
  refreshingAuthoritative: loading.value && activeReadMode.value === 'authoritative',
  enabledCount: enabledCount.value,
  totalCount: items.value.length,
  dirtyCount: dirtyCount.value,
  dirty: dirtyCount.value > 0,
  hasConflict: hasConflict.value,
  lastSyncMode: lastSyncMode.value,
  lastSyncAt: lastSyncAt.value,
}));

watch(summaryState, value => emit('update:summary', value), { immediate: true });

const hasImpactMatrix = (key: string) => key === VPN_SALES_KEY;

const getImpactCells = (item: SalesSwitchItem): ImpactCell[] => {
  if (item.value.key !== VPN_SALES_KEY) return [];
  const enabled = item.draftEnabled;
  return [
    {
      label: t('commerce.settings.sales.impact.buyerCatalogLabel'),
      text: t(
        enabled
          ? 'commerce.settings.sales.impact.vpn.catalogOn'
          : 'commerce.settings.sales.impact.vpn.catalogOff'
      ),
      tone: enabled ? 'accent' : 'warning',
    },
    {
      label: t('commerce.settings.sales.impact.newRedemptionsLabel'),
      text: t(
        enabled
          ? 'commerce.settings.sales.impact.vpn.redemptionsOn'
          : 'commerce.settings.sales.impact.vpn.redemptionsOff'
      ),
      tone: enabled ? 'accent' : 'warning',
    },
    {
      label: t('commerce.settings.sales.impact.paidOrdersLabel'),
      text: t(
        enabled
          ? 'commerce.settings.sales.impact.vpn.paidOrdersOn'
          : 'commerce.settings.sales.impact.vpn.paidOrdersOff'
      ),
      tone: 'positive',
    },
    {
      label: t('commerce.settings.sales.impact.adminDraftsLabel'),
      text: t(
        enabled
          ? 'commerce.settings.sales.impact.vpn.draftsOn'
          : 'commerce.settings.sales.impact.vpn.draftsOff'
      ),
      tone: 'positive',
    },
  ];
};

const clear = () => {
  readController?.abort();
  readController = undefined;
  for (const controller of writeControllers.values()) {
    controller.abort();
  }
  writeControllers.clear();
  items.value = [];
  loaded.value = false;
  loading.value = false;
  activeReadMode.value = null;
  lastSyncMode.value = null;
  lastSyncAt.value = '';
  loadError.value = '';
};

const copySettingKey = (key: string) => {
  void copyCommerceText(key, t('commerce.settings.sales.keyCopied'));
};

const resolveItem = (target: SalesSwitchItem | string) =>
  typeof target === 'string' ? items.value.find(item => item.value.key === target) : target;

const load = async (mode: SettingReadMode = 'cached', resetKey?: string) => {
  if (saving.value) return;
  const sessionSnap = captureSessionContext();
  readController?.abort();
  const controller = new AbortController();
  readController = controller;
  loading.value = true;
  activeReadMode.value = mode;
  loadError.value = '';
  try {
    const result = await commerceSettings.list(mode, controller.signal);
    if (
      readController !== controller ||
      controller.signal.aborted ||
      !isSessionContextCurrent(sessionSnap)
    ) {
      return;
    }
    const incoming = Array.isArray(result?.data?.data) ? result.data.data : [];
    const previous = new Map(items.value.map(item => [item.value.key, item]));
    items.value = incoming.map(value => {
      const old = previous.get(value.key);
      if (resetKey === value.key || (!resetKey && mode === 'authoritative' && old?.conflict)) {
        return {
          ...createItem(value),
          notice: t('commerce.settings.sales.authoritativeRefreshedToast'),
        };
      }
      if (old && value.version < old.value.version) {
        return old;
      }
      if (old && (isItemDirty(old) || old.conflict)) {
        return {
          ...old,
          value,
          conflict: old.conflict || old.value.version !== value.version,
        };
      }
      return createItem(value);
    });
    loaded.value = true;
    lastSyncMode.value = mode;
    lastSyncAt.value = dayjs().format('HH:mm:ss');
  } catch (error) {
    if (
      readController !== controller ||
      controller.signal.aborted ||
      !isSessionContextCurrent(sessionSnap)
    ) {
      return;
    }
    if (!resetKey) {
      items.value = [];
      loaded.value = false;
    }
    loadError.value =
      error instanceof BladeBusinessError
        ? error.message
        : t('commerce.settings.sales.loadFailed');
  } finally {
    if (readController === controller) {
      readController = undefined;
      loading.value = false;
      activeReadMode.value = null;
    }
  }
};

const refreshAuthoritative = async (resetKey?: string) => {
  await load('authoritative', resetKey);
  if (!loadError.value && loaded.value) {
    ElMessage.success(t('commerce.settings.sales.authoritativeRefreshedToast'));
  }
};

const revertItem = (target: SalesSwitchItem | string, silent = false) => {
  const item = resolveItem(target);
  if (!item || loading.value || item.submitting) return;
  item.draftEnabled = item.value.enabled;
  item.error = '';
  item.notice = '';
  if (!silent) {
    ElMessage.success(t('commerce.settings.sales.revertedToast'));
  }
};

const revertAll = () => {
  if (loading.value || saving.value) return;
  let reverted = false;
  for (const item of items.value) {
    if (isItemDirty(item)) {
      revertItem(item, true);
      reverted = true;
    }
  }
  if (reverted) {
    ElMessage.success(t('commerce.settings.sales.revertedToast'));
  }
};

const saveItem = async (target: SalesSwitchItem | string) => {
  const item = resolveItem(target);
  if (
    !item ||
    !props.canEdit ||
    loading.value ||
    item.submitting ||
    item.conflict ||
    !isItemDirty(item)
  ) {
    return;
  }
  const key = item.value.key;
  const sessionSnap = captureSessionContext();
  writeControllers.get(key)?.abort();
  const controller = new AbortController();
  writeControllers.set(key, controller);
  item.submitting = true;
  item.error = '';
  item.notice = '';
  try {
    const result = await commerceSettings.update(
      {
        key,
        enabled: item.draftEnabled,
        expectedVersion: item.value.version,
      },
      controller.signal
    );
    if (
      writeControllers.get(key) !== controller ||
      controller.signal.aborted ||
      !isSessionContextCurrent(sessionSnap)
    ) {
      return;
    }
    item.value = result.data.data;
    item.draftEnabled = item.value.enabled;
    item.conflict = false;
    ElMessage.success(
      t(
        item.value.enabled
          ? 'commerce.settings.sales.saveSuccessOn'
          : 'commerce.settings.sales.saveSuccessOff',
        { name: item.value.displayName, version: item.value.version }
      )
    );
  } catch (error) {
    if (
      writeControllers.get(key) !== controller ||
      controller.signal.aborted ||
      !isSessionContextCurrent(sessionSnap)
    ) {
      return;
    }
    if (error instanceof BladeBusinessError && error.code === 48302) {
      item.conflict = true;
      return;
    }
    item.error =
      error instanceof BladeBusinessError
        ? error.message
        : t('commerce.settings.sales.saveFailed');
  } finally {
    if (writeControllers.get(key) === controller) {
      writeControllers.delete(key);
      item.submitting = false;
    }
  }
};

const saveAll = async () => {
  if (!props.canEdit || loading.value || saving.value) return;
  const targets = items.value.filter(item => isItemDirty(item) && !item.conflict);
  await Promise.all(targets.map(item => saveItem(item)));
};

watch(
  [() => user.tenantId, () => user.userInfo?.userId, () => user.sessionGeneration],
  () => {
    clear();
    void load('cached');
  },
  { immediate: true, flush: 'sync' }
);

onScopeDispose(clear);

defineExpose({
  load,
  refreshAuthoritative,
  saveItem,
  saveAll,
  revertItem,
  revertAll,
  items,
  dirtyCount,
  hasConflict,
});
</script>

<style scoped lang="scss">
.sales-switches {
  display: flex;
  flex-direction: column;
  gap: var(--saber-space-4);
  min-width: 0;
}

.sales-ribbon {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: var(--saber-space-3);
  padding: var(--saber-space-3) var(--saber-space-4);
  border: 1px solid var(--saber-border);
  border-radius: var(--saber-radius-surface);
  background: var(--saber-surface);
}

.sales-ribbon__left {
  display: inline-flex;
  align-items: center;
  gap: var(--saber-space-2);
  min-width: 0;
}

.sales-ribbon__dot {
  width: 8px;
  height: 8px;
  border-radius: var(--saber-radius-round);
  flex: 0 0 auto;
}

.sales-ribbon__dot--success {
  background: var(--saber-settings-dot-success);
}

.sales-ribbon__dot--warning {
  background: var(--saber-settings-dot-warning);
}

.sales-ribbon__dot--danger {
  background: var(--saber-settings-dot-danger);
}

.sales-ribbon__status-text {
  font-size: var(--saber-font-size-xs);
  font-weight: 600;
  color: var(--saber-text-primary);
}

.sales-ribbon__meta {
  display: inline-flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--saber-space-2);
  font-size: var(--saber-font-size-xs);
  color: var(--saber-text-tertiary);
}

.sales-switches__head {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: var(--saber-space-2);
}

.sales-switches__title-group {
  display: inline-flex;
  align-items: center;
  gap: var(--saber-space-2);
}

.sales-switches__title {
  margin: 0;
  font-size: var(--saber-font-size-md);
  font-weight: 600;
  color: var(--saber-text-primary);
}

.sales-switches__count {
  display: inline-flex;
  align-items: center;
  padding: 0 var(--saber-space-2);
  border: 1px solid var(--saber-border);
  border-radius: var(--saber-radius-round);
  background: var(--saber-surface-muted);
  color: var(--saber-text-secondary);
  font-size: var(--saber-font-size-xs);
  line-height: var(--saber-line-height-relaxed);
}

.sales-switches__hint {
  font-size: var(--saber-font-size-xs);
  color: var(--saber-text-tertiary);
}

.sales-switches__skeleton,
.sales-switches__empty {
  padding: var(--saber-space-5);
  border: 1px solid var(--saber-border);
  border-radius: var(--saber-radius-surface);
  background: var(--saber-surface);
}

.sales-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: var(--saber-space-4);
  align-items: stretch;
}

.sales-card {
  display: flex;
  flex-direction: column;
  justify-content: space-between;
  gap: var(--saber-space-4);
  min-width: 0;
  padding: var(--saber-space-5);
  border: 1px solid var(--saber-border);
  border-radius: var(--saber-radius-surface);
  background: var(--saber-surface);
  transition:
    border-color var(--saber-motion-fast) ease,
    box-shadow var(--saber-motion-fast) ease;

  &:hover {
    border-color: var(--saber-settings-accent-border);
  }
}

.sales-card--dirty {
  border-color: var(--saber-settings-dirty-border);
  box-shadow: var(--saber-settings-dirty-shadow);
}

.sales-card--conflict {
  border-color: var(--saber-settings-danger-border);
}

.sales-card--bridge {
  border-style: dashed;
}

.sales-card__top {
  display: flex;
  flex-direction: column;
  gap: var(--saber-space-4);
  min-width: 0;
}

.sales-card__header {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: var(--saber-space-3);
}

.sales-card__identity {
  display: flex;
  align-items: flex-start;
  gap: var(--saber-space-3);
  min-width: 0;
  flex: 1 1 auto;
}

.sales-card__icon {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 38px;
  height: 38px;
  flex: 0 0 auto;
  border: 1px solid var(--saber-settings-accent-border);
  border-radius: var(--saber-radius-surface);
  background: var(--saber-settings-accent-soft);
  color: var(--saber-settings-accent-text);
  font-size: var(--saber-font-size-lg);
}

.sales-card__icon--success {
  border-color: var(--saber-settings-success-border);
  background: var(--saber-settings-success-soft);
  color: var(--saber-settings-success-text);
}

.sales-card__icon--muted {
  border-color: var(--saber-border);
  background: var(--saber-surface-muted);
  color: var(--saber-text-tertiary);
}

.sales-card__heading {
  display: flex;
  flex-direction: column;
  gap: var(--saber-space-1);
  min-width: 0;
}

.sales-card__title-row {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--saber-space-2);
}

.sales-card__name {
  margin: 0;
  font-size: var(--saber-font-size-base);
  font-weight: 600;
  color: var(--saber-text-primary);
  line-height: var(--saber-line-height-tight);
}

.sales-pill {
  display: inline-flex;
  align-items: center;
  padding: 0 var(--saber-space-2);
  border: 1px solid var(--saber-border);
  border-radius: var(--saber-radius-round);
  font-size: var(--saber-font-size-xs);
  font-weight: 500;
  line-height: var(--saber-line-height-relaxed);
  white-space: nowrap;
}

.sales-pill--success {
  background: var(--saber-settings-success-soft);
  border-color: var(--saber-settings-success-border);
  color: var(--saber-settings-success-text);
}

.sales-pill--warning {
  background: var(--saber-settings-unsaved-bg);
  border-color: var(--saber-settings-unsaved-border);
  color: var(--saber-settings-unsaved-text);
  font-weight: 600;
}

.sales-pill--muted {
  background: var(--saber-surface-muted);
  border-color: var(--saber-border);
  color: var(--saber-text-secondary);
}

.sales-card__desc {
  margin: 0;
  font-size: var(--saber-font-size-xs);
  color: var(--saber-text-secondary);
  line-height: var(--saber-line-height-normal);
}

.sales-card__switch {
  flex: 0 0 auto;
}

.sales-matrix {
  display: flex;
  flex-direction: column;
  gap: var(--saber-space-2);
  padding: var(--saber-space-3);
  border: 1px solid var(--saber-border);
  border-radius: var(--saber-radius-control);
  background: var(--saber-settings-matrix-surface);
}

.sales-matrix__title {
  font-size: var(--saber-font-size-xs);
  font-weight: 500;
  color: var(--saber-text-secondary);
}

.sales-matrix__grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: var(--saber-space-2);
}

.sales-matrix__cell {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--saber-space-2);
  min-width: 0;
  padding: var(--saber-space-2) var(--saber-space-3);
  border: 1px solid var(--saber-border);
  border-radius: var(--saber-radius-control);
  background: var(--saber-settings-matrix-cell-surface);
  font-size: var(--saber-font-size-xs);
}

.sales-matrix__label {
  color: var(--saber-text-secondary);
  white-space: nowrap;
}

.sales-matrix__value {
  padding: 0 var(--saber-space-1);
  border: 1px solid transparent;
  border-radius: var(--saber-radius-xs);
  font-weight: 500;
  line-height: var(--saber-line-height-normal);
  text-align: right;
}

.sales-matrix__value--positive {
  background: var(--saber-settings-matrix-positive-bg);
  border-color: var(--saber-settings-matrix-positive-border);
  color: var(--saber-settings-matrix-positive-text);
}

.sales-matrix__value--accent {
  background: var(--saber-settings-matrix-accent-bg);
  border-color: var(--saber-settings-matrix-accent-border);
  color: var(--saber-settings-matrix-accent-text);
}

.sales-matrix__value--warning {
  background: var(--saber-settings-matrix-warning-bg);
  border-color: var(--saber-settings-matrix-warning-border);
  color: var(--saber-settings-matrix-warning-text);
}

.sales-matrix__value--muted {
  background: var(--saber-settings-matrix-muted-bg);
  border-color: var(--saber-settings-matrix-muted-border);
  color: var(--saber-settings-matrix-muted-text);
}

.sales-matrix__fallback-text {
  font-size: var(--saber-font-size-xs);
  color: var(--saber-text-secondary);
  line-height: var(--saber-line-height-normal);
}

.sales-card__footer {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: var(--saber-space-2);
  padding-top: var(--saber-space-3);
  border-top: 1px solid var(--saber-border);
}

.sales-card__meta {
  display: inline-flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--saber-space-2);
  min-width: 0;
  font-size: var(--saber-font-size-xs);
  color: var(--saber-text-tertiary);
}

.sales-card__key-btn {
  display: inline-flex;
  align-items: center;
  gap: var(--saber-space-1);
  max-width: 100%;
  padding: 0;
  border: 0;
  background: transparent;
  color: var(--saber-text-secondary);
  font-size: var(--saber-font-size-xs);
  cursor: pointer;

  &:hover {
    color: var(--el-color-primary);
  }
}

.sales-card__key-text {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.sales-card__copy-icon {
  flex: 0 0 auto;
}

.sales-card__actions {
  display: inline-flex;
  align-items: center;
  gap: var(--saber-space-2);

  .el-button + .el-button {
    margin-left: 0;
  }
}

.sales-card__footer-hint {
  font-size: var(--saber-font-size-xs);
  color: var(--saber-text-tertiary);
}

.sales-bridge__stats {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: var(--saber-space-2);
}

.sales-bridge__stat {
  display: flex;
  flex-direction: column;
  gap: var(--saber-space-1);
  padding: var(--saber-space-3);
  border: 1px solid var(--saber-border);
  border-radius: var(--saber-radius-control);
  background: var(--saber-settings-matrix-surface);
  min-width: 0;
}

.sales-bridge__stat-label {
  font-size: var(--saber-font-size-xs);
  color: var(--saber-text-tertiary);
}

.sales-bridge__stat-value {
  font-size: var(--saber-font-size-sm);
  font-weight: 600;
  color: var(--saber-text-primary);
}

.sales-bridge__stat-value--success {
  color: var(--saber-settings-success-text);
}

.sales-bridge__cta {
  padding: 0;
  font-weight: 500;
}

@media (max-width: 1120px) {
  .sales-grid {
    grid-template-columns: minmax(0, 1fr);
  }
}

@media (max-width: 640px) {
  .sales-card {
    padding: var(--saber-space-4);
  }

  .sales-matrix__grid,
  .sales-bridge__stats {
    grid-template-columns: minmax(0, 1fr);
  }
}
</style>
