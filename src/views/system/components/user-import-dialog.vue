<template>
  <app-dialog
    :model-value="modelValue"
    size="md"
    :title="t('system.user.importTitle')"
    :submitting="importing"
    @update:model-value="emit('update:modelValue', $event)"
    @cancel="resetState"
    @close="resetState"
  >
    <div class="user-import-dialog">
      <el-alert
        type="info"
        :closable="false"
        show-icon
        :title="t('system.user.importInfo')"
      />

      <el-upload
        v-if="!importResult"
        v-model:file-list="importFiles"
        class="user-import-dialog__upload"
        drag
        accept=".csv"
        :limit="1"
        :auto-upload="false"
        :disabled="importing"
        @change="importResult = undefined"
      >
        <el-icon class="user-import-dialog__upload-icon">
          <UploadFilled />
        </el-icon>
        <div class="user-import-dialog__upload-text">
          {{ t('system.user.importDropText') }}
        </div>
        <template #tip>
          <div class="user-import-dialog__upload-tip">
            {{ t('system.user.importFileHint') }}
          </div>
        </template>
      </el-upload>

      <div v-else class="user-import-dialog__result">
        <el-alert
          :type="importResult.errors.length ? 'warning' : 'success'"
          :closable="false"
          show-icon
          :title="
            t('system.user.importSummary', {
              imported: importResult.imported,
              failed: importResult.errors.length,
            })
          "
          :description="importResult.errors.length ? t('system.user.importPartialHint') : undefined"
        />

        <div class="user-import-dialog__metrics">
          <status-tag
            tone="success"
            :label="t('system.user.importSuccessBanner', { imported: importResult.imported })"
          />
          <status-tag
            v-if="importResult.errors.length"
            tone="danger"
            :label="t('system.user.importFailureCount', { failed: importResult.errors.length })"
          />
        </div>

        <p v-if="importResult.ids.length" class="user-import-dialog__ids saber-mono">
          {{ t('system.user.successIds', { ids: importResult.ids.join(', ') }) }}
        </p>

        <el-table
          v-if="importResult.errors.length"
          :data="importResult.errors"
          class="user-import-dialog__errors"
        >
          <el-table-column prop="row" :label="t('system.user.importRowNumber')" min-width="110">
            <template #default="{ row }">
              <span class="saber-mono">{{ row.row }}</span>
            </template>
          </el-table-column>
          <el-table-column prop="message" :label="t('system.user.importReason')" min-width="240" />
        </el-table>
      </div>
    </div>

    <template #footer-extra>
      <el-button :icon="Download" :disabled="importing" @click="templateDownload">
        {{ t('system.user.downloadTemplate') }}
      </el-button>
    </template>

    <template #footer="{ close }">
      <el-button :disabled="importing" @click="close">{{ t('common.close') }}</el-button>
      <el-button v-if="importResult" type="primary" @click="reselectFile">
        {{ t('system.user.reselectFile') }}
      </el-button>
      <el-button
        v-else
        type="primary"
        :loading="importing"
        :disabled="!importFiles.length"
        @click="startImport"
      >
        {{ t('system.user.startImport') }}
      </el-button>
    </template>
  </app-dialog>
</template>

<script setup lang="ts">
import { ref } from 'vue';
import { useI18n } from 'vue-i18n';
import { Download, UploadFilled } from '@element-plus/icons-vue';
import { ElMessage, type UploadUserFile } from 'element-plus';
import AppDialog from '@/components/app-dialog/main.vue';
import StatusTag from '@/components/status-tag/main.vue';
import { downloadUserTemplate, importUsers, type UserImportResult } from '@/api/system/user';
import { downloadBlob } from '@/utils/download';

interface UserImportDialogProps {
  modelValue: boolean;
  canImport: boolean;
}

const props = defineProps<UserImportDialogProps>();

const emit = defineEmits<{
  'update:modelValue': [visible: boolean];
  imported: [];
}>();

const { t } = useI18n();
const importing = ref(false);
const importFiles = ref<UploadUserFile[]>([]);
const importResult = ref<UserImportResult>();

const resetState = () => {
  if (importing.value) return;
  importFiles.value = [];
  importResult.value = undefined;
};

const reselectFile = () => {
  importFiles.value = [];
  importResult.value = undefined;
};

const templateDownload = async () => {
  await downloadBlob(await downloadUserTemplate(), t('system.user.importTemplateFileName'));
};

const startImport = async () => {
  const file = importFiles.value[0]?.raw;
  if (!props.canImport || importing.value || importResult.value || !file) return;
  if (!/\.csv$/i.test(file.name)) {
    ElMessage.warning(t('system.user.selectCsvWarning'));
    return;
  }
  importing.value = true;
  try {
    importResult.value = await importUsers(file);
    importFiles.value = [];
    if (importResult.value.imported > 0) {
      emit('imported');
    }
  } catch {
    /* 请求失败允许重新点击开始导入；收到行级结果后走重选文件闭环。 */
  } finally {
    importing.value = false;
  }
};
</script>

<style scoped lang="scss">
.user-import-dialog {
  display: flex;
  flex-direction: column;
  gap: var(--saber-space-4);
}

.user-import-dialog__upload {
  width: 100%;
}

.user-import-dialog__upload-icon {
  font-size: var(--saber-font-size-3xl);
  color: var(--el-color-primary);
  margin-bottom: var(--saber-space-2);
}

.user-import-dialog__upload-text {
  color: var(--saber-text-primary);
  font-size: var(--saber-font-size-base);
}

.user-import-dialog__upload-tip {
  color: var(--saber-text-secondary);
  font-size: var(--saber-font-size-xs);
  margin-top: var(--saber-space-2);
}

.user-import-dialog__result {
  display: flex;
  flex-direction: column;
  gap: var(--saber-space-3);
}

.user-import-dialog__metrics {
  display: flex;
  flex-wrap: wrap;
  gap: var(--saber-space-2);
}

.user-import-dialog__ids {
  margin: 0;
  color: var(--saber-text-secondary);
  font-size: var(--saber-font-size-xs);
  overflow-wrap: anywhere;
}

.user-import-dialog__errors {
  width: 100%;
}
</style>
