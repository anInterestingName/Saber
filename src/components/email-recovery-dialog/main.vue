<template>
  <app-dialog
    :model-value="modelValue"
    :title="t('login.recoveryDialogTitle')"
    :submitting="submitting"
    @update:model-value="emit('update:modelValue', $event)"
    @close="clear"
  >
    <el-alert
      type="warning"
      :closable="false"
      show-icon
      :title="t('login.recoveryDialogManualWarning')"
    />
    <el-form
      ref="formRef"
      :model="form"
      :rules="rules"
      label-position="top"
      :disabled="submitting"
      @submit.prevent="submit"
    >
      <el-form-item :label="t('login.recoveryTicketLabel')" prop="reference"
        ><el-input
          v-model.trim="form.reference"
          maxlength="80"
          :placeholder="t('login.recoveryTicketPlaceholder')"
      /></el-form-item>
      <el-form-item :label="t('login.recoveryAdminPasswordLabel')" prop="password"
        ><el-input
          v-model="form.password"
          type="password"
          show-password
          autocomplete="current-password"
      /></el-form-item>
    </el-form>
    <template #footer
      ><el-button :disabled="submitting" @click="emit('update:modelValue', false)">{{
        t('login.recoveryDialogCancel')
      }}</el-button
      ><el-button type="danger" :loading="submitting" @click="submit">{{
        t('login.recoveryDialogConfirm')
      }}</el-button></template
    >
  </app-dialog>
</template>
<script setup lang="ts">
import { computed, onBeforeUnmount, ref, watch } from 'vue';
import { useI18n } from 'vue-i18n';
import { ElForm, ElMessage, type FormRules } from 'element-plus';
import AppDialog from '@/components/app-dialog/main.vue';
import { recoverEmail } from '@/api/email';
import { useUserStore } from '@/store/user';

const props = defineProps<{ modelValue: boolean; userId: string }>();
const emit = defineEmits<{ 'update:modelValue': [value: boolean] }>();
const { t } = useI18n();
const user = useUserStore();
const formRef = ref<InstanceType<typeof ElForm>>();
const form = ref({ reference: '', password: '' });
const submitting = ref(false);
const rules = computed<FormRules>(() => ({
  reference: [
    {
      required: true,
      pattern: /^[A-Za-z0-9][A-Za-z0-9._/-]{5,79}$/,
      message: t('login.recoveryTicketRule'),
    },
  ],
  password: [{ required: true, message: t('login.recoveryAdminPasswordRule') }],
}));
let alive = true;
let revision = 0;
const clear = () => {
  ++revision;
  form.value = { reference: '', password: '' };
  formRef.value?.clearValidate();
};
const submit = async () => {
  if (submitting.value || !props.modelValue || !props.userId) return;
  submitting.value = true;
  const generation = user.sessionGeneration;
  const current = revision;
  try {
    if (!(await formRef.value?.validate().catch(() => false))) return;
    const result = await recoverEmail(props.userId, form.value.password, form.value.reference);
    if (!alive || generation !== user.sessionGeneration || current !== revision) return;
    ElMessage.success(
      t('login.recoveryAuthorizedAt', {
        time: new Date(result.data.data.expiresAt * 1000).toLocaleTimeString(),
      })
    );
    emit('update:modelValue', false);
  } catch {
    /* 普通接口错误由统一Axios显示，输入可重试。 */
  } finally {
    form.value.password = '';
    submitting.value = false;
  }
};
watch(() => [props.modelValue, props.userId, user.sessionGeneration], clear);
onBeforeUnmount(() => {
  alive = false;
  clear();
});
</script>
