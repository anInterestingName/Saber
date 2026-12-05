<template>
  <form-dialog
    v-model="visible"
    mode="add"
    :entity-name="t('commerce.promo.code.createDialogTitle')"
    :title="t('commerce.promo.code.createDialogTitle')"
    size="md"
    :submitting="submitting"
    :dirty="isDirty"
    destroy-on-close
    @confirm="handleSubmit"
    @cancel="handleCloseReset"
  >
    <el-alert
      v-if="unconfirmedRetry"
      :title="t('commerce.promo.code.retrySameRequestHint')"
      type="warning"
      show-icon
      :closable="false"
      class="promo-code-create__alert"
    />

    <el-alert
      v-if="submitError"
      :title="submitError"
      type="error"
      show-icon
      :closable="false"
      class="promo-code-create__alert"
    />

    <el-form
      ref="formRef"
      :model="form"
      :rules="rules"
      label-position="top"
      class="promo-code-create"
      @submit.prevent="handleSubmit"
    >
      <form-section :title="t('commerce.promo.code.sectionMode')" :columns="2">
        <el-form-item
          prop="create_mode"
          :label="t('commerce.promo.code.createModeLabel')"
          class="promo-code-create__full"
        >
          <el-radio-group
            v-model="form.create_mode"
            class="promo-code-create__radio-group"
            @change="handleModeChange"
          >
            <el-radio-button value="CUSTOM">
              {{ promoBatchCreateModeLabel('CUSTOM') }}
            </el-radio-button>
            <el-radio-button value="GENERATED">
              {{ promoBatchCreateModeLabel('GENERATED') }}
            </el-radio-button>
          </el-radio-group>
        </el-form-item>

        <template v-if="form.create_mode === 'CUSTOM'">
          <el-form-item
            prop="custom_code"
            :label="t('commerce.promo.code.customCodeLabel')"
            class="promo-code-create__full"
          >
            <el-input
              v-model="form.custom_code"
              class="saber-mono"
              maxlength="40"
              :placeholder="t('commerce.promo.code.customCodePlaceholder')"
            />
            <p class="promo-code-create__hint">{{ t('commerce.promo.code.customCodeHint') }}</p>
          </el-form-item>
        </template>

        <template v-else>
          <el-form-item prop="code_count" :label="t('commerce.promo.code.codeCountLabel')">
            <el-input-number
              v-model="form.code_count"
              class="promo-code-create__full-input"
              :min="1"
              :max="MAX_PROMO_GENERATED_COUNT"
              :step="1"
              :precision="0"
              controls-position="right"
            />
            <p class="promo-code-create__hint">{{ t('commerce.promo.code.codeCountHint') }}</p>
          </el-form-item>

          <el-form-item prop="code_prefix" :label="t('commerce.promo.code.codePrefixLabel')">
            <el-input
              v-model="form.code_prefix"
              class="saber-mono"
              maxlength="13"
              :placeholder="t('commerce.promo.code.codePrefixPlaceholder')"
            />
            <p class="promo-code-create__hint">{{ t('commerce.promo.code.codePrefixHint') }}</p>
          </el-form-item>
        </template>
      </form-section>

      <form-section :title="t('commerce.promo.code.sectionAttributes')" :columns="2">
        <el-form-item
          prop="source_name"
          :label="t('commerce.promo.code.sourceNameLabel')"
          class="promo-code-create__full"
        >
          <el-input
            v-model.trim="form.source_name"
            maxlength="100"
            show-word-limit
            :placeholder="t('commerce.promo.code.sourceNamePlaceholder')"
          />
        </el-form-item>

        <el-form-item prop="max_uses" :label="t('commerce.promo.code.maxUsesLabel')">
          <el-input-number
            v-model="form.max_uses"
            class="promo-code-create__full-input"
            :min="0"
            :max="2147483647"
            :step="1"
            :precision="0"
            controls-position="right"
          />
          <p class="promo-code-create__hint">{{ t('commerce.promo.code.maxUsesHint') }}</p>
        </el-form-item>

        <el-form-item prop="perUserOverride" :label="t('commerce.promo.code.perUserOverrideLabel')">
          <el-input
            v-model.trim="form.perUserOverride"
            class="saber-mono"
            maxlength="10"
            clearable
            :placeholder="t('commerce.promo.code.perUserOverridePlaceholder')"
          />
        </el-form-item>

        <el-form-item
          prop="expiresAt"
          :label="t('commerce.promo.code.expiresAtOverrideLabel')"
          class="promo-code-create__full"
        >
          <el-date-picker
            v-model="form.expiresAt"
            type="datetime"
            class="promo-code-create__full-input"
            clearable
            :placeholder="t('commerce.promo.code.expiresAtOverridePlaceholder')"
            format="YYYY-MM-DD HH:mm:ss"
          />
        </el-form-item>
      </form-section>
    </el-form>
  </form-dialog>
</template>

<script setup lang="ts">
import { computed, nextTick, ref, watch } from 'vue';
import { useI18n } from 'vue-i18n';
import { ElMessage, type FormInstance, type FormRules } from 'element-plus';
import {
  createPromoCodes,
  type CreatePromoCodesInput,
  type PromoBatch,
  type PromoBatchCreateMode,
  type PromoCampaign,
} from '@/api/commerce/promo';
import { BladeBusinessError } from '@/axios';
import FormDialog from '@/components/form-dialog/main.vue';
import FormSection from '@/components/form-section/main.vue';
import { getAuthSession, isSessionCurrent } from '@/utils/session';
import {
  MAX_PROMO_GENERATED_COUNT,
  isCustomPromoDisplayCodeValid,
  isPromoPrefixValid,
  normalizePromoPrefixInput,
  promoBatchCreateModeLabel,
} from '../promoPresentation';

interface CreateCodesFormState {
  create_mode: PromoBatchCreateMode;
  source_name: string;
  custom_code: string;
  code_prefix: string;
  code_count: number;
  max_uses: number;
  perUserOverride: string;
  expiresAt: Date | null;
}

const UNSIGNED_INT_PATTERN = /^[0-9]+$/;
const MAX_INT32 = 2147483647;
const DETERMINISTIC_BUSINESS_CODES = new Set([48201, 48204, 48205, 48211, 48222]);

const emit = defineEmits<{
  created: [batch: PromoBatch];
}>();

const { t } = useI18n();

const visible = ref(false);
const submitting = ref(false);
const submitError = ref('');
const unconfirmedRetry = ref(false);
const targetCampaign = ref<PromoCampaign | null>(null);
const formRef = ref<FormInstance>();

const createRequestId = () => {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `promo-${Date.now()}-${Math.random().toString(36).slice(2, 12)}`;
};

const createInitialForm = (): CreateCodesFormState => ({
  create_mode: 'GENERATED',
  source_name: '',
  custom_code: '',
  code_prefix: '',
  code_count: 100,
  max_uses: 1,
  perUserOverride: '',
  expiresAt: null,
});

const form = ref<CreateCodesFormState>(createInitialForm());
const initialSnapshot = ref('');
const currentRequestId = ref('');
const lastAttemptFingerprint = ref('');

const snapshotForm = (state: CreateCodesFormState) =>
  JSON.stringify({
    ...state,
    expiresAt: state.expiresAt ? state.expiresAt.getTime() : null,
  });

const isDirty = computed(() => visible.value && snapshotForm(form.value) !== initialSnapshot.value);

watch(
  () => snapshotForm(form.value),
  nextFingerprint => {
    if (lastAttemptFingerprint.value && nextFingerprint !== lastAttemptFingerprint.value) {
      currentRequestId.value = createRequestId();
      lastAttemptFingerprint.value = '';
      unconfirmedRetry.value = false;
      submitError.value = '';
    }
  }
);

const rules = computed<FormRules<CreateCodesFormState>>(() => ({
  source_name: [
    {
      required: true,
      message: t('commerce.promo.code.validation.sourceNameRequired'),
      trigger: 'blur',
    },
  ],
  custom_code: [
    {
      validator: (_rule, value: string, callback) => {
        if (form.value.create_mode !== 'CUSTOM') {
          callback();
          return;
        }
        if (!isCustomPromoDisplayCodeValid(value)) {
          callback(new Error(t('commerce.promo.code.validation.customCodeInvalid')));
          return;
        }
        callback();
      },
      trigger: 'blur',
    },
  ],
  code_prefix: [
    {
      validator: (_rule, value: string, callback) => {
        if (form.value.create_mode !== 'GENERATED') {
          callback();
          return;
        }
        if (!isPromoPrefixValid(value)) {
          callback(new Error(t('commerce.promo.code.validation.codePrefixInvalid')));
          return;
        }
        callback();
      },
      trigger: 'blur',
    },
  ],
  code_count: [
    {
      validator: (_rule, value: number, callback) => {
        if (form.value.create_mode !== 'GENERATED') {
          callback();
          return;
        }
        if (!Number.isInteger(value) || value < 1 || value > MAX_PROMO_GENERATED_COUNT) {
          callback(new Error(t('commerce.promo.code.validation.codeCountInvalid')));
          return;
        }
        callback();
      },
      trigger: 'change',
    },
  ],
  max_uses: [
    {
      validator: (_rule, value: number, callback) => {
        if (!Number.isInteger(value) || value < 0 || value > MAX_INT32) {
          callback(new Error(t('commerce.promo.code.validation.maxUsesInvalid')));
          return;
        }
        callback();
      },
      trigger: 'change',
    },
  ],
  perUserOverride: [
    {
      validator: (_rule, value: string, callback) => {
        const trimmed = (value ?? '').trim();
        if (!trimmed) {
          callback();
          return;
        }
        if (!UNSIGNED_INT_PATTERN.test(trimmed)) {
          callback(new Error(t('commerce.promo.code.validation.perUserLimitInvalid')));
          return;
        }
        const parsed = Number.parseInt(trimmed, 10);
        if (!Number.isSafeInteger(parsed) || parsed < 0 || parsed > MAX_INT32) {
          callback(new Error(t('commerce.promo.code.validation.perUserLimitInvalid')));
          return;
        }
        callback();
      },
      trigger: 'blur',
    },
  ],
  expiresAt: [
    {
      validator: (_rule, value: Date | null, callback) => {
        if (!value || !targetCampaign.value) {
          callback();
          return;
        }
        const validFromMs = Date.parse(targetCampaign.value.valid_from);
        if (Number.isFinite(validFromMs) && value.getTime() <= validFromMs) {
          callback(new Error(t('commerce.promo.code.validation.expiresBeforeStart')));
          return;
        }
        callback();
      },
      trigger: 'change',
    },
  ],
}));

const handleModeChange = () => {
  form.value.custom_code = '';
  form.value.code_prefix = '';
  if (
    form.value.create_mode === 'GENERATED' &&
    (!form.value.code_count || form.value.code_count < 1)
  ) {
    form.value.code_count = 100;
  }
  formRef.value?.clearValidate(['custom_code', 'code_prefix', 'code_count']);
};

const handleCloseReset = () => {
  targetCampaign.value = null;
  submitError.value = '';
  unconfirmedRetry.value = false;
  lastAttemptFingerprint.value = '';
  currentRequestId.value = '';
  form.value = createInitialForm();
  initialSnapshot.value = snapshotForm(form.value);
  formRef.value?.clearValidate();
};

const open = (campaign: PromoCampaign) => {
  targetCampaign.value = campaign;
  submitError.value = '';
  unconfirmedRetry.value = false;
  lastAttemptFingerprint.value = '';
  currentRequestId.value = createRequestId();
  form.value = createInitialForm();
  initialSnapshot.value = snapshotForm(form.value);
  visible.value = true;
  void nextTick(() => formRef.value?.clearValidate());
};

const buildPayload = (): CreatePromoCodesInput | null => {
  const campaign = targetCampaign.value;
  if (!campaign) return null;
  if (!currentRequestId.value) {
    currentRequestId.value = createRequestId();
  }

  const payload: CreatePromoCodesInput = {
    campaign_id: campaign.id,
    source_name: form.value.source_name.trim(),
    create_mode: form.value.create_mode,
    max_uses: form.value.max_uses,
    request_id: currentRequestId.value,
  };

  if (form.value.create_mode === 'CUSTOM') {
    payload.custom_code = form.value.custom_code.trim();
    payload.code_count = 1;
  } else {
    payload.code_count = form.value.code_count;
    const prefix = normalizePromoPrefixInput(form.value.code_prefix);
    if (prefix) {
      payload.code_prefix = prefix;
    }
  }

  const perUserRaw = form.value.perUserOverride.trim();
  if (perUserRaw) {
    payload.per_user_limit = Number.parseInt(perUserRaw, 10);
  }
  if (form.value.expiresAt) {
    payload.expires_at = form.value.expiresAt.toISOString();
  }

  return payload;
};

const isDeterministicFailure = (error: object) =>
  error instanceof BladeBusinessError &&
  (DETERMINISTIC_BUSINESS_CODES.has(error.code) ||
    (error.code >= 400 && error.code < 500 && error.code !== 408));

const handleSubmit = async () => {
  if (submitting.value || !formRef.value) return;
  submitError.value = '';
  try {
    await formRef.value.validate();
  } catch {
    return;
  }

  const payload = buildPayload();
  if (!payload) return;

  const fingerprint = snapshotForm(form.value);
  lastAttemptFingerprint.value = fingerprint;
  const generation = getAuthSession()?.generation;
  submitting.value = true;
  try {
    const batch = await createPromoCodes(payload, { silentError: true });
    if (generation && !isSessionCurrent(generation)) return;
    ElMessage.success(t('commerce.promo.code.createdSuccess', { count: batch.code_count }));
    visible.value = false;
    handleCloseReset();
    emit('created', batch);
  } catch (error) {
    if (generation && !isSessionCurrent(generation)) return;
    if (error instanceof BladeBusinessError && isDeterministicFailure(error)) {
      currentRequestId.value = createRequestId();
      lastAttemptFingerprint.value = '';
      unconfirmedRetry.value = false;
      submitError.value = error.message;
      return;
    }
    // 网络超时或非确定性失败：保留原 request_id 供原样幂等重试
    unconfirmedRetry.value = true;
    submitError.value =
      error instanceof BladeBusinessError ? error.message : t('errors.http.networkFailed');
  } finally {
    submitting.value = false;
  }
};

defineExpose({
  open,
});
</script>

<style scoped lang="scss">
.promo-code-create__alert {
  margin-bottom: var(--saber-space-4);
}

.promo-code-create__full {
  grid-column: 1 / -1;
}

.promo-code-create__full-input {
  width: 100%;
  max-width: 100%;
  box-sizing: border-box;
}

.promo-code-create__radio-group {
  display: flex;
  flex-wrap: wrap;
  max-width: 100%;
}

.promo-code-create__hint {
  margin: var(--saber-space-1) 0 0;
  color: var(--saber-text-secondary);
  font-size: var(--saber-font-size-xs);
  line-height: var(--saber-line-height-normal);
}
</style>
