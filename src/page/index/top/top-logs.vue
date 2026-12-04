<template>
  <span @click="logsFlag ? '' : handleOpen()">
    <el-badge :value="logsFlag ? '' : logsLen" :max="99">
      <i class="icon-rizhi1"></i>
    </el-badge>
    <app-dialog v-model="box" :title="$t('layout.logsTitle')" size="lg">
      <el-alert
        v-if="lastSendError"
        type="error"
        :closable="false"
        :title="$t('layout.logsLastSendError', { error: lastSendError })"
      />
      <el-button type="primary" :loading="sending" :disabled="logsFlag" @click="send">
        <el-icon><Upload /></el-icon>
        <span>{{ $t('layout.logsUpload') }}</span>
      </el-button>
      <el-button type="danger" :disabled="sending || logsFlag" @click="clear">
        <el-icon><Delete /></el-icon>
        <span>{{ $t('layout.logsClear') }}</span>
      </el-button>
      <el-table :data="logsList">
        <el-table-column prop="type" :label="$t('layout.logsColType')" min-width="80">
        </el-table-column>
        <el-table-column
          prop="url"
          :label="$t('layout.logsColUrl')"
          show-overflow-tooltip
          min-width="180"
        >
        </el-table-column>
        <el-table-column
          prop="message"
          show-overflow-tooltip
          :label="$t('layout.logsColInfo')"
          min-width="200"
        >
        </el-table-column>
        <el-table-column
          prop="stack"
          show-overflow-tooltip
          :label="$t('layout.logsColStack')"
          min-width="200"
        >
        </el-table-column>
        <el-table-column prop="time" :label="$t('layout.logsColTime')" min-width="170">
        </el-table-column>
      </el-table>
    </app-dialog>
  </span>
</template>

<script>
import { mapActions, mapState } from 'pinia';
import { Delete, Upload } from '@element-plus/icons-vue';
import { useLogsStore } from '@/store/logs';
import AppDialog from '@/components/app-dialog/main.vue';
export default {
  name: 'top-logs',
  components: { AppDialog, Delete, Upload },
  data() {
    return {
      box: false,
    };
  },
  computed: {
    ...mapState(useLogsStore, {
      logsList: store => store.logsList,
      logsFlag: store => store.isEmpty,
      logsLen: store => store.logCount,
      sending: store => store.sending,
      lastSendError: store => store.lastSendError,
    }),
  },
  methods: {
    ...mapActions(useLogsStore, ['SendLogs', 'clearLogs']),
    handleOpen() {
      this.box = true;
    },
    send() {
      this.$confirm(this.$t('layout.logsUploadConfirm'), this.$t('tip'), {
        confirmButtonText: this.$t('submitText'),
        cancelButtonText: this.$t('cancelText'),
        type: 'warning',
      })
        .then(() => {
          this.SendLogs()
            .then(() => {
              this.box = false;
              this.$message({
                type: 'success',
                message: this.$t('layout.logsUploadSuccess'),
              });
            })
            .catch(() => {});
        })
        .catch(() => {});
    },
    clear() {
      this.$confirm(this.$t('layout.logsClearConfirm'), this.$t('tip'), {
        confirmButtonText: this.$t('submitText'),
        cancelButtonText: this.$t('cancelText'),
        type: 'warning',
      })
        .then(() => {
          this.clearLogs();
          this.box = false;
          this.$message({
            type: 'success',
            message: this.$t('layout.logsClearSuccess'),
          });
        })
        .catch(() => {});
    },
  },
};
</script>

<style lang="scss" scoped>
.code {
  font-size: 12px;
  display: block;
  font-family: var(--saber-font-mono);
  white-space: pre;
  margin: var(--saber-space-4) var(--saber-space-1);
}
</style>
