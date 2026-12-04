<template>
  <detail-drawer
    v-model="visible"
    class="prompt-version-drawer"
    :title="t('asset.versionDrawer.title')"
    size="xl"
    @close="resetState"
  >
    <div class="prompt-version-drawer__body">
      <el-alert
        v-if="detailFailed"
        :title="t('asset.versionDrawer.detailLoadFailedAlert')"
        type="error"
        :closable="false"
        show-icon
      />

      <div class="prompt-version-layout">
        <section class="prompt-version-list">
          <div class="prompt-version-heading">
            <div>
              <h3>{{ t('asset.versionDrawer.listTitle') }}</h3>
              <p>{{ t('asset.versionDrawer.listSubtitle', { total: page.total }) }}</p>
            </div>
            <el-tooltip :content="t('asset.versionDrawer.refreshVersions')" placement="top">
              <el-button
                circle
                :icon="Refresh"
                :loading="listLoading"
                :aria-label="t('asset.versionDrawer.refreshVersions')"
                @click="loadContext"
              />
            </el-tooltip>
          </div>

          <div v-loading="listLoading" class="prompt-version-list__content">
            <el-result
              v-if="listFailed"
              icon="error"
              :title="t('asset.versionDrawer.listFailedTitle')"
              :sub-title="t('asset.versionDrawer.listFailedSubtitle')"
            >
              <template #extra>
                <el-button type="primary" @click="loadVersions">{{ t('common.reload') }}</el-button>
              </template>
            </el-result>
            <el-empty
              v-else-if="versions.length === 0"
              :description="t('asset.versionDrawer.emptyVersions')"
            />
            <button
              v-for="version in versions"
              v-else
              :key="version.id"
              type="button"
              class="prompt-version-item"
              :class="{ 'prompt-version-item--active': selectedVersionId === version.id }"
              :aria-pressed="selectedVersionId === version.id"
              @click="selectVersion(version.id)"
            >
              <span class="prompt-version-item__topline">
                <strong>V{{ version.versionNo }}</strong>
                <el-tag
                  v-if="version.id === latestDetail?.currentVersionId"
                  size="small"
                  type="success"
                >
                  {{ t('asset.versionDrawer.currentVersionTag') }}
                </el-tag>
                <el-tag size="small" :type="getSourceType(version.sourceType)">
                  {{ getSourceLabel(version.sourceType) }}
                </el-tag>
              </span>
              <span class="prompt-version-item__note">{{
                version.changeNote || t('asset.versionDrawer.noChangeNote')
              }}</span>
              <span class="prompt-version-item__meta">
                <span
                  :title="
                    t('asset.versionDrawer.publisherMeta', { user: version.publishUser || '-' })
                  "
                >
                  {{
                    t('asset.versionDrawer.publisherMeta', { user: version.publishUser || '-' })
                  }}
                </span>
                <time :title="formatTime(version.publishTime)">
                  {{ formatListTime(version.publishTime) }}
                </time>
              </span>
            </button>
          </div>

          <el-pagination
            v-if="page.total > page.pageSize"
            class="prompt-version-pagination"
            small
            background
            layout="prev, pager, next"
            :current-page="page.currentPage"
            :page-size="page.pageSize"
            :total="page.total"
            :disabled="listLoading"
            @current-change="changePage"
          />
        </section>

        <section class="prompt-version-detail">
          <div class="prompt-version-heading">
            <div>
              <h3>{{ t('asset.versionDrawer.detailTitle') }}</h3>
              <p>{{ t('asset.versionDrawer.detailSubtitle') }}</p>
            </div>
            <el-button
              v-if="canRollbackSelected"
              type="warning"
              :icon="RefreshLeft"
              @click="requestRollback"
            >
              {{ t('asset.versionDrawer.rollbackToVersion') }}
            </el-button>
          </div>

          <div v-loading="versionLoading" class="prompt-version-detail__content">
            <el-result
              v-if="versionFailed"
              icon="error"
              :title="t('asset.versionDrawer.versionFailedTitle')"
              :sub-title="t('asset.versionDrawer.versionFailedSubtitle')"
            >
              <template #extra>
                <el-button :disabled="!selectedVersionId" @click="loadVersionDetail">
                  {{ t('common.reload') }}
                </el-button>
              </template>
            </el-result>
            <el-empty
              v-else-if="!selectedVersion"
              :description="t('asset.versionDrawer.selectVersion')"
            />
            <template v-else>
              <div class="prompt-version-summary">
                <div class="prompt-version-summary__main">
                  <div class="prompt-version-summary__title">
                    <strong>V{{ selectedVersion.versionNo }}</strong>
                    <el-tag
                      v-if="selectedVersion.id === latestDetail?.currentVersionId"
                      size="small"
                      type="success"
                    >
                      {{ t('asset.versionDrawer.currentVersionTag') }}
                    </el-tag>
                    <el-tag
                      size="small"
                      effect="plain"
                      :type="getSourceType(selectedVersion.sourceType)"
                    >
                      {{ getSourceLabel(selectedVersion.sourceType) }}
                    </el-tag>
                  </div>
                  <div class="prompt-version-summary__identity">
                    <span>{{ selectedVersion.promptName }}</span>
                    <code>{{ selectedVersion.promptCode }}</code>
                    <el-tag size="small" effect="plain">
                      {{ selectedVersion.promptTypeName || selectedVersion.promptType }}
                    </el-tag>
                  </div>
                  <p>{{ selectedVersion.changeNote || t('asset.versionDrawer.noChangeNote') }}</p>
                </div>
                <div class="prompt-version-summary__meta">
                  <span>{{
                    t('asset.versionDrawer.publisherMeta', {
                      user: selectedVersion.publishUser || '-',
                    })
                  }}</span>
                  <span>{{ formatTime(selectedVersion.publishTime) }}</span>
                </div>
              </div>

              <el-tabs v-model="activeDetailTab" class="prompt-version-tabs">
                <el-tab-pane :label="t('asset.versionDrawer.tabContent')" name="content">
                  <div class="prompt-version-content-list">
                    <section class="prompt-version-content">
                      <div class="prompt-version-content__heading">
                        <h4>{{ t('asset.versionDrawer.fixedInstruction') }}</h4>
                        <el-tooltip
                          :content="t('asset.versionDrawer.copyFixedInstruction')"
                          placement="top"
                        >
                          <el-button
                            text
                            circle
                            :icon="CopyDocument"
                            :disabled="!selectedVersion.fixedInstruction"
                            :aria-label="t('asset.versionDrawer.copyFixedInstruction')"
                            @click="
                              copyText(
                                selectedVersion.fixedInstruction,
                                t('asset.versionDrawer.fixedInstruction')
                              )
                            "
                          />
                        </el-tooltip>
                      </div>
                      <el-scrollbar class="prompt-version-content__scrollbar">
                        <pre>{{ selectedVersion.fixedInstruction || '-' }}</pre>
                      </el-scrollbar>
                    </section>

                    <section class="prompt-version-content">
                      <div class="prompt-version-content__heading">
                        <h4>{{ t('asset.versionDrawer.userTemplate') }}</h4>
                        <el-tooltip
                          :content="t('asset.versionDrawer.copyUserTemplate')"
                          placement="top"
                        >
                          <el-button
                            text
                            circle
                            :icon="CopyDocument"
                            :disabled="!selectedVersion.userTemplate"
                            :aria-label="t('asset.versionDrawer.copyUserTemplate')"
                            @click="
                              copyText(
                                selectedVersion.userTemplate,
                                t('asset.versionDrawer.userTemplate')
                              )
                            "
                          />
                        </el-tooltip>
                      </div>
                      <el-scrollbar class="prompt-version-content__scrollbar">
                        <pre>{{ selectedVersion.userTemplate || '-' }}</pre>
                      </el-scrollbar>
                    </section>
                  </div>
                </el-tab-pane>

                <el-tab-pane
                  :label="
                    t('asset.versionDrawer.tabVariables', {
                      count: selectedVersion.variables.length,
                    })
                  "
                  name="variables"
                >
                  <div
                    v-if="selectedVersion.variables.length"
                    class="prompt-version-variable-forms"
                  >
                    <section
                      v-for="(variable, index) in selectedVersion.variables"
                      :key="variable.name"
                      class="prompt-version-variable-form"
                    >
                      <div class="prompt-version-variable-form__heading">
                        <strong>{{
                          t('asset.versionDrawer.variableIndex', { index: index + 1 })
                        }}</strong>
                        <div>
                          <el-tag size="small" effect="plain">
                            {{ getVariableTypeLabel(variable.type) }}
                          </el-tag>
                          <el-tag
                            size="small"
                            effect="plain"
                            :type="variable.required ? 'danger' : 'info'"
                          >
                            {{
                              variable.required
                                ? t('asset.versionDrawer.requiredTag')
                                : t('asset.versionDrawer.optionalTag')
                            }}
                          </el-tag>
                        </div>
                      </div>

                      <el-form label-position="top" class="prompt-version-readonly-form">
                        <el-row :gutter="16">
                          <el-col :xs="24" :sm="12">
                            <el-form-item :label="t('asset.versionDrawer.variableName')">
                              <el-input :model-value="variable.name" readonly />
                            </el-form-item>
                          </el-col>
                          <el-col :xs="24" :sm="12">
                            <el-form-item :label="t('asset.versionDrawer.displayName')">
                              <el-input :model-value="variable.displayName || '-'" readonly />
                            </el-form-item>
                          </el-col>
                          <el-col :xs="24" :sm="12">
                            <el-form-item :label="t('asset.versionDrawer.variableType')">
                              <el-input
                                :model-value="getVariableTypeLabel(variable.type)"
                                readonly
                              />
                            </el-form-item>
                          </el-col>
                          <el-col :xs="24" :sm="12">
                            <el-form-item :label="t('asset.versionDrawer.maxLength')">
                              <el-input
                                :model-value="variable.maxLength?.toString() || '-'"
                                readonly
                              />
                            </el-form-item>
                          </el-col>
                          <el-col :xs="24" :sm="12">
                            <el-form-item :label="t('asset.versionDrawer.defaultValue')">
                              <el-input
                                :model-value="formatValue(variable.defaultValue)"
                                type="textarea"
                                :rows="2"
                                resize="none"
                                readonly
                              />
                            </el-form-item>
                          </el-col>
                          <el-col :xs="24" :sm="12">
                            <el-form-item :label="t('asset.versionDrawer.exampleValue')">
                              <el-input
                                :model-value="formatValue(variable.exampleValue)"
                                type="textarea"
                                :rows="2"
                                resize="none"
                                readonly
                              />
                            </el-form-item>
                          </el-col>
                          <el-col :span="24">
                            <el-form-item :label="t('asset.versionDrawer.variableDescription')">
                              <el-input
                                :model-value="variable.description || '-'"
                                type="textarea"
                                :rows="2"
                                resize="none"
                                readonly
                              />
                            </el-form-item>
                          </el-col>
                        </el-row>
                      </el-form>
                    </section>
                  </div>
                  <el-empty
                    v-else
                    :description="t('asset.versionDrawer.noVariables')"
                    :image-size="64"
                  />
                </el-tab-pane>

                <el-tab-pane :label="t('asset.versionDrawer.tabMetadata')" name="metadata">
                  <el-form label-position="top" class="prompt-version-readonly-form">
                    <el-row :gutter="16">
                      <el-col :xs="24" :sm="12">
                        <el-form-item :label="t('asset.versionDrawer.promptType')">
                          <el-input
                            :model-value="
                              selectedVersion.promptTypeName || selectedVersion.promptType
                            "
                            readonly
                          />
                        </el-form-item>
                      </el-col>
                      <el-col :xs="24" :sm="12">
                        <el-form-item :label="t('asset.versionDrawer.publishSource')">
                          <el-input
                            :model-value="getSourceLabel(selectedVersion.sourceType)"
                            readonly
                          />
                        </el-form-item>
                      </el-col>
                      <el-col :xs="24" :sm="12">
                        <el-form-item :label="t('asset.versionDrawer.sourceVersion')">
                          <el-input
                            :model-value="selectedVersion.sourceVersionId || '-'"
                            readonly
                          />
                        </el-form-item>
                      </el-col>
                      <el-col :xs="24" :sm="12">
                        <el-form-item :label="t('asset.versionDrawer.draftRevision')">
                          <el-input
                            :model-value="selectedVersion.sourceDraftRevision || '-'"
                            readonly
                          />
                        </el-form-item>
                      </el-col>
                      <el-col :xs="24" :sm="12">
                        <el-form-item :label="t('asset.versionDrawer.publisher')">
                          <el-input :model-value="selectedVersion.publishUser || '-'" readonly />
                        </el-form-item>
                      </el-col>
                      <el-col :span="24">
                        <el-form-item :label="t('asset.versionDrawer.publishTime')">
                          <el-input
                            :model-value="formatTime(selectedVersion.publishTime)"
                            readonly
                          />
                        </el-form-item>
                      </el-col>
                      <el-col :span="24">
                        <el-form-item :label="t('asset.versionDrawer.contentHash')">
                          <el-input :model-value="selectedVersion.contentHash || '-'" readonly>
                            <template #suffix>
                              <el-tooltip
                                :content="t('asset.versionDrawer.copyContentHash')"
                                placement="top"
                              >
                                <el-button
                                  text
                                  circle
                                  :icon="CopyDocument"
                                  :disabled="!selectedVersion.contentHash"
                                  :aria-label="t('asset.versionDrawer.copyContentHash')"
                                  @click="
                                    copyText(
                                      selectedVersion.contentHash,
                                      t('asset.versionDrawer.contentHash')
                                    )
                                  "
                                />
                              </el-tooltip>
                            </template>
                          </el-input>
                        </el-form-item>
                      </el-col>
                      <el-col :span="24">
                        <el-form-item :label="t('asset.versionDrawer.changeNote')">
                          <el-input
                            :model-value="selectedVersion.changeNote || '-'"
                            type="textarea"
                            :rows="4"
                            resize="none"
                            readonly
                          />
                        </el-form-item>
                      </el-col>
                    </el-row>
                  </el-form>
                </el-tab-pane>
              </el-tabs>
            </template>
          </div>
        </section>
      </div>
    </div>
  </detail-drawer>
</template>

<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import { useI18n } from 'vue-i18n';
import { ElMessage } from 'element-plus';
import { CopyDocument, Refresh, RefreshLeft } from '@element-plus/icons-vue';
import dayjs from 'dayjs';
import DetailDrawer from '@/components/detail-drawer/main.vue';
import {
  getPromptDetail,
  getPromptVersionDetail,
  getPromptVersionList,
  type PromptDetail,
  type PromptValue,
  type PromptVariableType,
  type PromptVersion,
} from '@/api/ai/prompt';
import type { PageState } from '@/types/list';

interface PromptVersionDrawerProps {
  modelValue: boolean;
  promptId?: string;
  canRollback?: boolean;
  refreshKey?: number;
}

const props = withDefaults(defineProps<PromptVersionDrawerProps>(), {
  promptId: undefined,
  canRollback: false,
  refreshKey: 0,
});

const emit = defineEmits<{
  'update:modelValue': [visible: boolean];
  rollbackRequest: [version: PromptVersion];
}>();

const { t } = useI18n();
const versions = ref<PromptVersion[]>([]);
const selectedVersionId = ref('');
const selectedVersion = ref<PromptVersion | null>(null);
const latestDetail = ref<PromptDetail | null>(null);
const page = ref<PageState>({ currentPage: 1, pageSize: 10, total: 0 });
const listLoading = ref(false);
const listFailed = ref(false);
const versionLoading = ref(false);
const versionFailed = ref(false);
const detailFailed = ref(false);
const activeDetailTab = ref('content');
let latestListRequest = 0;
let latestVersionRequest = 0;
let latestDetailRequest = 0;
let loadedDetailPromptId = '';

const visible = computed({
  get: () => props.modelValue,
  set: value => emit('update:modelValue', value),
});
const canRollbackSelected = computed(
  () =>
    props.canRollback &&
    Boolean(latestDetail.value?.actions.rollbackable) &&
    Boolean(selectedVersion.value) &&
    selectedVersion.value?.id !== latestDetail.value?.currentVersionId &&
    !listLoading.value &&
    !versionLoading.value &&
    !detailFailed.value
);

const getSourceLabel = (sourceType: number) => {
  if (sourceType === 1) return t('asset.versionDrawer.sourceManual');
  if (sourceType === 2) return t('asset.versionDrawer.sourceRollback');
  if (sourceType === 3) return t('asset.versionDrawer.sourceAuto');
  return t('asset.versionDrawer.sourceUnknown', { type: sourceType });
};
const getSourceType = (sourceType: number) => {
  if (sourceType === 2) return 'warning';
  if (sourceType === 3) return 'success';
  return 'primary';
};
const getVariableTypeLabel = (type: PromptVariableType) => t(`asset.variableTypes.${type}`);
const formatTime = (value?: string) => (value ? dayjs(value).format('YYYY-MM-DD HH:mm:ss') : '-');
const formatListTime = (value?: string) => (value ? dayjs(value).format('MM-DD HH:mm') : '-');
const formatValue = (value: PromptValue) => {
  if (value === null || value === undefined) return '-';
  if (typeof value === 'boolean') return value ? 'true' : 'false';
  return String(value);
};

const copyText = async (value: string | undefined, label: string) => {
  if (!value) return;
  try {
    await navigator.clipboard.writeText(value);
    ElMessage.success(t('asset.versionDrawer.copiedLabel', { label }));
  } catch {
    ElMessage.error(t('common.fieldValue.copyFailed'));
  }
};

const loadLatestDetail = async () => {
  if (!props.promptId) return null;
  const request = ++latestDetailRequest;
  detailFailed.value = false;
  if (loadedDetailPromptId !== props.promptId) latestDetail.value = null;
  try {
    const response = await getPromptDetail(props.promptId);
    if (request !== latestDetailRequest) return null;
    latestDetail.value = response.data.data;
    loadedDetailPromptId = props.promptId;
    return response.data.data;
  } catch {
    if (request === latestDetailRequest) {
      latestDetail.value = null;
      loadedDetailPromptId = '';
      detailFailed.value = true;
    }
    return null;
  }
};

const loadVersions = async () => {
  if (!props.promptId) return;
  const request = ++latestListRequest;
  listLoading.value = true;
  listFailed.value = false;
  try {
    const response = await getPromptVersionList(
      props.promptId,
      page.value.currentPage,
      page.value.pageSize
    );
    if (request !== latestListRequest) return;
    versions.value = response.data.data.records;
    page.value.total = response.data.data.total;
    const preferred = versions.value.find(
      version => version.id === latestDetail.value?.currentVersionId
    );
    const retained = versions.value.find(version => version.id === selectedVersionId.value);
    const next = retained ?? preferred ?? versions.value[0];
    if (next) await selectVersion(next.id);
    else {
      selectedVersionId.value = '';
      selectedVersion.value = null;
    }
  } catch {
    if (request === latestListRequest) {
      versions.value = [];
      selectedVersionId.value = '';
      selectedVersion.value = null;
      listFailed.value = true;
    }
  } finally {
    if (request === latestListRequest) listLoading.value = false;
  }
};

const loadVersionDetail = async () => {
  if (!props.promptId || !selectedVersionId.value) return;
  const request = ++latestVersionRequest;
  selectedVersion.value = null;
  versionFailed.value = false;
  versionLoading.value = true;
  try {
    const response = await getPromptVersionDetail(props.promptId, selectedVersionId.value);
    if (request === latestVersionRequest) selectedVersion.value = response.data.data;
  } catch {
    if (request === latestVersionRequest) versionFailed.value = true;
  } finally {
    if (request === latestVersionRequest) versionLoading.value = false;
  }
};

const selectVersion = async (versionId: string) => {
  if (selectedVersionId.value === versionId && selectedVersion.value) return;
  selectedVersionId.value = versionId;
  await loadVersionDetail();
};

const loadContext = async () => {
  if (!props.promptId) return;
  const promptId = props.promptId;
  await loadLatestDetail();
  if (!props.modelValue || props.promptId !== promptId) return;
  await loadVersions();
};

const changePage = (currentPage: number) => {
  page.value.currentPage = currentPage;
  selectedVersionId.value = '';
  selectedVersion.value = null;
  void loadVersions();
};

const requestRollback = () => {
  if (canRollbackSelected.value && selectedVersion.value) {
    emit('rollbackRequest', selectedVersion.value);
  }
};

watch(
  () => [props.modelValue, props.promptId],
  ([value]) => {
    resetState();
    if (value) {
      page.value.currentPage = 1;
      void loadContext();
    }
  }
);

watch(
  () => props.refreshKey,
  () => {
    if (props.modelValue) {
      page.value.currentPage = 1;
      selectedVersionId.value = '';
      void loadContext();
    }
  }
);

const resetState = () => {
  latestListRequest += 1;
  latestVersionRequest += 1;
  latestDetailRequest += 1;
  versions.value = [];
  selectedVersionId.value = '';
  selectedVersion.value = null;
  latestDetail.value = null;
  loadedDetailPromptId = '';
  page.value = { currentPage: 1, pageSize: 10, total: 0 };
  listLoading.value = false;
  listFailed.value = false;
  versionLoading.value = false;
  versionFailed.value = false;
  detailFailed.value = false;
  activeDetailTab.value = 'content';
};
</script>

<style lang="scss">
.prompt-version-drawer {
  background: var(--saber-surface-elevated);

  .detail-drawer__body {
    display: flex;
    padding: 0;
    overflow: hidden;
  }
}

.prompt-version-drawer__body {
  display: flex;
  flex: 1;
  width: 100%;
  min-width: 0;
  min-height: 0;
  padding: var(--saber-space-6);
  box-sizing: border-box;
  flex-direction: column;
  overflow: hidden;
}

.prompt-version-layout {
  display: grid;
  flex: 1;
  min-width: 0;
  min-height: 0;
  grid-template-columns: 270px minmax(0, 1fr);
  gap: var(--saber-space-4);
}

.prompt-version-drawer__body > .el-alert + .prompt-version-layout {
  margin-top: var(--saber-space-4);
}

.prompt-version-list {
  display: flex;
  min-width: 0;
  min-height: 0;
  padding-right: var(--saber-space-4);
  border-right: 1px solid var(--saber-border);
  box-sizing: border-box;
  flex-direction: column;
}

.prompt-version-detail {
  display: flex;
  min-width: 0;
  min-height: 0;
  flex-direction: column;
}

.prompt-version-heading {
  display: flex;
  min-height: 40px;
  margin-bottom: var(--saber-space-3);
  align-items: flex-start;
  justify-content: space-between;
  gap: var(--saber-space-3);
}

.prompt-version-heading h3,
.prompt-version-heading p,
.prompt-version-content h4,
.prompt-version-summary p {
  margin: 0;
  letter-spacing: 0;
}

.prompt-version-heading h3,
.prompt-version-content h4 {
  color: var(--saber-text-primary);
  font-size: 15px;
  line-height: 24px;
}

.prompt-version-heading p {
  color: var(--saber-text-secondary);
  font-size: 13px;
  line-height: 20px;
}

.prompt-version-list__content,
.prompt-version-detail__content {
  min-height: 220px;
}

.prompt-version-list__content {
  display: grid;
  flex: 1;
  min-height: 0;
  align-content: start;
  gap: var(--saber-space-2);
  overflow-y: auto;
}

.prompt-version-detail__content {
  display: flex;
  flex: 1;
  min-height: 0;
  flex-direction: column;
  overflow: hidden;
}

.prompt-version-item {
  display: block;
  width: 100%;
  padding: var(--saber-space-2) var(--saber-space-2);
  border: 1px solid var(--saber-border);
  border-radius: var(--saber-radius-control);
  color: var(--saber-text-primary);
  background: var(--saber-surface);
  box-sizing: border-box;
  cursor: pointer;
  font: inherit;
  text-align: left;
}

.prompt-version-item:hover,
.prompt-version-item--active {
  border-color: var(--el-color-primary);
  background: var(--el-color-primary-light-9);
}

.prompt-version-item:focus-visible {
  outline: 2px solid var(--el-color-primary-light-5);
  outline-offset: 2px;
}

html.dark .prompt-version-item:hover,
html.dark .prompt-version-item--active {
  background: var(--saber-surface-muted);
}

.prompt-version-item__topline {
  display: flex;
  min-height: 24px;
  align-items: center;
  flex-wrap: wrap;
  gap: var(--saber-space-2);
}

.prompt-version-item__topline > strong,
.prompt-version-item__topline > .el-tag,
.prompt-version-summary__title > strong,
.prompt-version-summary__title > .el-tag {
  flex: 0 0 auto;
}

.prompt-version-item__note {
  display: block;
  margin-top: var(--saber-space-1);
  overflow: hidden;
  color: var(--saber-text-secondary);
  font-size: 12px;
  line-height: 17px;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.prompt-version-item__meta {
  display: flex;
  min-width: 0;
  margin-top: var(--saber-space-1);
  align-items: center;
  justify-content: space-between;
  gap: var(--saber-space-2);
  color: var(--saber-text-tertiary);
  font-size: 11px;
  line-height: 16px;
}

.prompt-version-item__meta span {
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.prompt-version-item__meta time {
  flex: 0 0 auto;
  white-space: nowrap;
}

.prompt-version-pagination {
  margin-top: var(--saber-space-4);
  justify-content: center;
}

.prompt-version-summary {
  display: flex;
  min-width: 0;
  padding: var(--saber-space-3) var(--saber-space-4);
  border-left: 3px solid var(--el-color-primary);
  border-radius: var(--saber-radius-xs);
  align-items: flex-start;
  justify-content: space-between;
  gap: var(--saber-space-5);
  background: var(--saber-surface-muted);
}

.prompt-version-summary__main {
  min-width: 0;
}

.prompt-version-summary__title,
.prompt-version-summary__identity,
.prompt-version-summary__meta,
.prompt-version-content__heading {
  display: flex;
  align-items: center;
}

.prompt-version-summary__title {
  min-height: 26px;
  flex-wrap: wrap;
  gap: var(--saber-space-2);
}

.prompt-version-summary__title strong {
  font-size: 18px;
  line-height: 26px;
}

.prompt-version-summary__identity {
  min-width: 0;
  margin-top: var(--saber-space-1);
  flex-wrap: wrap;
  gap: var(--saber-space-2);
  color: var(--saber-text-primary);
  font-size: 14px;
  line-height: 22px;
}

.prompt-version-summary__identity code {
  color: var(--saber-text-secondary);
}

.prompt-version-summary p {
  margin-top: var(--saber-space-1);
  color: var(--saber-text-secondary);
  font-size: 13px;
  line-height: 20px;
}

.prompt-version-summary__meta {
  flex: 0 0 auto;
  align-items: flex-end;
  flex-direction: column;
  color: var(--saber-text-tertiary);
  font-size: 12px;
  line-height: 20px;
  white-space: nowrap;
}

.prompt-version-tabs {
  display: flex;
  flex: 1;
  min-height: 0;
  margin-top: var(--saber-space-4);
  flex-direction: column;
}

.prompt-version-tabs .el-tabs__header {
  flex: 0 0 auto;
}

.prompt-version-tabs .el-tabs__content {
  flex: 1;
  min-height: 0;
  overflow: auto;
}

.prompt-version-tabs .el-tab-pane {
  min-height: 100%;
}

.prompt-version-content-list {
  display: grid;
  min-height: 100%;
  grid-template-rows: repeat(2, minmax(160px, 1fr));
  gap: var(--saber-space-5);
}

.prompt-version-content + .prompt-version-content {
  padding-top: var(--saber-space-5);
  border-top: 1px solid var(--saber-border);
}

.prompt-version-content {
  display: flex;
  min-height: 0;
  flex-direction: column;
}

.prompt-version-content__heading {
  min-height: 32px;
  margin-bottom: var(--saber-space-2);
  justify-content: space-between;
  gap: var(--saber-space-3);
}

.prompt-version-content__scrollbar {
  flex: 1;
  min-height: 72px;
  border-radius: var(--saber-radius-xs);
  background: var(--saber-surface-muted);
}

.prompt-version-content pre {
  min-height: 72px;
  padding: var(--saber-space-3) var(--saber-space-3);
  margin: 0;
  color: var(--saber-text-primary);
  font-family: inherit;
  line-height: 1.7;
  overflow-wrap: anywhere;
  white-space: pre-wrap;
}

.prompt-version-variable-forms {
  display: grid;
  gap: var(--saber-space-5);
}

.prompt-version-variable-form + .prompt-version-variable-form {
  padding-top: var(--saber-space-5);
  border-top: 1px solid var(--saber-border);
}

.prompt-version-variable-form__heading {
  display: flex;
  min-height: 32px;
  margin-bottom: var(--saber-space-3);
  align-items: center;
  justify-content: space-between;
  gap: var(--saber-space-3);
}

.prompt-version-variable-form__heading strong {
  color: var(--saber-text-primary);
  font-size: 14px;
  line-height: 22px;
}

.prompt-version-variable-form__heading > div {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: var(--saber-space-2);
}

.prompt-version-readonly-form {
  min-width: 0;
}

.prompt-version-readonly-form .el-form-item {
  margin-bottom: var(--saber-space-3);
}

.prompt-version-readonly-form .el-form-item__label {
  padding: 0;
  margin-bottom: var(--saber-space-1);
  color: var(--saber-text-secondary);
  font-size: 12px;
  line-height: 20px;
}

.prompt-version-readonly-form .el-input__inner,
.prompt-version-readonly-form .el-textarea__inner {
  color: var(--saber-text-primary);
}

.prompt-version-readonly-form .el-input__wrapper,
.prompt-version-readonly-form .el-textarea__inner {
  background: var(--saber-surface-muted);
}

.prompt-version-readonly-form .el-input__suffix .el-button {
  width: 28px;
  height: 28px;
}

@media (max-width: 1024px) {
  .prompt-version-drawer__body {
    padding: var(--saber-space-5);
  }

  .prompt-version-layout {
    grid-template-columns: 248px minmax(0, 1fr);
  }
}

@media (max-width: 767px) {
  .prompt-version-drawer__body {
    padding-right: var(--saber-space-4);
    padding-left: var(--saber-space-4);
  }

  .prompt-version-heading {
    flex-wrap: wrap;
  }

  .prompt-version-layout {
    grid-template-columns: minmax(0, 1fr);
    grid-template-rows: minmax(180px, 32vh) minmax(0, 1fr);
  }

  .prompt-version-list {
    padding-right: 0;
    padding-bottom: var(--saber-space-4);
    border-right: 0;
    border-bottom: 1px solid var(--saber-border);
  }

  .prompt-version-summary {
    flex-direction: column;
  }

  .prompt-version-summary__meta {
    align-items: flex-start;
  }
}
</style>
