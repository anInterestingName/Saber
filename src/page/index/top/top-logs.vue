<template>
  <button
    type="button"
    class="top-logs-trigger"
    :aria-label="t('layout.logsTitle')"
    @click="handleOpen"
  >
    <el-badge :value="logsFlag ? '' : logsLen" :hidden="logsFlag" :max="99">
      <i class="icon-rizhi1" aria-hidden="true"></i>
    </el-badge>
  </button>
  <app-dialog v-model="box" :title="t('layout.logsTitle')" size="lg">
    <el-empty v-if="logsFlag" :description="t('layout.logsEmpty')" />
    <template v-else>
      <div class="top-logs__toolbar">
        <el-button type="primary" :loading="sending" :disabled="logsFlag" @click="send">
          <el-icon><Upload /></el-icon>
          <span>{{ t('layout.logsUpload') }}</span>
        </el-button>
        <el-button type="danger" plain :disabled="sending || logsFlag" @click="clear">
          <el-icon><Delete /></el-icon>
          <span>{{ t('layout.logsClear') }}</span>
        </el-button>
      </div>
      <el-table :data="logsList">
        <el-table-column prop="type" :label="t('layout.logsColType')" min-width="80" />
        <el-table-column prop="traceId" :label="t('layout.logsColTraceId')" min-width="170">
          <template #default="{ row }">
            <copy-chip :value="row.traceId" :label="t('layout.logsColTraceId')" plain />
          </template>
        </el-table-column>
        <el-table-column
          prop="url"
          :label="t('layout.logsColUrl')"
          show-overflow-tooltip
          min-width="180"
        />
        <el-table-column
          prop="message"
          show-overflow-tooltip
          :label="t('layout.logsColInfo')"
          min-width="200"
        />
        <el-table-column
          prop="stack"
          show-overflow-tooltip
          :label="t('layout.logsColStack')"
          min-width="200"
        />
        <el-table-column prop="time" :label="t('layout.logsColTime')" min-width="170" />
      </el-table>
    </template>
  </app-dialog>
</template>

<script setup lang="ts">
import { ref } from 'vue';
import { useI18n } from 'vue-i18n';
import { storeToRefs } from 'pinia';
import { Delete, Upload } from '@element-plus/icons-vue';
import { useLogsStore } from '@/store/logs';
import { confirmAction, showErrorMessage, showSuccessMessage } from '@/utils/feedback';
import AppDialog from '@/components/app-dialog/main.vue';
import CopyChip from '@/components/copy-chip/main.vue';

defineOptions({
  name: 'top-logs',
});

const { t } = useI18n();
const logsStore = useLogsStore();
const {
  logsList,
  isEmpty: logsFlag,
  logCount: logsLen,
  sending,
  lastSendError,
} = storeToRefs(logsStore);

const box = ref(false);

const handleOpen = () => {
  box.value = true;
};

const send = async () => {
  const confirmed = await confirmAction({
    title: t('layout.logsUpload'),
    message: t('layout.logsUploadConfirm'),
    type: 'warning',
    confirmText: t('layout.logsUpload'),
    cancelText: t('common.cancel'),
  });
  if (!confirmed) return;

  try {
    await logsStore.SendLogs();
    box.value = false;
    showSuccessMessage(t('layout.logsUploadSuccess'));
  } catch {
    if (lastSendError.value) {
      showErrorMessage(t('layout.logsLastSendError', { error: lastSendError.value }));
    }
  }
};

const clear = async () => {
  const confirmed = await confirmAction({
    title: t('layout.logsClear'),
    message: t('layout.logsClearConfirm'),
    type: 'warning',
    confirmText: t('layout.logsClear'),
    cancelText: t('common.cancel'),
    danger: true,
  });
  if (!confirmed) return;

  logsStore.clearLogs();
  box.value = false;
  showSuccessMessage(t('layout.logsClearSuccess'));
};
</script>

<style lang="scss" scoped>
.top-logs-trigger {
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

.top-logs__toolbar {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--saber-space-2);
  margin-bottom: var(--saber-space-4);

  :deep(.el-button + .el-button) {
    margin-left: 0;
  }
}
</style>
