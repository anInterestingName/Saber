<template>
  <div class="shelf-display">
    <div class="shelf-display__grid">
      <!-- 左侧货架展示模式配置卡 -->
      <section
        class="shelf-editor-card"
        :class="{
          'shelf-editor-card--dirty': policyDirty && !policyConflict,
          'shelf-editor-card--conflict': policyConflict,
        }"
      >
        <header class="shelf-editor-card__header">
          <div class="shelf-editor-card__title-row">
            <h2 class="shelf-editor-card__title">
              {{ t('commerce.settings.shelfDisplay.title') }}
            </h2>
            <span class="shelf-pill shelf-pill--mono saber-mono">
              {{ t('commerce.settings.shelfDisplay.lockVersionBadge', { version: lockVersion }) }}
            </span>
            <span
              class="shelf-pill"
              :class="policyDirty ? 'shelf-pill--warning' : 'shelf-pill--success'"
            >
              {{
                t(
                  policyDirty
                    ? 'commerce.settings.shelfDisplay.unsavedBadge'
                    : 'commerce.settings.shelfDisplay.syncedBadge'
                )
              }}
            </span>
            <el-tooltip
              v-if="!canEdit"
              :content="t('commerce.settings.shelfDisplay.readOnlyHint')"
              placement="top"
            >
              <status-tag tone="neutral" :label="t('common.readOnly')" />
            </el-tooltip>
          </div>
          <p class="shelf-editor-card__desc">{{ t('commerce.settings.shelfDisplay.desc') }}</p>
        </header>

        <el-result
          v-if="policyLoadError"
          status="error"
          :title="t('commerce.settings.shelfDisplay.loadFailed')"
          :sub-title="t('common.loadFailedHint')"
        >
          <template #extra>
            <el-button type="primary" :loading="policyLoading" @click="loadPolicy">
              {{ t('common.reload') }}
            </el-button>
          </template>
        </el-result>

        <template v-else>
          <div v-loading="policyLoading" class="shelf-editor-card__body">
            <!-- 展示模式切换卡 -->
            <div class="shelf-field">
              <span class="shelf-field__label">
                {{ t('commerce.settings.shelfDisplay.modeLabel') }}
              </span>
              <div
                class="shelf-mode-grid"
                role="radiogroup"
                :aria-label="t('commerce.settings.shelfDisplay.modeAriaLabel')"
              >
                <button
                  v-for="option in modeOptions"
                  :key="option.value"
                  type="button"
                  role="radio"
                  class="shelf-mode-card"
                  :class="{
                    'is-selected': draftMode === option.value,
                    'is-readonly': !canEdit,
                  }"
                  :aria-checked="draftMode === option.value"
                  :disabled="controlsDisabled"
                  @click="selectMode(option.value)"
                >
                  <div class="shelf-mode-card__top">
                    <span class="shelf-mode-card__title-group">
                      <span
                        class="shelf-mode-card__radio"
                        :class="{ 'is-checked': draftMode === option.value }"
                        aria-hidden="true"
                      />
                      <span class="shelf-mode-card__title">{{ option.title }}</span>
                    </span>
                    <span
                      class="shelf-pill"
                      :class="option.value === 'grouped' ? 'shelf-pill--accent' : ''"
                    >
                      {{ option.badge }}
                    </span>
                  </div>
                  <p class="shelf-mode-card__desc">{{ option.desc }}</p>
                </button>
              </div>
            </div>
          </div>

          <!-- 作用范围说明条 -->
          <div class="shelf-scope">
            <span class="shelf-scope__tag">
              {{ t('commerce.settings.shelfDisplay.scopeTag') }}
            </span>
            <span class="shelf-scope__text">
              {{ t('commerce.settings.shelfDisplay.scopeHint') }}
            </span>
          </div>

          <inline-hint
            v-if="policyConflict"
            tone="danger"
            compact
            :text="t('commerce.settings.shelfDisplay.conflictAlert')"
            :action-text="t('commerce.settings.shelfDisplay.reloadLatestBtn')"
            :action-loading="policyLoading"
            @action="loadPolicy"
          />

          <!-- 底部动作栏 -->
          <footer v-if="canEdit" class="shelf-editor-card__footer">
            <el-button
              link
              :disabled="controlsDisabled || isAtDefaults"
              @click="restoreDefaultDraft"
            >
              {{ t('commerce.settings.shelfDisplay.restoreDefaultBtn') }}
            </el-button>

            <div class="shelf-editor-card__buttons">
              <el-button
                v-if="policyDirty"
                :disabled="policyLoading || policySaving"
                @click="resetDraft"
              >
                {{ t('commerce.settings.shelfDisplay.resetBtn') }}
              </el-button>
              <el-button
                type="primary"
                :disabled="!canSubmit"
                :loading="policySaving"
                @click="submitPolicy"
              >
                {{ t('commerce.settings.shelfDisplay.saveBtn') }}
              </el-button>
            </div>
          </footer>
        </template>
      </section>

      <!-- 右侧吸顶 4:3 双模式对照实时预览舞台 -->
      <aside
        class="shelf-preview-card"
        :aria-label="t('commerce.settings.shelfDisplay.preview.title')"
      >
        <header class="shelf-preview-card__header">
          <div class="shelf-preview-card__title-group">
            <span class="shelf-preview-card__dot" aria-hidden="true" />
            <h3 class="shelf-preview-card__title">
              {{ t('commerce.settings.shelfDisplay.preview.title') }}
            </h3>
          </div>
          <span
            class="shelf-pill"
            :class="draftMode === 'grouped' ? 'shelf-pill--accent' : 'shelf-pill--success'"
          >
            {{
              t(
                draftMode === 'grouped'
                  ? 'commerce.settings.shelfDisplay.preview.modeGroupedTag'
                  : 'commerce.settings.shelfDisplay.preview.modeFlatTag'
              )
            }}
          </span>
        </header>

        <p class="shelf-preview-card__subtitle">
          {{ t('commerce.settings.shelfDisplay.preview.subtitle') }}
        </p>

        <div class="shelf-preview-stage">
          <!-- 平铺模式预览区 -->
          <div
            class="shelf-preview-block"
            :class="{ 'is-active': draftMode === 'flat' }"
          >
            <div class="shelf-preview-block__head">
              <span class="shelf-preview-block__label">
                {{ t('commerce.settings.shelfDisplay.preview.flatHeading') }}
              </span>
              <span v-if="draftMode === 'flat'" class="shelf-pill shelf-pill--success">
                {{ t('commerce.settings.shelfDisplay.preview.activeBadge') }}
              </span>
            </div>

            <div class="shelf-preview-flat-grid">
              <article
                v-for="card in flatPreviewCards"
                :key="card.key"
                class="shelf-mini-card"
              >
                <product-cover-thumb
                  :delivery-type="card.deliveryType"
                  size="fluid"
                  ratio="4/3"
                  frameless
                  decorative
                >
                  <template #overlay>
                    <span class="shelf-mini-card__badge shelf-mini-card__badge--left">
                      {{ t('commerce.settings.shelfDisplay.preview.sampleCategory') }}
                    </span>
                    <span class="shelf-mini-card__badge shelf-mini-card__badge--right">
                      {{ card.stockLabel }}
                    </span>
                  </template>
                </product-cover-thumb>
                <div class="shelf-mini-card__body">
                  <div class="shelf-mini-card__title">{{ card.title }}</div>
                  <div class="shelf-mini-card__foot">
                    <span class="shelf-mini-card__price saber-mono">{{ card.price }}</span>
                    <span class="shelf-mini-card__cta">
                      {{ t('commerce.settings.shelfDisplay.preview.sampleCtaBuy') }}
                    </span>
                  </div>
                </div>
              </article>
            </div>
          </div>

          <!-- 聚合模式预览区 -->
          <div
            class="shelf-preview-block"
            :class="{ 'is-active': draftMode === 'grouped' }"
          >
            <div class="shelf-preview-block__head">
              <span class="shelf-preview-block__label">
                {{ t('commerce.settings.shelfDisplay.preview.groupedHeading') }}
              </span>
              <span v-if="draftMode === 'grouped'" class="shelf-pill shelf-pill--accent">
                {{ t('commerce.settings.shelfDisplay.preview.activeBadge') }}
              </span>
            </div>

            <article class="shelf-mini-card shelf-mini-card--grouped">
              <product-cover-thumb
                :delivery-type="activeGroupedPreviewSku.deliveryType"
                size="fluid"
                ratio="4/3"
                frameless
                decorative
              >
                <template #overlay>
                  <span class="shelf-mini-card__badge shelf-mini-card__badge--left">
                    {{ t('commerce.settings.shelfDisplay.preview.sampleCategory') }}
                  </span>
                  <span class="shelf-mini-card__badge shelf-mini-card__badge--right">
                    {{ activeGroupedPreviewSku.stockLabel }}
                  </span>
                </template>
              </product-cover-thumb>
              <div class="shelf-mini-card__body">
                <div class="shelf-mini-card__title">
                  {{ t('commerce.settings.shelfDisplay.preview.sampleProductName') }}
                </div>
                <div class="shelf-mini-card__thumbs">
                  <button
                    v-for="sku in groupedPreviewSkus"
                    :key="sku.key"
                    type="button"
                    class="shelf-mini-thumb-btn"
                    :class="{ 'is-active': activeGroupedSkuKey === sku.key }"
                    :aria-label="t('commerce.shop.skuThumbAria', { name: sku.name })"
                    @mouseenter="activeGroupedSkuKey = sku.key"
                    @focus="activeGroupedSkuKey = sku.key"
                    @click="activeGroupedSkuKey = sku.key"
                  >
                    <product-cover-thumb
                      :delivery-type="sku.deliveryType"
                      size="xs"
                      ratio="4/3"
                      frameless
                      decorative
                    />
                  </button>
                  <span class="shelf-mini-card__sku-count">
                    {{ t('commerce.settings.shelfDisplay.preview.sampleSkuCount') }}
                  </span>
                </div>
                <div class="shelf-mini-card__foot">
                  <span class="shelf-mini-card__price saber-mono">
                    {{ activeGroupedPreviewSku.price }}
                  </span>
                  <span class="shelf-mini-card__cta">
                    {{ t('commerce.settings.shelfDisplay.preview.sampleCtaSelectSku') }}
                  </span>
                </div>
              </div>
            </article>
          </div>
        </div>

        <p class="shelf-preview-card__note">
          {{
            t(
              draftMode === 'grouped'
                ? 'commerce.settings.shelfDisplay.preview.groupedNote'
                : 'commerce.settings.shelfDisplay.preview.flatNote'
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
  saveShopShelfDisplayPolicy,
  type ShelfDisplayMode,
  type ShopPolicy,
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
  DEFAULT_SHELF_DISPLAY_MODE,
  normalizeShelfDisplayMode,
} from '../selfServicePresentation';
import ProductCoverThumb from './product-cover-thumb.vue';

export interface ShelfDisplaySummary {
  loaded: boolean;
  loading: boolean;
  saving: boolean;
  dirty: boolean;
  mode: ShelfDisplayMode;
  lockVersion: string;
  hasConflict: boolean;
}

interface SessionSnapshot {
  tenantId: string | undefined;
  userId: string | undefined;
  sessionGeneration: string | undefined;
  authGeneration: string | undefined;
}

const props = defineProps<{
  canEdit: boolean;
}>();

const emit = defineEmits<{
  'update:summary': [summary: ShelfDisplaySummary];
  saved: [policy: ShopPolicy];
}>();

const { t } = useI18n();
const user = useUserStore();

const policyLoading = ref(false);
const policyLoaded = ref(false);
const policySaving = ref(false);
const policyLoadError = ref(false);
const policyConflict = ref(false);

const savedMode = ref<ShelfDisplayMode>(DEFAULT_SHELF_DISPLAY_MODE);
const lockVersion = ref('0');
const draftMode = ref<ShelfDisplayMode>(DEFAULT_SHELF_DISPLAY_MODE);
const activeGroupedSkuKey = ref<'sku1' | 'sku2' | 'sku3'>('sku1');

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

const policyDirty = computed(() => policyLoaded.value && draftMode.value !== savedMode.value);

const hasDirtyDraft = () => policyDirty.value;

const isAtDefaults = computed(() => draftMode.value === DEFAULT_SHELF_DISPLAY_MODE);

const controlsDisabled = computed(
  () =>
    !props.canEdit ||
    !policyLoaded.value ||
    policyLoadError.value ||
    policyLoading.value ||
    policySaving.value
);

const canSubmit = computed(
  () => !controlsDisabled.value && policyDirty.value && !policyConflict.value
);

const modeOptions = computed(() => [
  {
    value: 'flat' as const,
    title: t('commerce.settings.shelfDisplay.modeOptions.flat.title'),
    badge: t('commerce.settings.shelfDisplay.modeOptions.flat.badge'),
    desc: t('commerce.settings.shelfDisplay.modeOptions.flat.desc'),
  },
  {
    value: 'grouped' as const,
    title: t('commerce.settings.shelfDisplay.modeOptions.grouped.title'),
    badge: t('commerce.settings.shelfDisplay.modeOptions.grouped.badge'),
    desc: t('commerce.settings.shelfDisplay.modeOptions.grouped.desc'),
  },
]);

const flatPreviewCards = computed(() => [
  {
    key: 'flat-1',
    deliveryType: 'CARD',
    title: t('commerce.settings.shelfDisplay.preview.sampleSkuOneName'),
    price: t('commerce.settings.shelfDisplay.preview.samplePriceOne'),
    stockLabel: t('commerce.settings.shelfDisplay.preview.sampleStockOne'),
  },
  {
    key: 'flat-2',
    deliveryType: 'SERVICE',
    title: t('commerce.settings.shelfDisplay.preview.sampleSkuTwoName'),
    price: t('commerce.settings.shelfDisplay.preview.samplePriceTwo'),
    stockLabel: t('commerce.settings.shelfDisplay.preview.sampleStockTwo'),
  },
]);

const groupedPreviewSkus = computed(() => [
  {
    key: 'sku1' as const,
    deliveryType: 'CARD',
    name: t('commerce.settings.shelfDisplay.preview.sampleSkuOneName'),
    price: t('commerce.settings.shelfDisplay.preview.samplePriceRange'),
    stockLabel: t('commerce.settings.shelfDisplay.preview.sampleStockOne'),
  },
  {
    key: 'sku2' as const,
    deliveryType: 'SERVICE',
    name: t('commerce.settings.shelfDisplay.preview.sampleSkuTwoName'),
    price: t('commerce.settings.shelfDisplay.preview.samplePriceTwo'),
    stockLabel: t('commerce.settings.shelfDisplay.preview.sampleStockTwo'),
  },
  {
    key: 'sku3' as const,
    deliveryType: 'FILE',
    name: t('commerce.settings.shelfDisplay.preview.sampleSkuThreeName'),
    price: t('commerce.settings.shelfDisplay.preview.samplePriceRange'),
    stockLabel: t('commerce.settings.shelfDisplay.preview.sampleStockOne'),
  },
]);

const activeGroupedPreviewSku = computed(
  () =>
    groupedPreviewSkus.value.find(item => item.key === activeGroupedSkuKey.value) ??
    groupedPreviewSkus.value[0]
);

const summaryState = computed<ShelfDisplaySummary>(() => ({
  loaded: policyLoaded.value,
  loading: policyLoading.value,
  saving: policySaving.value,
  dirty: policyDirty.value,
  mode: savedMode.value,
  lockVersion: lockVersion.value,
  hasConflict: policyConflict.value,
}));

watch(summaryState, value => emit('update:summary', value), { immediate: true });

const selectMode = (mode: ShelfDisplayMode) => {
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
    savedMode.value = normalizeShelfDisplayMode(res?.shelf_display_mode);
    lockVersion.value = res?.lock_version ?? '0';
    draftMode.value = savedMode.value;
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
  draftMode.value = DEFAULT_SHELF_DISPLAY_MODE;
  showInfoMessage(t('commerce.settings.shelfDisplay.restoredDefaultToast'));
};

const resetDraft = () => {
  if (policyLoading.value || policySaving.value) return;
  draftMode.value = savedMode.value;
  policyConflict.value = false;
  showSuccessMessage(t('commerce.settings.shelfDisplay.revertedToast'));
};

const submitPolicy = async () => {
  if (!canSubmit.value) return;
  const sessionSnap = captureSessionContext();
  const submittedMode = normalizeShelfDisplayMode(draftMode.value);
  policySaving.value = true;
  try {
    const res = await saveShopShelfDisplayPolicy({
      shelf_display_mode: submittedMode,
      lock_version: lockVersion.value,
    });
    if (!isSessionContextCurrent(sessionSnap)) return;
    savedMode.value = normalizeShelfDisplayMode(res?.shelf_display_mode ?? submittedMode);
    lockVersion.value = res?.lock_version ?? lockVersion.value;
    draftMode.value = savedMode.value;
    policyLoaded.value = true;
    policyConflict.value = false;
    showSuccessMessage(
      t('commerce.settings.shelfDisplay.savedWithVersionToast', { version: lockVersion.value })
    );
    const latestPolicy: ShopPolicy = {
      ...(res ?? ({} as ShopPolicy)),
      lock_version: lockVersion.value,
      shelf_display_mode: savedMode.value,
    };
    emit('saved', latestPolicy);
  } catch (error) {
    if (!isSessionContextCurrent(sessionSnap)) return;
    if (versionConflict(error)) {
      policyConflict.value = true;
      void notifyConflictReload({
        title: t('common.conflictTitle'),
        message: t('commerce.settings.shelfDisplay.conflictAlert'),
        reloadLabel: t('commerce.settings.shelfDisplay.reloadLatestBtn'),
        onReload: loadPolicy,
      });
      return;
    }
    showErrorMessage(
      error instanceof BladeBusinessError
        ? error.message
        : t('commerce.settings.shelfDisplay.saveFailed')
    );
  } finally {
    policySaving.value = false;
  }
};

const syncPolicySnapshot = (policy?: Partial<ShopPolicy> | null) => {
  if (!policy || policyDirty.value || policySaving.value) return;
  loadSeq += 1;
  policyLoading.value = false;
  if (policy.shelf_display_mode !== undefined) {
    savedMode.value = normalizeShelfDisplayMode(policy.shelf_display_mode);
    draftMode.value = savedMode.value;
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
      savedMode.value = DEFAULT_SHELF_DISPLAY_MODE;
      draftMode.value = DEFAULT_SHELF_DISPLAY_MODE;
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
  savedMode,
  lockVersion,
  policyLoaded,
  policyLoadError,
  policyConflict,
  policyDirty,
  controlsDisabled,
  canSubmit,
});
</script>

<style scoped lang="scss">
.shelf-display {
  display: flex;
  flex-direction: column;
  gap: var(--saber-space-4);
  min-width: 0;
}

.shelf-display__grid {
  display: grid;
  grid-template-columns: minmax(0, 1.2fr) minmax(320px, 1fr);
  gap: var(--saber-space-5);
  align-items: start;
}

.shelf-editor-card,
.shelf-preview-card {
  display: flex;
  flex-direction: column;
  gap: var(--saber-space-4);
  min-width: 0;
  padding: var(--saber-space-5);
  border: 1px solid var(--saber-border);
  border-radius: var(--saber-radius-surface);
  background: var(--saber-surface);
}

.shelf-editor-card--dirty {
  border-color: var(--saber-settings-dirty-border);
  box-shadow: var(--saber-settings-dirty-shadow);
}

.shelf-editor-card--conflict {
  border-color: var(--saber-settings-danger-border);
}

.shelf-editor-card__header {
  display: flex;
  flex-direction: column;
  gap: var(--saber-space-1);
}

.shelf-editor-card__title-row {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--saber-space-2);
}

.shelf-editor-card__title {
  margin: 0;
  font-size: var(--saber-font-size-md);
  font-weight: 600;
  color: var(--saber-text-primary);
}

.shelf-editor-card__desc {
  margin: 0;
  font-size: var(--saber-font-size-xs);
  color: var(--saber-text-secondary);
  line-height: var(--saber-line-height-normal);
}

.shelf-pill {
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

.shelf-pill--success {
  background: var(--saber-surface-muted);
  border-color: transparent;
  color: var(--saber-status-success-text);
}

.shelf-pill--warning {
  background: var(--saber-settings-unsaved-bg);
  border-color: transparent;
  color: var(--saber-settings-unsaved-text);
  font-weight: 600;
}

.shelf-pill--accent {
  background: var(--saber-settings-accent-soft);
  border-color: transparent;
  color: var(--saber-settings-accent-text);
}

.shelf-editor-card__body {
  display: flex;
  flex-direction: column;
  gap: var(--saber-space-4);
}

.shelf-field {
  display: flex;
  flex-direction: column;
  gap: var(--saber-space-2);
}

.shelf-field__label {
  font-size: var(--saber-font-size-xs);
  font-weight: 600;
  color: var(--saber-text-primary);
}

.shelf-mode-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: var(--saber-space-3);
}

.shelf-mode-card {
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

.shelf-mode-card__top {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: var(--saber-space-2);
}

.shelf-mode-card__title-group {
  display: inline-flex;
  align-items: center;
  gap: var(--saber-space-2);
  min-width: 0;
}

.shelf-mode-card__radio {
  width: 14px;
  height: 14px;
  flex: 0 0 auto;
  border: 1px solid var(--saber-border-strong);
  border-radius: var(--saber-radius-round);
  background: var(--saber-surface);

  &.is-checked {
    border-color: var(--el-color-primary);
    background: var(--el-color-primary);
  }
}

.shelf-mode-card__title {
  font-size: var(--saber-font-size-sm);
  font-weight: 600;
  color: var(--saber-text-primary);
}

.shelf-mode-card__desc {
  margin: 0;
  font-size: var(--saber-font-size-xs);
  color: var(--saber-text-secondary);
  line-height: var(--saber-line-height-normal);
}

.shelf-scope {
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

.shelf-scope__tag {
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

.shelf-scope__text {
  color: var(--saber-text-secondary);
  line-height: var(--saber-line-height-normal);
  flex: 1 1 220px;
}

.shelf-editor-card__footer {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: var(--saber-space-2);
  padding-top: var(--saber-space-3);
  border-top: 1px solid var(--saber-border);
}

.shelf-editor-card__buttons {
  display: inline-flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--saber-space-2);

  .el-button + .el-button {
    margin-left: 0;
  }
}

.shelf-preview-card {
  position: sticky;
  top: var(--saber-space-4);
}

.shelf-preview-card__header {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: var(--saber-space-2);
}

.shelf-preview-card__title-group {
  display: inline-flex;
  align-items: center;
  gap: var(--saber-space-2);
}

.shelf-preview-card__dot {
  width: 8px;
  height: 8px;
  border-radius: var(--saber-radius-round);
  background: var(--saber-settings-dot-success);
  flex: 0 0 auto;
}

.shelf-preview-card__title {
  margin: 0;
  font-size: var(--saber-font-size-sm);
  font-weight: 600;
  color: var(--saber-text-primary);
}

.shelf-preview-card__subtitle {
  margin: 0;
  font-size: var(--saber-font-size-xs);
  color: var(--saber-text-tertiary);
  line-height: var(--saber-line-height-normal);
}

.shelf-preview-stage {
  display: flex;
  flex-direction: column;
  gap: var(--saber-space-3);
  padding: var(--saber-space-3);
  border: 1px solid var(--saber-border);
  border-radius: var(--saber-radius-surface);
  background: var(--saber-settings-preview-stage);
}

.shelf-preview-block {
  display: flex;
  flex-direction: column;
  gap: var(--saber-space-2);
  padding: var(--saber-space-3);
  border: 1px solid var(--saber-border);
  border-radius: var(--saber-radius-control);
  background: var(--saber-surface);
  opacity: 0.72;
  transition:
    border-color var(--saber-motion-fast) ease,
    opacity var(--saber-motion-fast) ease;

  &.is-active {
    border-color: var(--el-color-primary);
    box-shadow: var(--saber-settings-preview-shadow);
    opacity: 1;
  }
}

.shelf-preview-block__head {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: var(--saber-space-2);
}

.shelf-preview-block__label {
  font-size: var(--saber-font-size-xs);
  font-weight: 600;
  color: var(--saber-text-primary);
}

.shelf-preview-flat-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: var(--saber-space-2);
}

.shelf-mini-card {
  display: flex;
  flex-direction: column;
  min-width: 0;
  overflow: hidden;
  border: 1px solid var(--saber-border);
  border-radius: var(--saber-radius-control);
  background: var(--saber-settings-preview-surface);
}

.shelf-mini-card--grouped {
  max-width: 240px;
}

.shelf-mini-card__badge {
  position: absolute;
  top: var(--saber-space-1);
  padding: 0 var(--saber-space-1);
  border: 1px solid var(--saber-commerce-cover-badge-border);
  border-radius: var(--saber-radius-xs);
  background: var(--saber-commerce-cover-badge-bg);
  color: var(--saber-commerce-cover-badge-ink);
  font-size: var(--saber-font-size-xs);
  line-height: var(--saber-line-height-tight);
  white-space: nowrap;
}

.shelf-mini-card__badge--left {
  left: var(--saber-space-1);
}

.shelf-mini-card__badge--right {
  right: var(--saber-space-1);
}

.shelf-mini-card__body {
  display: flex;
  flex-direction: column;
  gap: var(--saber-space-2);
  padding: var(--saber-space-2);
}

.shelf-mini-card__title {
  font-size: var(--saber-font-size-xs);
  font-weight: 600;
  color: var(--saber-text-primary);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.shelf-mini-card__thumbs {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--saber-space-1);
}

.shelf-mini-thumb-btn {
  display: inline-flex;
  padding: 0;
  border: 1px solid var(--saber-border);
  border-radius: var(--saber-radius-xs);
  overflow: hidden;
  background: var(--saber-surface);
  cursor: pointer;

  &.is-active {
    border-color: var(--saber-commerce-cover-thumb-active-border);
    box-shadow: var(--saber-commerce-cover-thumb-active-ring);
  }
}

.shelf-mini-card__sku-count {
  font-size: var(--saber-font-size-xs);
  color: var(--saber-text-tertiary);
}

.shelf-mini-card__foot {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--saber-space-2);
  padding-top: var(--saber-space-1);
  border-top: 1px solid var(--saber-border);
}

.shelf-mini-card__price {
  font-size: var(--saber-font-size-xs);
  font-weight: 700;
  color: var(--saber-text-primary);
}

.shelf-mini-card__cta {
  padding: 0 var(--saber-space-2);
  border-radius: var(--saber-radius-xs);
  background: var(--el-color-primary);
  color: var(--saber-text-on-primary);
  font-size: var(--saber-font-size-xs);
  line-height: var(--saber-line-height-relaxed);
}

.shelf-preview-card__note {
  margin: 0;
  font-size: var(--saber-font-size-xs);
  color: var(--saber-text-tertiary);
  line-height: var(--saber-line-height-normal);
}

@media (max-width: 1120px) {
  .shelf-display__grid {
    grid-template-columns: minmax(0, 1fr);
  }

  .shelf-preview-card {
    position: static;
  }
}

@media (max-width: 640px) {
  .shelf-editor-card,
  .shelf-preview-card {
    padding: var(--saber-space-4);
  }

  .shelf-mode-grid,
  .shelf-preview-flat-grid {
    grid-template-columns: minmax(0, 1fr);
  }

  .shelf-mini-card--grouped {
    max-width: 100%;
  }
}
</style>
