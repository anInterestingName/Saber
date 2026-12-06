<template>
  <detail-drawer
    v-model="visible"
    :title="t('asset.versionDrawer.title')"
    size="xl"
    padding="none"
    @close="resetState"
  >
    <div class="prompt-version-drawer__body">
      <el-alert
        v-if="detailFailed"
        class="prompt-version-drawer__alert"
        :title="t('asset.versionDrawer.detailLoadFailedAlert')"
        type="error"
        :closable="false"
        show-icon
      />

      <div class="prompt-version-layout">
        <section class="prompt-version-list">
          <div class="prompt-version-heading">
            <div class="prompt-version-heading__text">
              <h3>{{ t('asset.versionDrawer.listTitle') }}</h3>
              <p>{{ t('asset.versionDrawer.listSubtitle', { total: page.total }) }}</p>
            </div>
            <el-tooltip :content="t('asset.versionDrawer.refreshVersions')" placement="top">
              <el-button
                circle
                :icon="Refresh"
                :loading="listLoading || detailLoading"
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
                <el-button type="primary" @click="reloadVersionList">
                  {{ t('common.reload') }}
                </el-button>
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
                <strong class="saber-mono">V{{ version.versionNo }}</strong>
                <status-tag
                  v-if="version.id === latestDetail?.currentVersionId"
                  tone="success"
                  :label="t('asset.versionDrawer.currentVersionTag')"
                />
                <status-tag
                  :tone="getSourceTone(version.sourceType)"
                  :dot="false"
                  :label="getSourceLabel(version.sourceType)"
                />
              </span>
              <span class="prompt-version-item__note">{{
                version.changeNote || t('asset.versionDrawer.noChangeNote')
              }}</span>
              <span class="prompt-version-item__meta">
                <span
                  :title="
                    t('asset.versionDrawer.publisherMeta', { user: version.publishUser || '—' })
                  "
                >
                  {{
                    t('asset.versionDrawer.publisherMeta', { user: version.publishUser || '—' })
                  }}
                </span>
                <time class="saber-mono" :title="formatTime(version.publishTime)">
                  {{ formatListTime(version.publishTime) }}
                </time>
              </span>
            </button>
          </div>
        </section>

        <section class="prompt-version-detail">
          <div class="prompt-version-heading">
            <div class="prompt-version-heading__text">
              <h3>{{ t('asset.versionDrawer.detailTitle') }}</h3>
              <p>{{ t('asset.versionDrawer.detailSubtitle') }}</p>
            </div>
            <div v-if="selectedVersion" class="prompt-version-heading__actions">
              <el-button
                v-if="activeDetailTab !== 'diff' && compareOptions.length > 0"
                :icon="Switch"
                @click="openDiffTab"
              >
                {{ t('asset.versionDrawer.compareAction') }}
              </el-button>
            </div>
          </div>

          <div v-loading="versionLoading" class="prompt-version-detail__content">
            <el-result
              v-if="versionFailed"
              icon="error"
              :title="t('asset.versionDrawer.versionFailedTitle')"
              :sub-title="t('asset.versionDrawer.versionFailedSubtitle')"
            >
              <template #extra>
                <el-button :disabled="!selectedVersionId" @click="reloadSelectedVersion">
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
                    <strong class="saber-mono">V{{ selectedVersion.versionNo }}</strong>
                    <status-tag
                      v-if="selectedVersion.id === latestDetail?.currentVersionId"
                      tone="success"
                      :label="t('asset.versionDrawer.currentVersionTag')"
                    />
                    <status-tag
                      :tone="getSourceTone(selectedVersion.sourceType)"
                      effect="plain"
                      :label="getSourceLabel(selectedVersion.sourceType)"
                    />
                  </div>
                  <div class="prompt-version-summary__identity">
                    <span>{{ selectedVersion.promptName }}</span>
                    <copy-chip
                      :value="selectedVersion.promptCode"
                      :label="t('asset.prompt.code')"
                    />
                    <status-tag
                      tone="info"
                      :dot="false"
                      effect="plain"
                      :label="selectedVersion.promptTypeName || selectedVersion.promptType"
                    />
                  </div>
                  <p>{{ selectedVersion.changeNote || t('asset.versionDrawer.noChangeNote') }}</p>
                </div>
                <div class="prompt-version-summary__meta">
                  <span>{{
                    t('asset.versionDrawer.publisherMeta', {
                      user: selectedVersion.publishUser || '—',
                    })
                  }}</span>
                  <span class="saber-mono">{{ formatTime(selectedVersion.publishTime) }}</span>
                </div>
              </div>

              <el-tabs v-model="activeDetailTab" class="prompt-version-tabs">
                <el-tab-pane :label="t('asset.versionDrawer.tabContent')" name="content">
                  <detail-section variant="bordered" :columns="1" :divided="false">
                    <field-value
                      :label="t('asset.versionDrawer.fixedInstruction')"
                      :value="selectedVersion.fixedInstruction"
                      multiline
                      mono
                      copyable
                      span="full"
                    />
                    <field-value
                      :label="t('asset.versionDrawer.userTemplate')"
                      :value="selectedVersion.userTemplate"
                      multiline
                      mono
                      copyable
                      span="full"
                    />
                  </detail-section>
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
                    class="prompt-version-variable-list"
                  >
                    <detail-section
                      v-for="(variable, index) in selectedVersion.variables"
                      :key="`${variable.name}-${index}`"
                      variant="bordered"
                      :columns="2"
                      :divided="index > 0"
                    >
                      <template #title>
                        <div class="prompt-version-variable-heading">
                          <span class="prompt-version-variable-heading__title">
                            {{ t('asset.versionDrawer.variableIndex', { index: index + 1 }) }}
                          </span>
                          <div class="prompt-version-variable-heading__tags">
                            <status-tag
                              tone="neutral"
                              :dot="false"
                              :label="getVariableTypeLabel(variable.type)"
                            />
                            <status-tag
                              :tone="variable.required ? 'danger' : 'neutral'"
                              :label="
                                variable.required
                                  ? t('asset.versionDrawer.requiredTag')
                                  : t('asset.versionDrawer.optionalTag')
                              "
                            />
                          </div>
                        </div>
                      </template>

                      <field-value
                        :label="t('asset.versionDrawer.variableName')"
                        :value="variable.name"
                        mono
                        copyable
                      />
                      <field-value
                        :label="t('asset.versionDrawer.displayName')"
                        :value="variable.displayName"
                      />
                      <field-value
                        :label="t('asset.versionDrawer.variableType')"
                        :value="getVariableTypeLabel(variable.type)"
                      />
                      <field-value
                        :label="t('asset.versionDrawer.maxLength')"
                        :value="variable.maxLength"
                        mono
                      />
                      <field-value
                        :label="t('asset.versionDrawer.defaultValue')"
                        :value="formatValue(variable.defaultValue)"
                        mono
                        multiline
                      />
                      <field-value
                        :label="t('asset.versionDrawer.exampleValue')"
                        :value="formatValue(variable.exampleValue)"
                        mono
                        multiline
                      />
                      <field-value
                        :label="t('asset.versionDrawer.variableDescription')"
                        :value="variable.description"
                        multiline
                        span="full"
                      />
                    </detail-section>
                  </div>
                  <el-empty
                    v-else
                    :description="t('asset.versionDrawer.noVariables')"
                    :image-size="64"
                  />
                </el-tab-pane>

                <el-tab-pane :label="t('asset.versionDrawer.tabMetadata')" name="metadata">
                  <detail-section variant="bordered" :columns="2" :divided="false">
                    <field-value
                      :label="t('asset.versionDrawer.promptType')"
                      :value="selectedVersion.promptTypeName || selectedVersion.promptType"
                    />
                    <field-value
                      :label="t('asset.versionDrawer.publishSource')"
                      :value="getSourceLabel(selectedVersion.sourceType)"
                    />
                    <field-value
                      :label="t('asset.versionDrawer.sourceVersion')"
                      :value="selectedVersion.sourceVersionId"
                      mono
                      copyable
                    />
                    <field-value
                      :label="t('asset.versionDrawer.draftRevision')"
                      :value="selectedVersion.sourceDraftRevision"
                      mono
                      copyable
                    />
                    <field-value
                      :label="t('asset.versionDrawer.publisher')"
                      :value="selectedVersion.publishUser"
                    />
                    <field-value
                      :label="t('asset.versionDrawer.publishTime')"
                      :value="formatTime(selectedVersion.publishTime)"
                      mono
                    />
                    <field-value
                      :label="t('asset.versionDrawer.contentHash')"
                      :value="selectedVersion.contentHash"
                      mono
                      copyable
                      span="full"
                    />
                    <field-value
                      :label="t('asset.versionDrawer.changeNote')"
                      :value="selectedVersion.changeNote"
                      multiline
                      span="full"
                    />
                  </detail-section>
                </el-tab-pane>

                <el-tab-pane :label="t('asset.versionDrawer.tabDiff')" name="diff">
                  <div class="prompt-version-diff">
                    <div class="prompt-version-diff__toolbar">
                      <div class="prompt-version-diff__selectors">
                        <label class="prompt-version-diff__selector">
                          <span>{{ t('asset.versionDrawer.diffBaseLabel') }}</span>
                          <el-select
                            v-model="compareBaseId"
                            :placeholder="t('asset.versionDrawer.diffBasePlaceholder')"
                            :disabled="compareOptions.length === 0"
                          >
                            <el-option
                              v-for="option in compareOptions"
                              :key="option.id"
                              :label="option.label"
                              :value="option.id"
                            />
                          </el-select>
                        </label>
                        <el-tooltip :content="t('asset.versionDrawer.diffSwap')" placement="top">
                          <el-button
                            circle
                            :icon="Switch"
                            :disabled="!compareBaseVersion || versionLoading"
                            :aria-label="t('asset.versionDrawer.diffSwap')"
                            @click="swapCompareVersions"
                          />
                        </el-tooltip>
                        <div class="prompt-version-diff__target">
                          <span>{{ t('asset.versionDrawer.diffTargetLabel') }}</span>
                          <status-tag
                            tone="primary"
                            :dot="false"
                            :label="`V${selectedVersion.versionNo}`"
                          />
                        </div>
                      </div>

                      <div class="prompt-version-diff__controls">
                        <status-tag
                          v-if="diffSummary"
                          :tone="diffSummary.changedCount > 0 ? 'warning' : 'success'"
                          :label="
                            diffSummary.changedCount > 0
                              ? t('asset.versionDrawer.diffChangedCount', {
                                  count: diffSummary.changedCount,
                                })
                              : t('asset.versionDrawer.diffIdentical')
                          "
                        />
                        <el-checkbox v-model="diffOnlyChanged">
                          {{ t('asset.versionDrawer.diffOnlyChanged') }}
                        </el-checkbox>
                      </div>
                    </div>

                    <div v-loading="compareLoading" class="prompt-version-diff__content">
                      <el-result
                        v-if="compareFailed"
                        icon="error"
                        :title="t('asset.versionDrawer.versionFailedTitle')"
                        :sub-title="t('asset.versionDrawer.versionFailedSubtitle')"
                      >
                        <template #extra>
                          <el-button :disabled="!compareBaseId" @click="reloadCompareBaseline">
                            {{ t('common.reload') }}
                          </el-button>
                        </template>
                      </el-result>
                      <el-empty
                        v-else-if="!compareBaseVersion || !diffSummary"
                        :description="t('asset.versionDrawer.diffNeedAnotherVersion')"
                        :image-size="64"
                      />
                      <template v-else>
                        <el-alert
                          v-if="diffOnlyChanged && diffSummary.changedCount === 0"
                          :title="t('asset.versionDrawer.diffIdentical')"
                          type="success"
                          :closable="false"
                          show-icon
                        />

                        <template v-else>
                          <section
                            v-if="!diffOnlyChanged || diffSummary.nameChanged"
                            class="prompt-diff-block"
                          >
                            <header class="prompt-diff-block__header">
                              <h4>{{ t('asset.versionDrawer.diffFieldName') }}</h4>
                              <status-tag
                                :tone="diffSummary.nameChanged ? 'warning' : 'neutral'"
                                :label="
                                  diffSummary.nameChanged
                                    ? t('asset.versionDrawer.diffStatusChanged')
                                    : t('asset.versionDrawer.diffStatusUnchanged')
                                "
                              />
                            </header>
                            <div class="prompt-diff-pair">
                              <div class="prompt-diff-pair__side prompt-diff-pair__side--base">
                                <span class="saber-mono">V{{ compareBaseVersion.versionNo }}</span>
                                <p>{{ compareBaseVersion.promptName || '—' }}</p>
                              </div>
                              <div class="prompt-diff-pair__side prompt-diff-pair__side--target">
                                <span class="saber-mono">V{{ selectedVersion.versionNo }}</span>
                                <p>{{ selectedVersion.promptName || '—' }}</p>
                              </div>
                            </div>
                          </section>

                          <section
                            v-if="!diffOnlyChanged || diffSummary.typeChanged"
                            class="prompt-diff-block"
                          >
                            <header class="prompt-diff-block__header">
                              <h4>{{ t('asset.versionDrawer.diffFieldType') }}</h4>
                              <status-tag
                                :tone="diffSummary.typeChanged ? 'warning' : 'neutral'"
                                :label="
                                  diffSummary.typeChanged
                                    ? t('asset.versionDrawer.diffStatusChanged')
                                    : t('asset.versionDrawer.diffStatusUnchanged')
                                "
                              />
                            </header>
                            <div class="prompt-diff-pair">
                              <div class="prompt-diff-pair__side prompt-diff-pair__side--base">
                                <span class="saber-mono">V{{ compareBaseVersion.versionNo }}</span>
                                <p>
                                  {{
                                    compareBaseVersion.promptTypeName ||
                                    compareBaseVersion.promptType
                                  }}
                                </p>
                              </div>
                              <div class="prompt-diff-pair__side prompt-diff-pair__side--target">
                                <span class="saber-mono">V{{ selectedVersion.versionNo }}</span>
                                <p>
                                  {{
                                    selectedVersion.promptTypeName || selectedVersion.promptType
                                  }}
                                </p>
                              </div>
                            </div>
                          </section>

                          <section
                            v-if="!diffOnlyChanged || diffSummary.fixedInstruction.changed"
                            class="prompt-diff-block"
                          >
                            <header class="prompt-diff-block__header">
                              <h4>{{ t('asset.versionDrawer.diffFieldFixedInstruction') }}</h4>
                              <div class="prompt-diff-block__badges">
                                <status-tag
                                  v-if="diffSummary.fixedInstruction.addedCount > 0"
                                  tone="success"
                                  :dot="false"
                                  :label="
                                    t('asset.versionDrawer.diffAddedLines', {
                                      count: diffSummary.fixedInstruction.addedCount,
                                    })
                                  "
                                />
                                <status-tag
                                  v-if="diffSummary.fixedInstruction.removedCount > 0"
                                  tone="danger"
                                  :dot="false"
                                  :label="
                                    t('asset.versionDrawer.diffRemovedLines', {
                                      count: diffSummary.fixedInstruction.removedCount,
                                    })
                                  "
                                />
                                <status-tag
                                  :tone="
                                    diffSummary.fixedInstruction.changed ? 'warning' : 'neutral'
                                  "
                                  :label="
                                    diffSummary.fixedInstruction.changed
                                      ? t('asset.versionDrawer.diffStatusChanged')
                                      : t('asset.versionDrawer.diffStatusUnchanged')
                                  "
                                />
                              </div>
                            </header>
                            <div
                              v-if="diffSummary.fixedInstruction.lines.length === 0"
                              class="prompt-diff-empty"
                            >
                              {{ t('asset.versionDrawer.diffEmptyText') }}
                            </div>
                            <div v-else class="prompt-diff-code saber-mono">
                              <div
                                v-for="(line, lineIdx) in diffSummary.fixedInstruction.lines"
                                :key="lineIdx"
                                class="prompt-diff-line"
                                :class="`prompt-diff-line--${line.type}`"
                              >
                                <span class="prompt-diff-line__marker">
                                  {{
                                    line.type === 'added'
                                      ? '+'
                                      : line.type === 'removed'
                                      ? '-'
                                      : ' '
                                  }}
                                </span>
                                <span class="prompt-diff-line__no">{{
                                  line.targetLine ?? line.baseLine ?? ''
                                }}</span>
                                <span class="prompt-diff-line__text">{{ line.text || ' ' }}</span>
                              </div>
                            </div>
                          </section>

                          <section
                            v-if="!diffOnlyChanged || diffSummary.userTemplate.changed"
                            class="prompt-diff-block"
                          >
                            <header class="prompt-diff-block__header">
                              <h4>{{ t('asset.versionDrawer.diffFieldUserTemplate') }}</h4>
                              <div class="prompt-diff-block__badges">
                                <status-tag
                                  v-if="diffSummary.userTemplate.addedCount > 0"
                                  tone="success"
                                  :dot="false"
                                  :label="
                                    t('asset.versionDrawer.diffAddedLines', {
                                      count: diffSummary.userTemplate.addedCount,
                                    })
                                  "
                                />
                                <status-tag
                                  v-if="diffSummary.userTemplate.removedCount > 0"
                                  tone="danger"
                                  :dot="false"
                                  :label="
                                    t('asset.versionDrawer.diffRemovedLines', {
                                      count: diffSummary.userTemplate.removedCount,
                                    })
                                  "
                                />
                                <status-tag
                                  :tone="diffSummary.userTemplate.changed ? 'warning' : 'neutral'"
                                  :label="
                                    diffSummary.userTemplate.changed
                                      ? t('asset.versionDrawer.diffStatusChanged')
                                      : t('asset.versionDrawer.diffStatusUnchanged')
                                  "
                                />
                              </div>
                            </header>
                            <div
                              v-if="diffSummary.userTemplate.lines.length === 0"
                              class="prompt-diff-empty"
                            >
                              {{ t('asset.versionDrawer.diffEmptyText') }}
                            </div>
                            <div v-else class="prompt-diff-code saber-mono">
                              <div
                                v-for="(line, lineIdx) in diffSummary.userTemplate.lines"
                                :key="lineIdx"
                                class="prompt-diff-line"
                                :class="`prompt-diff-line--${line.type}`"
                              >
                                <span class="prompt-diff-line__marker">
                                  {{
                                    line.type === 'added'
                                      ? '+'
                                      : line.type === 'removed'
                                      ? '-'
                                      : ' '
                                  }}
                                </span>
                                <span class="prompt-diff-line__no">{{
                                  line.targetLine ?? line.baseLine ?? ''
                                }}</span>
                                <span class="prompt-diff-line__text">{{ line.text || ' ' }}</span>
                              </div>
                            </div>
                          </section>

                          <section
                            v-if="!diffOnlyChanged || diffSummary.variables.changed"
                            class="prompt-diff-block"
                          >
                            <header class="prompt-diff-block__header">
                              <h4>{{ t('asset.versionDrawer.diffFieldVariables') }}</h4>
                              <status-tag
                                :tone="diffSummary.variables.changed ? 'warning' : 'neutral'"
                                :label="
                                  diffSummary.variables.changed
                                    ? t('asset.versionDrawer.diffStatusChanged')
                                    : t('asset.versionDrawer.diffStatusUnchanged')
                                "
                              />
                            </header>
                            <div
                              v-if="visibleVariableDiffs.length === 0"
                              class="prompt-diff-empty"
                            >
                              {{ t('asset.versionDrawer.diffNoVariableDiff') }}
                            </div>
                            <div v-else class="prompt-diff-vars">
                              <div
                                v-for="item in visibleVariableDiffs"
                                :key="item.name"
                                class="prompt-diff-var"
                                :class="`prompt-diff-var--${item.status}`"
                              >
                                <div class="prompt-diff-var__head">
                                  <code class="saber-mono">{{ item.name }}</code>
                                  <status-tag
                                    :tone="getVariableDiffTone(item.status)"
                                    :label="getVariableDiffLabel(item.status)"
                                  />
                                </div>
                                <ul
                                  v-if="item.changes.length"
                                  class="prompt-diff-var__changes"
                                >
                                  <li v-for="change in item.changes" :key="change.field">
                                    <strong>{{ getVariableFieldLabel(change.field) }}</strong>
                                    <span class="prompt-diff-var__from saber-mono">{{
                                      change.baseValue
                                    }}</span>
                                    <span aria-hidden="true">→</span>
                                    <span class="prompt-diff-var__to saber-mono">{{
                                      change.targetValue
                                    }}</span>
                                  </li>
                                </ul>
                              </div>
                            </div>
                          </section>
                        </template>
                      </template>
                    </div>
                  </div>
                </el-tab-pane>
              </el-tabs>
            </template>
          </div>
        </section>
      </div>
    </div>

    <template v-if="page.total > page.pageSize" #footer-extra>
      <div class="prompt-version-pagination-wrap">
        <list-pagination
          v-model:current-page="page.currentPage"
          v-model:page-size="page.pageSize"
          class="prompt-version-pagination"
          :total="page.total"
          :disabled="listLoading"
          @change="onPageChange"
        />
      </div>
    </template>

    <template #footer="{ close }">
      <el-button @click="close">{{ t('common.close') }}</el-button>
      <el-button
        v-if="canRollbackSelected"
        type="warning"
        :icon="RefreshLeft"
        @click="requestRollback"
      >
        {{ t('asset.versionDrawer.rollbackToVersion') }}
      </el-button>
    </template>
  </detail-drawer>
</template>

<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import { useI18n } from 'vue-i18n';
import { Refresh, RefreshLeft, Switch } from '@element-plus/icons-vue';
import dayjs from 'dayjs';
import DetailDrawer from '@/components/detail-drawer/main.vue';
import DetailSection from '@/components/detail-section/main.vue';
import FieldValue from '@/components/field-value/main.vue';
import ListPagination from '@/components/list-pagination/main.vue';
import StatusTag from '@/components/status-tag/main.vue';
import CopyChip from '@/components/copy-chip/main.vue';
import { usePagedList } from '@/composables/usePagedList';
import { useRemoteDetail } from '@/composables/useRemoteDetail';
import type { StatusTone } from '@/types/primitives';
import type { PaginationChange } from '@/types/list';
import {
  getPromptDetail,
  getPromptVersionDetail,
  getPromptVersionList,
  type PromptDetail,
  type PromptValue,
  type PromptVariable,
  type PromptVariableType,
  type PromptVersion,
} from '@/api/ai/prompt';
import { computeVersionDiff, type VariableDiffStatus } from '../promptDiff';

interface PromptVersionDrawerProps {
  modelValue: boolean;
  promptId?: string;
  canRollback?: boolean;
  refreshKey?: number;
}

interface VersionListQuery {
  promptId?: string;
}

type VersionListResponse = Awaited<ReturnType<typeof getPromptVersionList>>;

interface CompareOption {
  id: string;
  label: string;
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
const selectedVersionId = ref('');
const activeDetailTab = ref('content');
const compareBaseId = ref('');
const diffOnlyChanged = ref(false);
let contextSequence = 0;

const visible = computed({
  get: () => props.modelValue,
  set: value => emit('update:modelValue', value),
});

const {
  data: latestDetail,
  loading: detailLoading,
  failed: detailFailed,
  load: loadLatestDetail,
  clear: clearLatestDetail,
} = useRemoteDetail<PromptDetail, string>(async promptId => {
  const response = await getPromptDetail(promptId);
  return response.data.data;
});

const {
  data: selectedVersion,
  loading: versionLoading,
  failed: versionFailed,
  load: loadSelectedVersion,
  clear: clearSelectedVersion,
} = useRemoteDetail<PromptVersion, { promptId: string; versionId: string }>(
  async ({ promptId, versionId }) => {
    const response = await getPromptVersionDetail(promptId, versionId);
    return response.data.data;
  }
);

const {
  data: compareBaselineDetail,
  loading: compareBaselineLoading,
  failed: compareBaselineFailed,
  load: loadCompareBaseline,
  clear: clearCompareBaseline,
} = useRemoteDetail<PromptVersion, { promptId: string; versionId: string }>(
  async ({ promptId, versionId }) => {
    const response = await getPromptVersionDetail(promptId, versionId);
    return response.data.data;
  }
);

const {
  data: versions,
  page,
  loading: listLoading,
  failed: listFailed,
  search: searchVersions,
  refresh: refreshVersions,
  handlePageChange,
} = usePagedList<PromptVersion, VersionListQuery, VersionListResponse>({
  fetcher: (current, size, query) => {
    if (!query.promptId) {
      return Promise.resolve({
        data: { data: { records: [], total: 0, size, current, pages: 0 } },
      } as VersionListResponse);
    }
    return getPromptVersionList(query.promptId, current, size);
  },
  resolveResponse: response => ({
    records: response.data.data.records,
    total: response.data.data.total,
  }),
  createInitialQuery: () => ({}),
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

const compareOptions = computed<CompareOption[]>(() => {
  const items: CompareOption[] = [];
  const seen = new Set<string>();
  const currentLive = latestDetail.value?.currentVersion;

  if (currentLive && currentLive.id !== selectedVersionId.value) {
    seen.add(currentLive.id);
    items.push({
      id: currentLive.id,
      label: t('asset.versionDrawer.diffCurrentLiveOption', { version: currentLive.versionNo }),
    });
  }

  for (const version of versions.value) {
    if (version.id === selectedVersionId.value || seen.has(version.id)) continue;
    seen.add(version.id);
    const note = version.changeNote || t('asset.versionDrawer.noChangeNote');
    items.push({
      id: version.id,
      label:
        version.id === latestDetail.value?.currentVersionId
          ? t('asset.versionDrawer.diffCurrentLiveOption', { version: version.versionNo })
          : t('asset.versionDrawer.diffVersionOption', { version: version.versionNo, note }),
    });
  }

  if (
    compareBaselineDetail.value &&
    compareBaselineDetail.value.id !== selectedVersionId.value &&
    !seen.has(compareBaselineDetail.value.id)
  ) {
    const version = compareBaselineDetail.value;
    items.push({
      id: version.id,
      label: t('asset.versionDrawer.diffVersionOption', {
        version: version.versionNo,
        note: version.changeNote || t('asset.versionDrawer.noChangeNote'),
      }),
    });
  }

  return items;
});

const compareBaseVersion = computed<PromptVersion | null>(() => {
  if (!compareBaseId.value || compareBaseId.value === selectedVersionId.value) return null;
  if (latestDetail.value?.currentVersion?.id === compareBaseId.value) {
    return latestDetail.value.currentVersion;
  }
  if (compareBaselineDetail.value?.id === compareBaseId.value) {
    return compareBaselineDetail.value;
  }
  return null;
});

const compareLoading = computed(
  () =>
    Boolean(compareBaseId.value) &&
    latestDetail.value?.currentVersion?.id !== compareBaseId.value &&
    compareBaselineLoading.value
);

const compareFailed = computed(
  () =>
    Boolean(compareBaseId.value) &&
    latestDetail.value?.currentVersion?.id !== compareBaseId.value &&
    compareBaselineFailed.value
);

const diffSummary = computed(() => {
  if (!compareBaseVersion.value || !selectedVersion.value) return null;
  return computeVersionDiff(compareBaseVersion.value, selectedVersion.value);
});

const visibleVariableDiffs = computed(() => {
  if (!diffSummary.value) return [];
  return diffOnlyChanged.value
    ? diffSummary.value.variables.items.filter(item => item.status !== 'unchanged')
    : diffSummary.value.variables.items;
});

const getSourceLabel = (sourceType: number) => {
  if (sourceType === 1) return t('asset.versionDrawer.sourceManual');
  if (sourceType === 2) return t('asset.versionDrawer.sourceRollback');
  if (sourceType === 3) return t('asset.versionDrawer.sourceAuto');
  return t('asset.versionDrawer.sourceUnknown', { type: sourceType });
};

const getSourceTone = (sourceType: number): StatusTone => {
  if (sourceType === 2) return 'warning';
  if (sourceType === 3) return 'success';
  return 'primary';
};

const getVariableTypeLabel = (type: PromptVariableType) => t(`asset.variableTypes.${type}`);
const formatTime = (value?: string) => (value ? dayjs(value).format('YYYY-MM-DD HH:mm:ss') : '—');
const formatListTime = (value?: string) => (value ? dayjs(value).format('MM-DD HH:mm') : '—');
const formatValue = (value: PromptValue) => {
  if (value === null || value === undefined || value === '') return undefined;
  if (typeof value === 'boolean') return value ? 'true' : 'false';
  return String(value);
};

const getVariableDiffTone = (status: VariableDiffStatus): StatusTone => {
  if (status === 'added') return 'success';
  if (status === 'removed') return 'danger';
  if (status === 'modified') return 'warning';
  return 'neutral';
};

const getVariableDiffLabel = (status: VariableDiffStatus) => {
  if (status === 'added') return t('asset.versionDrawer.diffVarAdded');
  if (status === 'removed') return t('asset.versionDrawer.diffVarRemoved');
  if (status === 'modified') return t('asset.versionDrawer.diffVarModified');
  return t('asset.versionDrawer.diffVarUnchanged');
};

const getVariableFieldLabel = (field: keyof PromptVariable) => {
  const keyMap: Record<keyof PromptVariable, string> = {
    name: 'asset.versionDrawer.variableName',
    displayName: 'asset.versionDrawer.displayName',
    type: 'asset.versionDrawer.variableType',
    required: 'asset.editorDialog.requiredYes',
    maxLength: 'asset.versionDrawer.maxLength',
    defaultValue: 'asset.versionDrawer.defaultValue',
    exampleValue: 'asset.versionDrawer.exampleValue',
    description: 'asset.versionDrawer.variableDescription',
  };
  return field === 'required' ? t('asset.variableEditor.requiredLabel') : t(keyMap[field]);
};

const syncDefaultCompareBase = () => {
  if (!selectedVersionId.value) {
    compareBaseId.value = '';
    clearCompareBaseline();
    return;
  }
  const currentLiveId = latestDetail.value?.currentVersionId;
  if (
    compareBaseId.value &&
    compareBaseId.value !== selectedVersionId.value &&
    compareOptions.value.some(option => option.id === compareBaseId.value)
  ) {
    return;
  }
  if (currentLiveId && currentLiveId !== selectedVersionId.value) {
    compareBaseId.value = currentLiveId;
    return;
  }
  const fallback = versions.value.find(item => item.id !== selectedVersionId.value);
  compareBaseId.value = fallback?.id ?? '';
};

const selectVersion = async (versionId: string) => {
  if (!props.promptId) return;
  if (selectedVersionId.value === versionId && selectedVersion.value) return;
  selectedVersionId.value = versionId;
  syncDefaultCompareBase();
  await loadSelectedVersion({ promptId: props.promptId, versionId });
};

const reloadSelectedVersion = () => {
  if (!props.promptId || !selectedVersionId.value) return;
  void loadSelectedVersion({ promptId: props.promptId, versionId: selectedVersionId.value });
};

const reloadCompareBaseline = () => {
  if (!props.promptId || !compareBaseId.value) return;
  void loadCompareBaseline({ promptId: props.promptId, versionId: compareBaseId.value });
};

const selectDefaultVersionFromPage = async () => {
  if (listFailed.value) {
    selectedVersionId.value = '';
    clearSelectedVersion();
    return;
  }
  const preferred = versions.value.find(
    version => version.id === latestDetail.value?.currentVersionId
  );
  const retained = versions.value.find(version => version.id === selectedVersionId.value);
  const next = retained ?? preferred ?? versions.value[0];
  if (next) await selectVersion(next.id);
  else {
    selectedVersionId.value = '';
    clearSelectedVersion();
    compareBaseId.value = '';
    clearCompareBaseline();
  }
};

const reloadVersionList = async () => {
  if (!props.promptId) return;
  const seq = ++contextSequence;
  await refreshVersions();
  if (seq !== contextSequence || !props.modelValue) return;
  await selectDefaultVersionFromPage();
};

const loadContext = async () => {
  if (!props.promptId) return;
  const seq = ++contextSequence;
  const promptId = props.promptId;
  await loadLatestDetail(promptId);
  if (seq !== contextSequence || !props.modelValue || props.promptId !== promptId) return;
  await searchVersions({ promptId });
  if (seq !== contextSequence || !props.modelValue || props.promptId !== promptId) return;
  await selectDefaultVersionFromPage();
};

const onPageChange = async (change: PaginationChange) => {
  if (!props.promptId) return;
  const seq = ++contextSequence;
  selectedVersionId.value = '';
  clearSelectedVersion();
  await handlePageChange(change);
  if (seq !== contextSequence || !props.modelValue) return;
  await selectDefaultVersionFromPage();
};

const openDiffTab = () => {
  syncDefaultCompareBase();
  activeDetailTab.value = 'diff';
};

const swapCompareVersions = async () => {
  if (!props.promptId || !compareBaseVersion.value || !selectedVersion.value) return;
  const prevTargetId = selectedVersion.value.id;
  const prevBaseId = compareBaseVersion.value.id;
  compareBaseId.value = prevTargetId;
  selectedVersionId.value = prevBaseId;
  await loadSelectedVersion({ promptId: props.promptId, versionId: prevBaseId });
};

const requestRollback = () => {
  if (canRollbackSelected.value && selectedVersion.value) {
    emit('rollbackRequest', selectedVersion.value);
  }
};

watch(
  () => [compareBaseId.value, activeDetailTab.value] as const,
  ([baseId, tab]) => {
    if (tab !== 'diff' || !props.promptId || !baseId) return;
    if (latestDetail.value?.currentVersion?.id === baseId) {
      clearCompareBaseline();
      return;
    }
    if (compareBaselineDetail.value?.id !== baseId) {
      void loadCompareBaseline({ promptId: props.promptId, versionId: baseId });
    }
  }
);

watch(
  () => [props.modelValue, props.promptId] as const,
  ([value]) => {
    resetState();
    if (value) void loadContext();
  }
);

watch(
  () => props.refreshKey,
  () => {
    if (props.modelValue) {
      selectedVersionId.value = '';
      void loadContext();
    }
  }
);

function resetState() {
  contextSequence += 1;
  versions.value = [];
  page.value = { currentPage: 1, pageSize: 10, total: 0 };
  listFailed.value = false;
  selectedVersionId.value = '';
  compareBaseId.value = '';
  diffOnlyChanged.value = false;
  activeDetailTab.value = 'content';
  clearLatestDetail();
  clearSelectedVersion();
  clearCompareBaseline();
}
</script>

<style scoped lang="scss">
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

.prompt-version-drawer__alert {
  margin-bottom: var(--saber-space-4);
}

.prompt-version-layout {
  display: grid;
  flex: 1;
  min-width: 0;
  min-height: 0;
  grid-template-columns: 270px minmax(0, 1fr);
  gap: var(--saber-space-4);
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

.prompt-version-heading__text {
  min-width: 0;
}

.prompt-version-heading__actions {
  display: flex;
  flex: 0 0 auto;
  align-items: center;
  gap: var(--saber-space-2);
}

.prompt-version-heading h3,
.prompt-version-heading p,
.prompt-version-summary p,
.prompt-diff-block__header h4 {
  margin: 0;
  letter-spacing: 0;
}

.prompt-version-heading h3,
.prompt-diff-block__header h4 {
  color: var(--saber-text-primary);
  font-size: var(--saber-font-size-md);
  font-weight: 600;
  line-height: var(--saber-line-height-tight);
}

.prompt-version-heading p {
  margin-top: var(--saber-space-1);
  color: var(--saber-text-secondary);
  font-size: var(--saber-font-size-sm);
  line-height: var(--saber-line-height-normal);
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
  overflow-y: auto;
}

.prompt-version-item {
  display: block;
  width: 100%;
  padding: var(--saber-space-2) var(--saber-space-3);
  border: 1px solid var(--saber-border);
  border-radius: var(--saber-radius-control);
  color: var(--saber-text-primary);
  background: var(--saber-surface);
  box-sizing: border-box;
  cursor: pointer;
  font: inherit;
  text-align: left;
  transition:
    border-color var(--saber-motion-fast),
    background-color var(--saber-motion-fast);
}

.prompt-version-item:hover,
.prompt-version-item--active {
  border-color: var(--el-color-primary);
  background: var(--saber-accent-soft);
}

.prompt-version-item:focus-visible {
  outline: 2px solid var(--saber-focus-ring-color);
  outline-offset: 2px;
}

.prompt-version-item__topline {
  display: flex;
  min-height: 24px;
  align-items: center;
  flex-wrap: wrap;
  gap: var(--saber-space-2);
}

.prompt-version-item__note {
  display: block;
  margin-top: var(--saber-space-1);
  overflow: hidden;
  color: var(--saber-text-secondary);
  font-size: var(--saber-font-size-xs);
  line-height: var(--saber-line-height-normal);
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
  font-size: var(--saber-font-size-xs);
  line-height: var(--saber-line-height-tight);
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

.prompt-version-summary {
  display: flex;
  min-width: 0;
  padding: var(--saber-space-3) var(--saber-space-4);
  border: 1px solid var(--saber-border);
  border-left: 3px solid var(--el-color-primary);
  border-radius: var(--saber-radius-control);
  align-items: flex-start;
  justify-content: space-between;
  gap: var(--saber-space-4);
  background: var(--saber-surface-muted);
}

.prompt-version-summary__main {
  min-width: 0;
}

.prompt-version-summary__title,
.prompt-version-summary__identity,
.prompt-version-summary__meta {
  display: flex;
  align-items: center;
}

.prompt-version-summary__title {
  min-height: 26px;
  flex-wrap: wrap;
  gap: var(--saber-space-2);
}

.prompt-version-summary__title strong {
  font-size: var(--saber-font-size-xl);
  line-height: var(--saber-line-height-tight);
}

.prompt-version-summary__identity {
  min-width: 0;
  margin-top: var(--saber-space-1);
  flex-wrap: wrap;
  gap: var(--saber-space-2);
  color: var(--saber-text-primary);
  font-size: var(--saber-font-size-base);
  line-height: var(--saber-line-height-normal);
}

.prompt-version-summary p {
  margin-top: var(--saber-space-1);
  color: var(--saber-text-secondary);
  font-size: var(--saber-font-size-sm);
  line-height: var(--saber-line-height-normal);
}

.prompt-version-summary__meta {
  flex: 0 0 auto;
  align-items: flex-end;
  flex-direction: column;
  color: var(--saber-text-tertiary);
  font-size: var(--saber-font-size-xs);
  line-height: var(--saber-line-height-normal);
  white-space: nowrap;
}

.prompt-version-tabs {
  margin-top: var(--saber-space-4);
}

.prompt-version-variable-list {
  display: flex;
  flex-direction: column;
}

.prompt-version-variable-heading {
  display: flex;
  align-items: center;
  justify-content: space-between;
  flex-wrap: wrap;
  gap: var(--saber-space-2);
}

.prompt-version-variable-heading__title {
  color: var(--saber-text-primary);
  font-size: var(--saber-font-size-base);
  font-weight: 600;
}

.prompt-version-variable-heading__tags {
  display: flex;
  align-items: center;
  gap: var(--saber-space-2);
}

.prompt-version-diff {
  display: flex;
  flex-direction: column;
  gap: var(--saber-space-4);
}

.prompt-version-diff__toolbar {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: var(--saber-space-3);
  padding: var(--saber-space-3) var(--saber-space-4);
  border: 1px solid var(--saber-border);
  border-radius: var(--saber-radius-control);
  background: var(--saber-surface-muted);
}

.prompt-version-diff__selectors {
  display: flex;
  flex: 1 1 auto;
  min-width: 0;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--saber-space-2);
}

.prompt-version-diff__selector {
  display: flex;
  min-width: 0;
  align-items: center;
  gap: var(--saber-space-2);
  color: var(--saber-text-secondary);
  font-size: var(--saber-font-size-sm);

  > span {
    flex: 0 0 auto;
  }

  > .el-select {
    width: 240px;
    max-width: 100%;
  }
}

.prompt-version-diff__target {
  display: flex;
  align-items: center;
  gap: var(--saber-space-2);
  color: var(--saber-text-secondary);
  font-size: var(--saber-font-size-sm);
}

.prompt-version-diff__controls {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: var(--saber-space-3);
}

.prompt-version-diff__content {
  display: flex;
  flex-direction: column;
  gap: var(--saber-space-4);
  min-height: 160px;
}

.prompt-diff-block {
  border: 1px solid var(--saber-border);
  border-radius: var(--saber-radius-control);
  background: var(--saber-surface);
  overflow: hidden;
}

.prompt-diff-block__header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  flex-wrap: wrap;
  gap: var(--saber-space-2);
  padding: var(--saber-space-2) var(--saber-space-4);
  border-bottom: 1px solid var(--saber-border);
  background: var(--saber-surface-muted);
}

.prompt-diff-block__badges {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: var(--saber-space-2);
}

.prompt-diff-pair {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
}

.prompt-diff-pair__side {
  padding: var(--saber-space-3) var(--saber-space-4);
  min-width: 0;

  span {
    display: block;
    color: var(--saber-text-tertiary);
    font-size: var(--saber-font-size-xs);
  }

  p {
    margin: var(--saber-space-1) 0 0;
    color: var(--saber-text-primary);
    font-size: var(--saber-font-size-base);
    overflow-wrap: anywhere;
  }
}

.prompt-diff-pair__side--base {
  border-right: 1px solid var(--saber-border);
  background: var(--saber-surface);
}

.prompt-diff-empty {
  padding: var(--saber-space-3) var(--saber-space-4);
  color: var(--saber-text-tertiary);
  font-size: var(--saber-font-size-sm);
}

.prompt-diff-code {
  overflow-x: auto;
  font-size: var(--saber-font-size-sm);
  line-height: var(--saber-line-height-normal);
}

.prompt-diff-line {
  display: grid;
  grid-template-columns: 24px 40px minmax(0, 1fr);
  padding: var(--saber-space-1) var(--saber-space-3);
  border-bottom: 1px solid var(--saber-border);

  &:last-child {
    border-bottom: 0;
  }
}

.prompt-diff-line--added {
  background: var(--saber-status-success-soft);
  color: var(--saber-status-success-text);
}

.prompt-diff-line--removed {
  background: var(--saber-status-danger-soft);
  color: var(--saber-status-danger-text);
}

.prompt-diff-line--unchanged {
  color: var(--saber-text-primary);
}

.prompt-diff-line__marker {
  font-weight: 600;
  user-select: none;
}

.prompt-diff-line__no {
  color: var(--saber-text-tertiary);
  user-select: none;
}

.prompt-diff-line__text {
  white-space: pre-wrap;
  overflow-wrap: anywhere;
}

.prompt-diff-vars {
  display: flex;
  flex-direction: column;
}

.prompt-diff-var {
  padding: var(--saber-space-3) var(--saber-space-4);
  border-bottom: 1px solid var(--saber-border);

  &:last-child {
    border-bottom: 0;
  }
}

.prompt-diff-var--added {
  background: var(--saber-status-success-soft);
}

.prompt-diff-var--removed {
  background: var(--saber-status-danger-soft);
}

.prompt-diff-var--modified {
  background: var(--saber-status-warning-soft);
}

.prompt-diff-var__head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--saber-space-2);
}

.prompt-diff-var__changes {
  margin: var(--saber-space-2) 0 0;
  padding-left: var(--saber-space-4);
  display: grid;
  gap: var(--saber-space-1);
  color: var(--saber-text-secondary);
  font-size: var(--saber-font-size-xs);

  li {
    display: flex;
    flex-wrap: wrap;
    align-items: baseline;
    gap: var(--saber-space-2);
  }
}

.prompt-diff-var__from {
  color: var(--saber-status-danger-text);
  text-decoration: line-through;
}

.prompt-diff-var__to {
  color: var(--saber-status-success-text);
  font-weight: 500;
}

.prompt-version-pagination-wrap {
  max-width: 100%;
  overflow-x: auto;
}

.prompt-version-pagination {
  width: max-content;
  min-width: 100%;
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
    padding: var(--saber-space-4);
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

  .prompt-diff-pair {
    grid-template-columns: minmax(0, 1fr);
  }

  .prompt-diff-pair__side--base {
    border-right: 0;
    border-bottom: 1px solid var(--saber-border);
  }

  .prompt-version-diff__selector {
    width: 100%;

    > .el-select {
      flex: 1 1 auto;
      width: auto;
    }
  }
}
</style>
