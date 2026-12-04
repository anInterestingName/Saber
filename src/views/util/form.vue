<template>
  <page-container layout="content">
    <basic-container class="form-demo">
      <div class="form-demo__header">
        <h2>{{ t('utilPages.form.title') }}</h2>
      </div>
      <el-form ref="formRef" :model="form" :rules="formRules" label-width="auto">
        <el-form-item :label="t('utilPages.form.username')" prop="username">
          <el-input
            v-model="form.username"
            maxlength="50"
            :placeholder="t('utilPages.form.usernamePlaceholder')"
          />
        </el-form-item>
        <el-form-item :label="t('utilPages.form.password')" prop="password">
          <el-input
            v-model="form.password"
            type="password"
            maxlength="64"
            show-password
            :placeholder="t('utilPages.form.passwordPlaceholder')"
          />
        </el-form-item>
        <el-form-item :label="t('utilPages.form.confirmPassword')" prop="confirmPassword">
          <el-input
            v-model="form.confirmPassword"
            type="password"
            maxlength="64"
            show-password
            :placeholder="t('utilPages.form.confirmPasswordPlaceholder')"
          />
        </el-form-item>
        <el-form-item :label="t('utilPages.form.date')" prop="date">
          <el-date-picker
            v-model="form.date"
            type="date"
            value-format="YYYY-MM-DD"
            :placeholder="t('utilPages.form.datePlaceholder')"
          />
        </el-form-item>
        <el-form-item :label="t('utilPages.form.signature')" prop="signature">
          <el-input
            v-model="form.signature"
            type="textarea"
            :rows="6"
            maxlength="500"
            show-word-limit
            :placeholder="t('utilPages.form.signaturePlaceholder')"
          />
        </el-form-item>
        <div class="form-demo__actions">
          <el-button :icon="RefreshLeft" @click="handleReset">{{ t('common.reset') }}</el-button>
          <el-button type="primary" :icon="CircleCheck" @click="handleValidate">
            {{ t('utilPages.form.validate') }}
          </el-button>
        </div>
      </el-form>
    </basic-container>
  </page-container>
</template>

<script setup lang="ts">
import { computed, ref } from 'vue';
import { useI18n } from 'vue-i18n';
import { CircleCheck, RefreshLeft } from '@element-plus/icons-vue';
import { ElForm, ElMessage, type FormItemRule, type FormRules } from 'element-plus';

interface DemoForm {
  username: string;
  password: string;
  confirmPassword: string;
  date: string;
  signature: string;
}

const createInitialForm = (): DemoForm => ({
  username: '',
  password: '',
  confirmPassword: '',
  date: '',
  signature: '',
});

const { t } = useI18n();
const formRef = ref<InstanceType<typeof ElForm>>();
const form = ref<DemoForm>(createInitialForm());
const validateConfirmPassword: FormItemRule['validator'] = (_rule, value, callback) => {
  if (!value) {
    callback(new Error(t('utilPages.form.confirmPasswordPlaceholder')));
    return;
  }
  if (value !== form.value.password) {
    callback(new Error(t('utilPages.form.passwordMismatch')));
    return;
  }
  callback();
};
const formRules = computed<FormRules>(() => ({
  username: [{ required: true, message: t('utilPages.form.usernamePlaceholder'), trigger: 'blur' }],
  password: [{ required: true, message: t('utilPages.form.passwordPlaceholder'), trigger: 'blur' }],
  confirmPassword: [{ validator: validateConfirmPassword, trigger: 'blur' }],
}));

const handleReset = () => {
  form.value = createInitialForm();
  formRef.value?.resetFields();
};

const handleValidate = async () => {
  if (!formRef.value) return;
  const valid = await formRef.value.validate().catch(() => false);
  if (!valid) return;
  ElMessage.success(t('utilPages.form.validateSuccess'));
  form.value.password = '';
  form.value.confirmPassword = '';
  formRef.value.clearValidate(['password', 'confirmPassword']);
};
</script>

<style scoped lang="scss">
.form-demo {
  max-width: 760px;
}

.form-demo__header {
  margin-bottom: var(--saber-space-5);

  h2 {
    margin: 0;
    color: var(--saber-text-primary);
    font-size: 16px;
    font-weight: 600;
    line-height: 32px;
    letter-spacing: 0;
  }
}

.form-demo__actions {
  display: flex;
  justify-content: flex-end;
  gap: var(--saber-space-2);

  :deep(.el-button + .el-button) {
    margin-left: 0;
  }
}

:deep(.el-date-editor) {
  width: 100%;
}

@media (max-width: 767px) {
  .form-demo__actions {
    justify-content: flex-start;
  }
}
</style>
