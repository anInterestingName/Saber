<template>
  <form-dialog
    v-model="visible"
    :mode="form.id ? 'edit' : 'add'"
    :entity-name="t('vpn.panelEditor.entityName')"
    :subtitle="subtitle"
    :submitting="saving"
    :loading="reloading"
    :confirm-disabled="conflict"
    :dirty="dirty"
    destroy-on-close
    @confirm="submit"
  >
    <div v-if="errorMessage" class="panel-editor-feedback">
      <el-alert
        :title="errorMessage"
        :type="conflict ? 'warning' : 'error'"
        :closable="false"
        show-icon
      />
      <el-button v-if="conflict" type="primary" link :loading="reloading" @click="reload">
        {{ t('vpn.panelEditor.reloadConfig') }}
      </el-button>
      <span v-if="conflict" class="panel-editor-hint">{{ t('vpn.panelEditor.reloadHint') }}</span>
    </div>
    <el-form
      ref="editor"
      :model="form"
      :rules="rules"
      :disabled="saving || reloading"
      label-position="top"
      @submit.prevent="submit"
    >
      <form-section :title="t('vpn.panelEditor.basicSection')">
        <el-form-item :label="t('vpn.panelEditor.keyLabel')" prop="key">
          <el-input
            v-model="form.key"
            :readonly="!!form.id"
            maxlength="32"
            :placeholder="t('vpn.panelEditor.keyPlaceholder')"
          />
        </el-form-item>
        <el-form-item :label="t('vpn.panelEditor.nameLabel')" prop="name">
          <el-input
            v-model="form.name"
            maxlength="80"
            :placeholder="t('vpn.panelEditor.namePlaceholder')"
          />
        </el-form-item>
        <el-form-item
          :label="t('vpn.panelEditor.originLabel')"
          prop="origin"
          class="panel-editor-origin"
        >
          <el-input
            v-model="form.origin"
            maxlength="255"
            :placeholder="t('vpn.panelEditor.originPlaceholder')"
          />
        </el-form-item>
      </form-section>
      <form-section :title="t('vpn.panelEditor.credentialsSection')">
        <el-form-item :label="t('vpn.panelEditor.usernameLabel')" prop="username">
          <el-input
            v-model="form.username"
            autocomplete="off"
            :placeholder="
              form.id
                ? t('vpn.panelEditor.usernameKeepPlaceholder')
                : t('vpn.panelEditor.usernameCreatePlaceholder')
            "
            maxlength="128"
          />
        </el-form-item>
        <el-form-item :label="t('vpn.panelEditor.passwordLabel')" prop="password">
          <el-input
            v-model="form.password"
            type="password"
            autocomplete="new-password"
            :placeholder="
              form.id
                ? t('vpn.panelEditor.passwordKeepPlaceholder')
                : t('vpn.panelEditor.passwordCreatePlaceholder')
            "
            maxlength="512"
          />
        </el-form-item>
      </form-section>
      <form-section :title="t('vpn.panelEditor.enableSection')">
        <el-form-item :label="t('vpn.panelEditor.createProtocolLabel')">
          <el-select
            v-model="form.createProtocol"
            :placeholder="t('vpn.panelEditor.unconfigured')"
            clearable
            :empty-values="['', null, undefined]"
            value-on-clear=""
          >
            <el-option
              v-for="protocol in protocols"
              :key="protocol"
              :label="protocol.toUpperCase()"
              :value="protocol"
            />
          </el-select>
        </el-form-item>
        <el-form-item :label="t('vpn.panelEditor.enablePanelLabel')">
          <el-switch v-model="form.enabled" />
        </el-form-item>
      </form-section>
    </el-form>
  </form-dialog>
</template>

<script setup lang="ts">
import { computed, onScopeDispose, ref, watch } from 'vue';
import { useI18n } from 'vue-i18n';
import { ElMessage, type FormInstance, type FormRules } from 'element-plus';
import { getPanel, savePanel, type PanelForm, type VpnPanel } from '@/api/vpn/panel';
import { BladeBusinessError } from '@/axios';
import FormDialog from '@/components/form-dialog/main.vue';
import FormSection from '@/components/form-section/main.vue';
import { useFormDirty } from '@/composables/useFormDirty';
import { matchesVpnBackendMessage } from '../accountPresentation';

const visible = defineModel<boolean>({ required: true });
const props = defineProps<{ panel?: VpnPanel }>();
const emit = defineEmits<{ saved: [panel: VpnPanel] }>();
const { t } = useI18n();
const protocols = ['vless', 'vmess', 'trojan'] as const;
const toForm = (panel?: VpnPanel): PanelForm => ({
  id: panel?.id,
  revision: panel?.revision,
  key: panel?.key ?? '',
  name: panel?.name ?? '',
  origin: panel?.origin ?? '',
  enabled: panel?.enabled ?? true,
  createProtocol: panel?.createProtocol ?? '',
});

const editor = ref<FormInstance>();
const initialForm = ref(toForm());
const form = ref(toForm());
const saving = ref(false);
const reloading = ref(false);
const conflict = ref(false);
const errorMessage = ref('');
let request: AbortController | undefined;

const subtitle = computed(() =>
  initialForm.value.id ? `${initialForm.value.name} · ${initialForm.value.key}` : undefined
);
const { dirty, markClean } = useFormDirty(form, {
  enabled: () => visible.value,
});
const rules = computed<FormRules<PanelForm>>(() => ({
  key: [
    {
      required: true,
      pattern: /^[a-z][a-z0-9-]{1,31}$/,
      message: t('vpn.panelEditor.rules.keyPattern'),
    },
  ],
  name: [{ required: true, whitespace: true, message: t('vpn.panelEditor.rules.nameRequired') }],
  origin: [
    {
      required: true,
      pattern: /^https:\/\/[^/?#@\s]+\/?$/,
      message: t('vpn.panelEditor.rules.originPattern'),
    },
  ],
  username: [
    {
      required: !form.value.id,
      pattern: /^\S(?:.*\S)?$/,
      message: t('vpn.panelEditor.rules.usernamePattern'),
    },
  ],
  password: [{ required: !form.value.id, message: t('vpn.panelEditor.rules.passwordRequired') }],
}));

const reset = (panel?: VpnPanel) => {
  initialForm.value = toForm(panel);
  form.value = { ...initialForm.value };
  markClean(initialForm.value);
  conflict.value = false;
  errorMessage.value = '';
  editor.value?.clearValidate();
};

watch(visible, open => {
  request?.abort();
  saving.value = false;
  reloading.value = false;
  reset(open ? props.panel : undefined);
});

const reload = async () => {
  if (!form.value.id || reloading.value || saving.value) return;
  const current = new AbortController();
  request = current;
  reloading.value = true;
  try {
    const { data } = await getPanel(form.value.id, current.signal);
    if (!current.signal.aborted) reset(data.data);
  } catch {
    if (!current.signal.aborted) errorMessage.value = t('vpn.panelEditor.errors.reloadUnavailable');
  } finally {
    if (!current.signal.aborted) reloading.value = false;
  }
};

const submit = async () => {
  if (!editor.value || saving.value || reloading.value || conflict.value) return;
  const current = new AbortController();
  request = current;
  saving.value = true;
  errorMessage.value = '';
  try {
    if (!(await editor.value.validate().catch(() => false)) || current.signal.aborted) return;
    const { data } = await savePanel({ ...form.value }, current.signal);
    if (current.signal.aborted) return;
    visible.value = false;
    ElMessage.success(t('vpn.panelEditor.saveSuccess'));
    emit('saved', data.data);
  } catch (error) {
    if (current.signal.aborted) return;
    if (error instanceof BladeBusinessError && error.code === 400) {
      conflict.value =
        !!form.value.id && matchesVpnBackendMessage(error.message, 'panelConfigChanged');
      errorMessage.value = error.message;
    } else {
      errorMessage.value = t('vpn.panelEditor.errors.saveFailed');
    }
  } finally {
    if (!current.signal.aborted) saving.value = false;
  }
};

onScopeDispose(() => request?.abort());
</script>

<style scoped>
.panel-editor-origin {
  grid-column: 1 / -1;
}

.panel-editor-feedback {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  margin-block-end: var(--saber-space-5);
  gap: var(--saber-space-2);
}

.panel-editor-hint {
  color: var(--saber-text-secondary);
  font-size: var(--saber-font-size-xs);
}
</style>
