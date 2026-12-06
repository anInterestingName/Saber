<template>
  <section class="mail-logs-panel" :aria-label="t('system.mail.logs.title')">
    <el-result
      v-if="!canView"
      icon="warning"
      :title="t('system.mail.page.noPermissionTitle')"
      :sub-title="t('system.mail.page.noPermissionDesc')"
    />
    <template v-else>
      <el-alert
        class="mail-logs-panel__notice"
        type="info"
        :title="t('system.mail.logs.ephemeralNotice')"
        :closable="false"
        show-icon
      />

      <search-panel
        :model="searchForm"
        :loading="loading"
        @search="handleSearch"
        @reset="handleReset"
      >
        <el-col :xs="24" :sm="12" :md="8" :lg="6">
          <el-form-item :label="t('system.mail.logs.sceneFilter')">
            <el-select
              v-model="searchForm.sceneCode"
              clearable
              :placeholder="t('system.mail.logs.allScenes')"
            >
              <el-option
                v-for="scene in MAIL_SCENES"
                :key="scene.sceneCode"
                :label="t(scene.labelKey)"
                :value="scene.sceneCode"
              />
            </el-select>
          </el-form-item>
        </el-col>

        <el-col :xs="24" :sm="12" :md="8" :lg="6">
          <el-form-item :label="t('system.mail.logs.statusFilter')">
            <el-select
              v-model="searchForm.sendStatus"
              clearable
              :placeholder="t('system.mail.logs.allStatuses')"
            >
              <el-option :label="t('system.mail.logs.statusSent')" value="SENT" />
              <el-option :label="t('system.mail.logs.statusFailed')" value="FAILED" />
            </el-select>
          </el-form-item>
        </el-col>

        <el-col :xs="24" :sm="12" :md="8" :lg="6">
          <el-form-item :label="t('system.mail.logs.recipientKeyword')">
            <el-input
              v-model.trim="searchForm.recipientKeyword"
              clearable
              maxlength="128"
              :placeholder="t('system.mail.logs.recipientKeywordPlaceholder')"
            />
          </el-form-item>
        </el-col>

        <el-col :xs="24" :sm="24" :md="12" :lg="8">
          <el-form-item :label="t('system.mail.logs.dateRange')">
            <el-date-picker
              v-model="searchForm.dateRange"
              class="mail-logs-panel__date-range"
              type="datetimerange"
              unlink-panels
              clearable
              format="YYYY-MM-DD HH:mm:ss"
              value-format="YYYY-MM-DD HH:mm:ss"
              :start-placeholder="t('system.mail.logs.startTimePlaceholder')"
              :end-placeholder="t('system.mail.logs.endTimePlaceholder')"
            />
          </el-form-item>
        </el-col>
      </search-panel>

      <list-panel
        :title="t('system.mail.logs.listTitle')"
        :failed="listFailed"
        :loading="loading"
        @retry="refresh"
      >
        <template #tools>
          <el-tooltip :content="t('system.mail.page.refresh')" placement="top">
            <el-button
              circle
              :icon="Refresh"
              :loading="loading"
              :aria-label="t('system.mail.page.refresh')"
              @click="refresh"
            />
          </el-tooltip>
        </template>

        <el-table v-loading="loading" :data="data" row-key="id">
          <template #empty>
            <el-empty :description="t('system.mail.logs.emptyTitle')">
              <p class="mail-logs-panel__empty-desc">{{ t('system.mail.logs.emptyDesc') }}</p>
            </el-empty>
          </template>

          <el-table-column
            prop="sceneCode"
            :label="t('system.mail.logs.scene')"
            min-width="156"
            show-overflow-tooltip
          >
            <template #default="{ row }">
              <span>{{ getSceneLabel(row.sceneCode) }}</span>
            </template>
          </el-table-column>

          <el-table-column
            prop="recipientMasked"
            :label="t('system.mail.logs.recipientMasked')"
            min-width="180"
            show-overflow-tooltip
          >
            <template #default="{ row }">
              <span class="saber-mono">{{ row.recipientMasked || '—' }}</span>
            </template>
          </el-table-column>

          <el-table-column
            prop="subjectPreview"
            :label="t('system.mail.logs.subjectPreview')"
            min-width="200"
            show-overflow-tooltip
          >
            <template #default="{ row }">
              <span>{{ row.subjectPreview || '—' }}</span>
            </template>
          </el-table-column>

          <el-table-column
            prop="channelName"
            :label="t('system.mail.logs.channel')"
            min-width="188"
            show-overflow-tooltip
          >
            <template #default="{ row }">
              <div class="mail-logs-panel__channel">
                <span class="mail-logs-panel__channel-name">
                  {{ getChannelLabel(row as MailDeliveryLog) }}
                </span>
                <span v-if="row.provider" class="mail-logs-panel__provider">
                  {{ getProviderLabel(row.provider) }}
                </span>
              </div>
            </template>
          </el-table-column>

          <el-table-column prop="sendStatus" :label="t('system.mail.logs.sendStatus')" min-width="104">
            <template #default="{ row }">
              <status-tag
                :tone="getStatusTone(row.sendStatus)"
                :label="getStatusLabel(row.sendStatus)"
              />
            </template>
          </el-table-column>

          <el-table-column prop="latencyMs" :label="t('system.mail.logs.latencyMs')" min-width="104">
            <template #default="{ row }">
              <span class="saber-mono">{{ formatLatency(row.latencyMs) }}</span>
            </template>
          </el-table-column>

          <el-table-column prop="traceId" :label="t('system.mail.logs.traceId')" min-width="188">
            <template #default="{ row }">
              <copy-chip
                v-if="row.traceId"
                :value="row.traceId"
                :label="t('system.mail.logs.traceId')"
              />
              <span v-else>—</span>
            </template>
          </el-table-column>

          <el-table-column
            prop="createTime"
            :label="t('system.mail.logs.createTime')"
            min-width="172"
            show-overflow-tooltip
          >
            <template #default="{ row }">
              <span class="saber-mono">{{ formatTime(row.createTime) }}</span>
            </template>
          </el-table-column>

          <el-table-column
            :label="t('common.actions')"
            width="92"
            fixed="right"
            align="center"
          >
            <template #default="{ row }">
              <el-button type="primary" link @click="openDetail(row as MailDeliveryLog)">
                {{ t('system.mail.logs.detail') }}
              </el-button>
            </template>
          </el-table-column>
        </el-table>

        <template #footer>
          <list-pagination
            v-model:current-page="page.currentPage"
            v-model:page-size="page.pageSize"
            :total="page.total"
            :disabled="loading"
            @change="handlePageChange"
          />
        </template>
      </list-panel>

      <detail-drawer
        v-model="detailVisible"
        :title="t('system.mail.logs.drawerTitle')"
        :subtitle="t('system.mail.logs.drawerSubtitle')"
        size="lg"
        @close="handleDetailClose"
      >
        <template v-if="activeLog" #status>
          <status-tag
            :tone="getStatusTone(activeLog.sendStatus)"
            :label="getStatusLabel(activeLog.sendStatus)"
          />
        </template>

        <el-alert
          type="info"
          :title="t('system.mail.logs.ephemeralNotice')"
          :closable="false"
          show-icon
        />

        <template v-if="activeLog">
          <detail-section
            :title="t('system.mail.logs.sectionOverview')"
            :columns="2"
            variant="bordered"
          >
            <field-value :label="t('system.mail.logs.scene')" :value="activeLog.sceneCode">
              <div class="mail-logs-panel__scene-cell">
                <span>{{ getSceneLabel(activeLog.sceneCode) }}</span>
                <span v-if="activeLog.sceneCode" class="mail-logs-panel__scene-code saber-mono">
                  {{ activeLog.sceneCode }}
                </span>
              </div>
            </field-value>
            <field-value :label="t('system.mail.logs.sendStatus')" :value="activeLog.sendStatus">
              <status-tag
                :tone="getStatusTone(activeLog.sendStatus)"
                :label="getStatusLabel(activeLog.sendStatus)"
              />
            </field-value>
            <field-value
              :label="t('system.mail.logs.channel')"
              :value="getChannelLabel(activeLog)"
            />
            <field-value
              :label="t('system.mail.logs.provider')"
              :value="getProviderLabel(activeLog.provider)"
            />
            <field-value :label="t('system.mail.logs.format')" :value="activeLog.format" mono />
            <field-value :label="t('system.mail.logs.locale')" :value="activeLog.locale" mono />
            <field-value
              :label="t('system.mail.logs.recipientMasked')"
              :value="activeLog.recipientMasked"
              mono
            />
            <field-value
              :label="t('system.mail.logs.latencyMs')"
              :value="formatLatency(activeLog.latencyMs)"
              mono
            />
            <field-value
              :label="t('system.mail.logs.createTime')"
              :value="formatTime(activeLog.createTime)"
              mono
              span="full"
            />
            <field-value
              :label="t('system.mail.logs.subjectPreview')"
              :value="activeLog.subjectPreview"
              span="full"
              multiline
            />
          </detail-section>

          <detail-section
            :title="t('system.mail.logs.sectionDiagnostic')"
            :columns="2"
            variant="bordered"
          >
            <field-value
              :label="t('system.mail.logs.errorStage')"
              :value="activeLog.errorStage"
              mono
            />
            <field-value
              :label="t('system.mail.logs.errorCode')"
              :value="activeLog.errorCode"
              mono
              copyable
            />
            <field-value
              :label="t('system.mail.logs.errorMessage')"
              :value="
                activeLog.errorMessage ||
                (activeLog.sendStatus === 'SENT' ? t('system.mail.logs.noErrorMessage') : '')
              "
              span="full"
              multiline
            />
            <field-value
              :label="t('system.mail.logs.providerMessageId')"
              :value="activeLog.providerMessageId"
              mono
              copyable
              span="full"
            />
          </detail-section>

          <detail-section
            :title="t('system.mail.logs.sectionTrace')"
            :columns="1"
            variant="bordered"
          >
            <field-value
              :label="t('system.mail.logs.traceId')"
              :value="activeLog.traceId"
              mono
              copyable
              span="full"
            />
          </detail-section>
        </template>

        <template #footer="{ close }">
          <el-button @click="close()">{{ t('common.close') }}</el-button>
        </template>
      </detail-drawer>
    </template>
  </section>
</template>

<script setup lang="ts">
import { onMounted, ref, watch } from 'vue';
import dayjs from 'dayjs';
import { useI18n } from 'vue-i18n';
import { Refresh } from '@element-plus/icons-vue';
import CopyChip from '@/components/copy-chip/main.vue';
import DetailDrawer from '@/components/detail-drawer/main.vue';
import DetailSection from '@/components/detail-section/main.vue';
import FieldValue from '@/components/field-value/main.vue';
import ListPagination from '@/components/list-pagination/main.vue';
import ListPanel from '@/components/list-panel/main.vue';
import SearchPanel from '@/components/search-panel/main.vue';
import StatusTag from '@/components/status-tag/main.vue';
import { usePagedList } from '@/composables/usePagedList';
import {
  listMailDeliveryLogs,
  type ListMailDeliveryLogsResponse,
  type MailDeliveryLog,
  type MailDeliveryLogQuery,
  type MailSceneCode,
  type MailSendStatus,
} from '@/api/system/mail';
import { getMailSceneMeta, MAIL_SCENES } from '@/views/system/mailPresets';

interface MailDeliveryLogPanelProps {
  canView?: boolean;
}

interface DeliveryLogSearchForm {
  sceneCode: MailSceneCode | '';
  sendStatus: MailSendStatus | '';
  recipientKeyword: string;
  dateRange: [string, string] | null;
}

const props = withDefaults(defineProps<MailDeliveryLogPanelProps>(), {
  canView: true,
});

const { t } = useI18n();

const createEmptySearchForm = (): DeliveryLogSearchForm => ({
  sceneCode: '',
  sendStatus: '',
  recipientKeyword: '',
  dateRange: null,
});

const searchForm = ref<DeliveryLogSearchForm>(createEmptySearchForm());
const detailVisible = ref(false);
const activeLog = ref<MailDeliveryLog | null>(null);

const {
  data,
  page,
  loading,
  failed: listFailed,
  load,
  search,
  reset,
  refresh: reloadList,
  handlePageChange,
} = usePagedList<MailDeliveryLog, MailDeliveryLogQuery, ListMailDeliveryLogsResponse>({
  initialPageSize: 20,
  createInitialQuery: () => ({}),
  fetcher: (current, size, params) => listMailDeliveryLogs(current, size, params),
  resolveResponse: response => ({
    records: Array.isArray(response?.records) ? response.records : [],
    total: Number(response?.total ?? 0) || 0,
  }),
});

const buildQuery = (): MailDeliveryLogQuery => {
  const [startTime, endTime] = searchForm.value.dateRange ?? [];
  return {
    ...(searchForm.value.sceneCode ? { sceneCode: searchForm.value.sceneCode } : {}),
    ...(searchForm.value.sendStatus ? { sendStatus: searchForm.value.sendStatus } : {}),
    ...(searchForm.value.recipientKeyword.trim()
      ? { recipientKeyword: searchForm.value.recipientKeyword.trim() }
      : {}),
    ...(startTime ? { startTime } : {}),
    ...(endTime ? { endTime } : {}),
  };
};

const handleSearch = () => {
  if (!props.canView) return;
  void search(buildQuery());
};

const handleReset = () => {
  searchForm.value = createEmptySearchForm();
  if (!props.canView) return;
  void reset();
};

const refresh = async () => {
  if (!props.canView) return;
  await reloadList();
};

const openDetail = (row: MailDeliveryLog) => {
  activeLog.value = row;
  detailVisible.value = true;
};

const handleDetailClose = () => {
  activeLog.value = null;
};

const getSceneLabel = (sceneCode?: string) => {
  const meta = getMailSceneMeta(sceneCode);
  return meta ? t(meta.labelKey) : sceneCode || '—';
};

const getChannelLabel = (row: MailDeliveryLog) => {
  if (row.channelName?.trim()) return row.channelName;
  if (!row.channelId || row.channelId === '0') {
    return t('system.mail.logs.envFallbackChannel');
  }
  return '—';
};

const getProviderLabel = (provider?: string) => {
  if (provider === 'SMTP') return t('system.mail.providers.SMTP');
  if (provider === 'RESEND_API') return t('system.mail.providers.RESEND_API');
  return provider || '—';
};

const getStatusLabel = (status?: string) =>
  status === 'SENT' ? t('system.mail.logs.statusSent') : t('system.mail.logs.statusFailed');

const getStatusTone = (status?: string) => (status === 'SENT' ? 'success' : 'danger');

const formatLatency = (latencyMs?: number) =>
  typeof latencyMs === 'number' && Number.isFinite(latencyMs) && latencyMs >= 0
    ? t('system.mail.logs.latencyValue', { ms: latencyMs })
    : '—';

const formatTime = (value?: string) => {
  if (!value) return '—';
  const parsed = dayjs(value);
  return parsed.isValid() ? parsed.format('YYYY-MM-DD HH:mm:ss') : value;
};

watch(
  () => props.canView,
  (next, prev) => {
    if (next && !prev) {
      void load();
    } else if (!next) {
      detailVisible.value = false;
      activeLog.value = null;
    }
  }
);

onMounted(() => {
  if (props.canView) void load();
});

defineExpose({
  refresh,
});
</script>

<style scoped lang="scss">
.mail-logs-panel {
  min-width: 0;
}

.mail-logs-panel__notice {
  margin-bottom: var(--saber-space-4);
}

.mail-logs-panel__date-range {
  width: 100%;
}

.mail-logs-panel__channel {
  display: flex;
  min-width: 0;
  flex-direction: column;
  gap: var(--saber-space-1);
}

.mail-logs-panel__channel-name {
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.mail-logs-panel__provider {
  color: var(--saber-text-tertiary);
  font-size: var(--saber-font-size-xs);
  line-height: var(--saber-line-height-tight);
}

.mail-logs-panel__empty-desc {
  margin: 0;
  color: var(--saber-text-secondary);
  font-size: var(--saber-font-size-sm);
}

.mail-logs-panel__scene-cell {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--saber-space-2);
}

.mail-logs-panel__scene-code {
  color: var(--saber-text-tertiary);
  font-size: var(--saber-font-size-xs);
}
</style>
