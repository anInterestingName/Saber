<template>
  <app-dialog
    v-model="visible"
    size="md"
    :title="t('system.mail.diagnostic.title')"
    :subtitle="t('system.mail.diagnostic.subtitle')"
    :submitting="running"
    destroy-on-close
    @close="handleClosed"
  >
    <template v-if="result" #status>
      <status-tag
        :tone="result.ok ? 'success' : 'danger'"
        :label="
          result.ok
            ? t('system.mail.diagnostic.resultPassed')
            : t('system.mail.diagnostic.resultFailed')
        "
      />
    </template>

    <div class="mail-diagnostic">
      <detail-section :columns="2" :divided="false" variant="bordered">
        <field-value
          :label="t('system.mail.diagnostic.targetChannel')"
          :value="targetChannelName"
        />
        <field-value :label="t('system.mail.channels.provider')" :value="targetProviderLabel" />
        <field-value
          v-if="targetEndpoint"
          :label="t('system.mail.channels.endpoint')"
          :value="targetEndpoint"
          mono
          span="full"
        />
      </detail-section>

      <el-form
        ref="formRef"
        :model="form"
        :rules="formRules"
        :disabled="running"
        label-position="top"
        class="mail-diagnostic__form"
      >
        <el-form-item :label="t('system.mail.diagnostic.modeLabel')" prop="mode">
          <el-radio-group v-model="form.mode" class="mail-diagnostic__mode-group">
            <el-radio value="connect" border>
              {{ t('system.mail.diagnostic.modeConnectOnly') }}
            </el-radio>
            <el-radio value="delivery" border>
              {{ t('system.mail.diagnostic.modeTestDelivery') }}
            </el-radio>
          </el-radio-group>
        </el-form-item>

        <template v-if="form.mode === 'delivery'">
          <div class="mail-diagnostic__delivery-grid">
            <el-form-item
              :label="t('system.mail.diagnostic.recipientLabel')"
              prop="testRecipient"
              class="mail-diagnostic__recipient-item"
            >
              <el-input
                v-model="form.testRecipient"
                clearable
                :placeholder="t('system.mail.diagnostic.recipientPlaceholder')"
              />
            </el-form-item>

            <el-form-item :label="t('system.mail.diagnostic.sceneLabel')" prop="sceneCode">
              <el-select v-model="form.sceneCode" class="mail-diagnostic__full-control">
                <el-option
                  v-for="scene in MAIL_SCENES"
                  :key="scene.sceneCode"
                  :label="t(scene.labelKey)"
                  :value="scene.sceneCode"
                />
              </el-select>
            </el-form-item>

            <el-form-item :label="t('system.mail.diagnostic.localeLabel')" prop="locale">
              <el-select v-model="form.locale" class="mail-diagnostic__full-control">
                <el-option
                  v-for="loc in MAIL_LOCALES"
                  :key="loc"
                  :label="localeLabel(loc)"
                  :value="loc"
                />
              </el-select>
            </el-form-item>
          </div>
        </template>
      </el-form>

      <p class="mail-diagnostic__notice">
        {{ t('system.mail.diagnostic.rateLimitNotice') }}
      </p>

      <section v-if="result" class="mail-diagnostic__result">
        <div class="mail-diagnostic__result-summary">
          <status-tag
            :tone="result.ok ? 'success' : 'danger'"
            :label="resultSummaryTitle"
          />
          <span v-if="result.summary" class="mail-diagnostic__result-summary-text">
            {{ result.summary }}
          </span>
        </div>

        <ol class="mail-diagnostic__steps">
          <li
            v-for="step in displaySteps"
            :key="step.stage"
            class="mail-diagnostic__step"
            :class="`mail-diagnostic__step--${step.status.toLowerCase()}`"
          >
            <div class="mail-diagnostic__step-header">
              <div class="mail-diagnostic__step-title">
                <el-icon
                  class="mail-diagnostic__step-icon"
                  :class="`mail-diagnostic__step-icon--${step.status.toLowerCase()}`"
                >
                  <CircleCheck v-if="step.status === 'PASSED'" />
                  <CircleClose v-else-if="step.status === 'FAILED'" />
                  <Remove v-else />
                </el-icon>
                <span class="mail-diagnostic__step-name">
                  {{ stageLabel(step.stage) }}
                </span>
              </div>
              <div class="mail-diagnostic__step-meta">
                <span
                  v-if="step.status !== 'SKIPPED'"
                  class="mail-diagnostic__step-latency saber-mono"
                >
                  {{ t('system.mail.diagnostic.stepLatency', { ms: step.latencyMs }) }}
                </span>
                <status-tag
                  :tone="stepTone(step.status)"
                  :variant="step.status === 'FAILED' ? 'minimal' : 'auto'"
                  :label="stepStatusLabel(step.status)"
                />
              </div>
            </div>

            <p v-if="step.message" class="mail-diagnostic__step-message">
              {{ step.message }}
            </p>
            <p v-if="step.errorCode" class="mail-diagnostic__step-detail">
              <span class="mail-diagnostic__step-detail-label">
                {{ t('system.mail.diagnostic.errorCodeLabel') }}:
              </span>
              <span class="saber-mono">{{ step.errorCode }}</span>
            </p>
            <p v-if="step.suggestion" class="mail-diagnostic__step-suggestion">
              <span class="mail-diagnostic__step-detail-label">
                {{ t('system.mail.diagnostic.suggestionLabel') }}:
              </span>
              <span>{{ step.suggestion }}</span>
            </p>
          </li>
        </ol>

        <detail-section
          v-if="result.providerMessageId || result.testedAt"
          :columns="2"
          :divided="false"
          variant="bordered"
        >
          <field-value
            v-if="result.providerMessageId"
            :label="t('system.mail.diagnostic.providerMessageId')"
            :value="result.providerMessageId"
            mono
            copyable
          />
          <field-value
            v-if="result.testedAt"
            :label="t('system.mail.diagnostic.testedAt')"
            :value="formatTimestamp(result.testedAt)"
            mono
          />
        </detail-section>
      </section>

      <inline-hint :text="t('system.mail.diagnostic.spfDkimNotice')" />
    </div>

    <template #footer="{ close }">
      <el-button :disabled="running" @click="close()">
        {{ t('system.mail.diagnostic.close') }}
      </el-button>
      <el-button type="primary" :loading="running" @click="handleRun">
        {{
          running
            ? t('system.mail.diagnostic.running')
            : result
              ? t('system.mail.diagnostic.rerunButton')
              : t('system.mail.diagnostic.runButton')
        }}
      </el-button>
    </template>
  </app-dialog>
</template>

<script setup lang="ts">
import { computed, nextTick, ref, watch } from 'vue';
import { useI18n } from 'vue-i18n';
import dayjs from 'dayjs';
import { ElForm, type FormRules } from 'element-plus';
import { CircleCheck, CircleClose, Remove } from '@element-plus/icons-vue';
import AppDialog from '@/components/app-dialog/main.vue';
import DetailSection from '@/components/detail-section/main.vue';
import FieldValue from '@/components/field-value/main.vue';
import InlineHint from '@/components/inline-hint/main.vue';
import StatusTag from '@/components/status-tag/main.vue';
import { useUserStore } from '@/store/user';
import type { StatusTone } from '@/types/primitives';
import {
  diagnoseMailChannel,
  type DiagnoseMailChannelResponse,
  type MailChannel,
  type MailDiagnosticStage,
  type MailDiagnosticStep,
  type MailDiagnosticStepStatus,
  type MailEffectiveSummary,
  type MailLocale,
  type MailSceneCode,
} from '@/api/system/mail';
import {
  hasMailHeaderInjection,
  isValidMailAddress,
  MAIL_LOCALES,
  MAIL_SCENES,
} from '../mailPresets';

type DiagnosticMode = 'connect' | 'delivery';

interface MailDiagnosticDialogProps {
  modelValue: boolean;
  channel?: MailChannel | null;
  channelId?: string;
  effectiveSummary?: MailEffectiveSummary | null;
  initialMode?: DiagnosticMode;
  initialSceneCode?: MailSceneCode;
  initialLocale?: MailLocale;
}

interface DiagnosticForm {
  mode: DiagnosticMode;
  testRecipient: string;
  sceneCode: MailSceneCode;
  locale: MailLocale;
}

const DIAGNOSTIC_STAGES: readonly MailDiagnosticStage[] = [
  'CREDENTIAL',
  'NETWORK_TLS',
  'AUTH',
  'TEST_DELIVERY',
];

const props = withDefaults(defineProps<MailDiagnosticDialogProps>(), {
  channel: null,
  channelId: '',
  effectiveSummary: null,
  initialMode: 'connect',
  initialSceneCode: 'system.test_mail',
  initialLocale: undefined,
});

const emit = defineEmits<{
  'update:modelValue': [visible: boolean];
  completed: [result: DiagnoseMailChannelResponse];
}>();

const { t, locale: uiLocale } = useI18n();
const userStore = useUserStore();

const formRef = ref<InstanceType<typeof ElForm>>();
const running = ref(false);
const result = ref<DiagnoseMailChannelResponse | null>(null);
let runSeq = 0;

const resolveDefaultLocale = (): MailLocale =>
  String(uiLocale.value).toLowerCase().startsWith('en') ? 'en-US' : 'zh-CN';

const resolveDefaultRecipient = (): string => {
  const email = userStore.userInfo?.email?.trim() || '';
  return isValidMailAddress(email) ? email : '';
};

const createInitialForm = (): DiagnosticForm => ({
  mode: props.initialMode,
  testRecipient: resolveDefaultRecipient(),
  sceneCode: props.initialSceneCode || 'system.test_mail',
  locale: props.initialLocale || resolveDefaultLocale(),
});

const form = ref<DiagnosticForm>(createInitialForm());

const visible = computed({
  get: () => props.modelValue,
  set: value => emit('update:modelValue', value),
});

const resolvedChannelId = computed(() => {
  const raw = props.channel?.id || props.channelId || '';
  return raw && raw !== '0' ? raw : '';
});

const targetChannelName = computed(
  () =>
    props.channel?.name ||
    props.effectiveSummary?.channelName ||
    t('system.mail.diagnostic.effectiveChannelLabel')
);

const targetProviderLabel = computed(() => {
  const provider = props.channel?.provider || props.effectiveSummary?.provider || '';
  if (!provider) return '—';
  return t(`system.mail.providers.${provider}`);
});

const targetEndpoint = computed(() => {
  const provider = props.channel?.provider || props.effectiveSummary?.provider || '';
  const host = props.channel?.host || props.effectiveSummary?.host || '';
  const port = props.channel?.port || props.effectiveSummary?.port || 0;
  if (!host) return '';
  if (provider === 'RESEND_API') return host;
  return port > 0 ? `${host}:${port}` : host;
});

const resultSummaryTitle = computed(() => {
  if (!result.value) return '';
  const base = result.value.ok
    ? t('system.mail.diagnostic.resultPassed')
    : t('system.mail.diagnostic.resultFailed');
  const latency = t('system.mail.diagnostic.totalLatency', { ms: result.value.totalLatencyMs });
  return `${base} · ${latency}`;
});

const displaySteps = computed<MailDiagnosticStep[]>(() => {
  if (!result.value) return [];
  const stepMap = new Map<MailDiagnosticStage, MailDiagnosticStep>(
    (result.value.steps || []).map(step => [step.stage, step])
  );
  return DIAGNOSTIC_STAGES.map(
    stage =>
      stepMap.get(stage) || {
        stage,
        status: 'SKIPPED',
        errorCode: '',
        message: '',
        suggestion: '',
        latencyMs: 0,
      }
  );
});

const formRules = computed<FormRules<DiagnosticForm>>(() => ({
  testRecipient: [
    {
      validator: (_rule, value: string, callback) => {
        if (form.value.mode !== 'delivery') {
          callback();
          return;
        }
        const trimmed = (value || '').trim();
        if (!trimmed) {
          callback(new Error(t('system.mail.diagnostic.recipientRequired')));
          return;
        }
        if (hasMailHeaderInjection(trimmed) || !isValidMailAddress(trimmed)) {
          callback(new Error(t('system.mail.diagnostic.recipientInvalid')));
          return;
        }
        callback();
      },
      trigger: ['blur', 'change'],
    },
  ],
}));

const localeLabel = (loc: MailLocale) =>
  loc === 'en-US' ? t('system.mail.templates.localeEn') : t('system.mail.templates.localeZh');

const stageLabel = (stage: MailDiagnosticStage) => t(`system.mail.diagnostic.stages.${stage}`);

const stepStatusLabel = (status: MailDiagnosticStepStatus) =>
  t(`system.mail.diagnostic.stepStatus.${status}`);

const stepTone = (status: MailDiagnosticStepStatus): StatusTone => {
  if (status === 'PASSED') return 'success';
  if (status === 'FAILED') return 'danger';
  return 'neutral';
};

const formatTimestamp = (value?: string) => {
  if (!value) return '—';
  const parsed = dayjs(value);
  return parsed.isValid() ? parsed.format('YYYY-MM-DD HH:mm:ss') : value;
};

const resetState = () => {
  runSeq += 1;
  running.value = false;
  result.value = null;
  form.value = createInitialForm();
  void nextTick(() => formRef.value?.clearValidate());
};

watch(
  () => [
    props.modelValue,
    props.channel?.id,
    props.channelId,
    props.initialMode,
    props.initialSceneCode,
    props.initialLocale,
  ],
  ([open]) => {
    if (open) resetState();
  },
  { immediate: true }
);

watch(
  () => form.value.mode,
  () => {
    void nextTick(() => formRef.value?.clearValidate(['testRecipient']));
  }
);

const handleRun = async () => {
  if (running.value) return;
  try {
    await formRef.value?.validate();
  } catch {
    return;
  }

  const currentSeq = ++runSeq;
  running.value = true;
  try {
    const response = await diagnoseMailChannel({
      ...(resolvedChannelId.value ? { channelId: resolvedChannelId.value } : {}),
      ...(form.value.mode === 'delivery'
        ? {
            testRecipient: form.value.testRecipient.trim(),
            sceneCode: form.value.sceneCode,
            locale: form.value.locale,
          }
        : {}),
    });
    if (currentSeq !== runSeq || !visible.value) return;
    result.value = response;
    emit('completed', response);
  } catch {
    // 统一错误提示由 axios.ts 拦截器处理，此处仅恢复执行状态。
  } finally {
    if (currentSeq === runSeq) {
      running.value = false;
    }
  }
};

const handleClosed = () => {
  runSeq += 1;
  running.value = false;
  result.value = null;
};
</script>

<style scoped lang="scss">
.mail-diagnostic {
  display: flex;
  flex-direction: column;
  gap: var(--saber-space-4);
}

.mail-diagnostic__form {
  display: flex;
  flex-direction: column;
  gap: var(--saber-space-3);

  :deep(.el-form-item) {
    margin-bottom: 0;
  }
}

.mail-diagnostic__mode-group {
  display: flex;
  flex-wrap: wrap;
  gap: var(--saber-space-2);
}

.mail-diagnostic__delivery-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: var(--saber-space-4);
}

.mail-diagnostic__recipient-item {
  grid-column: 1 / -1;
}

.mail-diagnostic__full-control {
  width: 100%;
}

.mail-diagnostic__notice {
  margin: 0;
  color: var(--saber-text-tertiary);
  font-size: var(--saber-font-size-xs);
  line-height: var(--saber-line-height-normal);
}

.mail-diagnostic__result {
  display: flex;
  flex-direction: column;
  gap: var(--saber-space-3);
}

.mail-diagnostic__result-summary {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--saber-space-2);
}

.mail-diagnostic__result-summary-text {
  color: var(--saber-text-secondary);
  font-size: var(--saber-font-size-sm);
  line-height: var(--saber-line-height-normal);
}

.mail-diagnostic__steps {
  display: flex;
  flex-direction: column;
  gap: var(--saber-space-2);
  margin: 0;
  padding: 0;
  list-style: none;
}

.mail-diagnostic__step {
  display: flex;
  flex-direction: column;
  gap: var(--saber-space-1);
  padding: var(--saber-space-3);
  border: 1px solid var(--saber-border);
  border-radius: var(--saber-radius-control);
  background: var(--saber-surface-muted);
}

.mail-diagnostic__step--passed {
  border-color: var(--saber-border);
  background: var(--saber-surface);
}

.mail-diagnostic__step--failed {
  border-color: var(--saber-border);
  border-left: 3px solid var(--saber-status-danger-dot);
  background: var(--saber-status-danger-soft);
}

.mail-diagnostic__step-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--saber-space-2);
  flex-wrap: wrap;
}

.mail-diagnostic__step-title {
  display: inline-flex;
  align-items: center;
  gap: var(--saber-space-2);
  min-width: 0;
}

.mail-diagnostic__step-icon {
  flex: 0 0 auto;
  font-size: var(--saber-font-size-md);
}

.mail-diagnostic__step-icon--passed {
  color: var(--saber-status-success-text);
}

.mail-diagnostic__step-icon--failed {
  color: var(--saber-status-danger-text);
}

.mail-diagnostic__step-icon--skipped {
  color: var(--saber-text-tertiary);
}

.mail-diagnostic__step-name {
  color: var(--saber-text-primary);
  font-size: var(--saber-font-size-sm);
  font-weight: 600;
  line-height: var(--saber-line-height-tight);
}

.mail-diagnostic__step-meta {
  display: inline-flex;
  align-items: center;
  gap: var(--saber-space-2);
}

.mail-diagnostic__step-latency {
  color: var(--saber-text-tertiary);
  font-size: var(--saber-font-size-xs);
}

.mail-diagnostic__step-message,
.mail-diagnostic__step-detail,
.mail-diagnostic__step-suggestion {
  margin: 0;
  padding-left: var(--saber-space-6);
  color: var(--saber-text-secondary);
  font-size: var(--saber-font-size-xs);
  line-height: var(--saber-line-height-normal);
  overflow-wrap: anywhere;
}

.mail-diagnostic__step-detail-label {
  color: var(--saber-text-primary);
  font-weight: 500;
}

@media (max-width: 640px) {
  .mail-diagnostic__delivery-grid {
    grid-template-columns: minmax(0, 1fr);
  }
}
</style>
