<template>
  <el-result
    v-if="!canView"
    icon="warning"
    :title="t('common.runtimeSettings.noPermissionTitle', { title })"
    :sub-title="t('common.runtimeSettings.noPermissionDesc')"
  />
  <div v-else class="runtime-settings">
    <div
      class="runtime-settings__shell"
      :class="{ 'runtime-settings__shell--single': !showRail }"
    >
      <settings-rail
        v-if="showRail"
        v-model="activeSectionId"
        :groups="railGroups"
        :aria-label="title"
      >
        <template #footer>
          <section class="runtime-settings__snapshot" :aria-label="t('common.runtimeSettings.title')">
            <header class="runtime-settings__snapshot-title">
              {{ t('common.runtimeSettings.title') }}
            </header>
            <div class="runtime-settings__snapshot-tags">
              <status-tag tone="neutral" :dot="false" :label="t('common.runtimeSettings.totalCount', { count: cards.length })" />
              <status-tag tone="success" :label="t('common.runtimeSettings.enabledCount', { count: enabledCount })" />
              <status-tag tone="info" :label="t('common.runtimeSettings.disabledCount', { count: disabledCount })" />
              <status-tag
                v-if="dirtyCount > 0"
                tone="warning"
                :label="t('common.runtimeSettings.pendingCount', { count: dirtyCount })"
              />
            </div>
            <div v-if="cacheWindowSeconds > 0 || lastSyncAt" class="runtime-settings__snapshot-meta saber-mono">
              <span v-if="cacheWindowSeconds > 0">
                {{ t('common.runtimeSettings.cacheWindow', { seconds: cacheWindowSeconds }) }}
              </span>
              <span v-if="lastSyncAt">
                {{
                  t('common.runtimeSettings.syncWithMode', {
                    time: lastSyncAt,
                    mode:
                      lastSyncMode === 'authoritative'
                        ? t('common.runtimeSettings.modeAuthoritative')
                        : t('common.runtimeSettings.modeCached'),
                  })
                }}
              </span>
            </div>
          </section>
        </template>
      </settings-rail>

      <main class="runtime-settings__main">
        <section class="runtime-settings__ribbon" role="status">
          <div class="runtime-settings__ribbon-left">
            <span
              class="runtime-settings__ribbon-dot"
              :class="
                loadError
                  ? 'runtime-settings__ribbon-dot--danger'
                  : dirtyCount > 0
                    ? 'runtime-settings__ribbon-dot--warning'
                    : 'runtime-settings__ribbon-dot--success'
              "
              aria-hidden="true"
            />
            <span class="runtime-settings__ribbon-text">
              {{
                loadError
                  ? t('common.runtimeSettings.loadFailed')
                  : dirtyCount > 0
                    ? t('common.runtimeSettings.pendingCount', { count: dirtyCount })
                    : `${t('common.runtimeSettings.enabledCount', { count: enabledCount })} · ${t('common.runtimeSettings.disabledCount', { count: disabledCount })}`
              }}
            </span>
            <el-tooltip
              v-if="!canEdit"
              :content="t('common.runtimeSettings.readOnlyAlert')"
              placement="top"
            >
              <status-tag tone="info" :label="t('common.readOnly')" />
            </el-tooltip>
            <el-button
              v-if="loadError && cards.length > 0"
              link
              type="primary"
              size="small"
              :disabled="loading || saving"
              @click="load('cached')"
            >
              {{ t('common.reload') }}
            </el-button>
          </div>

          <div class="runtime-settings__ribbon-meta saber-mono">
            <span v-if="cacheWindowSeconds > 0">
              {{ t('common.runtimeSettings.cacheWindow', { seconds: cacheWindowSeconds }) }}
            </span>
            <span v-if="cacheWindowSeconds > 0 && lastSyncAt" aria-hidden="true">·</span>
            <span v-if="lastSyncAt">
              {{
                t('common.runtimeSettings.syncWithMode', {
                  time: lastSyncAt,
                  mode:
                    lastSyncMode === 'authoritative'
                      ? t('common.runtimeSettings.modeAuthoritative')
                      : t('common.runtimeSettings.modeCached'),
                })
              }}
            </span>
          </div>
        </section>

        <div v-if="loading && cards.length === 0" class="runtime-settings__panel">
          <div v-for="index in 2" :key="index" class="runtime-settings__skeleton">
            <el-skeleton :rows="2" animated />
          </div>
        </div>

        <div v-else-if="loadError && cards.length === 0" class="runtime-settings__panel">
          <el-result status="error" :title="loadError" :sub-title="t('common.loadFailedHint')">
            <template #extra>
              <el-button type="primary" :disabled="loading || saving" @click="load('cached')">
                {{ t('common.reload') }}
              </el-button>
            </template>
          </el-result>
        </div>

        <div v-else-if="!loading && !loadError && cards.length === 0" class="runtime-settings__panel">
          <el-empty :description="t('common.runtimeSettings.emptySwitches')" />
        </div>

        <div v-else v-loading="loading && cards.length > 0" class="runtime-settings__groups">
          <section
            v-for="section in sections"
            v-show="!showRail || activeSectionId === section.id"
            :key="section.id"
            class="runtime-settings__group"
          >
            <header v-if="section.title" class="runtime-settings__group-header">
              <div class="runtime-settings__group-title-row">
                <h2 class="runtime-settings__group-title">{{ section.title }}</h2>
                <span class="runtime-settings__group-count saber-mono">
                  {{ t('common.runtimeSettings.totalCount', { count: section.items.length }) }}
                </span>
              </div>
              <p v-if="section.description" class="runtime-settings__group-desc">
                {{ section.description }}
              </p>
            </header>

            <div class="runtime-settings__cards">
              <article
                v-for="card in section.items"
                :key="card.value.key"
                class="runtime-settings__item"
                :class="{
                  'runtime-settings__item--dirty': dirty(card) && !card.conflict,
                  'runtime-settings__item--conflict': card.conflict,
                }"
              >
                <div class="runtime-settings__row">
                  <div class="runtime-settings__body">
                    <div class="runtime-settings__heading">
                      <span
                        class="runtime-settings__dot"
                        :class="
                          card.value.enabled
                            ? 'runtime-settings__dot--on'
                            : 'runtime-settings__dot--off'
                        "
                        aria-hidden="true"
                      />
                      <h3 class="runtime-settings__name">{{ card.value.displayName }}</h3>
                      <status-tag
                        :tone="card.value.enabled ? 'success' : 'info'"
                        :label="
                          card.value.enabled
                            ? t('common.runtimeSettings.statusEnabled')
                            : t('common.runtimeSettings.statusDisabled')
                        "
                      />
                      <status-tag
                        v-if="dirty(card)"
                        tone="warning"
                        :label="
                          card.draftEnabled
                            ? t('common.runtimeSettings.pendingEnable')
                            : t('common.runtimeSettings.pendingDisable')
                        "
                      />
                      <status-tag
                        v-if="card.conflict"
                        tone="danger"
                        :label="t('common.conflictTitle')"
                      />
                    </div>
                    <p class="runtime-settings__note">{{ card.value.description }}</p>
                  </div>

                  <div v-if="canEdit" class="runtime-settings__control">
                    <div
                      v-if="dirty(card) || card.submitting"
                      class="runtime-settings__item-actions"
                    >
                      <el-button
                        size="small"
                        :disabled="loading || card.submitting"
                        @click="revert(card)"
                      >
                        {{ t('common.runtimeSettings.revert') }}
                      </el-button>
                      <el-button
                        size="small"
                        type="primary"
                        :loading="card.submitting"
                        :disabled="loading || card.conflict || !dirty(card)"
                        @click="save(card)"
                      >
                        {{ t('common.runtimeSettings.save') }}
                      </el-button>
                    </div>
                    <el-switch
                      v-model="card.draftEnabled"
                      :aria-label="card.value.displayName"
                      :disabled="loading || card.submitting || card.conflict"
                      inline-prompt
                      :active-text="t('common.runtimeSettings.switchOn')"
                      :inactive-text="t('common.runtimeSettings.switchOff')"
                      @change="card.error = ''"
                    />
                  </div>
                </div>

                <inline-hint
                  v-if="card.conflict"
                  tone="danger"
                  compact
                  :text="t('common.runtimeSettings.conflictTitle')"
                  :action-text="t('common.runtimeSettings.loadAuthoritative')"
                  :action-disabled="loading || saving"
                  @action="load('authoritative', card.value.key)"
                />
                <inline-hint v-else-if="card.notice" tone="info" :text="card.notice" />

                <div class="runtime-settings__meta">
                  <detail-section variant="plain" :columns="2" :divided="false">
                    <field-value
                      :label="t('common.runtimeSettings.sourceLabel')"
                      :value="sourceLabels[card.value.source]"
                    />
                    <field-value
                      :label="t('common.runtimeSettings.versionLabel')"
                      :value="`v${card.value.version}`"
                      mono
                    />
                    <field-value
                      :label="t('common.runtimeSettings.updatedAtLabel')"
                      :value="formatTime(card.value.updatedAt)"
                      mono
                    />
                    <field-value
                      :label="t('common.runtimeSettings.updatedByLabel')"
                      :value="card.value.updatedBy === '0' ? '—' : card.value.updatedBy"
                      mono
                    />
                    <field-value
                      :label="t('common.runtimeSettings.keyLabel')"
                      :value="card.value.key"
                      mono
                      copyable
                      :span="2"
                    />
                  </detail-section>
                </div>
              </article>
            </div>
          </section>

          <div v-if="canEdit && dirtyCount > 0" class="runtime-settings__dirty-bar" role="status">
            <div class="runtime-settings__dirty-info">
              <strong class="runtime-settings__dirty-title">
                {{ t('common.runtimeSettings.dirtyBarTitle', { count: dirtyCount }) }}
              </strong>
              <span class="runtime-settings__dirty-hint">
                {{ t('common.runtimeSettings.dirtyBarHint') }}
              </span>
            </div>
            <div class="runtime-settings__dirty-actions">
              <el-button :disabled="loading || saving" @click="revertAll">
                {{ t('common.runtimeSettings.revertAll') }}
              </el-button>
              <el-button
                type="primary"
                :loading="saving"
                :disabled="loading || dirtyCards.length === 0"
                @click="saveAll"
              >
                {{ t('common.runtimeSettings.saveAll') }}
              </el-button>
            </div>
          </div>
        </div>
      </main>
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed, onScopeDispose, ref, watch } from 'vue';
import { useI18n } from 'vue-i18n';
import dayjs from 'dayjs';
import { BladeBusinessError } from '@/axios';
import type { RuntimeSetting, RuntimeSettingsAPI, SettingReadMode } from '@/api/runtimeSettings';
import DetailSection from '@/components/detail-section/main.vue';
import FieldValue from '@/components/field-value/main.vue';
import InlineHint from '@/components/inline-hint/main.vue';
import SettingsRail from '@/components/settings-rail/main.vue';
import StatusTag from '@/components/status-tag/main.vue';
import { useUserStore } from '@/store/user';
import type { SettingsRailGroup } from '@/types/primitives';
import { notifyConflictReload, showErrorMessage, showSuccessMessage } from '@/utils/feedback';

export interface RuntimeSettingsSummary {
  canView: boolean;
  canEdit: boolean;
  loaded: boolean;
  loading: boolean;
  saving: boolean;
  activeReadMode: SettingReadMode | null;
  lastSyncMode: SettingReadMode | null;
  lastSyncAt: string;
  cacheWindowSeconds: number;
  totalCount: number;
  enabledCount: number;
  disabledCount: number;
  dirtyCount: number;
  hasConflict: boolean;
  loadError: string;
  tenantLabel: string;
}

interface SettingGroupConfig {
  id: string;
  title: string;
  description?: string;
  keyPrefix: string;
}

const props = defineProps<{
  title: string;
  description?: string;
  viewPermission: string;
  editPermission: string;
  api: RuntimeSettingsAPI;
  groups?: SettingGroupConfig[];
}>();

const emit = defineEmits<{
  'update:summary': [summary: RuntimeSettingsSummary];
}>();

interface SettingCard {
  value: RuntimeSetting;
  draftEnabled: boolean;
  submitting: boolean;
  conflict: boolean;
  error: string;
  notice: string;
}

interface SettingSection {
  id: string;
  title: string;
  description: string;
  items: SettingCard[];
}

const { t } = useI18n();
const sourceLabels = computed(() => ({
  default: t('common.runtimeSettings.sourceDefault'),
  tenant: t('common.runtimeSettings.sourceTenant'),
}));
const user = useUserStore();
const canView = computed(() => user.permission[props.viewPermission] === true);
const canEdit = computed(() => user.permission[props.editPermission] === true);
const cards = ref<SettingCard[]>([]);
const loaded = ref(false);
const loading = ref(false);
const activeReadMode = ref<SettingReadMode | null>(null);
const lastSyncMode = ref<SettingReadMode | null>(null);
const lastSyncAt = ref('');
const saving = computed(() => cards.value.some(card => card.submitting));
const loadError = ref('');
const activeSectionId = ref('');
let read: AbortController | undefined;
const writes = new Map<string, AbortController>();

const dirty = (card: SettingCard) => card.value.enabled !== card.draftEnabled;
const formatTime = (raw: string) => (raw ? dayjs(raw).format('YYYY-MM-DD HH:mm:ss') : '—');
const newCard = (value: RuntimeSetting): SettingCard => ({
  value,
  draftEnabled: value.enabled,
  submitting: false,
  conflict: false,
  error: '',
  notice: '',
});

const tenantLabel = computed(() => user.tenantId || '—');
const enabledCount = computed(() => cards.value.filter(card => card.value.enabled).length);
const disabledCount = computed(() => cards.value.length - enabledCount.value);
const dirtyCards = computed(() =>
  cards.value.filter(card => dirty(card) && !card.conflict)
);
const dirtyCount = computed(() => cards.value.filter(card => dirty(card)).length);
const hasConflict = computed(() => cards.value.some(card => card.conflict));
const cacheWindowSeconds = computed(() =>
  cards.value.reduce((max, card) => Math.max(max, card.value.cacheMaxAgeSeconds || 0), 0)
);

const sections = computed<SettingSection[]>(() => {
  if (cards.value.length === 0) return [];
  if (!props.groups || props.groups.length === 0) {
    return [{ id: 'default', title: '', description: '', items: cards.value }];
  }

  const assigned = new Set<string>();
  const result: SettingSection[] = [];
  for (const group of props.groups) {
    const items = cards.value.filter(card => {
      if (assigned.has(card.value.key)) return false;
      if (!card.value.key.startsWith(group.keyPrefix)) return false;
      assigned.add(card.value.key);
      return true;
    });
    if (items.length > 0) {
      result.push({
        id: group.id,
        title: group.title,
        description: group.description || '',
        items,
      });
    }
  }

  const remaining = cards.value.filter(card => !assigned.has(card.value.key));
  if (remaining.length > 0) {
    result.push({
      id: 'other',
      title: t('common.runtimeSettings.otherGroup'),
      description: '',
      items: remaining,
    });
  }
  return result;
});

const showRail = computed(
  () => Boolean(props.groups && props.groups.length > 0 && sections.value.length > 0)
);

const railGroups = computed<SettingsRailGroup[]>(() => {
  if (!showRail.value) return [];
  return [
    {
      id: 'runtime-settings',
      title: props.title || t('common.runtimeSettings.title'),
      description: props.description,
      items: sections.value.map(section => {
        const sectionEnabled = section.items.filter(item => item.value.enabled).length;
        const sectionDirty = section.items.filter(item => dirty(item)).length;
        return {
          key: section.id,
          label: section.title || props.title,
          description: section.description,
          dirty: sectionDirty > 0,
          dirtyCount: sectionDirty,
          badge: {
            text: `${sectionEnabled}/${section.items.length}`,
            tone: sectionDirty > 0 ? 'warning' : sectionEnabled > 0 ? 'success' : 'neutral',
          },
        };
      }),
    },
  ];
});

watch(
  sections,
  next => {
    if (next.length === 0) {
      activeSectionId.value = '';
      return;
    }
    if (!next.some(section => section.id === activeSectionId.value)) {
      activeSectionId.value = next[0].id;
    }
  },
  { immediate: true }
);

const summary = computed<RuntimeSettingsSummary>(() => ({
  canView: canView.value,
  canEdit: canEdit.value,
  loaded: loaded.value,
  loading: loading.value,
  saving: saving.value,
  activeReadMode: activeReadMode.value,
  lastSyncMode: lastSyncMode.value,
  lastSyncAt: lastSyncAt.value,
  cacheWindowSeconds: cacheWindowSeconds.value,
  totalCount: cards.value.length,
  enabledCount: enabledCount.value,
  disabledCount: disabledCount.value,
  dirtyCount: dirtyCount.value,
  hasConflict: hasConflict.value,
  loadError: loadError.value,
  tenantLabel: tenantLabel.value,
}));

watch(summary, value => emit('update:summary', value), { immediate: true });

const clear = () => {
  read?.abort();
  read = undefined;
  for (const request of writes.values()) request.abort();
  writes.clear();
  cards.value = [];
  loaded.value = false;
  loadError.value = '';
  loading.value = false;
  activeReadMode.value = null;
  lastSyncMode.value = null;
  lastSyncAt.value = '';
};

const revert = (card: SettingCard) => {
  if (loading.value || card.submitting) return;
  card.draftEnabled = card.value.enabled;
  card.error = '';
  card.notice = '';
};

const revertAll = () => {
  if (loading.value || saving.value) return;
  for (const card of cards.value) {
    if (dirty(card)) revert(card);
  }
};

const load = async (mode: SettingReadMode, resetKey?: string) => {
  if (!canView.value || saving.value) return;
  read?.abort();
  const request = new AbortController();
  read = request;
  loading.value = true;
  activeReadMode.value = mode;
  loadError.value = '';
  try {
    const result = await props.api.list(mode, request.signal);
    if (read !== request || request.signal.aborted) return;
    const previous = new Map(cards.value.map(card => [card.value.key, card]));
    cards.value = result.data.data.map(value => {
      const old = previous.get(value.key);
      if (resetKey === value.key || (!resetKey && mode === 'authoritative' && old?.conflict)) {
        return { ...newCard(value), notice: t('common.runtimeSettings.authoritativeLoadedNotice') };
      }
      if (old && value.version < old.value.version) return old;
      if (old && (dirty(old) || old.conflict)) {
        return { ...old, value, conflict: old.conflict || old.value.version !== value.version };
      }
      return newCard(value);
    });
    loaded.value = true;
    lastSyncMode.value = mode;
    lastSyncAt.value = dayjs().format('HH:mm:ss');
  } catch (error) {
    if (read !== request || request.signal.aborted) return;
    if (!resetKey) {
      cards.value = [];
      loaded.value = false;
    }
    loadError.value =
      error instanceof BladeBusinessError
        ? error.message
        : t('common.runtimeSettings.readUnavailable');
  } finally {
    if (read === request) {
      read = undefined;
      loading.value = false;
      activeReadMode.value = null;
    }
  }
};

const save = async (card: SettingCard) => {
  if (
    !canView.value ||
    !canEdit.value ||
    loading.value ||
    card.submitting ||
    card.conflict ||
    !dirty(card)
  )
    return;
  const key = card.value.key;
  const request = new AbortController();
  writes.set(key, request);
  card.submitting = true;
  card.error = '';
  card.notice = '';
  try {
    const result = await props.api.update(
      { key, enabled: card.draftEnabled, expectedVersion: card.value.version },
      request.signal
    );
    if (writes.get(key) !== request) return;
    card.value = result.data.data;
    card.draftEnabled = card.value.enabled;
    showSuccessMessage(t('common.runtimeSettings.saveSuccess'));
  } catch (error) {
    if (writes.get(key) !== request) return;
    if (error instanceof BladeBusinessError && error.code === 48302) {
      card.conflict = true;
      void notifyConflictReload({
        title: t('common.conflictTitle'),
        message: t('common.runtimeSettings.conflictTitle'),
        reloadLabel: t('common.runtimeSettings.loadAuthoritative'),
        onReload: () => load('authoritative', key),
      });
      return;
    }
    const message =
      error instanceof BladeBusinessError
        ? error.message
        : t('common.runtimeSettings.saveFailedRetry');
    card.error = message;
    showErrorMessage(message);
  } finally {
    if (writes.get(key) === request) {
      writes.delete(key);
      card.submitting = false;
    }
  }
};

const saveAll = async () => {
  if (!canView.value || !canEdit.value || loading.value || saving.value) return;
  const targets = [...dirtyCards.value];
  await Promise.all(targets.map(card => save(card)));
};

watch(
  [
    canView,
    canEdit,
    () => user.tenantId,
    () => user.userInfo?.userId,
    () => user.sessionGeneration,
  ],
  () => {
    clear();
    if (canView.value) void load('cached');
  },
  { immediate: true, flush: 'sync' }
);
onScopeDispose(clear);

defineExpose({
  load,
  saveAll,
  revertAll,
  summary,
});
</script>

<style scoped lang="scss">
@use '@/styles/variables' as vars;

.runtime-settings {
  width: 100%;
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: var(--saber-space-4);
}

.runtime-settings__shell {
  display: grid;
  grid-template-columns: 260px minmax(0, 1fr);
  gap: var(--saber-space-6);
  align-items: start;
  min-width: 0;
}

.runtime-settings__shell--single {
  grid-template-columns: minmax(0, 1fr);
}

.runtime-settings__main {
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: var(--saber-space-4);
}

.runtime-settings__snapshot {
  background: var(--saber-settings-snapshot-surface);
  border: 1px solid var(--saber-settings-snapshot-border);
  border-radius: var(--saber-radius-surface);
  padding: var(--saber-space-4);
  display: flex;
  flex-direction: column;
  gap: var(--saber-space-3);
}

.runtime-settings__snapshot-title {
  font-size: var(--saber-font-size-xs);
  font-weight: 600;
  color: var(--saber-text-primary);
}

.runtime-settings__snapshot-tags {
  display: flex;
  flex-wrap: wrap;
  gap: var(--saber-space-1);
}

.runtime-settings__snapshot-meta {
  display: flex;
  flex-direction: column;
  gap: var(--saber-space-1);
  padding-top: var(--saber-space-2);
  border-top: 1px solid var(--saber-border);
  color: var(--saber-text-tertiary);
  font-size: var(--saber-font-size-xs);
  line-height: var(--saber-line-height-normal);
}

.runtime-settings__ribbon {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: var(--saber-space-3);
  padding: var(--saber-space-3) var(--saber-space-4);
  border: 1px solid var(--saber-border);
  border-radius: var(--saber-radius-surface);
  background: var(--saber-surface);
}

.runtime-settings__ribbon-left {
  display: inline-flex;
  align-items: center;
  gap: var(--saber-space-2);
  min-width: 0;
}

.runtime-settings__ribbon-dot {
  width: var(--saber-space-2);
  height: var(--saber-space-2);
  border-radius: var(--saber-radius-round);
  flex: 0 0 auto;
}

.runtime-settings__ribbon-dot--success {
  background: var(--saber-settings-dot-success);
}

.runtime-settings__ribbon-dot--warning {
  background: var(--saber-settings-dot-warning);
}

.runtime-settings__ribbon-dot--danger {
  background: var(--saber-settings-dot-danger);
}

.runtime-settings__ribbon-text {
  font-size: var(--saber-font-size-xs);
  font-weight: 600;
  color: var(--saber-text-primary);
}

.runtime-settings__ribbon-meta {
  display: inline-flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--saber-space-2);
  font-size: var(--saber-font-size-xs);
  color: var(--saber-text-tertiary);
}

.runtime-settings__groups {
  display: flex;
  flex-direction: column;
  gap: var(--saber-space-5);
}

.runtime-settings__group {
  display: flex;
  flex-direction: column;
  gap: var(--saber-space-3);
}

.runtime-settings__group-header {
  display: flex;
  flex-direction: column;
  gap: var(--saber-space-1);
}

.runtime-settings__group-title-row {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--saber-space-2);
}

.runtime-settings__group-title {
  margin: 0;
  color: var(--saber-text-primary);
  font-size: var(--saber-font-size-md);
  font-weight: 600;
  line-height: var(--saber-line-height-tight);
}

.runtime-settings__group-count {
  display: inline-flex;
  align-items: center;
  padding: 0 var(--saber-space-2);
  border: 1px solid var(--saber-border);
  border-radius: var(--saber-radius-round);
  background: var(--saber-surface-muted);
  color: var(--saber-text-secondary);
  font-size: var(--saber-font-size-xs);
  line-height: var(--saber-line-height-relaxed);
}

.runtime-settings__group-desc {
  margin: 0;
  color: var(--saber-text-secondary);
  font-size: var(--saber-font-size-xs);
  line-height: var(--saber-line-height-normal);
}

.runtime-settings__panel {
  border: 1px solid var(--saber-border);
  border-radius: var(--saber-radius-surface);
  background: var(--saber-surface);
  overflow: hidden;
}

.runtime-settings__skeleton {
  padding: var(--saber-space-5);
}

.runtime-settings__skeleton + .runtime-settings__skeleton {
  border-top: 1px solid var(--saber-border);
}

.runtime-settings__cards {
  display: flex;
  flex-direction: column;
  gap: var(--saber-space-4);
}

.runtime-settings__item {
  display: flex;
  flex-direction: column;
  gap: var(--saber-space-4);
  padding: var(--saber-space-5);
  border: 1px solid var(--saber-border);
  border-radius: var(--saber-radius-surface);
  background: var(--saber-surface);
  transition:
    border-color var(--saber-motion-fast) ease,
    box-shadow var(--saber-motion-fast) ease;

  &:hover {
    border-color: var(--saber-settings-accent-border);
  }
}

.runtime-settings__item--dirty {
  border-color: var(--saber-settings-dirty-border);
  box-shadow: var(--saber-settings-dirty-shadow);
}

.runtime-settings__item--conflict {
  border-color: var(--saber-settings-danger-border);
  background: var(--saber-status-warning-soft);
}

.runtime-settings__row {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: var(--saber-space-5);
}

.runtime-settings__body {
  flex: 1 1 auto;
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: var(--saber-space-2);
}

.runtime-settings__heading {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: var(--saber-space-2);
}

.runtime-settings__dot {
  width: var(--saber-space-2);
  height: var(--saber-space-2);
  flex: 0 0 auto;
  border-radius: var(--saber-radius-round);
}

.runtime-settings__dot--on {
  background: var(--saber-settings-dot-success);
}

.runtime-settings__dot--off {
  background: var(--saber-settings-dot-muted);
}

.runtime-settings__name {
  margin: 0;
  color: var(--saber-text-primary);
  font-size: var(--saber-font-size-base);
  font-weight: 600;
  line-height: var(--saber-line-height-tight);
}

.runtime-settings__note {
  margin: 0;
  max-width: 68ch;
  color: var(--saber-text-secondary);
  font-size: var(--saber-font-size-sm);
  line-height: var(--saber-line-height-normal);
}

.runtime-settings__control {
  display: flex;
  flex: 0 0 auto;
  align-items: center;
  gap: var(--saber-space-3);
}

.runtime-settings__item-actions {
  display: flex;
  align-items: center;
  gap: var(--saber-space-2);

  .el-button + .el-button {
    margin-left: 0;
  }
}

.runtime-settings__meta {
  padding-top: var(--saber-space-3);
  border-top: 1px dashed var(--saber-border);
}

.runtime-settings__dirty-bar {
  position: sticky;
  bottom: var(--saber-space-4);
  z-index: 10;
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: var(--saber-space-3);
  padding: var(--saber-space-3) var(--saber-space-4);
  border: 1px solid var(--saber-settings-accent-border);
  border-radius: var(--saber-radius-surface);
  background: var(--saber-surface-overlay);
  box-shadow: var(--saber-shadow-popover);
}

.runtime-settings__dirty-info {
  display: flex;
  flex-wrap: wrap;
  align-items: baseline;
  gap: var(--saber-space-2);
}

.runtime-settings__dirty-title {
  color: var(--saber-text-primary);
  font-size: var(--saber-font-size-base);
}

.runtime-settings__dirty-hint {
  color: var(--saber-text-secondary);
  font-size: var(--saber-font-size-xs);
}

.runtime-settings__dirty-actions {
  display: flex;
  align-items: center;
  gap: var(--saber-space-2);

  .el-button + .el-button {
    margin-left: 0;
  }
}

@media (max-width: #{vars.$breakpoint_lg - 1px}) {
  .runtime-settings__shell {
    grid-template-columns: minmax(0, 1fr);
    gap: var(--saber-space-4);
  }
}

@media (max-width: #{vars.$breakpoint_sm - 1px}) {
  .runtime-settings__item {
    padding: var(--saber-space-4);
  }

  .runtime-settings__row {
    flex-direction: column;
    gap: var(--saber-space-3);
  }

  .runtime-settings__control {
    width: 100%;
    justify-content: space-between;
    flex-wrap: wrap;
  }
}
</style>
