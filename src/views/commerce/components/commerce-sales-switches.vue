<template>
  <div class="sales-switches">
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
        <el-tooltip
          v-if="!canEdit"
          :content="t('commerce.settings.sales.readOnlyAlert')"
          placement="top"
        >
          <status-tag tone="neutral" :label="t('common.readOnly')" />
        </el-tooltip>
        <el-button
          v-if="loadError && items.length > 0"
          link
          type="primary"
          size="small"
          :disabled="loading || saving"
          @click="load('cached')"
        >
          {{ t('commerce.settings.sales.reloadBtn') }}
        </el-button>
      </div>

      <div class="sales-ribbon__meta saber-mono">
        <span v-if="loaded && !loadError">
          {{ t('commerce.settings.syncedLabel') }}
        </span>
        <span v-if="loaded && !loadError && lastSyncAt" aria-hidden="true">·</span>
        <span v-if="lastSyncAt">{{ lastSyncAt }}</span>
      </div>
    </section>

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

    <div v-else-if="loadError && items.length === 0" class="sales-switches__empty">
      <el-result status="error" :title="loadError" :sub-title="t('common.loadFailedHint')">
        <template #extra>
          <el-button type="primary" :disabled="loading || saving" @click="load('cached')">
            {{ t('commerce.settings.sales.reloadBtn') }}
          </el-button>
        </template>
      </el-result>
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

          <inline-hint
            v-if="item.conflict"
            tone="danger"
            compact
            :text="t('commerce.settings.sales.conflictAlert')"
            :action-text="t('commerce.settings.sales.loadAuthoritativeBtn')"
            :action-disabled="loading || saving"
            @action="refreshAuthoritative(item.value.key)"
          />
          <inline-hint v-else-if="item.notice" tone="info" compact :text="item.notice" />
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
            <span>{{ t('commerce.settings.versionBadge', { version: item.value.version }) }}</span>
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

      <!-- 只要具备统一支付查看权限即渲染精简版「统一支付平台」快捷跳转卡 -->
      <article v-if="canViewPayment" class="sales-card sales-card--bridge">
        <div class="sales-card__top">
          <div class="sales-card__header">
            <div class="sales-card__identity">
              <div class="sales-card__icon" aria-hidden="true">
                <el-icon><Connection /></el-icon>
              </div>
              <div class="sales-card__heading">
                <div class="sales-card__title-row">
                  <h3 class="sales-card__name">{{ t('commerce.settings.sales.bridge.title') }}</h3>
                </div>
                <p class="sales-card__desc">{{ t('commerce.settings.sales.bridge.subtitle') }}</p>
              </div>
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
            @click="goToPaymentSettings"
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
import { useRouter } from 'vue-router';
import dayjs from 'dayjs';
import { CircleCheck, Connection, CopyDocument } from '@element-plus/icons-vue';
import { BladeBusinessError } from '@/axios';
import { commerceSettings } from '@/api/commerce/settings';
import type { RuntimeSetting, SettingReadMode } from '@/api/runtimeSettings';
import InlineHint from '@/components/inline-hint/main.vue';
import StatusTag from '@/components/status-tag/main.vue';
import { useUserStore } from '@/store/user';
import { copyWithToast } from '@/utils/clipboard';
import {
  notifyConflictReload,
  showErrorMessage,
  showSuccessMessage,
} from '@/utils/feedback';
import { getAuthSession, isSessionCurrent } from '@/utils/session';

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
  }>(),
  {
    canViewPayment: false,
  }
);

const emit = defineEmits<{
  'update:summary': [summary: SalesSwitchesSummary];
}>();

const { t } = useI18n();
const router = useRouter();
const user = useUserStore();

const goToPaymentSettings = () => {
  void router.push('/commerce/payment-settings');
};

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
  void copyWithToast(key, t('commerce.settings.sales.keyCopied'));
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
    showSuccessMessage(t('commerce.settings.sales.authoritativeRefreshedToast'));
  }
};

const revertItem = (target: SalesSwitchItem | string, silent = false) => {
  const item = resolveItem(target);
  if (!item || loading.value || item.submitting) return;
  item.draftEnabled = item.value.enabled;
  item.error = '';
  item.notice = '';
  if (!silent) {
    showSuccessMessage(t('commerce.settings.sales.revertedToast'));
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
    showSuccessMessage(t('commerce.settings.sales.revertedToast'));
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
    showSuccessMessage(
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
      void notifyConflictReload({
        title: t('common.conflictTitle'),
        message: `${item.value.displayName}: ${t('commerce.settings.sales.conflictAlert')}`,
        reloadLabel: t('commerce.settings.sales.loadAuthoritativeBtn'),
        onReload: () => refreshAuthoritative(item.value.key),
      });
      return;
    }
    item.error =
      error instanceof BladeBusinessError
        ? error.message
        : t('commerce.settings.sales.saveFailed');
    showErrorMessage(item.error);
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
  background: var(--saber-surface-muted);
  border-color: transparent;
  color: var(--saber-status-success-text);
}

.sales-pill--warning {
  background: var(--saber-settings-unsaved-bg);
  border-color: transparent;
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
  background: transparent;
  border-color: transparent;
  color: var(--saber-status-success-text);
}

.sales-matrix__value--accent {
  background: transparent;
  border-color: transparent;
  color: var(--saber-accent-text);
}

.sales-matrix__value--warning {
  background: var(--saber-status-warning-soft);
  border-color: transparent;
  color: var(--saber-status-warning-text);
}

.sales-matrix__value--muted {
  background: transparent;
  border-color: transparent;
  color: var(--saber-text-secondary);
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
    color: var(--saber-accent-text);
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

  .sales-matrix__grid {
    grid-template-columns: minmax(0, 1fr);
  }
}
</style>
