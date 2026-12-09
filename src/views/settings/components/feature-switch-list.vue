<template>
  <div class="feature-switch-list" :class="{ 'feature-switch-list--embedded': embedded }">
    <el-result
      v-if="forbidden"
      icon="warning"
      :title="t('settings.common.noPermissionTitle')"
      :sub-title="t('settings.common.noPermissionDesc')"
    />

    <template v-else>
      <div
        v-if="resolvedShowDomainFilter && availableDomains.length > 0"
        class="feature-switch-list__filters"
        role="tablist"
        :aria-label="t('settings.features.title')"
      >
        <button
          v-for="tab in domainFilterTabs"
          :key="tab.key"
          type="button"
          role="tab"
          class="feature-switch-list__filter"
          :class="{ 'is-active': activeDomain === tab.key }"
          :aria-selected="activeDomain === tab.key"
          :disabled="loading"
          @click="selectDomain(tab.key)"
        >
          <span class="feature-switch-list__filter-label">{{ tab.label }}</span>
          <span class="feature-switch-list__filter-count saber-mono">{{ tab.count }}</span>
        </button>
      </div>

      <div
        v-if="loading && scopedRows.length === 0"
        class="feature-switch-list__panel feature-switch-list__skeleton"
      >
        <el-skeleton :rows="4" animated />
      </div>

      <div v-else-if="loadError && scopedRows.length === 0" class="feature-switch-list__panel">
        <el-result status="error" :title="loadError" :sub-title="t('common.loadFailedHint')">
          <template #extra>
            <el-button type="primary" :disabled="loading || saving" @click="load('cached')">
              {{ t('common.reload') }}
            </el-button>
          </template>
        </el-result>
      </div>

      <div
        v-else-if="loaded && visibleGroups.length === 0"
        class="feature-switch-list__panel feature-switch-list__empty"
      >
        <el-empty :description="emptyDescriptionText">
          <template v-if="emptyTitleText" #description>
            <div class="feature-switch-list__empty-body">
              <strong class="feature-switch-list__empty-title">{{ emptyTitleText }}</strong>
              <p class="feature-switch-list__empty-desc">{{ emptyDescriptionText }}</p>
            </div>
          </template>
          <el-button
            v-if="hasKeywordFilter"
            @click="emit('clear-keyword')"
          >
            {{ t('settings.features.clearFilter') }}
          </el-button>
        </el-empty>
      </div>

      <div
        v-else-if="visibleGroups.length > 0"
        v-loading="loading && scopedRows.length > 0"
        class="feature-switch-list__groups"
      >
        <section
          v-for="group in visibleGroups"
          :key="group.domain"
          class="feature-switch-list__card"
        >
          <header v-if="resolvedShowGroupHeader" class="feature-switch-list__card-header">
            <div class="feature-switch-list__card-heading">
              <h2 class="feature-switch-list__group-title">{{ group.label }}</h2>
              <p v-if="group.description" class="feature-switch-list__group-desc">
                {{ group.description }}
              </p>
            </div>
            <span class="feature-switch-list__group-count saber-mono">
              {{
                t('settings.features.groupEnabledCount', {
                  enabled: group.enabledCount,
                  total: group.rows.length,
                })
              }}
            </span>
          </header>

          <div
            class="feature-switch-list__grid"
            :class="`feature-switch-list__grid--${resolvedColumns}`"
          >
            <article
              v-for="row in group.rows"
              :key="row.item.key"
              class="feature-switch-row"
              :class="{ 'feature-switch-row--conflict': row.conflict }"
            >
              <div class="feature-switch-row__main">
                <div class="feature-switch-row__content">
                  <div class="feature-switch-row__heading">
                    <h3 class="feature-switch-row__title">{{ row.item.displayName }}</h3>
                    <status-tag
                      v-if="row.item.highRiskClose"
                      tone="warning"
                      :dot="false"
                      :label="t('settings.features.highRiskBadge')"
                    />
                  </div>
                  <p v-if="row.item.description" class="feature-switch-row__desc">
                    {{ row.item.description }}
                  </p>
                </div>

                <div class="feature-switch-row__controls">
                  <el-tooltip
                    :content="t('settings.features.infoButtonAria', { name: row.item.displayName })"
                    placement="top"
                  >
                    <button
                      type="button"
                      class="feature-switch-row__info-btn"
                      :class="{ 'is-expanded': isExpanded(row.item.key) }"
                      :aria-expanded="isExpanded(row.item.key)"
                      :aria-label="
                        t('settings.features.infoButtonAria', { name: row.item.displayName })
                      "
                      @click="toggleDetails(row.item.key)"
                    >
                      <el-icon><InfoFilled /></el-icon>
                    </button>
                  </el-tooltip>

                  <el-switch
                    :model-value="row.item.enabled"
                    :loading="row.submitting"
                    :disabled="isSwitchDisabled(row)"
                    :aria-label="row.item.displayName"
                    @change="value => handleToggle(row.item.key, Boolean(value))"
                  />
                </div>
              </div>

              <div v-if="row.conflict" class="feature-switch-row__conflict">
                <inline-hint
                  tone="danger"
                  compact
                  :text="t('settings.features.conflictHint')"
                  :action-text="t('settings.features.fetchAuthoritative')"
                  :action-loading="row.reloading"
                  :action-disabled="loading || row.submitting || row.reloading"
                  @action="handleFetchAuthoritative(row.item.key)"
                />
              </div>

              <div v-if="isExpanded(row.item.key)" class="feature-switch-row__details">
                <div class="feature-switch-row__details-title">
                  {{ t('settings.features.infoPopoverTitle') }}
                </div>
                <detail-section variant="plain" :columns="2" :divided="false">
                  <field-value :label="t('settings.features.keyLabel')" :span="2">
                    <copy-chip :value="row.item.key" :label="t('settings.features.keyLabel')" />
                  </field-value>
                  <field-value
                    :label="t('settings.features.sourceLabel')"
                    :value="formatSource(row.item.source)"
                  />
                  <field-value
                    :label="t('settings.features.versionLabel')"
                    :value="formatVersion(row.item.version)"
                    mono
                  />
                  <field-value
                    :label="t('settings.features.updatedAtLabel')"
                    :value="formatUpdatedAt(row.item.updatedAt)"
                    mono
                  />
                  <field-value
                    :label="t('settings.features.updatedByLabel')"
                    :value="formatUpdatedBy(row.item.updatedBy)"
                    mono
                  />
                  <field-value
                    v-if="row.item.cacheMaxAgeSeconds > 0"
                    :label="t('settings.features.cacheWindowLabel')"
                    :value="
                      t('settings.features.cacheWindowValue', {
                        seconds: row.item.cacheMaxAgeSeconds,
                      })
                    "
                    mono
                  />
                </detail-section>
              </div>
            </article>
            <slot name="group-extra" :group="group" />
          </div>
        </section>
      </div>
    </template>
  </div>
</template>

<script setup lang="ts">
import { computed, onScopeDispose, ref, watch } from 'vue';
import { useI18n } from 'vue-i18n';
import dayjs from 'dayjs';
import { InfoFilled } from '@element-plus/icons-vue';
import { BladeBusinessError } from '@/axios';
import {
  FEATURE_SETTING_DOMAINS,
  getFeatureSettings,
  SETTINGS_CENTER_ERROR_CODES,
  updateFeatureSetting,
  type FeatureSettingDomain,
  type FeatureSettingItem,
  type FeatureSettingSource,
  type SettingReadMode,
} from '@/api/system/settingsCenter';
import CopyChip from '@/components/copy-chip/main.vue';
import DetailSection from '@/components/detail-section/main.vue';
import FieldValue from '@/components/field-value/main.vue';
import InlineHint from '@/components/inline-hint/main.vue';
import StatusTag from '@/components/status-tag/main.vue';
import { useUserStore } from '@/store/user';
import { confirmAction, showErrorMessage, showSuccessMessage } from '@/utils/feedback';
import { getAuthSession, isSessionCurrent } from '@/utils/session';

export type ActiveDomainFilter = 'all' | FeatureSettingDomain;

export interface FeatureSwitchListProps {
  /** 仅展示指定业务域开关（如安全认证页传入 'auth'）；省略则展示全部已授权域。 */
  domainFilter?: FeatureSettingDomain;
  /** 是否显示顶部域筛选胶囊；未显式传入时，在未设置 domainFilter 时默认开启。 */
  showDomainFilter?: boolean;
  /** 是否显示域分组标题与说明；未显式传入时，在未设置 domainFilter 时默认开启。 */
  showGroupHeader?: boolean;
  /** 嵌入外层卡片时采用无外框紧凑样式。 */
  embedded?: boolean;
  /** 是否在初始化及租户/会话变更时自动加载，默认 true。 */
  autoLoad?: boolean;
  /** 关键词过滤（按显示名、配置键、描述匹配）。 */
  keyword?: string;
  /** 网格列数（独立页默认 2 列，内嵌页默认 1 列）。 */
  columns?: 1 | 2 | 3;
  /** 自定义空态标题（可选）。 */
  emptyTitle?: string;
  /** 自定义空态说明（可选）。 */
  emptyDescription?: string;
}

export interface FeatureSwitchRow {
  item: FeatureSettingItem;
  submitting: boolean;
  confirming: boolean;
  reloading: boolean;
  conflict: boolean;
}

export interface FeatureSwitchListSummary {
  loaded: boolean;
  loading: boolean;
  saving: boolean;
  activeReadMode: SettingReadMode | null;
  totalCount: number;
  visibleCount: number;
  enabledCount: number;
  editableCount: number;
  visibleEditableCount: number;
  canEditAny: boolean;
  readOnly: boolean;
  hasConflict: boolean;
  forbidden: boolean;
  loadError: string;
  availableDomains: FeatureSettingDomain[];
  domainCounts: Partial<Record<FeatureSettingDomain, number>>;
  activeDomain: ActiveDomainFilter;
}

interface DomainFilterTab {
  key: ActiveDomainFilter;
  label: string;
  count: number;
}

interface FeatureSwitchGroup {
  domain: FeatureSettingDomain;
  label: string;
  description: string;
  enabledCount: number;
  rows: FeatureSwitchRow[];
}

interface SessionSnapshot {
  tenantId: string | undefined;
  userId: string | undefined;
  sessionGeneration: string | undefined;
  authGeneration: string | undefined;
}

const props = withDefaults(defineProps<FeatureSwitchListProps>(), {
  domainFilter: undefined,
  showDomainFilter: undefined,
  showGroupHeader: undefined,
  embedded: false,
  autoLoad: true,
  keyword: '',
  columns: undefined,
  emptyTitle: undefined,
  emptyDescription: undefined,
});

const emit = defineEmits<{
  'update:summary': [summary: FeatureSwitchListSummary];
  toggled: [item: FeatureSettingItem];
  loaded: [items: FeatureSettingItem[]];
  'clear-keyword': [];
}>();

const { t } = useI18n();
const userStore = useUserStore();

const rows = ref<FeatureSwitchRow[]>([]);
const loaded = ref(false);
const loading = ref(false);
const forbidden = ref(false);
const loadError = ref('');
const activeReadMode = ref<SettingReadMode | null>(null);
const activeDomain = ref<ActiveDomainFilter>('all');
const expandedKeys = ref<string[]>([]);

let readController: AbortController | undefined;
const writeControllers = new Map<string, AbortController>();

const captureSessionContext = (): SessionSnapshot => ({
  tenantId: userStore.tenantId,
  userId: userStore.userInfo?.userId,
  sessionGeneration: userStore.sessionGeneration,
  authGeneration: getAuthSession()?.generation,
});

const isSessionContextCurrent = (snapshot: SessionSnapshot): boolean => {
  if (
    snapshot.tenantId !== userStore.tenantId ||
    snapshot.userId !== userStore.userInfo?.userId ||
    snapshot.sessionGeneration !== userStore.sessionGeneration
  ) {
    return false;
  }
  if (snapshot.authGeneration && !isSessionCurrent(snapshot.authGeneration)) {
    return false;
  }
  return true;
};

const createRow = (item: FeatureSettingItem): FeatureSwitchRow => ({
  item,
  submitting: false,
  confirming: false,
  reloading: false,
  conflict: false,
});

const resolvedShowDomainFilter = computed(() =>
  props.showDomainFilter !== undefined ? props.showDomainFilter : !props.domainFilter
);

const resolvedShowGroupHeader = computed(() =>
  props.showGroupHeader !== undefined ? props.showGroupHeader : !props.domainFilter
);

const resolvedColumns = computed<1 | 2 | 3>(() => props.columns ?? (props.embedded ? 1 : 2));
const normalizedKeyword = computed(() => (props.keyword ?? '').trim().toLowerCase());
const hasKeywordFilter = computed(() => normalizedKeyword.value.length > 0);

const emptyTitleText = computed(() => props.emptyTitle ?? t('settings.features.emptyTitle'));
const emptyDescriptionText = computed(
  () => props.emptyDescription ?? t('settings.features.emptyDesc')
);

const domainLabel = (domain: FeatureSettingDomain): string =>
  t(`settings.features.domains.${domain}`);

const domainDescription = (domain: FeatureSettingDomain): string =>
  t(`settings.features.domains.${domain}Desc`);

const scopedRows = computed<FeatureSwitchRow[]>(() => {
  if (!props.domainFilter) return rows.value;
  return rows.value.filter(row => row.item.domain === props.domainFilter);
});

const availableDomains = computed<FeatureSettingDomain[]>(() => {
  const present = new Set<FeatureSettingDomain>();
  for (const row of scopedRows.value) {
    present.add(row.item.domain);
  }
  return FEATURE_SETTING_DOMAINS.filter(domain => present.has(domain));
});

watch(
  availableDomains,
  domains => {
    if (activeDomain.value !== 'all' && !domains.includes(activeDomain.value)) {
      activeDomain.value = 'all';
    }
  },
  { immediate: true }
);

const domainCounts = computed<Partial<Record<FeatureSettingDomain, number>>>(() => {
  const counts: Partial<Record<FeatureSettingDomain, number>> = {};
  for (const row of scopedRows.value) {
    counts[row.item.domain] = (counts[row.item.domain] ?? 0) + 1;
  }
  return counts;
});

const domainFilterTabs = computed<DomainFilterTab[]>(() => [
  {
    key: 'all',
    label: t('settings.features.filterAll'),
    count: scopedRows.value.length,
  },
  ...availableDomains.value.map(domain => ({
    key: domain,
    label: domainLabel(domain),
    count: domainCounts.value[domain] ?? 0,
  })),
]);

const matchesKeyword = (row: FeatureSwitchRow, kw: string): boolean => {
  if (!kw) return true;
  return (
    row.item.displayName.toLowerCase().includes(kw) ||
    row.item.key.toLowerCase().includes(kw) ||
    (row.item.description ?? '').toLowerCase().includes(kw)
  );
};

const visibleRows = computed<FeatureSwitchRow[]>(() => {
  const domainRows =
    props.domainFilter || activeDomain.value === 'all'
      ? scopedRows.value
      : scopedRows.value.filter(row => row.item.domain === activeDomain.value);
  if (!normalizedKeyword.value) return domainRows;
  return domainRows.filter(row => matchesKeyword(row, normalizedKeyword.value));
});

const visibleGroups = computed<FeatureSwitchGroup[]>(() => {
  const grouped = new Map<FeatureSettingDomain, FeatureSwitchRow[]>();
  for (const row of visibleRows.value) {
    const list = grouped.get(row.item.domain);
    if (list) list.push(row);
    else grouped.set(row.item.domain, [row]);
  }
  const orderedDomains: FeatureSettingDomain[] = [
    ...FEATURE_SETTING_DOMAINS.filter(domain => grouped.has(domain)),
    ...[...grouped.keys()].filter(domain => !FEATURE_SETTING_DOMAINS.includes(domain)),
  ];
  return orderedDomains.map(domain => {
    const groupRows = grouped.get(domain) ?? [];
    return {
      domain,
      label: domainLabel(domain),
      description: domainDescription(domain),
      enabledCount: groupRows.filter(row => row.item.enabled).length,
      rows: groupRows,
    };
  });
});

const saving = computed(() =>
  scopedRows.value.some(row => row.submitting || row.confirming || row.reloading)
);
const enabledCount = computed(() => scopedRows.value.filter(row => row.item.enabled).length);
const editableCount = computed(() => scopedRows.value.filter(row => row.item.canEdit).length);
const visibleEditableCount = computed(
  () => visibleRows.value.filter(row => row.item.canEdit).length
);
const hasConflict = computed(() => scopedRows.value.some(row => row.conflict));

const summary = computed<FeatureSwitchListSummary>(() => ({
  loaded: loaded.value,
  loading: loading.value,
  saving: saving.value,
  activeReadMode: activeReadMode.value,
  totalCount: scopedRows.value.length,
  visibleCount: visibleRows.value.length,
  enabledCount: enabledCount.value,
  editableCount: editableCount.value,
  visibleEditableCount: visibleEditableCount.value,
  canEditAny: editableCount.value > 0,
  readOnly: loaded.value && visibleRows.value.length > 0 && visibleEditableCount.value === 0,
  hasConflict: hasConflict.value,
  forbidden: forbidden.value,
  loadError: loadError.value,
  availableDomains: availableDomains.value,
  domainCounts: domainCounts.value,
  activeDomain: activeDomain.value,
}));

watch(summary, value => emit('update:summary', value), { immediate: true });

const selectDomain = (domain: ActiveDomainFilter) => {
  if (domain !== 'all' && !availableDomains.value.includes(domain)) return;
  activeDomain.value = domain;
};

const isExpanded = (key: string): boolean => expandedKeys.value.includes(key);

const toggleDetails = (key: string) => {
  if (isExpanded(key)) {
    expandedKeys.value = expandedKeys.value.filter(item => item !== key);
  } else {
    expandedKeys.value = [...expandedKeys.value, key];
  }
};

const isSwitchDisabled = (row: FeatureSwitchRow): boolean =>
  !row.item.canEdit ||
  loading.value ||
  row.submitting ||
  row.confirming ||
  row.reloading ||
  row.conflict;

const formatSource = (source: FeatureSettingSource): string =>
  source === 'tenant' ? t('settings.common.sourceTenant') : t('settings.common.sourceDefault');

const formatVersion = (version: number): string => `v${version}`;

const formatUpdatedAt = (raw: string): string => {
  if (!raw) return '—';
  const parsed = dayjs(raw);
  return parsed.isValid() ? parsed.format('YYYY-MM-DD HH:mm:ss') : raw;
};

const formatUpdatedBy = (raw: string): string => {
  const trimmed = String(raw ?? '').trim();
  return !trimmed || trimmed === '0' ? '—' : trimmed;
};

const clear = () => {
  readController?.abort();
  readController = undefined;
  for (const controller of writeControllers.values()) {
    controller.abort();
  }
  writeControllers.clear();
  rows.value = [];
  loaded.value = false;
  loading.value = false;
  forbidden.value = false;
  loadError.value = '';
  activeReadMode.value = null;
  activeDomain.value = 'all';
  expandedKeys.value = [];
};

const load = async (mode: SettingReadMode = 'cached', targetKey?: string): Promise<boolean> => {
  const targetedReload = Boolean(targetKey);
  if (!targetedReload && saving.value) return false;
  const targetRow = targetKey ? rows.value.find(row => row.item.key === targetKey) : undefined;
  if (targetedReload && targetRow?.submitting) return false;

  const sessionSnap = captureSessionContext();
  readController?.abort();
  const controller = new AbortController();
  readController = controller;

  loading.value = true;
  activeReadMode.value = mode;
  if (!targetedReload) {
    loadError.value = '';
    forbidden.value = false;
  }
  if (targetRow) {
    targetRow.reloading = true;
  }

  try {
    const incoming = await getFeatureSettings(mode, {
      domain: props.domainFilter,
      signal: controller.signal,
    });
    if (
      readController !== controller ||
      controller.signal.aborted ||
      !isSessionContextCurrent(sessionSnap)
    ) {
      return false;
    }

    const previous = new Map(rows.value.map(row => [row.item.key, row]));
    rows.value = incoming.map(item => {
      const old = previous.get(item.key);
      if (!old) return createRow(item);
      if (old.submitting || old.confirming) return old;
      if (mode === 'authoritative') {
        if (!targetKey || targetKey === item.key || old.conflict) {
          return createRow(item);
        }
        return item.version >= old.item.version ? createRow(item) : old;
      }
      if (item.version < old.item.version) {
        return old;
      }
      return {
        ...createRow(item),
        conflict: old.conflict && item.version === old.item.version,
      };
    });

    const validKeys = new Set(rows.value.map(row => row.item.key));
    expandedKeys.value = expandedKeys.value.filter(key => validKeys.has(key));
    loaded.value = true;
    forbidden.value = false;
    loadError.value = '';
    emit(
      'loaded',
      scopedRows.value.map(row => row.item)
    );
    return true;
  } catch (error) {
    if (
      readController !== controller ||
      controller.signal.aborted ||
      !isSessionContextCurrent(sessionSnap)
    ) {
      return false;
    }
    if (error instanceof BladeBusinessError && error.code === 403) {
      rows.value = [];
      loaded.value = true;
      forbidden.value = true;
      loadError.value = '';
      return false;
    }
    const message =
      error instanceof BladeBusinessError && error.message
        ? error.message
        : t('settings.common.loadFailed');
    if (scopedRows.value.length === 0) {
      loaded.value = false;
      loadError.value = message;
    } else {
      showErrorMessage(message);
    }
    return false;
  } finally {
    if (targetRow) {
      targetRow.reloading = false;
    }
    if (readController === controller) {
      readController = undefined;
      loading.value = false;
      activeReadMode.value = null;
    }
  }
};

const refresh = () => load('cached');

const handleFetchAuthoritative = async (key: string): Promise<boolean> => {
  const ok = await load('authoritative', key);
  if (ok) {
    showSuccessMessage(t('settings.features.authoritativeReloaded'));
  }
  return ok;
};

const handleToggle = async (key: string, nextEnabled: boolean): Promise<boolean> => {
  const row = rows.value.find(item => item.item.key === key);
  if (!row || isSwitchDisabled(row) || row.item.enabled === nextEnabled) {
    return false;
  }

  const sessionSnap = captureSessionContext();

  // 关闭标记为高危的开关前，必须弹窗说明业务影响并经管理员确认。
  if (row.item.highRiskClose && row.item.enabled && !nextEnabled) {
    const impactText =
      row.item.description?.trim().replace(/[\u3002.]+$/, '') ||
      t('settings.features.highRiskCloseDefaultImpact');
    row.confirming = true;
    let confirmed = false;
    try {
      confirmed = await confirmAction({
        title: t('settings.features.highRiskCloseTitle'),
        message: t('settings.features.highRiskCloseMessage', {
          name: row.item.displayName,
          impact: impactText,
        }),
        type: 'warning',
        danger: true,
        confirmText: t('settings.features.highRiskCloseConfirm'),
        cancelText: t('common.cancel'),
      });
    } finally {
      row.confirming = false;
    }
    if (!confirmed || !isSessionContextCurrent(sessionSnap)) {
      return false;
    }
    // 确认期间若列表被重载或权限/状态发生变化，重新校验当前行。
    const latestRow = rows.value.find(item => item.item.key === key);
    if (!latestRow || isSwitchDisabled(latestRow) || latestRow.item.enabled === nextEnabled) {
      return false;
    }
  }

  const targetRow = rows.value.find(item => item.item.key === key);
  if (!targetRow) return false;

  writeControllers.get(key)?.abort();
  const controller = new AbortController();
  writeControllers.set(key, controller);
  targetRow.submitting = true;

  try {
    const updated = await updateFeatureSetting(
      {
        key,
        enabled: nextEnabled,
        expectedVersion: targetRow.item.version,
      },
      { signal: controller.signal }
    );
    if (
      writeControllers.get(key) !== controller ||
      controller.signal.aborted ||
      !isSessionContextCurrent(sessionSnap)
    ) {
      return false;
    }

    const merged: FeatureSettingItem = {
      ...targetRow.item,
      ...updated,
      domain: updated.domain ?? targetRow.item.domain,
      highRiskClose: updated.highRiskClose ?? targetRow.item.highRiskClose,
      canEdit: updated.canEdit ?? targetRow.item.canEdit,
    };
    targetRow.item = merged;
    targetRow.conflict = false;
    showSuccessMessage(
      t(
        merged.enabled
          ? 'settings.features.toggleSuccessEnabled'
          : 'settings.features.toggleSuccessDisabled',
        { name: merged.displayName }
      )
    );
    emit('toggled', merged);
    return true;
  } catch (error) {
    if (
      writeControllers.get(key) !== controller ||
      controller.signal.aborted ||
      !isSessionContextCurrent(sessionSnap)
    ) {
      return false;
    }
    if (
      error instanceof BladeBusinessError &&
      error.code === SETTINGS_CENTER_ERROR_CODES.conflict
    ) {
      targetRow.conflict = true;
      return false;
    }
    const message =
      error instanceof BladeBusinessError && error.message
        ? error.message
        : t('settings.features.toggleFailed');
    showErrorMessage(message);
    return false;
  } finally {
    if (writeControllers.get(key) === controller) {
      writeControllers.delete(key);
      targetRow.submitting = false;
    }
  }
};

watch(
  [() => userStore.tenantId, () => userStore.userInfo?.userId, () => userStore.sessionGeneration],
  () => {
    clear();
    if (props.autoLoad !== false) {
      void load('cached');
    }
  },
  { immediate: true, flush: 'sync' }
);

onScopeDispose(clear);

defineExpose({
  load,
  refresh,
  handleFetchAuthoritative,
  handleToggle,
  selectDomain,
  toggleDetails,
  isExpanded,
  rows,
  scopedRows,
  visibleRows,
  visibleGroups,
  availableDomains,
  activeDomain,
  expandedKeys,
  summary,
});
</script>

<style scoped lang="scss">
.feature-switch-list {
  display: flex;
  flex-direction: column;
  gap: var(--saber-space-5);
  width: 100%;
  min-width: 0;
}

.feature-switch-list--embedded {
  gap: var(--saber-space-3);
}

.feature-switch-list__filters {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--saber-space-2);
}

.feature-switch-list__filter {
  display: inline-flex;
  align-items: center;
  gap: var(--saber-space-2);
  min-height: var(--saber-control-height-small);
  padding: var(--saber-space-1) var(--saber-space-3);
  border: 1px solid var(--saber-border);
  border-radius: var(--saber-radius-round);
  background: var(--saber-surface);
  color: var(--saber-text-secondary);
  font-size: var(--saber-font-size-sm);
  font-weight: 500;
  line-height: var(--saber-line-height-tight);
  cursor: pointer;
  transition:
    background-color var(--saber-motion-fast),
    border-color var(--saber-motion-fast),
    color var(--saber-motion-fast);

  &:hover:not(.is-active):not(:disabled) {
    border-color: var(--saber-border-strong);
    background: var(--saber-state-hover);
    color: var(--saber-text-primary);
  }

  &:focus-visible {
    outline: none;
    box-shadow: var(--saber-focus-ring);
  }

  &:disabled {
    opacity: 0.6;
    cursor: not-allowed;
  }

  &.is-active {
    border-color: var(--saber-accent-border);
    background: var(--saber-accent-soft);
    color: var(--saber-accent-text);
    font-weight: 600;
  }
}

.feature-switch-list__filter-count {
  color: var(--saber-text-tertiary);
  font-size: var(--saber-font-size-xs);
}

.feature-switch-list__filter.is-active .feature-switch-list__filter-count {
  color: var(--saber-accent-text);
}

.feature-switch-list__panel {
  border: 1px solid var(--saber-border);
  border-radius: var(--saber-radius-surface);
  background: var(--saber-surface);
}

.feature-switch-list--embedded .feature-switch-list__panel {
  border: 0;
  border-radius: 0;
  background: transparent;
}

.feature-switch-list__skeleton {
  padding: var(--saber-space-5);
}

.feature-switch-list__empty {
  padding: var(--saber-space-6) var(--saber-space-4);
}

.feature-switch-list__empty-body {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: var(--saber-space-1);
}

.feature-switch-list__empty-title {
  color: var(--saber-text-primary);
  font-size: var(--saber-font-size-base);
  font-weight: 600;
}

.feature-switch-list__empty-desc {
  margin: 0;
  color: var(--saber-text-secondary);
  font-size: var(--saber-font-size-sm);
  line-height: var(--saber-line-height-normal);
}

.feature-switch-list__groups {
  display: flex;
  flex-direction: column;
  gap: var(--saber-space-5);
  min-width: 0;
}

.feature-switch-list__card {
  display: flex;
  flex-direction: column;
  min-width: 0;
  border: 1px solid var(--saber-border);
  border-radius: var(--saber-radius-surface);
  background: var(--saber-surface);
  overflow: hidden;
}

.feature-switch-list--embedded .feature-switch-list__card {
  border: 0;
  border-radius: 0;
  background: transparent;
}

.feature-switch-list__card-header {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: var(--saber-space-3);
  padding: var(--saber-space-4) var(--saber-space-6);
  border-bottom: 1px solid var(--saber-border);
}

.feature-switch-list__card-heading {
  display: flex;
  flex: 1 1 auto;
  flex-direction: column;
  gap: var(--saber-space-1);
  min-width: 0;
}

.feature-switch-list__group-title {
  margin: 0;
  color: var(--saber-text-primary);
  font-size: var(--saber-font-size-md);
  font-weight: 600;
  line-height: var(--saber-line-height-tight);
}

.feature-switch-list__group-count {
  display: inline-flex;
  flex: 0 0 auto;
  align-items: center;
  padding: var(--saber-space-1) var(--saber-space-2);
  border-radius: var(--saber-radius-round);
  background: var(--saber-surface-muted);
  color: var(--saber-text-secondary);
  font-size: var(--saber-font-size-xs);
  line-height: var(--saber-line-height-tight);
}

.feature-switch-list__group-desc {
  margin: 0;
  color: var(--saber-text-secondary);
  font-size: var(--saber-font-size-xs);
  line-height: var(--saber-line-height-normal);
}

.feature-switch-list__grid {
  display: grid;
  min-width: 0;
}

.feature-switch-list__grid--1 {
  grid-template-columns: minmax(0, 1fr);

  > :deep(*:not(:last-child)) {
    border-bottom: 1px solid var(--saber-border);
  }
}

.feature-switch-list__grid--2 {
  grid-template-columns: repeat(2, minmax(0, 1fr));

  > :deep(*) {
    border-bottom: 1px solid var(--saber-border);
  }

  > :deep(*:nth-child(odd)) {
    border-right: 1px solid var(--saber-border);
  }

  > :deep(*:last-child),
  > :deep(*:nth-last-child(2):nth-child(odd)) {
    border-bottom: 0;
  }

  > :deep(*:first-child:last-child) {
    grid-column: 1 / -1;
    border-right: 0;
    border-bottom: 0;
  }
}

.feature-switch-list__grid--3 {
  grid-template-columns: repeat(3, minmax(0, 1fr));

  > :deep(*:not(:last-child)) {
    border-right: 1px solid var(--saber-border);
  }
}

.feature-switch-row {
  padding: var(--saber-space-5);
  transition: background-color var(--saber-motion-fast);
}

.feature-switch-list--embedded .feature-switch-list__grid--1 .feature-switch-row {
  padding: var(--saber-space-3) 0;
}

.feature-switch-list--embedded .feature-switch-list__grid--1 .feature-switch-row:first-child {
  padding-top: 0;
}

.feature-switch-list--embedded .feature-switch-list__grid--1 .feature-switch-row:last-child {
  padding-bottom: 0;
}

.feature-switch-row--conflict {
  background: var(--saber-status-danger-soft);
}

.feature-switch-row__main {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: var(--saber-space-4);
  min-width: 0;
}

.feature-switch-row__content {
  display: flex;
  flex: 1 1 auto;
  flex-direction: column;
  gap: var(--saber-space-1);
  min-width: 0;
}

.feature-switch-row__heading {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: var(--saber-space-2);
  min-width: 0;
}

.feature-switch-row__title {
  margin: 0;
  color: var(--saber-text-primary);
  font-size: var(--saber-font-size-base);
  font-weight: 600;
  line-height: var(--saber-line-height-tight);
  overflow-wrap: anywhere;
}

.feature-switch-row__desc {
  margin: 0;
  color: var(--saber-text-secondary);
  font-size: var(--saber-font-size-sm);
  line-height: var(--saber-line-height-normal);
  overflow-wrap: anywhere;
}

.feature-switch-row__controls {
  display: inline-flex;
  flex: 0 0 auto;
  align-items: center;
  gap: var(--saber-space-3);
}

.feature-switch-row__info-btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: var(--saber-control-height-small);
  height: var(--saber-control-height-small);
  padding: 0;
  border: 1px solid transparent;
  border-radius: var(--saber-radius-control);
  background: transparent;
  color: var(--saber-text-tertiary);
  font-size: var(--saber-font-size-md);
  cursor: pointer;
  transition:
    background-color var(--saber-motion-fast),
    border-color var(--saber-motion-fast),
    color var(--saber-motion-fast);

  &:hover {
    background: var(--saber-state-hover);
    color: var(--saber-text-primary);
  }

  &:focus-visible {
    outline: none;
    box-shadow: var(--saber-focus-ring);
  }

  &.is-expanded {
    border-color: var(--saber-accent-border);
    background: var(--saber-accent-soft);
    color: var(--saber-accent-text);
  }
}

.feature-switch-row__conflict {
  margin-top: var(--saber-space-3);
}

.feature-switch-row__details {
  margin-top: var(--saber-space-3);
  padding: var(--saber-space-3) var(--saber-space-4);
  border: 1px solid var(--saber-border);
  border-radius: var(--saber-radius-control);
  background: var(--saber-surface-muted);
}

.feature-switch-row__details-title {
  margin-bottom: var(--saber-space-2);
  color: var(--saber-text-secondary);
  font-size: var(--saber-font-size-xs);
  font-weight: 600;
  line-height: var(--saber-line-height-tight);
}

@media (max-width: 1120px) {
  .feature-switch-list__grid--3 {
    grid-template-columns: minmax(0, 1fr);

    > :deep(*:not(:last-child)) {
      border-right: 0;
      border-bottom: 1px solid var(--saber-border);
    }
  }
}

@media (max-width: 960px) {
  .feature-switch-list__grid--2 {
    grid-template-columns: minmax(0, 1fr);

    > :deep(*:nth-child(odd)) {
      border-right: 0;
    }

    > :deep(*:nth-last-child(2):nth-child(odd)) {
      border-bottom: 1px solid var(--saber-border);
    }

    > :deep(*:last-child) {
      border-bottom: 0;
    }
  }
}

@media (max-width: 640px) {
  .feature-switch-list__card-header {
    padding: var(--saber-space-3) var(--saber-space-4);
  }

  .feature-switch-row {
    padding: var(--saber-space-4);
  }

  .feature-switch-row__main {
    gap: var(--saber-space-3);
  }

  .feature-switch-row__controls {
    gap: var(--saber-space-2);
  }

  .feature-switch-row__details {
    padding: var(--saber-space-3);
  }
}
</style>
