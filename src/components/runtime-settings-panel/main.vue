<template>
  <el-result
    v-if="!canView"
    icon="warning"
    :title="t('common.runtimeSettings.noPermissionTitle', { title })"
    :sub-title="t('common.runtimeSettings.noPermissionDesc')"
  />
  <div v-else class="runtime-settings">
    <header class="runtime-settings__header">
      <div class="runtime-settings__intro">
        <div class="runtime-settings__title-row">
          <h1 v-if="!hideTitle" class="runtime-settings__title">{{ title }}</h1>
          <div v-if="cards.length > 0" class="runtime-settings__stats">
            <el-tag size="small" effect="plain" type="info">
              {{ t('common.runtimeSettings.totalCount', { count: cards.length }) }}
            </el-tag>
            <el-tag size="small" effect="plain" type="success">
              {{ t('common.runtimeSettings.enabledCount', { count: enabledCount }) }}
            </el-tag>
            <el-tag size="small" effect="plain" type="info">
              {{ t('common.runtimeSettings.disabledCount', { count: disabledCount }) }}
            </el-tag>
            <el-tag v-if="dirtyCount > 0" size="small" effect="light" type="warning">
              {{ t('common.runtimeSettings.pendingCount', { count: dirtyCount }) }}
            </el-tag>
          </div>
        </div>
        <p v-if="description && !hideTitle" class="runtime-settings__desc">{{ description }}</p>
        <div class="runtime-settings__env">
          <span>{{ t('common.runtimeSettings.tenantLabel', { tenant: tenantLabel }) }}</span>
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
      </div>

      <div class="runtime-settings__actions">
        <el-button
          :icon="Refresh"
          :loading="loading && activeReadMode === 'cached'"
          :disabled="loading || saving"
          @click="load('cached')"
        >
          {{ t('common.runtimeSettings.refresh') }}
        </el-button>
        <el-tooltip :content="t('common.runtimeSettings.authoritativeTooltip')" placement="bottom">
          <el-button
            plain
            :icon="RefreshRight"
            :loading="loading && activeReadMode === 'authoritative'"
            :disabled="loading || saving"
            @click="load('authoritative')"
          >
            {{ t('common.runtimeSettings.authoritativeRefresh') }}
          </el-button>
        </el-tooltip>
      </div>
    </header>

    <div v-if="!canEdit || loadError" class="runtime-settings__banners">
      <el-alert
        v-if="!canEdit"
        :title="t('common.runtimeSettings.readOnlyAlert')"
        type="info"
        show-icon
        :closable="false"
      />
      <el-alert v-if="loadError" :title="loadError" type="warning" show-icon :closable="false">
        <template #default>
          <el-button link type="primary" :disabled="loading || saving" @click="load('cached')">
            {{ t('common.reload') }}
          </el-button>
        </template>
      </el-alert>
    </div>

    <div v-if="loading && cards.length === 0" class="runtime-settings__panel">
      <div v-for="index in 2" :key="index" class="runtime-settings__skeleton">
        <el-skeleton :rows="2" animated />
      </div>
    </div>

    <div v-else-if="!loading && !loadError && cards.length === 0" class="runtime-settings__panel">
      <el-empty :description="t('common.runtimeSettings.emptySwitches')" />
    </div>

    <div v-else v-loading="loading && cards.length > 0" class="runtime-settings__groups">
      <section v-for="section in sections" :key="section.id" class="runtime-settings__group">
        <header v-if="section.title" class="runtime-settings__group-header">
          <h2 class="runtime-settings__group-title">{{ section.title }}</h2>
          <p v-if="section.description" class="runtime-settings__group-desc">
            {{ section.description }}
          </p>
        </header>

        <div class="runtime-settings__panel">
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
                  <el-tag
                    :type="card.value.enabled ? 'success' : 'info'"
                    size="small"
                    effect="light"
                  >
                    {{
                      card.value.enabled
                        ? t('common.runtimeSettings.statusEnabled')
                        : t('common.runtimeSettings.statusDisabled')
                    }}
                  </el-tag>
                  <el-tag v-if="dirty(card)" type="warning" size="small" effect="light">
                    {{
                      card.draftEnabled
                        ? t('common.runtimeSettings.pendingEnable')
                        : t('common.runtimeSettings.pendingDisable')
                    }}
                  </el-tag>
                </div>
                <p class="runtime-settings__note">{{ card.value.description }}</p>
              </div>

              <div v-if="canEdit" class="runtime-settings__control">
                <div v-if="dirty(card) || card.submitting" class="runtime-settings__item-actions">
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

            <el-alert
              v-if="card.conflict"
              :title="t('common.runtimeSettings.conflictTitle')"
              type="warning"
              show-icon
              :closable="false"
            >
              <template #default>
                <el-button
                  link
                  type="primary"
                  :disabled="loading || saving"
                  @click="load('authoritative', card.value.key)"
                >
                  {{ t('common.runtimeSettings.loadAuthoritative') }}
                </el-button>
              </template>
            </el-alert>
            <el-alert
              v-else-if="card.error"
              :title="card.error"
              type="warning"
              show-icon
              :closable="false"
            />
            <el-alert
              v-else-if="card.notice"
              :title="card.notice"
              type="info"
              show-icon
              :closable="false"
            />

            <dl class="runtime-settings__meta">
              <div class="runtime-settings__meta-item">
                <dt>{{ t('common.runtimeSettings.sourceLabel') }}</dt>
                <dd>{{ sourceLabels[card.value.source] }}</dd>
              </div>
              <div class="runtime-settings__meta-item">
                <dt>{{ t('common.runtimeSettings.versionLabel') }}</dt>
                <dd>v{{ card.value.version }}</dd>
              </div>
              <div class="runtime-settings__meta-item">
                <dt>{{ t('common.runtimeSettings.updatedAtLabel') }}</dt>
                <dd>{{ formatTime(card.value.updatedAt) }}</dd>
              </div>
              <div class="runtime-settings__meta-item">
                <dt>{{ t('common.runtimeSettings.updatedByLabel') }}</dt>
                <dd>{{ card.value.updatedBy === '0' ? '—' : card.value.updatedBy }}</dd>
              </div>
              <div class="runtime-settings__meta-item">
                <dt>{{ t('common.runtimeSettings.keyLabel') }}</dt>
                <dd class="runtime-settings__key-wrap">
                  <code class="runtime-settings__key">{{ card.value.key }}</code>
                  <el-tooltip :content="t('common.fieldValue.copy')" placement="top">
                    <el-button
                      link
                      type="primary"
                      size="small"
                      :icon="CopyDocument"
                      :aria-label="t('common.fieldValue.copyAria', { label: t('common.runtimeSettings.keyLabel') })"
                      @click="copySettingKey(card.value.key)"
                    />
                  </el-tooltip>
                </dd>
              </div>
            </dl>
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
  </div>
</template>

<script setup lang="ts">
import { computed, onScopeDispose, ref, watch } from 'vue';
import { useI18n } from 'vue-i18n';
import { CopyDocument, Refresh, RefreshRight } from '@element-plus/icons-vue';
import { ElMessage } from 'element-plus';
import dayjs from 'dayjs';
import { BladeBusinessError } from '@/axios';
import type { RuntimeSetting, RuntimeSettingsAPI, SettingReadMode } from '@/api/runtimeSettings';
import { useUserStore } from '@/store/user';

interface SettingGroupConfig {
  id: string;
  title: string;
  description?: string;
  keyPrefix: string;
}

const props = defineProps<{
  title: string;
  description?: string;
  hideTitle?: boolean;
  viewPermission: string;
  editPermission: string;
  api: RuntimeSettingsAPI;
  groups?: SettingGroupConfig[];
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
const loading = ref(false);
const activeReadMode = ref<SettingReadMode | null>(null);
const lastSyncMode = ref<SettingReadMode | null>(null);
const lastSyncAt = ref('');
const saving = computed(() => cards.value.some(card => card.submitting));
const loadError = ref('');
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
const cacheWindowSeconds = computed(() => {
  const maxAge = cards.value.reduce(
    (max, card) => Math.max(max, card.value.cacheMaxAgeSeconds || 0),
    0
  );
  return maxAge;
});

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

const clear = () => {
  read?.abort();
  read = undefined;
  for (const request of writes.values()) request.abort();
  writes.clear();
  cards.value = [];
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

const copySettingKey = async (key: string) => {
  try {
    if (navigator.clipboard && window.isSecureContext) {
      await navigator.clipboard.writeText(key);
    } else {
      const textarea = document.createElement('textarea');
      textarea.value = key;
      textarea.style.position = 'fixed';
      textarea.style.opacity = '0';
      document.body.appendChild(textarea);
      textarea.select();
      const copied = document.execCommand('copy');
      textarea.remove();
      if (!copied) throw new Error('copy failed');
    }
    ElMessage.success(t('common.fieldValue.copied'));
  } catch {
    ElMessage.error(t('common.fieldValue.copyFailed'));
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
    lastSyncMode.value = mode;
    lastSyncAt.value = dayjs().format('HH:mm:ss');
  } catch (error) {
    if (read !== request || request.signal.aborted) return;
    if (!resetKey) cards.value = [];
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
    ElMessage.success(t('common.runtimeSettings.saveSuccess'));
  } catch (error) {
    if (writes.get(key) !== request) return;
    if (error instanceof BladeBusinessError && error.code === 48302) {
      card.conflict = true;
      return;
    }
    card.error =
      error instanceof BladeBusinessError
        ? error.message
        : t('common.runtimeSettings.saveFailedRetry');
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
</script>

<style scoped lang="scss">
.runtime-settings {
  width: 100%;
  max-width: 960px;
  min-width: 0;
  padding: var(--saber-space-5) 0 var(--saber-space-4);
  display: flex;
  flex-direction: column;
  gap: var(--saber-space-5);
}

.runtime-settings__header {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: var(--saber-space-5);
  padding-bottom: var(--saber-space-4);
  border-bottom: 1px solid var(--saber-border);
}

.runtime-settings__intro {
  flex: 1 1 auto;
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: var(--saber-space-2);
}

.runtime-settings__title-row {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: var(--saber-space-3);
}

.runtime-settings__title {
  margin: 0;
  color: var(--saber-text-primary);
  font-size: var(--saber-font-size-2xl);
  font-weight: 600;
  line-height: 1.4;
}

.runtime-settings__stats {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: var(--saber-space-2);
}

.runtime-settings__desc {
  margin: 0;
  max-width: 68ch;
  color: var(--saber-text-secondary);
  font-size: 13px;
  line-height: 1.6;
}

.runtime-settings__env {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: var(--saber-space-1) var(--saber-space-4);
  color: var(--saber-text-tertiary);
  font-size: 12px;
  font-variant-numeric: tabular-nums;
}

.runtime-settings__actions {
  display: flex;
  flex: 0 0 auto;
  align-items: center;
  flex-wrap: wrap;
  gap: var(--saber-space-2);

  :deep(.el-button + .el-button) {
    margin-left: 0;
  }
}

.runtime-settings__banners {
  display: flex;
  flex-direction: column;
  gap: var(--saber-space-3);
}

.runtime-settings__groups {
  display: flex;
  flex-direction: column;
  gap: var(--saber-space-6);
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

.runtime-settings__group-title {
  margin: 0;
  color: var(--saber-text-primary);
  font-size: 15px;
  font-weight: 600;
  line-height: 1.5;
}

.runtime-settings__group-desc {
  margin: 0;
  color: var(--saber-text-secondary);
  font-size: 13px;
  line-height: 1.5;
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

.runtime-settings__item {
  display: flex;
  flex-direction: column;
  gap: var(--saber-space-3);
  padding: var(--saber-space-5);
  border-left: 3px solid transparent;
  transition: background-color var(--saber-motion-fast) ease,
    border-color var(--saber-motion-fast) ease;

  &:hover {
    background: var(--saber-surface-muted);
  }
}

.runtime-settings__item + .runtime-settings__item {
  border-top: 1px solid var(--saber-border);
}

.runtime-settings__item--dirty {
  border-left-color: var(--el-color-primary);
  background: var(--saber-accent-soft);

  &:hover {
    background: var(--saber-accent-soft);
  }
}

.runtime-settings__item--conflict {
  border-left-color: var(--el-color-warning);
  background: var(--el-color-warning-light-9);

  &:hover {
    background: var(--el-color-warning-light-9);
  }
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
  width: 8px;
  height: 8px;
  flex: 0 0 auto;
  border-radius: var(--saber-radius-round);
}

.runtime-settings__dot--on {
  background: var(--el-color-success);
}

.runtime-settings__dot--off {
  background: var(--el-color-info);
}

.runtime-settings__name {
  margin: 0;
  color: var(--saber-text-primary);
  font-size: 15px;
  font-weight: 600;
  line-height: 1.4;
}

.runtime-settings__note {
  margin: 0;
  max-width: 68ch;
  color: var(--saber-text-secondary);
  font-size: 13px;
  line-height: 1.6;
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

  :deep(.el-button + .el-button) {
    margin-left: 0;
  }
}

.runtime-settings__meta {
  display: flex;
  flex-wrap: wrap;
  gap: var(--saber-space-2) var(--saber-space-5);
  margin: 0;
  padding-top: var(--saber-space-3);
  border-top: 1px dashed var(--saber-border);
  overflow-wrap: anywhere;
}

.runtime-settings__meta-item {
  display: inline-flex;
  align-items: baseline;
  gap: var(--saber-space-1);
  font-size: 12px;
  line-height: 1.5;
}

.runtime-settings__meta-item dt {
  color: var(--saber-text-tertiary);

  &::after {
    content: '：';
  }
}

.runtime-settings__meta-item dd {
  margin: 0;
  color: var(--saber-text-secondary);
  font-variant-numeric: tabular-nums;
}

.runtime-settings__key-wrap {
  display: inline-flex;
  align-items: center;
  gap: var(--saber-space-1);
}

.runtime-settings__key {
  padding: 0 var(--saber-space-1);
  border-radius: var(--saber-radius-xs);
  background: var(--saber-surface-subtle);
  color: var(--saber-text-secondary);
  font-family: var(--saber-font-mono);
  font-size: var(--saber-font-size-xs);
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
  border: 1px solid var(--el-color-primary-light-5);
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

  :deep(.el-button + .el-button) {
    margin-left: 0;
  }
}

@media (max-width: 768px) {
  .runtime-settings {
    padding: var(--saber-space-4) 0;
    gap: var(--saber-space-4);
  }

  .runtime-settings__header {
    flex-direction: column;
    gap: var(--saber-space-3);
  }

  .runtime-settings__actions {
    width: 100%;
    justify-content: flex-start;
  }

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
