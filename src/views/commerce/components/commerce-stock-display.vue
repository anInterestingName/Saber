<template>
  <div class="stock-display">
    <div class="stock-display__grid">
      <!-- 左侧库存展示策略配置卡 -->
      <section
        class="stock-editor-card"
        :class="{
          'stock-editor-card--dirty': policyDirty && !policyConflict,
          'stock-editor-card--conflict': policyConflict,
        }"
      >
        <header class="stock-editor-card__header">
          <div class="stock-editor-card__title-row">
            <h2 class="stock-editor-card__title">{{ t('commerce.settings.stockDisplay.title') }}</h2>
            <span class="stock-pill stock-pill--mono saber-mono">
              {{ t('commerce.settings.stockDisplay.lockVersionBadge', { version: lockVersion }) }}
            </span>
            <span
              class="stock-pill"
              :class="policyDirty ? 'stock-pill--warning' : 'stock-pill--success'"
            >
              {{
                t(
                  policyDirty
                    ? 'commerce.settings.stockDisplay.unsavedBadge'
                    : 'commerce.settings.stockDisplay.syncedBadge'
                )
              }}
            </span>
            <el-tooltip
              v-if="!canEdit"
              :content="t('commerce.settings.stockDisplay.readOnlyHint')"
              placement="top"
            >
              <status-tag tone="neutral" :label="t('common.readOnly')" />
            </el-tooltip>
          </div>
          <p class="stock-editor-card__desc">{{ t('commerce.settings.stockDisplay.desc') }}</p>
        </header>

        <el-result
          v-if="policyLoadError"
          status="error"
          :title="t('commerce.settings.stockDisplay.loadFailed')"
          :sub-title="t('common.loadFailedHint')"
        >
          <template #extra>
            <el-button type="primary" :loading="policyLoading" @click="loadPolicy">
              {{ t('common.reload') }}
            </el-button>
          </template>
        </el-result>

        <template v-else>
          <div v-loading="policyLoading" class="stock-editor-card__body">
          <!-- 展示模式选择卡 -->
          <div class="stock-field">
            <span class="stock-field__label">{{ t('commerce.settings.stockDisplay.modeLabel') }}</span>
            <div
              class="stock-mode-grid"
              role="radiogroup"
              :aria-label="t('commerce.settings.stockDisplay.modeAriaLabel')"
            >
              <button
                v-for="option in modeOptions"
                :key="option.value"
                type="button"
                role="radio"
                class="stock-mode-card"
                :class="{
                  'is-selected': draftMode === option.value,
                  'is-readonly': !canEdit,
                }"
                :aria-checked="draftMode === option.value"
                :disabled="controlsDisabled"
                @click="selectMode(option.value)"
              >
                <div class="stock-mode-card__top">
                  <span class="stock-mode-card__title-group">
                    <span
                      class="stock-mode-card__radio"
                      :class="{ 'is-checked': draftMode === option.value }"
                      aria-hidden="true"
                    />
                    <span class="stock-mode-card__title">{{ option.title }}</span>
                  </span>
                  <span
                    class="stock-pill"
                    :class="option.value === 'level' ? 'stock-pill--accent' : ''"
                  >
                    {{ option.badge }}
                  </span>
                </div>
                <p class="stock-mode-card__desc">{{ option.desc }}</p>
              </button>
            </div>
          </div>

          <!-- 低库存阈值输入与动态三档区间 -->
          <div class="stock-field">
            <div class="stock-field__label-row">
              <label class="stock-field__label" for="stock-low-threshold-input">
                {{ t('commerce.settings.stockDisplay.thresholdLabel') }}
              </label>
              <span class="stock-field__range saber-mono">
                {{ MIN_LOW_STOCK_THRESHOLD }} ~ {{ formatPoints(MAX_LOW_STOCK_THRESHOLD) }}
              </span>
            </div>

            <div class="stock-threshold-control">
              <el-input-number
                id="stock-low-threshold-input"
                v-model="draftThreshold"
                :min="MIN_LOW_STOCK_THRESHOLD"
                :max="MAX_LOW_STOCK_THRESHOLD"
                :step="1"
                :precision="0"
                :step-strictly="true"
                :disabled="controlsDisabled"
                controls-position="right"
              />
              <span class="stock-threshold-control__unit">
                {{ t('commerce.settings.stockDisplay.thresholdUnit') }}
              </span>
            </div>

            <p v-if="!thresholdValid" class="stock-field__error" role="alert">
              {{
                t('commerce.settings.stockDisplay.thresholdInvalid', {
                  min: MIN_LOW_STOCK_THRESHOLD,
                  max: formatPoints(MAX_LOW_STOCK_THRESHOLD),
                })
              }}
            </p>
            <p v-else class="stock-field__hint">
              {{
                t('commerce.settings.stockDisplay.thresholdHint', {
                  min: MIN_LOW_STOCK_THRESHOLD,
                  max: formatPoints(MAX_LOW_STOCK_THRESHOLD),
                  default: DEFAULT_LOW_STOCK_THRESHOLD,
                })
              }}
            </p>

            <!-- 动态三档区间说明 -->
            <div class="stock-tier-rules">
              <div class="stock-tier-rules__title">
                {{ t('commerce.settings.stockDisplay.tierRulesTitle') }}
              </div>
              <div class="stock-tier-rules__grid">
                <div
                  v-for="tier in tierRules"
                  :key="tier.key"
                  class="stock-tier-item"
                  :class="`stock-tier-item--${tier.tone}`"
                >
                  <div class="stock-tier-item__range saber-mono">
                    <span class="stock-tier-item__dot" :class="`stock-tier-item__dot--${tier.tone}`" />
                    <span>{{ tier.range }}</span>
                  </div>
                  <span class="stock-tier-item__outcome">{{ tier.outcome }}</span>
                </div>
              </div>
            </div>
          </div>
        </div>

        <!-- 作用范围说明条 -->
        <div class="stock-scope">
          <span class="stock-scope__tag">
            {{ t('commerce.settings.stockDisplay.scopeTag') }}
          </span>
          <span class="stock-scope__text">
            {{ t('commerce.settings.stockDisplay.scopeHint') }}
          </span>
        </div>

          <inline-hint
            v-if="policyConflict"
            tone="danger"
            compact
            :text="t('commerce.settings.stockDisplay.conflictAlert')"
            :action-text="t('commerce.settings.stockDisplay.reloadLatestBtn')"
            :action-loading="policyLoading"
            @action="loadPolicy"
          />

          <!-- 底部动作栏 -->
          <footer v-if="canEdit" class="stock-editor-card__footer">
            <el-button
              link
              :disabled="controlsDisabled || isAtDefaults"
              @click="restoreDefaultDraft"
            >
              {{ t('commerce.settings.stockDisplay.restoreDefaultBtn') }}
            </el-button>

            <div class="stock-editor-card__buttons">
              <el-button
                v-if="policyDirty"
                :disabled="policyLoading || policySaving"
                @click="resetDraft"
              >
                {{ t('commerce.settings.stockDisplay.resetBtn') }}
              </el-button>
              <el-button
                type="primary"
                :disabled="!canSubmit"
                :loading="policySaving"
                @click="submitPolicy"
              >
                {{ t('commerce.settings.stockDisplay.saveBtn') }}
              </el-button>
            </div>
          </footer>
        </template>
      </section>

      <!-- 右侧吸顶买家端三档实时预览 -->
      <aside
        class="stock-preview-card"
        :aria-label="t('commerce.settings.stockDisplay.preview.title')"
      >
        <header class="stock-preview-card__header">
          <div class="stock-preview-card__title-group">
            <span class="stock-preview-card__dot" aria-hidden="true" />
            <h3 class="stock-preview-card__title">
              {{ t('commerce.settings.stockDisplay.preview.title') }}
            </h3>
          </div>
          <span
            class="stock-pill"
            :class="draftMode === 'level' ? 'stock-pill--accent' : 'stock-pill--success'"
          >
            {{
              t(
                draftMode === 'level'
                  ? 'commerce.settings.stockDisplay.preview.modeLevelTag'
                  : 'commerce.settings.stockDisplay.preview.modeExactTag'
              )
            }}
          </span>
        </header>

        <p class="stock-preview-card__subtitle saber-mono">
          {{
            t('commerce.settings.stockDisplay.preview.subtitle', {
              threshold: formatPoints(effectiveDraftThreshold),
            })
          }}
        </p>

        <div class="stock-preview-stage">
          <article
            v-for="sample in previewSamples"
            :key="sample.key"
            class="stock-preview-item"
            :class="{ 'stock-preview-item--muted': sample.key === 'out' }"
          >
            <div class="stock-preview-item__head">
              <div class="stock-preview-item__meta">
                <div class="stock-preview-item__name">{{ sample.name }}</div>
                <div class="stock-preview-item__stock saber-mono">
                  {{
                    t('commerce.settings.stockDisplay.preview.actualStockNote', {
                      count: formatPoints(sample.stock),
                    })
                  }}
                </div>
              </div>
              <span class="stock-preview-item__price saber-mono">
                {{ t('commerce.settings.stockDisplay.preview.samplePrice') }}
              </span>
            </div>

            <div class="stock-preview-item__slots">
              <div class="stock-preview-slot">
                <span class="stock-preview-slot__label">
                  {{ t('commerce.settings.stockDisplay.preview.cardSlotLabel') }}
                </span>
                <el-tag
                  :type="sample.tag.type"
                  size="small"
                  :effect="sample.tag.type === 'danger' ? 'plain' : 'light'"
                >
                  {{ sample.tag.label }}
                </el-tag>
              </div>

              <div class="stock-preview-slot">
                <span class="stock-preview-slot__label">
                  {{ t('commerce.settings.stockDisplay.preview.modalSlotLabel') }}
                </span>
                <el-tag :type="sample.tag.type" size="small" effect="plain">
                  {{ sample.tag.label }}
                </el-tag>
              </div>
            </div>
          </article>
        </div>

        <p class="stock-preview-card__note">
          {{
            t(
              draftMode === 'level'
                ? 'commerce.settings.stockDisplay.preview.levelPrivacyNote'
                : 'commerce.settings.stockDisplay.preview.exactLimitNote'
            )
          }}
        </p>
      </aside>
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue';
import { useI18n } from 'vue-i18n';
import { BladeBusinessError } from '@/axios';
import {
  getShopPolicy,
  saveShopStockDisplayPolicy,
  type ShopPolicy,
  type StockDisplayMode,
} from '@/api/commerce/settings';
import InlineHint from '@/components/inline-hint/main.vue';
import StatusTag from '@/components/status-tag/main.vue';
import { useUserStore } from '@/store/user';
import {
  notifyConflictReload,
  showErrorMessage,
  showInfoMessage,
  showSuccessMessage,
} from '@/utils/feedback';
import { getAuthSession, isSessionCurrent } from '@/utils/session';
import { versionConflict } from '../adminSupport';
import {
  DEFAULT_LOW_STOCK_THRESHOLD,
  DEFAULT_STOCK_DISPLAY_MODE,
  MAX_LOW_STOCK_THRESHOLD,
  MIN_LOW_STOCK_THRESHOLD,
  formatCardStockTagByPolicy,
  formatPoints,
  normalizeLowStockThreshold,
  normalizeStockDisplayMode,
  type CardStockTagMeta,
} from '../selfServicePresentation';

export interface StockDisplaySummary {
  loaded: boolean;
  loading: boolean;
  saving: boolean;
  dirty: boolean;
  mode: StockDisplayMode;
  threshold: number;
  lockVersion: string;
  hasConflict: boolean;
}

export interface StockPreviewSample {
  key: 'sufficient' | 'low' | 'out';
  name: string;
  stock: number;
  tag: CardStockTagMeta;
}

interface SessionSnapshot {
  tenantId: string | undefined;
  userId: string | undefined;
  sessionGeneration: string | undefined;
  authGeneration: string | undefined;
}

const SUFFICIENT_SAMPLE_BASE = 24;
const LOW_SAMPLE_BASE = 3;

const props = defineProps<{
  canEdit: boolean;
}>();

const emit = defineEmits<{
  'update:summary': [summary: StockDisplaySummary];
  saved: [policy: ShopPolicy];
}>();

const { t } = useI18n();
const user = useUserStore();

const policyLoading = ref(false);
const policyLoaded = ref(false);
const policySaving = ref(false);
const policyLoadError = ref(false);
const policyConflict = ref(false);

const savedMode = ref<StockDisplayMode>(DEFAULT_STOCK_DISPLAY_MODE);
const savedThreshold = ref<number>(DEFAULT_LOW_STOCK_THRESHOLD);
const lockVersion = ref('0');

const draftMode = ref<StockDisplayMode>(DEFAULT_STOCK_DISPLAY_MODE);
const draftThreshold = ref<number | undefined>(DEFAULT_LOW_STOCK_THRESHOLD);

let loadSeq = 0;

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

const isThresholdValidValue = (value: number | null | undefined): value is number =>
  typeof value === 'number' &&
  Number.isInteger(value) &&
  value >= MIN_LOW_STOCK_THRESHOLD &&
  value <= MAX_LOW_STOCK_THRESHOLD;

const thresholdValid = computed(() => isThresholdValidValue(draftThreshold.value));

const effectiveDraftThreshold = computed(() =>
  isThresholdValidValue(draftThreshold.value)
    ? draftThreshold.value
    : normalizeLowStockThreshold(savedThreshold.value)
);

const policyDirty = computed(
  () =>
    policyLoaded.value &&
    (draftMode.value !== savedMode.value || draftThreshold.value !== savedThreshold.value)
);

const hasDirtyDraft = () => policyDirty.value;

const isAtDefaults = computed(
  () =>
    draftMode.value === DEFAULT_STOCK_DISPLAY_MODE &&
    draftThreshold.value === DEFAULT_LOW_STOCK_THRESHOLD
);

const controlsDisabled = computed(
  () =>
    !props.canEdit ||
    !policyLoaded.value ||
    policyLoadError.value ||
    policyLoading.value ||
    policySaving.value
);

const canSubmit = computed(
  () =>
    !controlsDisabled.value &&
    policyDirty.value &&
    thresholdValid.value &&
    !policyConflict.value
);

const modeOptions = computed(() => [
  {
    value: 'exact' as const,
    title: t('commerce.settings.stockDisplay.modeOptions.exact.title'),
    badge: t('commerce.settings.stockDisplay.modeOptions.exact.badge'),
    desc: t('commerce.settings.stockDisplay.modeOptions.exact.desc'),
  },
  {
    value: 'level' as const,
    title: t('commerce.settings.stockDisplay.modeOptions.level.title'),
    badge: t('commerce.settings.stockDisplay.modeOptions.level.badge'),
    desc: t('commerce.settings.stockDisplay.modeOptions.level.desc'),
  },
]);

const tierRules = computed(() => {
  const threshold = effectiveDraftThreshold.value;
  const formattedThreshold = formatPoints(threshold);
  const isLevel = draftMode.value === 'level';
  return [
    {
      key: 'out',
      tone: 'danger' as const,
      range: t('commerce.settings.stockDisplay.tierOutOfStockRange'),
      outcome: t('commerce.shop.stockZero'),
    },
    {
      key: 'low',
      tone: 'warning' as const,
      range:
        threshold === 1
          ? t('commerce.settings.stockDisplay.tierLowRangeSingle')
          : t('commerce.settings.stockDisplay.tierLowRange', { threshold: formattedThreshold }),
      outcome: isLevel
        ? t('commerce.shop.stockLevelLow')
        : t('commerce.settings.stockDisplay.tierExactLowSample'),
    },
    {
      key: 'sufficient',
      tone: 'success' as const,
      range: t('commerce.settings.stockDisplay.tierSufficientRange', {
        threshold: formattedThreshold,
      }),
      outcome: isLevel
        ? t('commerce.shop.stockLevelSufficient')
        : t('commerce.settings.stockDisplay.tierExactSufficientSample'),
    },
  ];
});

const previewSamples = computed<StockPreviewSample[]>(() => {
  const threshold = effectiveDraftThreshold.value;
  const sufficientStock = Math.max(SUFFICIENT_SAMPLE_BASE, threshold + 1);
  const lowStock = Math.min(LOW_SAMPLE_BASE, threshold);
  return [
    {
      key: 'sufficient',
      name: t('commerce.settings.stockDisplay.preview.sampleSufficientName'),
      stock: sufficientStock,
      tag: formatCardStockTagByPolicy(sufficientStock, draftMode.value, threshold),
    },
    {
      key: 'low',
      name: t('commerce.settings.stockDisplay.preview.sampleLowName'),
      stock: lowStock,
      tag: formatCardStockTagByPolicy(lowStock, draftMode.value, threshold),
    },
    {
      key: 'out',
      name: t('commerce.settings.stockDisplay.preview.sampleOutOfStockName'),
      stock: 0,
      tag: formatCardStockTagByPolicy(0, draftMode.value, threshold),
    },
  ];
});

const summaryState = computed<StockDisplaySummary>(() => ({
  loaded: policyLoaded.value,
  loading: policyLoading.value,
  saving: policySaving.value,
  dirty: policyDirty.value,
  mode: savedMode.value,
  threshold: savedThreshold.value,
  lockVersion: lockVersion.value,
  hasConflict: policyConflict.value,
}));

watch(summaryState, value => emit('update:summary', value), { immediate: true });

const selectMode = (mode: StockDisplayMode) => {
  if (controlsDisabled.value) return;
  draftMode.value = mode;
};

const loadPolicy = async () => {
  const seq = ++loadSeq;
  const sessionSnap = captureSessionContext();
  policyLoading.value = true;
  policyLoadError.value = false;
  policyConflict.value = false;
  try {
    const res = await getShopPolicy();
    if (seq !== loadSeq || !isSessionContextCurrent(sessionSnap)) return;
    savedMode.value = normalizeStockDisplayMode(res?.stock_display_mode);
    savedThreshold.value = normalizeLowStockThreshold(res?.low_stock_threshold);
    lockVersion.value = res?.lock_version ?? '0';
    draftMode.value = savedMode.value;
    draftThreshold.value = savedThreshold.value;
    policyLoaded.value = true;
  } catch {
    if (seq !== loadSeq || !isSessionContextCurrent(sessionSnap)) return;
    policyLoadError.value = true;
  } finally {
    if (seq === loadSeq) {
      policyLoading.value = false;
    }
  }
};

const restoreDefaultDraft = () => {
  if (controlsDisabled.value) return;
  draftMode.value = DEFAULT_STOCK_DISPLAY_MODE;
  draftThreshold.value = DEFAULT_LOW_STOCK_THRESHOLD;
  showInfoMessage(t('commerce.settings.stockDisplay.restoredDefaultToast'));
};

const resetDraft = () => {
  if (policyLoading.value || policySaving.value) return;
  draftMode.value = savedMode.value;
  draftThreshold.value = savedThreshold.value;
  policyConflict.value = false;
  showSuccessMessage(t('commerce.settings.stockDisplay.revertedToast'));
};

const submitPolicy = async () => {
  if (!canSubmit.value || !isThresholdValidValue(draftThreshold.value)) return;
  const sessionSnap = captureSessionContext();
  const submittedMode = normalizeStockDisplayMode(draftMode.value);
  const submittedThreshold = draftThreshold.value;
  policySaving.value = true;
  try {
    const res = await saveShopStockDisplayPolicy({
      stock_display_mode: submittedMode,
      low_stock_threshold: submittedThreshold,
      lock_version: lockVersion.value,
    });
    if (!isSessionContextCurrent(sessionSnap)) return;
    savedMode.value = normalizeStockDisplayMode(res?.stock_display_mode ?? submittedMode);
    savedThreshold.value = normalizeLowStockThreshold(
      res?.low_stock_threshold ?? submittedThreshold
    );
    lockVersion.value = res?.lock_version ?? lockVersion.value;
    draftMode.value = savedMode.value;
    draftThreshold.value = savedThreshold.value;
    policyLoaded.value = true;
    policyConflict.value = false;
    showSuccessMessage(
      t('commerce.settings.stockDisplay.savedWithVersionToast', { version: lockVersion.value })
    );
    const latestPolicy: ShopPolicy = {
      ...(res ?? ({} as ShopPolicy)),
      lock_version: lockVersion.value,
      stock_display_mode: savedMode.value,
      low_stock_threshold: savedThreshold.value,
    };
    emit('saved', latestPolicy);
  } catch (error) {
    if (!isSessionContextCurrent(sessionSnap)) return;
    if (versionConflict(error)) {
      policyConflict.value = true;
      void notifyConflictReload({
        title: t('common.conflictTitle'),
        message: t('commerce.settings.stockDisplay.conflictAlert'),
        reloadLabel: t('commerce.settings.stockDisplay.reloadLatestBtn'),
        onReload: loadPolicy,
      });
      return;
    }
    showErrorMessage(
      error instanceof BladeBusinessError
        ? error.message
        : t('commerce.settings.stockDisplay.saveFailed')
    );
  } finally {
    policySaving.value = false;
  }
};

const syncPolicySnapshot = (policy?: Partial<ShopPolicy> | null) => {
  if (!policy || policyDirty.value || policySaving.value) return;
  loadSeq += 1;
  policyLoading.value = false;
  if (policy.stock_display_mode !== undefined) {
    savedMode.value = normalizeStockDisplayMode(policy.stock_display_mode);
    draftMode.value = savedMode.value;
  }
  if (policy.low_stock_threshold !== undefined) {
    savedThreshold.value = normalizeLowStockThreshold(policy.low_stock_threshold);
    draftThreshold.value = savedThreshold.value;
  }
  if (typeof policy.lock_version === 'string' && policy.lock_version !== '') {
    lockVersion.value = policy.lock_version;
  }
  policyLoaded.value = true;
  policyConflict.value = false;
  policyLoadError.value = false;
};

watch(
  () => [props.canEdit, user.tenantId, user.userInfo?.userId, user.sessionGeneration] as const,
  ([, tenantId, userId, generation], [, prevTenantId, prevUserId, prevGeneration]) => {
    if (tenantId !== prevTenantId || userId !== prevUserId || generation !== prevGeneration) {
      savedMode.value = DEFAULT_STOCK_DISPLAY_MODE;
      savedThreshold.value = DEFAULT_LOW_STOCK_THRESHOLD;
      draftMode.value = DEFAULT_STOCK_DISPLAY_MODE;
      draftThreshold.value = DEFAULT_LOW_STOCK_THRESHOLD;
      lockVersion.value = '0';
      policyLoaded.value = false;
      policyConflict.value = false;
      policyLoadError.value = false;
      void loadPolicy();
      return;
    }
    if (!policyLoaded.value && !policyLoading.value) {
      void loadPolicy();
    }
  }
);

onMounted(() => {
  void loadPolicy();
});

defineExpose({
  loadPolicy,
  submitPolicy,
  resetDraft,
  restoreDefaultDraft,
  syncPolicySnapshot,
  hasDirtyDraft,
  selectMode,
  draftMode,
  draftThreshold,
  savedMode,
  savedThreshold,
  lockVersion,
  policyLoaded,
  policyLoadError,
  policyConflict,
  policyDirty,
  controlsDisabled,
  canSubmit,
  thresholdValid,
  previewSamples,
});
</script>

<style scoped lang="scss">
.stock-display {
  display: flex;
  flex-direction: column;
  gap: var(--saber-space-4);
  min-width: 0;
}

.stock-display__grid {
  display: grid;
  grid-template-columns: minmax(0, 1.25fr) minmax(320px, 0.95fr);
  gap: var(--saber-space-5);
  align-items: start;
}

.stock-editor-card,
.stock-preview-card {
  display: flex;
  flex-direction: column;
  gap: var(--saber-space-4);
  min-width: 0;
  padding: var(--saber-space-5);
  border: 1px solid var(--saber-border);
  border-radius: var(--saber-radius-surface);
  background: var(--saber-surface);
}

.stock-editor-card--dirty {
  border-color: var(--saber-settings-dirty-border);
  box-shadow: var(--saber-settings-dirty-shadow);
}

.stock-editor-card--conflict {
  border-color: var(--saber-settings-danger-border);
}

.stock-editor-card__header {
  display: flex;
  flex-direction: column;
  gap: var(--saber-space-1);
}

.stock-editor-card__title-row {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--saber-space-2);
}

.stock-editor-card__title {
  margin: 0;
  font-size: var(--saber-font-size-md);
  font-weight: 600;
  color: var(--saber-text-primary);
}

.stock-editor-card__desc {
  margin: 0;
  font-size: var(--saber-font-size-xs);
  color: var(--saber-text-secondary);
  line-height: var(--saber-line-height-normal);
}

.stock-pill {
  display: inline-flex;
  align-items: center;
  padding: 0 var(--saber-space-2);
  border: 1px solid var(--saber-border);
  border-radius: var(--saber-radius-round);
  background: var(--saber-surface-muted);
  color: var(--saber-text-secondary);
  font-size: var(--saber-font-size-xs);
  font-weight: 500;
  line-height: var(--saber-line-height-relaxed);
  white-space: nowrap;
}

.stock-pill--success {
  background: var(--saber-surface-muted);
  border-color: transparent;
  color: var(--saber-status-success-text);
}

.stock-pill--warning {
  background: var(--saber-settings-unsaved-bg);
  border-color: transparent;
  color: var(--saber-settings-unsaved-text);
  font-weight: 600;
}

.stock-pill--accent {
  background: var(--saber-settings-accent-soft);
  border-color: transparent;
  color: var(--saber-settings-accent-text);
}

.stock-editor-card__body {
  display: flex;
  flex-direction: column;
  gap: var(--saber-space-5);
}

.stock-field {
  display: flex;
  flex-direction: column;
  gap: var(--saber-space-2);
}

.stock-field__label-row {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: var(--saber-space-2);
}

.stock-field__label {
  font-size: var(--saber-font-size-xs);
  font-weight: 600;
  color: var(--saber-text-primary);
}

.stock-field__range {
  font-size: var(--saber-font-size-xs);
  color: var(--saber-text-tertiary);
}

.stock-field__hint {
  margin: 0;
  font-size: var(--saber-font-size-xs);
  color: var(--saber-text-tertiary);
  line-height: var(--saber-line-height-normal);
}

.stock-field__error {
  margin: 0;
  font-size: var(--saber-font-size-xs);
  color: var(--saber-settings-danger-text);
  line-height: var(--saber-line-height-normal);
}

.stock-mode-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: var(--saber-space-3);
}

.stock-mode-card {
  display: flex;
  flex-direction: column;
  gap: var(--saber-space-2);
  padding: var(--saber-space-3);
  border: 1px solid var(--saber-border);
  border-radius: var(--saber-radius-control);
  background: var(--saber-surface-muted);
  color: var(--saber-text-primary);
  text-align: left;
  cursor: pointer;
  transition:
    border-color var(--saber-motion-fast) ease,
    background-color var(--saber-motion-fast) ease;

  &:hover:not(:disabled) {
    border-color: var(--saber-settings-accent-border);
    background: var(--saber-surface);
  }

  &.is-selected {
    border-color: var(--el-color-primary);
    background: var(--saber-settings-accent-soft);
  }

  &:disabled {
    cursor: not-allowed;
    opacity: 0.72;
  }

  &.is-readonly.is-selected {
    opacity: 1;
  }
}

.stock-mode-card__top {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--saber-space-2);
}

.stock-mode-card__title-group {
  display: inline-flex;
  align-items: center;
  gap: var(--saber-space-2);
  min-width: 0;
}

.stock-mode-card__radio {
  width: 14px;
  height: 14px;
  flex: 0 0 auto;
  border: 1px solid var(--saber-border-strong);
  border-radius: var(--saber-radius-round);
  background: var(--saber-surface);
  position: relative;

  &.is-checked {
    border-color: var(--el-color-primary);
    background: var(--el-color-primary);
  }
}

.stock-mode-card__title {
  font-size: var(--saber-font-size-sm);
  font-weight: 600;
  color: var(--saber-text-primary);
}

.stock-mode-card__desc {
  margin: 0;
  font-size: var(--saber-font-size-xs);
  color: var(--saber-text-secondary);
  line-height: var(--saber-line-height-normal);
}

.stock-threshold-control {
  display: inline-flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--saber-space-2);
}

.stock-threshold-control__unit {
  font-size: var(--saber-font-size-xs);
  color: var(--saber-text-secondary);
}

.stock-tier-rules {
  display: flex;
  flex-direction: column;
  gap: var(--saber-space-2);
  padding: var(--saber-space-3);
  border: 1px solid var(--saber-border);
  border-radius: var(--saber-radius-control);
  background: var(--saber-settings-matrix-surface);
}

.stock-tier-rules__title {
  font-size: var(--saber-font-size-xs);
  font-weight: 600;
  color: var(--saber-text-secondary);
}

.stock-tier-rules__grid {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: var(--saber-space-2);
}

.stock-tier-item {
  display: flex;
  flex-direction: column;
  gap: var(--saber-space-1);
  padding: var(--saber-space-2) var(--saber-space-3);
  border: 1px solid var(--saber-border);
  border-radius: var(--saber-radius-xs);
  background: var(--saber-settings-matrix-cell-surface);
}

.stock-tier-item--danger {
  border-color: var(--saber-border);
  border-left: 3px solid var(--saber-status-danger-dot);
  background: var(--saber-status-danger-soft);
}

.stock-tier-item--warning {
  border-color: var(--saber-border);
  border-left: 3px solid var(--saber-status-warning-dot);
  background: var(--saber-status-warning-soft);
}

.stock-tier-item--success {
  border-color: var(--saber-border);
  background: var(--saber-settings-matrix-cell-surface);
}

.stock-tier-item__range {
  display: inline-flex;
  align-items: center;
  gap: var(--saber-space-1);
  font-size: var(--saber-font-size-xs);
  color: var(--saber-text-secondary);
}

.stock-tier-item__dot {
  width: 6px;
  height: 6px;
  border-radius: var(--saber-radius-round);
  flex: 0 0 auto;
}

.stock-tier-item__dot--danger {
  background: var(--saber-settings-dot-danger);
}

.stock-tier-item__dot--warning {
  background: var(--saber-settings-dot-warning);
}

.stock-tier-item__dot--success {
  background: var(--saber-settings-dot-success);
}

.stock-tier-item__outcome {
  font-size: var(--saber-font-size-xs);
  font-weight: 600;
  color: var(--saber-text-primary);
}

.stock-scope {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--saber-space-2);
  padding: var(--saber-space-3);
  border: 1px solid var(--saber-border);
  border-radius: var(--saber-radius-control);
  background: var(--saber-surface-muted);
  font-size: var(--saber-font-size-xs);
}

.stock-scope__tag {
  display: inline-flex;
  align-items: center;
  padding: 0 var(--saber-space-2);
  border: 1px solid var(--saber-border);
  border-radius: var(--saber-radius-xs);
  background: var(--saber-surface);
  color: var(--saber-text-secondary);
  font-weight: 600;
  line-height: var(--saber-line-height-relaxed);
}

.stock-scope__text {
  color: var(--saber-text-secondary);
  line-height: var(--saber-line-height-normal);
  flex: 1 1 220px;
}

.stock-editor-card__footer {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: var(--saber-space-2);
  padding-top: var(--saber-space-3);
  border-top: 1px solid var(--saber-border);
}

.stock-editor-card__buttons {
  display: inline-flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--saber-space-2);

  .el-button + .el-button {
    margin-left: 0;
  }
}

.stock-preview-card {
  position: sticky;
  top: var(--saber-space-4);
}

.stock-preview-card__header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--saber-space-2);
}

.stock-preview-card__title-group {
  display: inline-flex;
  align-items: center;
  gap: var(--saber-space-2);
}

.stock-preview-card__dot {
  width: 8px;
  height: 8px;
  border-radius: var(--saber-radius-round);
  background: var(--saber-settings-dot-success);
  flex: 0 0 auto;
}

.stock-preview-card__title {
  margin: 0;
  font-size: var(--saber-font-size-sm);
  font-weight: 600;
  color: var(--saber-text-primary);
}

.stock-preview-card__subtitle {
  margin: 0;
  font-size: var(--saber-font-size-xs);
  color: var(--saber-text-tertiary);
  line-height: var(--saber-line-height-normal);
}

.stock-preview-stage {
  display: flex;
  flex-direction: column;
  gap: var(--saber-space-3);
  padding: var(--saber-space-4);
  border: 1px solid var(--saber-border);
  border-radius: var(--saber-radius-surface);
  background: var(--saber-settings-preview-stage);
}

.stock-preview-item {
  display: flex;
  flex-direction: column;
  gap: var(--saber-space-3);
  padding: var(--saber-space-3);
  border: 1px solid var(--saber-border);
  border-radius: var(--saber-radius-control);
  background: var(--saber-settings-preview-surface);
  box-shadow: var(--saber-settings-preview-shadow);
}

.stock-preview-item--muted {
  opacity: 0.84;
}

.stock-preview-item__head {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: var(--saber-space-2);
  padding-bottom: var(--saber-space-2);
  border-bottom: 1px solid var(--saber-border);
}

.stock-preview-item__meta {
  display: flex;
  flex-direction: column;
  gap: var(--saber-space-1);
  min-width: 0;
}

.stock-preview-item__name {
  font-size: var(--saber-font-size-xs);
  font-weight: 600;
  color: var(--saber-text-primary);
  overflow-wrap: anywhere;
}

.stock-preview-item__stock {
  font-size: var(--saber-font-size-xs);
  color: var(--saber-text-tertiary);
}

.stock-preview-item__price {
  flex: 0 0 auto;
  font-size: var(--saber-font-size-xs);
  font-weight: 600;
  color: var(--saber-accent-text);
}

.stock-preview-item__slots {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: var(--saber-space-2);
}

.stock-preview-slot {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: var(--saber-space-1);
  padding: var(--saber-space-2);
  border: 1px solid var(--saber-border);
  border-radius: var(--saber-radius-xs);
  background: var(--saber-surface-muted);
}

.stock-preview-slot__label {
  font-size: var(--saber-font-size-xs);
  color: var(--saber-text-secondary);
}

.stock-preview-card__note {
  margin: 0;
  font-size: var(--saber-font-size-xs);
  color: var(--saber-text-tertiary);
  line-height: var(--saber-line-height-normal);
}

@media (max-width: 1120px) {
  .stock-display__grid {
    grid-template-columns: minmax(0, 1fr);
  }

  .stock-preview-card {
    position: static;
  }
}

@media (max-width: 640px) {
  .stock-editor-card,
  .stock-preview-card {
    padding: var(--saber-space-4);
  }

  .stock-mode-grid,
  .stock-tier-rules__grid,
  .stock-preview-item__slots {
    grid-template-columns: minmax(0, 1fr);
  }

  .stock-preview-stage {
    padding: var(--saber-space-3);
  }
}
</style>
