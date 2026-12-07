<template>
  <div class="exchange-policy">
    <div class="exchange-policy__grid">
      <!-- 左侧默认购买须知编辑卡 -->
      <section
        class="policy-editor-card"
        :class="{
          'policy-editor-card--dirty': policyDirty && !policyConflict,
          'policy-editor-card--conflict': policyConflict,
        }"
      >
        <header class="policy-editor-card__header">
          <div class="policy-editor-card__title-row">
            <h2 class="policy-editor-card__title">{{ t('commerce.settings.policyTitle') }}</h2>
            <span class="policy-pill policy-pill--mono saber-mono">
              {{ t('commerce.settings.policy.lockVersionBadge', { version: lockVersion }) }}
            </span>
            <span
              class="policy-pill"
              :class="policyDirty ? 'policy-pill--warning' : 'policy-pill--success'"
            >
              {{
                t(
                  policyDirty
                    ? 'commerce.settings.policy.unsavedBadge'
                    : 'commerce.settings.policy.syncedBadge'
                )
              }}
            </span>
            <el-tooltip
              v-if="!canEdit"
              :content="t('commerce.settings.policyReadOnlyHint')"
              placement="top"
            >
              <status-tag tone="neutral" :label="t('common.readOnly')" />
            </el-tooltip>
          </div>
          <p class="policy-editor-card__desc">{{ t('commerce.settings.policyDesc') }}</p>
        </header>

        <el-result
          v-if="policyLoadError"
          status="error"
          :title="t('commerce.settings.policyLoadFailed')"
          :sub-title="t('common.loadFailedHint')"
        >
          <template #extra>
            <el-button type="primary" :loading="policyLoading" @click="loadPolicy">
              {{ t('common.reload') }}
            </el-button>
          </template>
        </el-result>

        <template v-else>
          <!-- 3 条快捷条款模板 -->
          <div v-if="canEdit" class="policy-templates">
          <div class="policy-templates__label">
            {{ t('commerce.settings.policy.quickTemplatesLabel') }}
          </div>
          <div class="policy-templates__list">
            <button
              v-for="tpl in templateItems"
              :key="tpl.key"
              type="button"
              class="policy-templates__chip"
              :disabled="!canEdit || policyLoading || policySaving"
              @click="appendTemplate(tpl.key)"
            >
              <span aria-hidden="true">+</span>
              <span>{{ tpl.label }}</span>
            </button>
          </div>
        </div>

        <!-- 文本域与实时条数/字数统计 -->
        <div v-loading="policyLoading" class="policy-editor-card__field">
          <div class="policy-editor-card__label-row">
            <label class="policy-editor-card__label" for="platform-default-notice-input">
              {{ t('commerce.settings.policy.editorLabel') }}
            </label>
            <span class="policy-editor-card__counter saber-mono">
              {{
                t('commerce.settings.policy.counter', {
                  lines: draftLineCount,
                  chars: draftNotice.length,
                  max: MAX_POLICY_CHARS,
                })
              }}
            </span>
          </div>
          <el-input
            id="platform-default-notice-input"
            v-model="draftNotice"
            type="textarea"
            :rows="7"
            :maxlength="MAX_POLICY_CHARS"
            :disabled="!canEdit || policyLoading || policySaving"
            :placeholder="t('commerce.settings.policyPlaceholder')"
          />
        </div>

        <!-- 继承机制说明条 -->
        <div class="policy-inheritance">
          <span class="policy-inheritance__tag">
            {{ t('commerce.settings.policy.inheritanceTag') }}
          </span>
          <span class="policy-inheritance__text">
            {{ t('commerce.settings.policy.inheritanceHint') }}
          </span>
        </div>

          <inline-hint
            v-if="policyConflict"
            tone="danger"
            compact
            :text="t('commerce.settings.policyConflict')"
            :action-text="t('commerce.settings.policyReloadLatest')"
            :action-loading="policyLoading"
            @action="loadPolicy"
          />

          <!-- 底部动作栏 -->
          <footer v-if="canEdit" class="policy-editor-card__footer">
            <el-button
              link
              :disabled="policyLoading || policySaving || !draftNotice"
              @click="clearDraft"
            >
              {{ t('commerce.settings.policy.clearToFallbackBtn') }}
            </el-button>

            <div class="policy-editor-card__buttons">
              <el-button
                v-if="policyDirty"
                :disabled="policyLoading || policySaving"
                @click="resetPolicyDraft"
              >
                {{ t('commerce.settings.policyResetBtn') }}
              </el-button>
              <el-button
                type="primary"
                :disabled="!canEdit || !policyDirty || policySaving || policyConflict"
                :loading="policySaving"
                @click="submitPolicy"
              >
                {{ t('commerce.settings.policySaveBtn') }}
              </el-button>
            </div>
          </footer>
        </template>
      </section>

      <!-- 右侧吸顶买家端实时预览（对齐 payment-buyer-preview 视觉语言） -->
      <aside
        class="policy-preview-card"
        :aria-label="t('commerce.settings.policy.preview.title')"
      >
        <header class="policy-preview-card__header">
          <div class="policy-preview-card__title-group">
            <span class="policy-preview-card__dot" aria-hidden="true" />
            <h3 class="policy-preview-card__title">
              {{ t('commerce.settings.policy.preview.title') }}
            </h3>
          </div>
          <span
            class="policy-pill"
            :class="isUsingFallback ? 'policy-pill--warning' : 'policy-pill--accent'"
          >
            {{
              t(
                isUsingFallback
                  ? 'commerce.settings.policy.preview.modeFallback'
                  : 'commerce.settings.policy.preview.modeLive'
              )
            }}
          </span>
        </header>

        <div class="policy-preview-stage">
          <div class="policy-preview-dialog">
            <div class="policy-preview-product">
              <div class="policy-preview-product__left">
                <span class="policy-preview-product__badge">
                  {{ t('commerce.settings.policy.preview.sampleBadge') }}
                </span>
                <div class="policy-preview-product__info">
                  <div class="policy-preview-product__name">
                    {{ t('commerce.settings.policy.preview.sampleProductName') }}
                  </div>
                  <div class="policy-preview-product__spec">
                    {{ t('commerce.settings.policy.preview.sampleProductSpec') }}
                  </div>
                </div>
              </div>
              <div class="policy-preview-product__right saber-mono">
                <div class="policy-preview-product__points">
                  {{ t('commerce.settings.policy.preview.samplePoints') }}
                </div>
                <div class="policy-preview-product__balance">
                  {{ t('commerce.settings.policy.preview.sampleBalance') }}
                </div>
              </div>
            </div>

            <div class="policy-preview-notice">
              <div class="policy-preview-notice__heading">
                <el-icon class="policy-preview-notice__icon"><Document /></el-icon>
                <span>{{ t('commerce.settings.policy.preview.noticeHeading') }}</span>
              </div>
              <ul class="policy-preview-notice__list">
                <li v-for="(line, index) in previewLines" :key="index">{{ line }}</li>
              </ul>
            </div>

            <div class="policy-preview-dialog__footer">
              <span class="policy-preview-dialog__hint">
                {{ t('commerce.settings.policy.preview.agreeHint') }}
              </span>
              <span class="policy-preview-dialog__cta" aria-hidden="true">
                {{ t('commerce.settings.policy.preview.confirmButton') }}
              </span>
            </div>
          </div>
        </div>
      </aside>
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue';
import { useI18n } from 'vue-i18n';
import { Document } from '@element-plus/icons-vue';
import { BladeBusinessError } from '@/axios';
import { getShopPolicy, saveShopPolicy, type ShopPolicy } from '@/api/commerce/settings';
import InlineHint from '@/components/inline-hint/main.vue';
import StatusTag from '@/components/status-tag/main.vue';
import { useUserStore } from '@/store/user';
import {
  notifyConflictReload,
  showErrorMessage,
  showSuccessMessage,
  showWarningMessage,
} from '@/utils/feedback';
import { getAuthSession, isSessionCurrent } from '@/utils/session';
import { versionConflict } from '../adminSupport';
import { parseNoticeLines } from '../cardUsagePresentation';

export type PolicyTemplateKey = 'nonRefundable' | 'instantDelivery' | 'supportGuide';

export interface ExchangePolicySummary {
  loaded: boolean;
  loading: boolean;
  saving: boolean;
  dirty: boolean;
  customized: boolean;
  lockVersion: string;
  hasConflict: boolean;
}

interface SessionSnapshot {
  tenantId: string | undefined;
  userId: string | undefined;
  sessionGeneration: string | undefined;
  authGeneration: string | undefined;
}

const MAX_POLICY_CHARS = 2000;

const props = defineProps<{
  canEdit: boolean;
}>();

const emit = defineEmits<{
  'update:summary': [summary: ExchangePolicySummary];
  saved: [policy: ShopPolicy];
}>();

const { t } = useI18n();
const user = useUserStore();

const policyLoading = ref(false);
const policyLoaded = ref(false);
const policySaving = ref(false);
const policyLoadError = ref(false);
const policyConflict = ref(false);
const savedNotice = ref('');
const lockVersion = ref('0');
const draftNotice = ref('');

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

const policyDirty = computed(() => draftNotice.value !== savedNotice.value);
const hasDirtyDraft = () => policyDirty.value;
const isUsingFallback = computed(() => draftNotice.value.trim().length === 0);
const effectivePreviewText = computed(
  () => draftNotice.value.trim() || t('commerce.shop.defaultNoticeFallback')
);
const previewLines = computed(() => parseNoticeLines(effectivePreviewText.value));
const draftLineCount = computed(() =>
  isUsingFallback.value ? 0 : parseNoticeLines(draftNotice.value).length
);

const templateItems = computed(() =>
  (['nonRefundable', 'instantDelivery', 'supportGuide'] as const).map(key => ({
    key,
    label: t(`commerce.settings.policy.templates.${key}.label`),
    text: t(`commerce.settings.policy.templates.${key}.text`),
  }))
);

const summaryState = computed<ExchangePolicySummary>(() => ({
  loaded: policyLoaded.value,
  loading: policyLoading.value,
  saving: policySaving.value,
  dirty: policyDirty.value,
  customized: Boolean(savedNotice.value.trim()),
  lockVersion: lockVersion.value,
  hasConflict: policyConflict.value,
}));

watch(summaryState, value => emit('update:summary', value), { immediate: true });

const loadPolicy = async () => {
  const seq = ++loadSeq;
  const sessionSnap = captureSessionContext();
  policyLoading.value = true;
  policyLoadError.value = false;
  policyConflict.value = false;
  try {
    const res = await getShopPolicy();
    if (seq !== loadSeq || !isSessionContextCurrent(sessionSnap)) return;
    savedNotice.value = res?.default_exchange_notice ?? '';
    lockVersion.value = res?.lock_version ?? '0';
    draftNotice.value = savedNotice.value;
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

const appendTemplate = (key: PolicyTemplateKey) => {
  if (!props.canEdit || policyLoading.value || policySaving.value) return;
  const label = t(`commerce.settings.policy.templates.${key}.label`);
  const clause = t(`commerce.settings.policy.templates.${key}.text`);
  const current = draftNotice.value.trimEnd();
  const next = current ? `${current}\n${clause}` : clause;
  if (next.length > MAX_POLICY_CHARS) {
    showWarningMessage(
      t('commerce.settings.policy.templateMaxLengthReached', { max: MAX_POLICY_CHARS })
    );
    return;
  }
  draftNotice.value = next;
  showSuccessMessage(t('commerce.settings.policy.templateAppendedToast', { label }));
};

const clearDraft = () => {
  if (!props.canEdit || policyLoading.value || policySaving.value) return;
  draftNotice.value = '';
};

const resetPolicyDraft = () => {
  if (policyLoading.value || policySaving.value) return;
  draftNotice.value = savedNotice.value;
  policyConflict.value = false;
  showSuccessMessage(t('commerce.settings.policy.revertedToast'));
};

const submitPolicy = async () => {
  if (!props.canEdit || policySaving.value || policyConflict.value || !policyDirty.value) return;
  const sessionSnap = captureSessionContext();
  policySaving.value = true;
  try {
    const normalizedDraft = draftNotice.value.trim();
    const res = await saveShopPolicy({
      default_exchange_notice: normalizedDraft,
      lock_version: lockVersion.value,
    });
    if (!isSessionContextCurrent(sessionSnap)) return;
    savedNotice.value = res?.default_exchange_notice ?? normalizedDraft;
    lockVersion.value = res?.lock_version ?? lockVersion.value;
    draftNotice.value = savedNotice.value;
    policyLoaded.value = true;
    policyConflict.value = false;
    showSuccessMessage(
      t('commerce.settings.policy.savedWithVersionToast', { version: lockVersion.value })
    );
    const latestPolicy: ShopPolicy = {
      ...(res ?? ({} as ShopPolicy)),
      default_exchange_notice: savedNotice.value,
      lock_version: lockVersion.value,
    };
    emit('saved', latestPolicy);
  } catch (error) {
    if (!isSessionContextCurrent(sessionSnap)) return;
    if (versionConflict(error)) {
      policyConflict.value = true;
      void notifyConflictReload({
        title: t('common.conflictTitle'),
        message: t('commerce.settings.policyConflict'),
        reloadLabel: t('commerce.settings.policyReloadLatest'),
        onReload: loadPolicy,
      });
      return;
    }
    showErrorMessage(
      error instanceof BladeBusinessError ? error.message : t('commerce.product.saveUnconfirmed')
    );
  } finally {
    policySaving.value = false;
  }
};

const syncPolicySnapshot = (policy?: Partial<ShopPolicy> | null) => {
  if (!policy || policyDirty.value || policySaving.value) return;
  loadSeq += 1;
  policyLoading.value = false;
  if (typeof policy.default_exchange_notice === 'string') {
    savedNotice.value = policy.default_exchange_notice;
    draftNotice.value = savedNotice.value;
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
      savedNotice.value = '';
      draftNotice.value = '';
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
  resetPolicyDraft,
  syncPolicySnapshot,
  hasDirtyDraft,
  appendTemplate,
  clearDraft,
  draftNotice,
  savedNotice,
  lockVersion,
  policyConflict,
  policyDirty,
});
</script>

<style scoped lang="scss">
.exchange-policy {
  display: flex;
  flex-direction: column;
  gap: var(--saber-space-4);
  min-width: 0;
}

.exchange-policy__grid {
  display: grid;
  grid-template-columns: minmax(0, 1.25fr) minmax(320px, 0.95fr);
  gap: var(--saber-space-5);
  align-items: start;
}

.policy-editor-card,
.policy-preview-card {
  display: flex;
  flex-direction: column;
  gap: var(--saber-space-4);
  min-width: 0;
  padding: var(--saber-space-5);
  border: 1px solid var(--saber-border);
  border-radius: var(--saber-radius-surface);
  background: var(--saber-surface);
}

.policy-editor-card--dirty {
  border-color: var(--saber-settings-dirty-border);
  box-shadow: var(--saber-settings-dirty-shadow);
}

.policy-editor-card--conflict {
  border-color: var(--saber-settings-danger-border);
}

.policy-editor-card__header {
  display: flex;
  flex-direction: column;
  gap: var(--saber-space-1);
}

.policy-editor-card__title-row {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--saber-space-2);
}

.policy-editor-card__title {
  margin: 0;
  font-size: var(--saber-font-size-md);
  font-weight: 600;
  color: var(--saber-text-primary);
}

.policy-editor-card__desc {
  margin: 0;
  font-size: var(--saber-font-size-xs);
  color: var(--saber-text-secondary);
  line-height: var(--saber-line-height-normal);
}

.policy-pill {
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

.policy-pill--success {
  background: var(--saber-surface-muted);
  border-color: transparent;
  color: var(--saber-status-success-text);
}

.policy-pill--warning {
  background: var(--saber-settings-unsaved-bg);
  border-color: transparent;
  color: var(--saber-settings-unsaved-text);
  font-weight: 600;
}

.policy-pill--accent {
  background: var(--saber-settings-accent-soft);
  border-color: transparent;
  color: var(--saber-settings-accent-text);
}

.policy-templates {
  display: flex;
  flex-direction: column;
  gap: var(--saber-space-2);
}

.policy-templates__label {
  font-size: var(--saber-font-size-xs);
  color: var(--saber-text-tertiary);
}

.policy-templates__list {
  display: flex;
  flex-wrap: wrap;
  gap: var(--saber-space-2);
}

.policy-templates__chip {
  display: inline-flex;
  align-items: center;
  gap: var(--saber-space-1);
  padding: var(--saber-space-1) var(--saber-space-3);
  border: 1px solid var(--saber-border);
  border-radius: var(--saber-radius-round);
  background: var(--saber-surface-muted);
  color: var(--saber-text-primary);
  font-size: var(--saber-font-size-xs);
  cursor: pointer;
  transition:
    border-color var(--saber-motion-fast) ease,
    color var(--saber-motion-fast) ease,
    background-color var(--saber-motion-fast) ease;

  &:hover:not(:disabled) {
    border-color: var(--el-color-primary);
    color: var(--saber-accent-text);
    background: var(--saber-settings-accent-soft);
  }

  &:disabled {
    opacity: 0.5;
    cursor: not-allowed;
  }
}

.policy-editor-card__field {
  display: flex;
  flex-direction: column;
  gap: var(--saber-space-2);
}

.policy-editor-card__label-row {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: var(--saber-space-2);
}

.policy-editor-card__label {
  font-size: var(--saber-font-size-xs);
  font-weight: 600;
  color: var(--saber-text-primary);
}

.policy-editor-card__counter {
  font-size: var(--saber-font-size-xs);
  color: var(--saber-text-tertiary);
}

.policy-inheritance {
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

.policy-inheritance__tag {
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

.policy-inheritance__text {
  color: var(--saber-text-secondary);
  line-height: var(--saber-line-height-normal);
}

.policy-editor-card__footer {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: var(--saber-space-2);
  padding-top: var(--saber-space-3);
  border-top: 1px solid var(--saber-border);
}

.policy-editor-card__buttons {
  display: inline-flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--saber-space-2);

  .el-button + .el-button {
    margin-left: 0;
  }
}

.policy-preview-card {
  position: sticky;
  top: var(--saber-space-4);
}

.policy-preview-card__header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--saber-space-2);
}

.policy-preview-card__title-group {
  display: inline-flex;
  align-items: center;
  gap: var(--saber-space-2);
}

.policy-preview-card__dot {
  width: 8px;
  height: 8px;
  border-radius: var(--saber-radius-round);
  background: var(--saber-settings-dot-success);
  flex: 0 0 auto;
}

.policy-preview-card__title {
  margin: 0;
  font-size: var(--saber-font-size-sm);
  font-weight: 600;
  color: var(--saber-text-primary);
}

.policy-preview-stage {
  padding: var(--saber-space-4);
  border: 1px solid var(--saber-border);
  border-radius: var(--saber-radius-surface);
  background: var(--saber-settings-preview-stage);
}

.policy-preview-dialog {
  display: flex;
  flex-direction: column;
  gap: var(--saber-space-3);
  padding: var(--saber-space-4);
  border: 1px solid var(--saber-border);
  border-radius: var(--saber-radius-surface);
  background: var(--saber-settings-preview-surface);
  box-shadow: var(--saber-settings-preview-shadow);
}

.policy-preview-product {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--saber-space-3);
  padding-bottom: var(--saber-space-3);
  border-bottom: 1px solid var(--saber-border);
}

.policy-preview-product__left {
  display: flex;
  align-items: center;
  gap: var(--saber-space-2);
  min-width: 0;
  flex: 1 1 auto;
}

.policy-preview-product__badge {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 36px;
  height: 36px;
  flex: 0 0 auto;
  border: 1px solid var(--saber-settings-accent-border);
  border-radius: var(--saber-radius-control);
  background: var(--saber-settings-accent-soft);
  color: var(--saber-settings-accent-text);
  font-size: var(--saber-font-size-xs);
  font-weight: 600;
}

.policy-preview-product__info {
  min-width: 0;
}

.policy-preview-product__name {
  font-size: var(--saber-font-size-xs);
  font-weight: 600;
  color: var(--saber-text-primary);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.policy-preview-product__spec {
  font-size: var(--saber-font-size-xs);
  color: var(--saber-text-tertiary);
}

.policy-preview-product__right {
  flex: 0 0 auto;
  text-align: right;
}

.policy-preview-product__points {
  font-size: var(--saber-font-size-sm);
  font-weight: 700;
  color: var(--saber-accent-text);
}

.policy-preview-product__balance {
  font-size: var(--saber-font-size-xs);
  color: var(--saber-text-tertiary);
}

.policy-preview-notice {
  display: flex;
  flex-direction: column;
  gap: var(--saber-space-2);
  padding: var(--saber-space-3);
  border: 1px solid var(--saber-border);
  border-radius: var(--saber-radius-control);
  background: var(--saber-surface-muted);
}

.policy-preview-notice__heading {
  display: inline-flex;
  align-items: center;
  gap: var(--saber-space-1);
  font-size: var(--saber-font-size-xs);
  font-weight: 600;
  color: var(--saber-text-primary);
}

.policy-preview-notice__icon {
  color: var(--saber-accent-text);
}

.policy-preview-notice__list {
  margin: 0;
  padding-left: var(--saber-space-4);
  display: flex;
  flex-direction: column;
  gap: var(--saber-space-1);
  color: var(--saber-text-secondary);
  font-size: var(--saber-font-size-xs);
  line-height: var(--saber-line-height-normal);
  overflow-wrap: anywhere;
}

.policy-preview-dialog__footer {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: var(--saber-space-2);
  padding-top: var(--saber-space-1);
}

.policy-preview-dialog__hint {
  font-size: var(--saber-font-size-xs);
  color: var(--saber-text-tertiary);
}

.policy-preview-dialog__cta {
  display: inline-flex;
  align-items: center;
  padding: var(--saber-space-1) var(--saber-space-3);
  border-radius: var(--saber-radius-control);
  background: var(--el-color-primary);
  color: var(--saber-text-on-accent);
  font-size: var(--saber-font-size-xs);
  font-weight: 500;
}

@media (max-width: 1120px) {
  .exchange-policy__grid {
    grid-template-columns: minmax(0, 1fr);
  }

  .policy-preview-card {
    position: static;
  }
}

@media (max-width: 640px) {
  .policy-editor-card,
  .policy-preview-card {
    padding: var(--saber-space-4);
  }

  .policy-preview-stage,
  .policy-preview-dialog {
    padding: var(--saber-space-3);
  }
}
</style>
