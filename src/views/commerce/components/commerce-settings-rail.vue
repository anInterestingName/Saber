<template>
  <div v-if="groups.length > 0" class="settings-rail">
    <nav class="settings-rail__mobile" :aria-label="t('commerce.settings.railAriaLabel')">
      <button
        v-for="item in flatItems"
        :key="item.section"
        type="button"
        class="settings-rail__chip"
        :class="{ 'is-active': activeSection === item.section }"
        :aria-current="activeSection === item.section ? 'page' : undefined"
        @click="emit('select', item.section)"
      >
        <el-icon class="settings-rail__chip-icon">
          <component :is="resolveIcon(item.iconName)" />
        </el-icon>
        <span class="settings-rail__chip-label">{{ t(item.labelKey) }}</span>
        <span
          v-if="dirtySections[item.section]"
          class="settings-rail__pill settings-rail__pill--unsaved"
        >
          {{ t('commerce.settings.rail.unsavedBadge') }}
        </span>
        <span
          v-else-if="sectionBadges[item.section]"
          class="settings-rail__pill"
          :class="`settings-rail__pill--${sectionBadges[item.section]?.tone}`"
        >
          {{ sectionBadges[item.section]?.text }}
        </span>
      </button>
    </nav>

    <aside class="settings-rail__desktop">
      <nav class="settings-rail__nav" :aria-label="t('commerce.settings.railAriaLabel')">
        <div
          v-for="(group, groupIndex) in groups"
          :key="group.id"
          class="settings-rail__group"
          :class="{ 'settings-rail__group--separated': groupIndex > 0 }"
        >
          <div class="settings-rail__group-header">
            <span class="settings-rail__group-title">{{ t(group.titleKey) }}</span>
            <el-tooltip
              v-if="group.sensitive"
              :content="t('commerce.settings.rail.sensitiveTooltip')"
              placement="top"
            >
              <span class="settings-rail__sensitive-badge">
                {{ t('commerce.settings.rail.sensitiveBadge') }}
              </span>
            </el-tooltip>
          </div>
          <p class="settings-rail__group-scope">{{ t(group.scopeNoteKey) }}</p>

          <div class="settings-rail__items">
            <button
              v-for="item in group.items"
              :key="item.section"
              type="button"
              class="settings-rail__item"
              :class="{ 'is-active': activeSection === item.section }"
              :aria-current="activeSection === item.section ? 'page' : undefined"
              @click="emit('select', item.section)"
            >
              <div class="settings-rail__item-top">
                <span class="settings-rail__item-main">
                  <el-icon class="settings-rail__item-icon">
                    <component :is="resolveIcon(item.iconName)" />
                  </el-icon>
                  <span class="settings-rail__item-label">{{ t(item.labelKey) }}</span>
                </span>

                <span class="settings-rail__item-badges">
                  <span
                    v-if="dirtySections[item.section]"
                    class="settings-rail__pill settings-rail__pill--unsaved"
                  >
                    {{ t('commerce.settings.rail.unsavedBadge') }}
                  </span>
                  <span
                    v-if="sectionBadges[item.section]"
                    class="settings-rail__pill"
                    :class="`settings-rail__pill--${sectionBadges[item.section]?.tone}`"
                  >
                    {{ sectionBadges[item.section]?.text }}
                  </span>
                </span>
              </div>
              <span class="settings-rail__item-desc">{{ t(item.shortDescKey) }}</span>
            </button>
          </div>
        </div>
      </nav>

      <section
        v-if="health && (health.canViewGeneral || health.canViewPayment)"
        class="settings-rail__snapshot"
        :aria-label="t('commerce.settings.health.title')"
      >
        <header class="settings-rail__snapshot-title">
          {{ t('commerce.settings.health.title') }}
        </header>

        <dl class="settings-rail__snapshot-list">
          <template v-if="health.canViewGeneral">
            <div class="settings-rail__snapshot-row">
              <dt>{{ t('commerce.settings.health.salesSwitchesLabel') }}</dt>
              <dd class="saber-mono">
                {{
                  health.salesLoaded
                    ? t('commerce.settings.health.salesSwitchesValue', {
                        enabled: health.salesEnabledCount,
                        total: health.salesTotalCount,
                      })
                    : t('commerce.settings.health.salesSwitchesLoading')
                }}
              </dd>
            </div>
            <div class="settings-rail__snapshot-row">
              <dt>{{ t('commerce.settings.health.policyLabel') }}</dt>
              <dd class="saber-mono">
                {{
                  health.policyLoaded
                    ? t(
                        health.policyCustomized
                          ? 'commerce.settings.health.policyCustomized'
                          : 'commerce.settings.health.policyFallback',
                        { version: health.policyVersion }
                      )
                    : t('commerce.settings.health.policyLoading')
                }}
              </dd>
            </div>
            <div class="settings-rail__snapshot-row">
              <dt>{{ t('commerce.settings.health.stockLabel') }}</dt>
              <dd class="saber-mono">
                {{
                  health.stockLoaded
                    ? t(
                        health.stockDisplayMode === 'level'
                          ? 'commerce.settings.health.stockLevelValue'
                          : 'commerce.settings.health.stockExactValue',
                        { threshold: health.lowStockThreshold }
                      )
                    : t('commerce.settings.health.stockLoading')
                }}
              </dd>
            </div>
            <div class="settings-rail__snapshot-row">
              <dt>{{ t('commerce.settings.health.shelfLabel') }}</dt>
              <dd>
                {{
                  health.shelfLoaded
                    ? t(
                        health.shelfDisplayMode === 'grouped'
                          ? 'commerce.settings.health.shelfGroupedValue'
                          : 'commerce.settings.health.shelfFlatValue'
                      )
                    : t('commerce.settings.health.shelfLoading')
                }}
              </dd>
            </div>
          </template>

          <template v-if="health.canViewPayment">
            <div class="settings-rail__snapshot-row">
              <dt>{{ t('commerce.settings.health.checkoutLabel') }}</dt>
              <dd>
                <template v-if="health.paymentLoaded">
                  <span class="settings-rail__dot-value">
                    <span
                      class="settings-rail__dot"
                      :class="
                        health.checkoutEnabled
                          ? 'settings-rail__dot--success'
                          : 'settings-rail__dot--muted'
                      "
                    />
                    <span>
                      {{
                        t(
                          health.checkoutEnabled
                            ? 'commerce.settings.health.checkoutOpen'
                            : 'commerce.settings.health.checkoutPaused'
                        )
                      }}
                    </span>
                  </span>
                </template>
                <span v-else>{{ t('commerce.settings.rail.loadingBadge') }}</span>
              </dd>
            </div>

            <div class="settings-rail__snapshot-row">
              <dt>{{ t('commerce.settings.health.providersLabel') }}</dt>
              <dd class="saber-mono">
                {{
                  health.paymentLoaded
                    ? t('commerce.settings.health.providersSummary', {
                        merchants: health.merchantCount,
                        bound: health.boundMethodCount,
                        total: health.totalMethodCount,
                      })
                    : t('commerce.settings.rail.loadingBadge')
                }}
              </dd>
            </div>

            <div class="settings-rail__snapshot-row">
              <dt>{{ t('commerce.settings.health.packagesLabel') }}</dt>
              <dd class="saber-mono">
                {{
                  health.paymentLoaded
                    ? t(
                        health.customRechargeEnabled
                          ? 'commerce.settings.health.packagesCustomSummary'
                          : 'commerce.settings.health.packagesFixedSummary',
                        { count: health.activePackageCount }
                      )
                    : t('commerce.settings.rail.loadingBadge')
                }}
              </dd>
            </div>

            <div class="settings-rail__snapshot-row">
              <dt>{{ t('commerce.settings.health.paymentReadinessLabel') }}</dt>
              <dd
                class="saber-mono"
                :class="
                  health.paymentLoaded
                    ? health.wizardDoneCount === health.wizardTotalCount
                      ? 'settings-rail__tone--success'
                      : 'settings-rail__tone--warning'
                    : ''
                "
              >
                {{
                  health.paymentLoaded
                    ? t('commerce.settings.health.paymentReadinessValue', {
                        done: health.wizardDoneCount,
                        total: health.wizardTotalCount,
                      })
                    : t('commerce.settings.rail.loadingBadge')
                }}
              </dd>
            </div>

            <div class="settings-rail__snapshot-row">
              <dt>{{ t('commerce.settings.health.encryptionLabel') }}</dt>
              <dd>
                <template v-if="health.paymentLoaded">
                  <span class="settings-rail__dot-value">
                    <span
                      class="settings-rail__dot"
                      :class="
                        health.encryptionReady
                          ? 'settings-rail__dot--success'
                          : 'settings-rail__dot--danger'
                      "
                    />
                    <span
                      :class="
                        health.encryptionReady
                          ? 'settings-rail__tone--success'
                          : 'settings-rail__tone--danger'
                      "
                    >
                      {{
                        t(
                          health.encryptionReady
                            ? 'commerce.settings.health.encryptionReady'
                            : 'commerce.settings.health.encryptionMissing'
                        )
                      }}
                    </span>
                  </span>
                </template>
                <span v-else>{{ t('commerce.settings.rail.loadingBadge') }}</span>
              </dd>
            </div>
          </template>
        </dl>

        <p v-if="scopeHintText" class="settings-rail__snapshot-hint">{{ scopeHintText }}</p>
      </section>
    </aside>
  </div>
</template>

<script setup lang="ts">
import { computed, type Component } from 'vue';
import { useI18n } from 'vue-i18n';
import {
  Box,
  CircleCheck,
  Coin,
  CreditCard,
  Document,
  Grid,
  Lock,
  Sort,
} from '@element-plus/icons-vue';
import type {
  CommerceSettingsHealthSnapshot,
  CommerceSettingsIconName,
  CommerceSettingsNavGroup,
  CommerceSettingsSection,
  CommerceSettingsSectionBadge,
} from '../settingsNavigation';

const props = withDefaults(
  defineProps<{
    groups: CommerceSettingsNavGroup[];
    activeSection: CommerceSettingsSection | null;
    dirtySections?: Partial<Record<CommerceSettingsSection, boolean>>;
    sectionBadges?: Partial<Record<CommerceSettingsSection, CommerceSettingsSectionBadge>>;
    health?: CommerceSettingsHealthSnapshot | null;
  }>(),
  {
    dirtySections: () => ({}),
    sectionBadges: () => ({}),
    health: null,
  }
);

const emit = defineEmits<{
  select: [section: CommerceSettingsSection];
}>();

const { t } = useI18n();

const ICON_MAP: Record<CommerceSettingsIconName, Component> = {
  'shield-check': CircleCheck,
  document: Document,
  box: Box,
  grid: Grid,
  'credit-card': CreditCard,
  sort: Sort,
  coin: Coin,
  lock: Lock,
};

const resolveIcon = (name: CommerceSettingsIconName) => ICON_MAP[name];

const flatItems = computed(() => props.groups.flatMap(group => group.items));

const scopeHintText = computed(() => {
  if (!props.health) return '';
  if (props.health.canViewGeneral && props.health.canViewPayment) {
    return t('commerce.settings.health.scopeHintBoth');
  }
  if (props.health.canViewGeneral) {
    return t('commerce.settings.health.scopeHintGeneralOnly');
  }
  if (props.health.canViewPayment) {
    return t('commerce.settings.health.scopeHintPaymentOnly');
  }
  return '';
});
</script>

<style scoped lang="scss">
.settings-rail {
  min-width: 0;
}

.settings-rail__mobile {
  display: none;
}

.settings-rail__desktop {
  position: sticky;
  top: var(--saber-space-4);
  display: flex;
  flex-direction: column;
  gap: var(--saber-space-4);
  min-width: 0;
}

.settings-rail__nav {
  background: var(--saber-settings-rail-surface);
  border: 1px solid var(--saber-border);
  border-radius: var(--saber-radius-surface);
  padding: var(--saber-space-3);
}

.settings-rail__group--separated {
  margin-top: var(--saber-space-3);
  padding-top: var(--saber-space-3);
  border-top: 1px solid var(--saber-border);
}

.settings-rail__group-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--saber-space-2);
  padding: 0 var(--saber-space-2);
}

.settings-rail__group-title {
  font-size: var(--saber-font-size-xs);
  font-weight: 600;
  color: var(--saber-text-secondary);
  line-height: var(--saber-line-height-tight);
}

.settings-rail__group-scope {
  margin: var(--saber-space-1) 0 var(--saber-space-2);
  padding: 0 var(--saber-space-2);
  font-size: var(--saber-font-size-xs);
  color: var(--saber-text-tertiary);
  line-height: var(--saber-line-height-tight);
}

.settings-rail__sensitive-badge {
  display: inline-flex;
  align-items: center;
  padding: 0 var(--saber-space-1);
  border: 1px solid transparent;
  border-radius: var(--saber-radius-xs);
  background: var(--saber-settings-sensitive-bg);
  color: var(--saber-settings-sensitive-text);
  font-size: var(--saber-font-size-xs);
  line-height: var(--saber-line-height-tight);
  white-space: nowrap;
}

.settings-rail__items {
  display: flex;
  flex-direction: column;
  gap: var(--saber-space-1);
}

.settings-rail__item {
  width: 100%;
  display: flex;
  flex-direction: column;
  gap: var(--saber-space-1);
  padding: var(--saber-space-2) var(--saber-space-2);
  border: 1px solid transparent;
  border-radius: var(--saber-radius-control);
  background: transparent;
  color: var(--saber-text-secondary);
  text-align: left;
  cursor: pointer;
  transition:
    background-color var(--saber-motion-fast) ease,
    border-color var(--saber-motion-fast) ease,
    color var(--saber-motion-fast) ease;

  &:hover {
    background: var(--saber-settings-rail-hover-bg);
    color: var(--saber-text-primary);
  }

  &.is-active {
    background: var(--saber-settings-rail-active-bg);
    border-color: var(--saber-settings-rail-active-border);
    color: var(--saber-settings-rail-active-text);
  }
}

.settings-rail__item-top {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--saber-space-2);
  min-width: 0;
}

.settings-rail__item-main {
  display: inline-flex;
  align-items: center;
  gap: var(--saber-space-2);
  min-width: 0;
  flex: 1 1 auto;
}

.settings-rail__item-icon {
  flex: 0 0 auto;
  font-size: var(--saber-font-size-base);
}

.settings-rail__item-label {
  font-size: var(--saber-font-size-sm);
  font-weight: 600;
  line-height: var(--saber-line-height-tight);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.settings-rail__item-desc {
  padding-left: var(--saber-space-6);
  font-size: var(--saber-font-size-xs);
  color: var(--saber-text-tertiary);
  line-height: var(--saber-line-height-tight);
}

.settings-rail__item.is-active .settings-rail__item-desc {
  color: var(--saber-text-secondary);
}

.settings-rail__item-badges {
  display: inline-flex;
  align-items: center;
  flex-wrap: wrap;
  justify-content: flex-end;
  gap: var(--saber-space-1);
  flex: 0 0 auto;
}

.settings-rail__pill {
  display: inline-flex;
  align-items: center;
  padding: 0 var(--saber-space-1);
  border: 1px solid transparent;
  border-radius: var(--saber-radius-xs);
  background: var(--saber-surface-muted);
  color: var(--saber-text-secondary);
  font-size: var(--saber-font-size-xs);
  font-variant-numeric: tabular-nums;
  line-height: var(--saber-line-height-tight);
  white-space: nowrap;
}

.settings-rail__pill--unsaved,
.settings-rail__pill--warning {
  background: var(--saber-settings-unsaved-bg);
  border-color: transparent;
  color: var(--saber-settings-unsaved-text);
  font-weight: 600;
}

.settings-rail__pill--success {
  background: var(--saber-surface-muted);
  border-color: transparent;
  color: var(--saber-status-success-text);
}

.settings-rail__pill--primary {
  background: var(--saber-settings-accent-soft);
  border-color: transparent;
  color: var(--saber-settings-accent-text);
}

.settings-rail__snapshot {
  background: var(--saber-settings-snapshot-surface);
  border: 1px solid var(--saber-settings-snapshot-border);
  border-radius: var(--saber-radius-surface);
  padding: var(--saber-space-4);
  display: flex;
  flex-direction: column;
  gap: var(--saber-space-3);
}

.settings-rail__snapshot-title {
  font-size: var(--saber-font-size-xs);
  font-weight: 600;
  color: var(--saber-text-primary);
}

.settings-rail__snapshot-list {
  margin: 0;
  display: flex;
  flex-direction: column;
  gap: var(--saber-space-2);
}

.settings-rail__snapshot-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--saber-space-2);
  font-size: var(--saber-font-size-xs);

  dt {
    margin: 0;
    color: var(--saber-text-secondary);
  }

  dd {
    margin: 0;
    color: var(--saber-text-primary);
    font-weight: 500;
    text-align: right;
  }
}

.settings-rail__dot-value {
  display: inline-flex;
  align-items: center;
  gap: var(--saber-space-1);
}

.settings-rail__dot {
  width: 6px;
  height: 6px;
  border-radius: var(--saber-radius-round);
  flex: 0 0 auto;
}

.settings-rail__dot--success {
  background: var(--saber-settings-dot-success);
}

.settings-rail__dot--warning {
  background: var(--saber-settings-dot-warning);
}

.settings-rail__dot--danger {
  background: var(--saber-settings-dot-danger);
}

.settings-rail__dot--muted {
  background: var(--saber-settings-dot-muted);
}

.settings-rail__tone--success {
  color: var(--saber-settings-success-text);
}

.settings-rail__tone--warning {
  color: var(--saber-settings-unsaved-text);
}

.settings-rail__tone--danger {
  color: var(--saber-settings-danger-text);
}

.settings-rail__snapshot-hint {
  margin: 0;
  padding-top: var(--saber-space-2);
  border-top: 1px solid var(--saber-border);
  font-size: var(--saber-font-size-xs);
  color: var(--saber-text-tertiary);
  line-height: var(--saber-line-height-normal);
}

@media (max-width: 1023px) {
  .settings-rail__desktop {
    display: none;
  }

  .settings-rail__mobile {
    display: flex;
    align-items: center;
    gap: var(--saber-space-2);
    max-width: 100%;
    overflow-x: auto;
    padding-bottom: var(--saber-space-1);
    scrollbar-width: none;

    &::-webkit-scrollbar {
      display: none;
    }
  }

  .settings-rail__chip {
    flex: 0 0 auto;
    display: inline-flex;
    align-items: center;
    gap: var(--saber-space-1);
    padding: var(--saber-space-2) var(--saber-space-3);
    border: 1px solid var(--saber-border);
    border-radius: var(--saber-radius-round);
    background: var(--saber-surface);
    color: var(--saber-text-secondary);
    font-size: var(--saber-font-size-xs);
    font-weight: 500;
    white-space: nowrap;
    cursor: pointer;
    transition:
      background-color var(--saber-motion-fast) ease,
      border-color var(--saber-motion-fast) ease,
      color var(--saber-motion-fast) ease;

    &.is-active {
      background: var(--saber-settings-rail-active-bg);
      border-color: var(--saber-settings-rail-active-border);
      color: var(--saber-settings-rail-active-text);
      font-weight: 600;
    }
  }

  .settings-rail__chip-icon {
    font-size: var(--saber-font-size-sm);
  }

  .settings-rail__chip-label {
    line-height: var(--saber-line-height-tight);
  }
}
</style>
