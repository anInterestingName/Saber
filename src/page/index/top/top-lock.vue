<template>
  <button
    v-if="text"
    type="button"
    class="top-lock-trigger"
    :aria-label="text"
    @click="handleLock"
  >
    {{ text }}
  </button>
  <button
    v-else
    type="button"
    class="top-lock-trigger"
    :aria-label="t('layout.lockTooltip')"
    @click="handleLock"
  >
    <i class="icon-suoping" aria-hidden="true"></i>
  </button>
  <app-dialog v-model="box" :title="t('layout.setLockTitle')" size="sm" @close="handleDialogClose">
    <el-form :model="form" ref="formRef" label-width="auto" @submit.prevent="handleSetLock">
      <el-form-item
        :label="t('layout.setLockLabel')"
        prop="passwd"
        :rules="[{ required: true, whitespace: true, message: t('layout.setLockRequired') }]"
      >
        <el-input
          v-model="form.passwd"
          type="password"
          show-password
          autocomplete="new-password"
          :placeholder="t('layout.setLockPlaceholder')"
        >
          <template #append>
            <el-button native-type="submit" :aria-label="t('layout.setLockConfirmAria')">
              <el-icon><Lock /></el-icon>
            </el-button>
          </template>
        </el-input>
      </el-form-item>
    </el-form>
  </app-dialog>
</template>

<script setup lang="ts">
import { nextTick, reactive, ref } from 'vue';
import { useI18n } from 'vue-i18n';
import { useRouter } from 'vue-router';
import { storeToRefs } from 'pinia';
import type { FormInstance } from 'element-plus';
import { Lock } from '@element-plus/icons-vue';
import { validateNull } from '@/utils/validate';
import { useCommonStore } from '@/store/common';
import AppDialog from '@/components/app-dialog/main.vue';

defineOptions({
  name: 'top-lock',
});

defineProps<{
  text?: string;
}>();

const { t } = useI18n();
const router = useRouter();
const commonStore = useCommonStore();
const { lockPassword } = storeToRefs(commonStore);

const box = ref(false);
const formRef = ref<FormInstance>();
const form = reactive({
  passwd: '',
});

const handleDialogClose = () => {
  form.passwd = '';
  formRef.value?.clearValidate();
};

const handleLock = () => {
  if (validateNull(lockPassword.value)) {
    form.passwd = '';
    box.value = true;
    void nextTick(() => formRef.value?.clearValidate());
    return;
  }
  commonStore.lock();
  setTimeout(() => {
    void router.push({ path: '/lock' });
  }, 100);
};

const handleSetLock = async () => {
  if (!formRef.value) return;
  const valid = await formRef.value.validate().catch(() => false);
  if (!valid || !form.passwd.trim()) return;
  commonStore.setLockPassword(form.passwd);
  box.value = false;
  form.passwd = '';
  handleLock();
};
</script>

<style lang="scss" scoped>
.top-lock-trigger {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 100%;
  height: 100%;
  padding: 0;
  border: 0;
  color: inherit;
  font: inherit;
  background: transparent;
  cursor: pointer;
}
</style>
