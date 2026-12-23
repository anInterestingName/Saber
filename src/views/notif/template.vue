<template>
  <page-container
    layout="workspace"
    :title="t('notif.template.title')"
    :description="t('notif.template.description')"
    :show-breadcrumb="false"
  >
    <template v-if="canView" #status>
      <div class="notif-tpl-status">
        <el-tag type="info" effect="plain" class="saber-mono">
          {{ t('notif.template.tenantBadge', { tenant: tenantLabel }) }}
        </el-tag>
        <status-tag
          v-if="!canEdit"
          tone="neutral"
          :label="t('notif.template.readOnlyBadge')"
        />
      </div>
    </template>

    <template v-if="canView" #actions>
      <el-button :icon="Refresh" :loading="loading" @click="loadTemplates">
        {{ t('common.refresh') }}
      </el-button>
    </template>

    <el-result
      v-if="!canView"
      icon="warning"
      :title="t('notif.template.noPermissionTitle')"
      :sub-title="t('notif.template.noPermissionDesc')"
    />

    <div v-else class="notif-tpl-page">
      <search-panel
        :model="query"
        :loading="loading"
        @search="handleSearch"
        @reset="handleReset"
      >
        <el-col :xs="24" :sm="12" :md="6">
          <el-form-item :label="t('notif.template.search.eventCode')" prop="event_code">
            <el-select
              v-model="query.event_code"
              clearable
              filterable
              :placeholder="t('notif.template.search.eventCodePlaceholder')"
            >
              <el-option
                v-for="item in eventCodeOptions"
                :key="item.value"
                :value="item.value"
                :label="item.label"
              />
            </el-select>
          </el-form-item>
        </el-col>
        <el-col :xs="24" :sm="12" :md="6">
          <el-form-item :label="t('notif.template.search.channel')" prop="channel">
            <el-select
              v-model="query.channel"
              clearable
              :placeholder="t('notif.template.search.channelPlaceholder')"
            >
              <el-option value="INBOX" :label="t('notif.template.channels.INBOX')" />
              <el-option value="EMAIL" :label="t('notif.template.channels.EMAIL')" />
              <el-option value="WEBHOOK" :label="t('notif.template.channels.WEBHOOK')" />
              <el-option value="NOTICE" :label="t('notif.template.channels.NOTICE')" />
            </el-select>
          </el-form-item>
        </el-col>
        <el-col :xs="24" :sm="12" :md="6">
          <el-form-item :label="t('notif.template.search.locale')" prop="locale">
            <el-select
              v-model="query.locale"
              clearable
              :placeholder="t('notif.template.search.localePlaceholder')"
            >
              <el-option value="zh-CN" :label="t('notif.template.locales.zh-CN')" />
              <el-option value="en-US" :label="t('notif.template.locales.en-US')" />
            </el-select>
          </el-form-item>
        </el-col>
      </search-panel>

      <list-panel :failed="failed" :loading="loading" @retry="loadTemplates">
        <el-table v-loading="loading" :data="records" :row-key="rowKey">
          <el-table-column :label="t('notif.template.columns.event')" min-width="240">
            <template #default="{ row }">
              <div class="notif-tpl-event">
                <button
                  type="button"
                  class="saber-table-link notif-tpl-event__link"
                  @click="openEditor(row as NotificationTemplate)"
                >
                  {{ row.event_name || row.event_code }}
                </button>
                <span class="notif-tpl-event__code saber-mono">{{ row.event_code }}</span>
              </div>
            </template>
          </el-table-column>

          <el-table-column :label="t('notif.template.columns.channel')" min-width="110">
            <template #default="{ row }">
              <status-tag variant="category" :label="channelLabel(row.channel)" />
            </template>
          </el-table-column>

          <el-table-column :label="t('notif.template.columns.locale')" min-width="120">
            <template #default="{ row }">
              <status-tag variant="category" :label="localeLabel(row.locale)" />
            </template>
          </el-table-column>

          <el-table-column :label="t('notif.template.columns.format')" min-width="110">
            <template #default="{ row }">
              <status-tag variant="category" :label="formatLabel(row.format)" />
            </template>
          </el-table-column>

          <el-table-column :label="t('notif.template.columns.source')" min-width="160">
            <template #default="{ row }">
              <div class="notif-tpl-badges">
                <status-tag
                  :tone="row.is_customized ? 'primary' : 'neutral'"
                  :label="
                    t(
                      row.is_customized
                        ? 'notif.template.sourceCustomized'
                        : 'notif.template.sourceDefault'
                    )
                  "
                />
                <status-tag
                  v-if="row.mandatory"
                  tone="neutral"
                  :label="t('notif.template.mandatoryBadge')"
                />
              </div>
            </template>
          </el-table-column>

          <el-table-column :label="t('notif.template.columns.version')" min-width="90">
            <template #default="{ row }">
              <span class="saber-mono">v{{ row.lock_version }}</span>
            </template>
          </el-table-column>

          <el-table-column :label="t('notif.template.columns.updateTime')" min-width="180">
            <template #default="{ row }">
              <span class="saber-mono">{{ row.update_time || '—' }}</span>
            </template>
          </el-table-column>

          <el-table-column
            :label="t('common.actions')"
            fixed="right"
            align="center"
            width="104"
          >
            <template #default="{ row }">
              <row-actions
                :actions="buildRowActions(row as NotificationTemplate)"
                @action="key => handleRowAction(key, row as NotificationTemplate)"
              />
            </template>
          </el-table-column>

          <template #empty>
            <el-empty :description="t('notif.template.empty')" :image-size="72" />
          </template>
        </el-table>
      </list-panel>
    </div>

    <template-editor-drawer
      v-model="drawerVisible"
      :template="selectedTemplate"
      :can-edit="canEdit"
      @saved="handleTemplateSaved"
    />
  </page-container>
</template>

<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, reactive, ref } from 'vue';
import { useI18n } from 'vue-i18n';
import { storeToRefs } from 'pinia';
import { Edit, Refresh, RefreshLeft, View } from '@element-plus/icons-vue';
import { BladeBusinessError } from '@/axios';
import ListPanel from '@/components/list-panel/main.vue';
import PageContainer from '@/components/page-container/main.vue';
import RowActions, { type RowActionItem } from '@/components/row-actions/main.vue';
import SearchPanel from '@/components/search-panel/main.vue';
import StatusTag from '@/components/status-tag/main.vue';
import {
  listNotifTemplates,
  NOTIF_TEMPLATE_CONFLICT_CODE,
  resetNotifTemplate,
  type ListTemplatesQuery,
  type NotifChannel,
  type NotifFormat,
  type NotificationTemplate,
  type NotifLocale,
} from '@/api/notif/template';
import { useUserStore } from '@/store/user';
import {
  confirmAction,
  showErrorMessage,
  showSuccessMessage,
} from '@/utils/feedback';
import { getAuthSession } from '@/utils/session';
import TemplateEditorDrawer from './components/template-editor-drawer.vue';

const KNOWN_EVENT_CODES = [
  'commerce.refund.pending',
  'commerce.refund.result',
  'commerce.direct_purchase.fallback',
  'security.account.alert',
  'desk.notice.published',
] as const;

const { t } = useI18n();
const { permission } = storeToRefs(useUserStore());

// 严格对齐后端 exact_permission: true，不做超管角色兜底放行。
const canView = computed(() => permission.value?.['notif:template:view'] === true);
const canEdit = computed(() => permission.value?.['notif:template:edit'] === true);
const tenantLabel = computed(() => getAuthSession()?.tenantId || '—');

const query = reactive<ListTemplatesQuery>({
  event_code: '',
  channel: '',
  locale: '',
});
const appliedQuery = ref<ListTemplatesQuery>({});
const records = ref<NotificationTemplate[]>([]);
const loading = ref(false);
const failed = ref(false);
const resettingKey = ref('');

const eventCodeOptions = computed(() => {
  const nameMap = new Map<string, string>();
  for (const item of records.value) {
    if (item.event_code && item.event_name && !nameMap.has(item.event_code)) {
      nameMap.set(item.event_code, item.event_name);
    }
  }
  const codes = new Set<string>(KNOWN_EVENT_CODES);
  for (const item of records.value) {
    if (item.event_code) codes.add(item.event_code);
  }
  return [...codes].map(code => ({
    value: code,
    label: nameMap.has(code) ? `${nameMap.get(code)} (${code})` : code,
  }));
});

const drawerVisible = ref(false);
const selectedTemplate = ref<NotificationTemplate | null>(null);

let loadSeq = 0;
let activeController: AbortController | null = null;

const rowKey = (row: NotificationTemplate) =>
  `${row.event_code}::${row.channel}::${row.locale}`;

const channelLabel = (channel: NotifChannel): string => {
  const map: Record<NotifChannel, string> = {
    INBOX: t('notif.template.channels.INBOX'),
    EMAIL: t('notif.template.channels.EMAIL'),
    WEBHOOK: t('notif.template.channels.WEBHOOK'),
    NOTICE: t('notif.template.channels.NOTICE'),
  };
  return map[channel] || channel;
};

const localeLabel = (locale: NotifLocale): string => {
  const map: Record<NotifLocale, string> = {
    'zh-CN': t('notif.template.locales.zh-CN'),
    'en-US': t('notif.template.locales.en-US'),
  };
  return map[locale] || locale;
};

const formatLabel = (format: NotifFormat): string => {
  const map: Record<NotifFormat, string> = {
    TEXT: t('notif.template.formats.TEXT'),
    MARKDOWN: t('notif.template.formats.MARKDOWN'),
    HTML: t('notif.template.formats.HTML'),
  };
  return map[format] || format;
};

const loadTemplates = async () => {
  if (!canView.value) return;
  activeController?.abort();
  const controller = new AbortController();
  activeController = controller;
  const seq = ++loadSeq;
  loading.value = true;
  failed.value = false;
  try {
    const list = await listNotifTemplates(appliedQuery.value, {
      silentError: true,
      signal: controller.signal,
    });
    if (seq !== loadSeq) return;
    records.value = list;
  } catch {
    if (seq !== loadSeq || controller.signal.aborted) return;
    records.value = [];
    failed.value = true;
  } finally {
    if (seq === loadSeq) {
      loading.value = false;
      if (activeController === controller) activeController = null;
    }
  }
};

const handleSearch = () => {
  appliedQuery.value = {
    event_code: query.event_code?.trim() || '',
    channel: query.channel || '',
    locale: query.locale || '',
  };
  void loadTemplates();
};

const handleReset = () => {
  query.event_code = '';
  query.channel = '';
  query.locale = '';
  appliedQuery.value = {};
  void loadTemplates();
};

const openEditor = (row: NotificationTemplate) => {
  selectedTemplate.value = { ...row };
  drawerVisible.value = true;
};

const handleResetRow = async (row: NotificationTemplate) => {
  if (!canEdit.value || !row.is_customized) return;
  const key = rowKey(row);
  if (resettingKey.value) return;
  const confirmed = await confirmAction({
    title: t('notif.template.editor.resetConfirmTitle'),
    message: t('notif.template.editor.resetConfirmMessage', {
      event: row.event_name || row.event_code,
      channel: channelLabel(row.channel),
      locale: localeLabel(row.locale),
    }),
    confirmText: t('notif.template.actions.reset'),
    cancelText: t('common.cancel'),
  });
  if (!confirmed) return;

  resettingKey.value = key;
  try {
    const restored = await resetNotifTemplate(
      {
        event_code: row.event_code,
        channel: row.channel,
        locale: row.locale,
        lock_version: row.lock_version,
      },
      { silentError: true }
    );
    handleTemplateSaved(restored);
    showSuccessMessage(t('notif.template.editor.resetSuccess'));
  } catch (error) {
    if (error instanceof BladeBusinessError && error.code === NOTIF_TEMPLATE_CONFLICT_CODE) {
      showErrorMessage(t('notif.template.editor.conflictHint'));
      void loadTemplates();
      return;
    }
    showErrorMessage(
      error instanceof BladeBusinessError
        ? error.message
        : t('common.operationFailed')
    );
  } finally {
    resettingKey.value = '';
  }
};

const buildRowActions = (row: NotificationTemplate): RowActionItem[] => {
  const key = rowKey(row);
  const actions: RowActionItem[] = [
    canEdit.value
      ? {
          key: 'edit',
          label: t('notif.template.actions.edit'),
          icon: Edit,
        }
      : {
          key: 'view',
          label: t('notif.template.actions.view'),
          icon: View,
        },
  ];
  if (canEdit.value && row.is_customized) {
    actions.push({
      key: 'reset',
      label: t('notif.template.actions.reset'),
      icon: RefreshLeft,
      loading: resettingKey.value === key,
    });
  }
  return actions;
};

const handleRowAction = (actionKey: string, row: NotificationTemplate) => {
  if (actionKey === 'edit' || actionKey === 'view') {
    openEditor(row);
    return;
  }
  if (actionKey === 'reset') {
    void handleResetRow(row);
  }
};

const handleTemplateSaved = (saved: NotificationTemplate) => {
  const targetKey = rowKey(saved);
  const idx = records.value.findIndex(item => rowKey(item) === targetKey);
  if (idx >= 0) {
    records.value = records.value.map((item, index) => (index === idx ? saved : item));
  } else {
    void loadTemplates();
  }
  if (selectedTemplate.value && rowKey(selectedTemplate.value) === targetKey) {
    selectedTemplate.value = { ...saved };
  }
};

onMounted(() => {
  if (canView.value) {
    void loadTemplates();
  }
});

onBeforeUnmount(() => {
  activeController?.abort();
});
</script>

<style scoped>
.notif-tpl-status {
  display: inline-flex;
  align-items: center;
  flex-wrap: wrap;
  gap: var(--saber-space-2);
}

.notif-tpl-page {
  display: flex;
  flex-direction: column;
  gap: var(--saber-space-4);
}

.notif-tpl-event {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: var(--saber-space-1);
}

.notif-tpl-event__link {
  padding: 0;
  border: 0;
  background: transparent;
  font-size: var(--saber-font-size-sm);
  font-weight: 500;
  text-align: left;
  cursor: pointer;
}

.notif-tpl-event__code {
  font-size: var(--saber-font-size-xs);
  color: var(--saber-text-tertiary);
}

.notif-tpl-badges {
  display: inline-flex;
  align-items: center;
  flex-wrap: wrap;
  gap: var(--saber-space-2);
}
</style>
