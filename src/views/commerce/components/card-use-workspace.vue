<template>
  <div class="card-use-workspace" :class="{ 'card-use-workspace--single': !hasGuidePanel }">
    <section class="card-use-main">
      <div v-if="!canDeliver" class="card-use-main__notice">
        <el-alert
          type="warning"
          :closable="false"
          show-icon
          :title="t('commerce.cardUsage.noPermissionTitle')"
          :description="t('commerce.cardUsage.noPermissionDesc')"
        />
      </div>

      <template v-else>
        <div v-if="!deliveryLoaded && !autoReveal" class="reveal-placeholder">
          <p class="reveal-placeholder__hint">{{ t('commerce.cardUsage.revealHint') }}</p>
          <el-button type="primary" :loading="deliveryLoading" @click="revealCards">
            {{ t('commerce.cardUsage.revealNow') }}
          </el-button>
        </div>

        <div v-else-if="deliveryLoading" class="card-use-loading">
          <el-skeleton :rows="4" animated />
        </div>

        <el-alert
          v-else-if="deliveryError"
          type="error"
          :closable="false"
          show-icon
          :title="deliveryError"
        >
          <template #default>
            <el-button size="small" type="primary" plain @click="revealCards">
              {{ t('commerce.cardUsage.retryLoad') }}
            </el-button>
          </template>
        </el-alert>

        <template v-else-if="deliveryLoaded">
          <div class="usage-toolbar">
            <div v-if="units.length > 1" class="usage-progress">
              <div class="usage-progress__head">
                <span class="usage-progress__title">
                  {{
                    t('commerce.cardUsage.progressLabel', {
                      used: progressMeta.used,
                      total: progressMeta.total,
                    })
                  }}
                </span>
                <el-tag :type="progressMeta.tagType" size="small" effect="light">
                  {{
                    progressMeta.allUsed
                      ? t('commerce.orders.cardAllUsed')
                      : t('commerce.orders.cardUnusedCount', { count: progressMeta.unused })
                  }}
                </el-tag>
              </div>
              <el-progress
                :percentage="progressMeta.percent"
                :status="progressMeta.allUsed ? 'success' : undefined"
                :show-text="false"
              />
            </div>

            <div class="usage-actions-bar">
              <div
                v-if="units.length > 1"
                class="filter-pills"
                role="group"
                :aria-label="t('commerce.cardUsage.filterAriaLabel')"
              >
                <el-button
                  v-for="tab in filterTabs"
                  :key="tab.value"
                  size="small"
                  :type="statusFilter === tab.value ? 'primary' : 'default'"
                  :plain="statusFilter !== tab.value"
                  @click="statusFilter = tab.value"
                >
                  {{ tab.label }} ({{ tab.count }})
                </el-button>
              </div>

              <div class="utility-actions">
                <el-tag
                  v-if="effectiveCardFormat.mode === 'structured'"
                  size="small"
                  type="info"
                  effect="plain"
                  class="saber-mono"
                >
                  {{ t('commerce.cardUsage.orderSnapshotFormatLabel') }}:
                  {{ formatCardFormatSummary(effectiveCardFormat) }}
                </el-tag>
                <el-button size="small" plain @click="masked = !masked">
                  <el-icon><Hide v-if="!masked" /><View v-else /></el-icon>
                  <span>
                    {{ masked ? t('commerce.cardUsage.showPlain') : t('commerce.cardUsage.hideSensitive') }}
                  </span>
                </el-button>
                <el-button
                  v-if="units.length > 1"
                  size="small"
                  plain
                  @click="copyBatchCards"
                >
                  <el-icon><CopyDocument /></el-icon>
                  <span>
                    {{
                      progressMeta.unused > 0
                        ? t('commerce.cardUsage.copyAllUnused')
                        : t('commerce.cardUsage.copyAll')
                    }}
                  </span>
                </el-button>
                <el-button
                  v-if="units.length > 0"
                  size="small"
                  plain
                  @click="exportCardsTxt"
                >
                  <el-icon><Download /></el-icon>
                  <span>{{ t('commerce.cardUsage.exportTxt') }}</span>
                </el-button>
              </div>
            </div>
          </div>

          <div v-if="filteredUnits.length === 0" class="card-empty">
            <el-empty :description="t('commerce.cardUsage.emptyFilter')" :image-size="64" />
          </div>

          <div v-else class="card-unit-list">
            <article
              v-for="unit in filteredUnits"
              :key="unit.unit_no"
              class="card-unit-item"
              :class="{ 'card-unit-item--used': Boolean(unit.buyer_used_time) }"
            >
              <div class="card-unit-item__head">
                <div class="card-unit-item__title">
                  <span class="unit-index saber-mono">#{{ unit.unit_no }}</span>
                  <el-tag
                    :type="unit.buyer_used_time ? 'success' : 'warning'"
                    size="small"
                    effect="light"
                  >
                    {{
                      unit.buyer_used_time
                        ? t('commerce.cardUsage.statusUsed')
                        : t('commerce.cardUsage.statusUnused')
                    }}
                  </el-tag>
                  <span v-if="unit.buyer_used_time" class="unit-used-time saber-mono">
                    {{ t('commerce.cardUsage.markedAt', { time: unit.buyer_used_time }) }}
                  </span>
                </div>

                <el-button
                  size="small"
                  link
                  :type="unit.buyer_used_time ? 'info' : 'success'"
                  :loading="Boolean(markingUnitMap[unit.unit_no])"
                  @click="toggleUnitUsed(unit)"
                >
                  {{
                    unit.buyer_used_time
                      ? t('commerce.cardUsage.unmarkUsed')
                      : t('commerce.cardUsage.markUsed')
                  }}
                </el-button>
              </div>

              <template v-if="parsedUnitFor(unit).structured && parsedUnitFor(unit).entries.length > 0">
                <div class="card-structured-list">
                  <div
                    v-for="entry in parsedUnitFor(unit).entries"
                    :key="entry.index"
                    class="card-structured-row"
                  >
                    <div class="card-structured-row__head">
                      <span class="card-structured-row__label">{{ entry.label }}</span>
                      <el-tag
                        v-if="entry.sensitive"
                        size="small"
                        type="info"
                        effect="plain"
                      >
                        {{ t('commerce.cardUsage.sensitiveFieldTag') }}
                      </el-tag>
                    </div>
                    <div class="card-structured-row__body">
                      <span class="card-structured-row__value saber-mono">
                        {{
                          masked && entry.sensitive
                            ? t('commerce.cardUsage.maskedPlaceholder')
                            : entry.value
                        }}
                      </span>
                      <el-button
                        size="small"
                        plain
                        @click="copyFieldEntry(unit, entry)"
                      >
                        <el-icon><CopyDocument /></el-icon>
                        <span>{{ t('commerce.cardUsage.copyFieldAction', { label: entry.label }) }}</span>
                      </el-button>
                    </div>
                  </div>
                </div>

                <div class="card-unit-item__actions">
                  <el-button plain size="small" @click="copySingleUnit(unit, true)">
                    <el-icon><CopyDocument /></el-icon>
                    <span>{{ t('commerce.cardUsage.copyFullLine') }}</span>
                  </el-button>
                </div>
              </template>

              <template v-else>
                <el-alert
                  v-if="effectiveCardFormat.mode === 'structured'"
                  type="info"
                  :closable="false"
                  show-icon
                  :title="fallbackNoticeText(parsedUnitFor(unit).fallbackReason)"
                />

                <div class="card-unit-item__code saber-mono">
                  {{ masked ? maskCardCode(unit.card_content) : unit.card_content }}
                </div>

                <div class="card-unit-item__actions">
                  <el-button type="primary" size="small" @click="copySingleUnit(unit, false)">
                    <el-icon><CopyDocument /></el-icon>
                    <span>{{ primaryCopyLabel }}</span>
                  </el-button>
                </div>
              </template>

              <div
                v-if="promptUnitNo === unit.unit_no && !unit.buyer_used_time"
                class="card-unit-prompt"
              >
                <span class="card-unit-prompt__text">
                  {{ t('commerce.cardUsage.copiedMarkPrompt') }}
                </span>
                <div class="card-unit-prompt__buttons">
                  <el-button
                    size="small"
                    type="success"
                    :loading="Boolean(markingUnitMap[unit.unit_no])"
                    @click="confirmPromptMarkUsed(unit)"
                  >
                    {{ t('commerce.cardUsage.confirmMarkUsed') }}
                  </el-button>
                  <el-button size="small" text @click="promptUnitNo = null">
                    {{ t('commerce.cardUsage.laterAction') }}
                  </el-button>
                </div>
              </div>
            </article>
          </div>
        </template>
      </template>
    </section>

    <aside v-if="hasGuidePanel" class="card-use-guide">
      <div class="guide-card">
        <div class="guide-card__title">{{ t('commerce.cardUsage.guideTitle') }}</div>

        <ol v-if="steps.length > 0" class="guide-steps">
          <li v-for="(step, idx) in steps" :key="idx" class="guide-steps__item">
            <span class="guide-steps__num">{{ idx + 1 }}</span>
            <span class="guide-steps__text">{{ step }}</span>
          </li>
        </ol>
        <p v-else class="guide-empty">{{ t('commerce.cardUsage.guideLinkOnlyHint') }}</p>

        <div v-if="directRedeemUrl" class="guide-link-box">
          <div class="guide-link-box__label">{{ t('commerce.cardUsage.redeemEntryLabel') }}</div>
          <a
            :href="directRedeemUrl"
            target="_blank"
            rel="noopener noreferrer"
            class="guide-link-box__url saber-mono"
          >
            {{ directRedeemUrl }}
          </a>
          <el-button
            tag="a"
            :href="directRedeemUrl"
            target="_blank"
            rel="noopener noreferrer"
            type="primary"
            plain
            size="small"
            class="guide-link-box__cta"
          >
            <el-icon><Link /></el-icon>
            <span>{{ t('commerce.cardUsage.openOfficialSite') }}</span>
          </el-button>
        </div>
      </div>
    </aside>
  </div>
</template>

<script setup lang="ts">
import { computed, onBeforeUnmount, ref, watch } from 'vue';
import { useI18n } from 'vue-i18n';
import { ElMessage } from 'element-plus';
import { CopyDocument, Download, Hide, Link, View } from '@element-plus/icons-vue';
import {
  getMyDelivery,
  markMyDeliveryUsed,
  type DeliveryUnit,
  type OrderDetail,
} from '@/api/commerce/selfService';
import { copyWithToast } from '@/utils/clipboard';
import { getAuthSession, isSessionCurrent, subscribeAuthSession } from '@/utils/session';
import {
  buildCardExportText,
  cardUsageProgressMeta,
  formatCardFormatSummary,
  maskCardCode,
  normalizeCardFormat,
  parseCardContent,
  parseUsageSteps,
  resolveDirectRedeemUrl,
  type CardParseFallbackReason,
  type ParsedCardContent,
  type ParsedCardEntry,
} from '../cardUsagePresentation';

type CardStatusFilter = 'ALL' | 'UNUSED' | 'USED';

const props = withDefaults(
  defineProps<{
    order: OrderDetail | null;
    canDeliver: boolean;
    autoReveal?: boolean;
  }>(),
  {
    autoReveal: false,
  }
);

const emit = defineEmits<{
  'usage-updated': [payload: { orderId: string; cardUsedCount: number }];
}>();

const { t } = useI18n();

const units = ref<DeliveryUnit[]>([]);
const deliveryLoaded = ref(false);
const deliveryLoading = ref(false);
const deliveryError = ref('');

const masked = ref(false);
const statusFilter = ref<CardStatusFilter>('ALL');
const promptUnitNo = ref<number | null>(null);
const markingUnitMap = ref<Record<number, boolean>>({});

let requestToken = 0;

const targetOrderId = computed(() => props.order?.order.id ?? '');
const steps = computed(() => parseUsageSteps(props.order?.item.usage_guide));
const directRedeemUrl = computed(() => resolveDirectRedeemUrl(props.order?.item.redeem_url));
const effectiveCardFormat = computed(() => normalizeCardFormat(props.order?.item.card_format));
const primaryCopyLabel = computed(
  () => props.order?.item.usage_button_text?.trim() || t('commerce.cardUsage.copyOnly')
);
const hasGuidePanel = computed(() => steps.value.length > 0 || Boolean(directRedeemUrl.value));

const parsedUnitFor = (unit: DeliveryUnit): ParsedCardContent =>
  parseCardContent(unit.card_content, effectiveCardFormat.value);

const fallbackNoticeText = (reason?: CardParseFallbackReason): string => {
  const base = t('commerce.cardUsage.nonStandardFallbackNotice');
  if (reason === 'TOO_FEW_SEGMENTS') {
    return `${base}（${t('commerce.cardUsage.fallbackTooFewSegments')}）`;
  }
  if (reason === 'TOO_MANY_SEGMENTS') {
    return `${base}（${t('commerce.cardUsage.fallbackTooManySegments')}）`;
  }
  if (reason === 'MISSING_REQUIRED_FIELD') {
    return `${base}（${t('commerce.cardUsage.fallbackMissingRequired')}）`;
  }
  return base;
};

const currentUsedCount = computed(() => {
  if (deliveryLoaded.value) {
    return units.value.filter(unit => Boolean(unit.buyer_used_time)).length;
  }
  return props.order?.order.card_used_count ?? 0;
});

const totalCount = computed(() =>
  deliveryLoaded.value ? units.value.length : (props.order?.item.quantity ?? 0)
);

const progressMeta = computed(() => cardUsageProgressMeta(totalCount.value, currentUsedCount.value));

const filterTabs = computed(() => [
  { value: 'ALL' as const, label: t('commerce.cardUsage.filterAll'), count: units.value.length },
  {
    value: 'UNUSED' as const,
    label: t('commerce.cardUsage.filterUnused'),
    count: progressMeta.value.unused,
  },
  {
    value: 'USED' as const,
    label: t('commerce.cardUsage.filterUsed'),
    count: progressMeta.value.used,
  },
]);

const filteredUnits = computed(() => {
  if (statusFilter.value === 'UNUSED') {
    return units.value.filter(unit => !unit.buyer_used_time);
  }
  if (statusFilter.value === 'USED') {
    return units.value.filter(unit => Boolean(unit.buyer_used_time));
  }
  return units.value;
});

const resetState = () => {
  requestToken += 1;
  units.value = [];
  deliveryLoaded.value = false;
  deliveryLoading.value = false;
  deliveryError.value = '';
  masked.value = false;
  statusFilter.value = 'ALL';
  promptUnitNo.value = null;
  markingUnitMap.value = {};
};

const loadDeliveryUnits = async (id: string, token: number, generation?: string) => {
  if (!id || !props.canDeliver) return;
  deliveryLoading.value = true;
  deliveryError.value = '';
  try {
    const res = await getMyDelivery(id);
    if (token !== requestToken || !isSessionCurrent(generation)) return;
    units.value = (res.records || []).filter(item => item.delivery_type === 'CARD' || !item.delivery_type);
    deliveryLoaded.value = true;
  } catch (err) {
    if (token !== requestToken || !isSessionCurrent(generation)) return;
    deliveryError.value = err instanceof Error ? err.message : t('commerce.cardUsage.loadFailed');
  } finally {
    if (token === requestToken) {
      deliveryLoading.value = false;
    }
  }
};

const revealCards = async () => {
  const id = targetOrderId.value;
  if (!id || !props.canDeliver) return;
  requestToken += 1;
  await loadDeliveryUnits(id, requestToken, getAuthSession()?.generation);
};

watch(
  () => [targetOrderId.value, props.canDeliver, props.autoReveal] as const,
  ([id, allowed, auto]) => {
    resetState();
    if (id && allowed && auto) {
      void loadDeliveryUnits(id, requestToken, getAuthSession()?.generation);
    }
  },
  { immediate: true }
);

const unsubscribe = subscribeAuthSession(session => {
  if (!session) resetState();
});

onBeforeUnmount(() => {
  unsubscribe();
  resetState();
});

const copySingleUnit = async (unit: DeliveryUnit, fullLine = false) => {
  const toastText = fullLine
    ? t('commerce.cardUsage.fullLineCopied')
    : t('commerce.orders.cardCopied');
  const ok = await copyWithToast(unit.card_content, toastText);
  if (ok && !unit.buyer_used_time) {
    promptUnitNo.value = unit.unit_no;
  }
};

const copyFieldEntry = async (unit: DeliveryUnit, entry: ParsedCardEntry) => {
  const ok = await copyWithToast(
    entry.value,
    t('commerce.cardUsage.fieldCopied', { label: entry.label })
  );
  if (ok && !unit.buyer_used_time) {
    promptUnitNo.value = unit.unit_no;
  }
};

const toggleUnitUsed = async (unit: DeliveryUnit, forceUsed?: boolean) => {
  const id = targetOrderId.value;
  if (!id || !props.canDeliver || markingUnitMap.value[unit.unit_no]) return;
  const nextUsed = forceUsed ?? !Boolean(unit.buyer_used_time);
  const generation = getAuthSession()?.generation;
  markingUnitMap.value = { ...markingUnitMap.value, [unit.unit_no]: true };
  try {
    const res = await markMyDeliveryUsed(id, unit.unit_no, nextUsed);
    if (!isSessionCurrent(generation)) return;
    units.value = units.value.map(item =>
      item.unit_no === unit.unit_no ? { ...item, buyer_used_time: res.buyer_used_time || '' } : item
    );
    if (nextUsed && promptUnitNo.value === unit.unit_no) {
      promptUnitNo.value = null;
    }
    emit('usage-updated', { orderId: id, cardUsedCount: res.card_used_count });
    ElMessage.success(
      nextUsed ? t('commerce.cardUsage.markedUsedSuccess') : t('commerce.cardUsage.unmarkedUsedSuccess')
    );
  } finally {
    const rest = { ...markingUnitMap.value };
    delete rest[unit.unit_no];
    markingUnitMap.value = rest;
  }
};

const confirmPromptMarkUsed = (unit: DeliveryUnit) => toggleUnitUsed(unit, true);

const copyBatchCards = async () => {
  const unused = units.value.filter(unit => !unit.buyer_used_time);
  const pool = unused.length > 0 ? unused : units.value;
  if (pool.length === 0) return;
  const content = pool.map(unit => unit.card_content).join('\n');
  await copyWithToast(
    content,
    t('commerce.cardUsage.batchCopied', { count: pool.length })
  );
};

const exportCardsTxt = () => {
  if (units.value.length === 0) return;
  const content = buildCardExportText(
    props.order,
    units.value,
    steps.value,
    effectiveCardFormat.value
  );
  const blob = new Blob([content], { type: 'text/plain;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  const orderNo = props.order?.order.order_no || targetOrderId.value || 'cards';
  link.href = url;
  link.download = `cards-${orderNo}.txt`;
  document.body.appendChild(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
};

defineExpose({ revealCards, deliveryLoaded, masked, effectiveCardFormat, parsedUnitFor });
</script>

<style scoped>
.card-use-workspace {
  display: grid;
  grid-template-columns: minmax(0, 1.7fr) minmax(0, 1fr);
  gap: var(--saber-space-4);
  align-items: start;
}

.card-use-workspace--single {
  grid-template-columns: minmax(0, 1fr);
}

.card-use-main {
  display: grid;
  gap: var(--saber-space-3);
  min-width: 0;
}

.card-use-loading {
  padding: var(--saber-space-4) 0;
}

.reveal-placeholder {
  display: grid;
  justify-items: center;
  gap: var(--saber-space-3);
  padding: var(--saber-space-6) var(--saber-space-4);
  border: 1px dashed var(--saber-border-strong);
  border-radius: var(--saber-radius-control);
  background: var(--saber-surface-muted);
  text-align: center;
}

.reveal-placeholder__hint {
  margin: 0;
  color: var(--saber-text-secondary);
  font-size: var(--saber-font-size-sm);
}

.usage-toolbar {
  display: grid;
  gap: var(--saber-space-3);
  padding: var(--saber-space-3);
  border: 1px solid var(--saber-border);
  border-radius: var(--saber-radius-control);
  background: var(--saber-surface-muted);
}

.usage-progress {
  display: grid;
  gap: var(--saber-space-2);
}

.usage-progress__head {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: var(--saber-space-2);
}

.usage-progress__title {
  font-size: var(--saber-font-size-sm);
  font-weight: 600;
  color: var(--saber-text-primary);
}

.usage-actions-bar {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: var(--saber-space-2);
}

.filter-pills,
.utility-actions {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--saber-space-1);
}

.filter-pills .el-button + .el-button,
.utility-actions .el-button + .el-button {
  margin-left: 0;
}

.card-unit-list {
  display: grid;
  gap: var(--saber-space-3);
}

.card-unit-item {
  display: grid;
  gap: var(--saber-space-2);
  padding: var(--saber-space-3);
  border: 1px solid var(--saber-border);
  border-radius: var(--saber-radius-control);
  background: var(--saber-surface);
}

.card-unit-item--used {
  background: var(--saber-surface-subtle);
  border-color: var(--saber-border);
}

.card-unit-item__head {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: var(--saber-space-2);
}

.card-unit-item__title {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--saber-space-2);
}

.unit-index {
  font-size: var(--saber-font-size-sm);
  font-weight: 600;
  color: var(--saber-text-primary);
}

.unit-used-time {
  font-size: var(--saber-font-size-xs);
  color: var(--saber-text-tertiary);
}

.card-unit-item__code {
  padding: var(--saber-space-3);
  border: 1px solid var(--saber-border);
  border-radius: var(--saber-radius-control);
  background: var(--saber-surface-muted);
  color: var(--saber-text-primary);
  font-size: var(--saber-font-size-base);
  font-weight: 600;
  word-break: break-all;
  user-select: all;
}

.card-structured-list {
  display: grid;
  gap: var(--saber-space-2);
}

.card-structured-row {
  display: grid;
  gap: var(--saber-space-1);
  padding: var(--saber-space-2) var(--saber-space-3);
  border: 1px solid var(--saber-border);
  border-radius: var(--saber-radius-control);
  background: var(--saber-surface-muted);
}

.card-structured-row__head {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: var(--saber-space-2);
}

.card-structured-row__label {
  font-size: var(--saber-font-size-xs);
  font-weight: 600;
  color: var(--saber-text-secondary);
}

.card-structured-row__body {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: var(--saber-space-2);
}

.card-structured-row__value {
  flex: 1 1 180px;
  min-width: 0;
  color: var(--saber-text-primary);
  font-size: var(--saber-font-size-sm);
  font-weight: 600;
  word-break: break-all;
}

.card-unit-item__actions {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--saber-space-2);
}

.card-unit-item__actions .el-button + .el-button {
  margin-left: 0;
}

.card-unit-prompt {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: var(--saber-space-2);
  padding: var(--saber-space-2) var(--saber-space-3);
  border-radius: var(--saber-radius-xs);
  background: var(--el-color-success-light-9);
  border: 1px solid var(--el-color-success-light-7);
}

.card-unit-prompt__text {
  font-size: var(--saber-font-size-xs);
  color: var(--saber-text-secondary);
}

.card-unit-prompt__buttons {
  display: flex;
  align-items: center;
  gap: var(--saber-space-1);
}

.card-use-guide {
  min-width: 0;
}

.guide-card {
  display: grid;
  gap: var(--saber-space-3);
  padding: var(--saber-space-4);
  border: 1px solid var(--saber-border);
  border-radius: var(--saber-radius-control);
  background: var(--saber-surface-muted);
}

.guide-card__title {
  font-size: var(--saber-font-size-sm);
  font-weight: 600;
  color: var(--saber-text-primary);
}

.guide-steps {
  margin: 0;
  padding: 0;
  list-style: none;
  display: grid;
  gap: var(--saber-space-2);
}

.guide-steps__item {
  display: grid;
  grid-template-columns: var(--saber-space-5) minmax(0, 1fr);
  align-items: start;
  gap: var(--saber-space-2);
  font-size: var(--saber-font-size-xs);
  color: var(--saber-text-secondary);
  line-height: var(--saber-line-height-normal);
}

.guide-steps__num {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: var(--saber-space-5);
  height: var(--saber-space-5);
  border-radius: var(--saber-radius-round);
  background: var(--el-color-primary-light-9);
  color: var(--el-color-primary);
  font-size: var(--saber-font-size-xs);
  font-weight: 600;
}

.guide-steps__text {
  word-break: break-word;
}

.guide-empty {
  margin: 0;
  font-size: var(--saber-font-size-xs);
  color: var(--saber-text-secondary);
}

.guide-link-box {
  display: grid;
  gap: var(--saber-space-2);
  padding-top: var(--saber-space-3);
  border-top: 1px solid var(--saber-border);
}

.guide-link-box__label {
  font-size: var(--saber-font-size-xs);
  color: var(--saber-text-tertiary);
}

.guide-link-box__url {
  font-size: var(--saber-font-size-xs);
  color: var(--el-color-primary);
  text-decoration: none;
  word-break: break-all;
}

.guide-link-box__url:hover {
  text-decoration: underline;
}

.guide-link-box__cta {
  justify-self: start;
  text-decoration: none;
}

@media (max-width: 820px) {
  .card-use-workspace {
    grid-template-columns: minmax(0, 1fr);
  }
}
</style>
