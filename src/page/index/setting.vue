<template>
  <button
    type="button"
    class="app-setting-trigger"
    :aria-label="t('layout.settingTriggerAria')"
    @click="show = true"
  >
    <el-icon><Setting /></el-icon>
  </button>

  <detail-drawer
    v-model="show"
    class="app-setting-drawer"
    :title="t('layout.settingTitle')"
    size="xs"
    padding="none"
  >
    <div class="app-setting">
      <section class="app-setting__section">
        <h3 class="app-setting__title">{{ t('layout.settingStyleTitle') }}</h3>
        <div class="app-setting__choices app-setting__choices--theme">
          <button
            v-for="item in themeOptions"
            :key="item.value"
            type="button"
            class="app-setting__choice"
            :class="{ 'is-active': themeMode === item.value }"
            :aria-label="item.label"
            :aria-pressed="themeMode === item.value"
            @click="setThemeMode(item.value)"
          >
            <span
              class="app-setting__theme-preview"
              :class="`app-setting__theme-preview--${item.value}`"
            >
              <i class="app-setting__theme-sidebar" />
              <i class="app-setting__theme-header" />
              <i class="app-setting__theme-content" />
              <el-icon v-if="themeMode === item.value" class="app-setting__check">
                <Check />
              </el-icon>
            </span>
            <span class="app-setting__choice-label">{{ item.label }}</span>
          </button>
        </div>

        <h3 class="app-setting__title app-setting__title--spaced">
          {{ t('layout.settingColorTitle') }}
        </h3>
        <div class="app-setting__swatches">
          <el-tooltip
            v-for="item in primaryColorOptions"
            :key="item.value"
            :content="t(item.labelKey)"
            placement="top"
          >
            <button
              type="button"
              class="app-setting__swatch"
              :class="{ 'is-active': isPrimaryColorActive(item) }"
              :style="{ '--swatch-color': resolvePresetPreviewColor(item, setting.theme) }"
              :aria-label="t(item.labelKey)"
              :aria-pressed="isPrimaryColorActive(item)"
              @click="setPrimaryColor(item.value)"
            >
              <el-icon v-if="isPrimaryColorActive(item)"><Check /></el-icon>
            </button>
          </el-tooltip>
        </div>

        <div v-if="setting.layout !== 'top'" class="app-setting__switches app-setting__switches--spaced">
          <div class="app-setting__switch-row">
            <span>{{ t('layout.sidebarToneDark') }}</span>
            <el-switch
              :model-value="setting.sidebarTheme === 'dark'"
              @change="setSidebarTheme"
            />
          </div>
        </div>
      </section>

      <el-divider />

      <section class="app-setting__section">
        <h3 class="app-setting__title">{{ t('layout.settingLayoutTitle') }}</h3>
        <div class="app-setting__choices app-setting__choices--layout">
          <button
            v-for="item in layoutOptions"
            :key="item.value"
            type="button"
            class="app-setting__choice"
            :class="{ 'is-active': setting.layout === item.value }"
            :aria-label="item.label"
            :aria-pressed="setting.layout === item.value"
            @click="setLayout(item.value)"
          >
            <span
              class="app-setting__layout-preview"
              :class="`app-setting__layout-preview--${item.value}`"
            >
              <i class="app-setting__layout-header" />
              <i class="app-setting__layout-sidebar" />
              <i class="app-setting__layout-content" />
              <el-icon v-if="setting.layout === item.value" class="app-setting__check">
                <Check />
              </el-icon>
            </span>
            <span class="app-setting__choice-label">{{ item.label }}</span>
          </button>
        </div>
      </section>

      <el-divider />

      <section class="app-setting__section">
        <h3 class="app-setting__title">{{ t('layout.settingWidthTitle') }}</h3>
        <el-segmented
          :model-value="setting.contentWidth"
          :options="contentWidthOptions"
          block
          @change="setContentWidth"
        />
      </section>

      <el-divider />

      <section class="app-setting__section">
        <h3 class="app-setting__title">{{ t('layout.settingDisplayTitle') }}</h3>
        <div class="app-setting__switches">
          <div v-for="item in displayOptions" :key="item.key" class="app-setting__switch-row">
            <span>{{ item.label }}</span>
            <el-switch
              :model-value="setting[item.key]"
              @change="value => updateSetting(item.key, value)"
            />
          </div>
        </div>
      </section>

      <el-divider />

      <section class="app-setting__section">
        <h3 class="app-setting__title">{{ t('layout.settingToolTitle') }}</h3>
        <div class="app-setting__switches">
          <div v-for="item in toolOptions" :key="item.key" class="app-setting__switch-row">
            <span>{{ item.label }}</span>
            <el-switch
              :model-value="setting[item.key]"
              @change="value => updateSetting(item.key, value)"
            />
          </div>
        </div>
      </section>

    </div>
    <template #footer>
      <el-button class="app-setting__reset-btn" :icon="RefreshLeft" @click="resetSetting">
        {{ t('layout.settingReset') }}
      </el-button>
    </template>
  </detail-drawer>
</template>

<script setup lang="ts">
import { computed, ref } from 'vue';
import { useI18n } from 'vue-i18n';
import { storeToRefs } from 'pinia';
import { Check, RefreshLeft, Setting } from '@element-plus/icons-vue';
import { ElMessage } from 'element-plus';
import DetailDrawer from '@/components/detail-drawer/main.vue';
import { useCommonStore } from '@/store/common';
import { useSiteConfigStore } from '@/store/siteConfig';
import {
  applyTheme,
  normalizePrimaryColor,
  primaryColorOptions,
  resolvePresetPreviewColor,
  type PrimaryColorOption,
} from '@/utils/theme';
import type { ContentWidthMode, LayoutMode, SidebarThemeMode, ThemeMode } from '@/types/setting';

type BooleanSettingKey = 'tag' | 'collapse' | 'search' | 'fullscreen' | 'lock' | 'debug';

interface SettingOption {
  label: string;
  key: BooleanSettingKey;
}

withDefaults(
  defineProps<{
    triggerMode?: 'inline';
  }>(),
  {
    triggerMode: 'inline',
  }
);

const { t } = useI18n();
const commonStore = useCommonStore();
const siteConfigStore = useSiteConfigStore();
const { setting } = storeToRefs(commonStore);
const show = ref(false);

const themeMode = computed<ThemeMode>(() => setting.value.theme);
const normalizedColorPrimary = computed(() => normalizePrimaryColor(setting.value.colorPrimary));
const isPrimaryColorActive = (item: PrimaryColorOption) =>
  normalizedColorPrimary.value === item.value || normalizedColorPrimary.value === item.darkValue;

const themeOptions = computed<Array<{ label: string; value: ThemeMode }>>(() => [
  { label: t('layout.themeLight'), value: 'light' },
  { label: t('layout.themeDark'), value: 'dark' },
  { label: t('layout.themeSystem'), value: 'system' },
]);

const layoutOptions = computed<Array<{ label: string; value: LayoutMode }>>(() => [
  { label: t('layout.layoutSide'), value: 'side' },
  { label: t('layout.layoutTop'), value: 'top' },
  { label: t('layout.layoutMix'), value: 'mix' },
]);

const contentWidthOptions = computed<Array<{ label: string; value: ContentWidthMode }>>(() => [
  { label: t('layout.widthFluid'), value: 'fluid' },
  { label: t('layout.widthFixed'), value: 'fixed' },
]);

const displayOptions = computed<SettingOption[]>(() => [
  { label: t('layout.displayTag'), key: 'tag' },
  { label: t('layout.displayCollapse'), key: 'collapse' },
  { label: t('layout.displaySearch'), key: 'search' },
]);

const toolOptions = computed<SettingOption[]>(() => [
  { label: t('layout.toolLock'), key: 'lock' },
  { label: t('layout.toolDebug'), key: 'debug' },
]);

const setThemeMode = (mode: ThemeMode) => {
  commonStore.setSetting({ theme: mode });
  applyTheme(setting.value, { transition: true });
};

const setPrimaryColor = (colorPrimary: string) => {
  commonStore.setSetting({ colorPrimary });
  applyTheme(setting.value, { transition: true });
};

const setSidebarTheme = (enabled: string | number | boolean) => {
  const sidebarTheme: SidebarThemeMode = enabled ? 'dark' : 'auto';
  commonStore.setSetting({ sidebarTheme });
  applyTheme(setting.value, { transition: true });
};

const setLayout = (layout: LayoutMode) => {
  commonStore.setLayout(layout);
  applyTheme(setting.value);
};

const setContentWidth = (contentWidth: string | number | boolean) => {
  if (contentWidth !== 'fluid' && contentWidth !== 'fixed') return;
  commonStore.setSetting({ contentWidth });
};

const updateSetting = (key: BooleanSettingKey, value: string | number | boolean) => {
  commonStore.setSetting({ [key]: Boolean(value) });
};

const resetSetting = () => {
  commonStore.applyTenantDefaultAppearance(siteConfigStore.appearance);
  commonStore.resetSetting();
  applyTheme(setting.value, { transition: true });
  ElMessage.success(t('layout.settingResetSuccess'));
};
</script>

<style lang="scss">
.app-setting-trigger {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  flex: 0 0 auto;
  width: 100%;
  height: 100%;
  margin: 0;
  padding: 0;
  color: inherit;
  font-size: inherit;
  background: transparent;
  border: 0;
  border-radius: inherit;
  cursor: pointer;
  transition:
    color var(--saber-motion-fast),
    background-color var(--saber-motion-fast);

  &:hover {
    color: inherit;
    background-color: transparent;
  }

  &:focus-visible {
    outline: none;
    box-shadow: var(--saber-focus-ring);
  }
}

.app-setting__reset-btn {
  width: 100%;
}

.app-setting {
  min-height: 100%;
  padding: var(--saber-space-5);
  box-sizing: border-box;
  color: var(--saber-text-primary);

  .el-divider {
    margin: var(--saber-space-6) 0;
    border-color: var(--saber-border);
  }

  &__title {
    margin: 0 0 var(--saber-space-4);
    font-size: 14px;
    font-weight: 600;
    line-height: 22px;
    letter-spacing: 0;

    &--spaced {
      margin-top: var(--saber-space-5);
    }
  }

  &__choices {
    display: grid;
    grid-template-columns: repeat(3, minmax(0, 1fr));
    gap: var(--saber-space-3);
  }

  &__choice {
    position: relative;
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: var(--saber-space-2);
    width: 100%;
    padding: 0;
    background: transparent;
    border: 0;
    border-radius: var(--saber-radius-xs);
    cursor: pointer;
    transition: transform var(--saber-motion-fast);

    &:hover {
      transform: translateY(-1px);
    }

    &.is-active {
      .app-setting__theme-preview,
      .app-setting__layout-preview {
        outline: 2px solid var(--el-color-primary);
        outline-offset: 2px;
      }

      .app-setting__choice-label {
        color: var(--saber-accent-text);
        font-weight: 600;
      }
    }
  }

  &__choice-label {
    color: var(--saber-text-secondary);
    font-size: var(--saber-font-size-xs);
    line-height: var(--saber-line-height-tight);
    text-align: center;
  }

  &__check {
    position: absolute;
    right: 4px;
    bottom: 4px;
    color: var(--saber-accent-text);
    font-size: 15px;
  }

  &__theme-preview,
  &__layout-preview {
    position: relative;
    display: block;
    width: 56px;
    height: 44px;
    overflow: hidden;
    background: var(--saber-preview-light-bg);
    border-radius: var(--saber-radius-xs);
    box-shadow: var(--saber-shadow-popover);
  }

  &__theme-preview {
    &--light {
      background: var(--saber-preview-light-bg);

      .app-setting__theme-sidebar,
      .app-setting__theme-header {
        background: var(--saber-preview-light-surface);
      }

      .app-setting__theme-sidebar {
        border-right: 1px solid var(--saber-preview-light-border);
      }

      .app-setting__theme-header {
        border-bottom: 1px solid var(--saber-preview-light-border);
      }

      .app-setting__theme-content {
        background: var(--saber-preview-light-surface);
      }
    }

    &--dark {
      background: var(--saber-preview-dark-bg);

      .app-setting__theme-sidebar {
        background: var(--saber-preview-dark-surface);
      }

      .app-setting__theme-header {
        background: var(--saber-preview-dark-header);
      }

      .app-setting__theme-content {
        background: var(--saber-preview-dark-card);
      }
    }

    &--system {
      background: var(--saber-preview-system-bg);

      .app-setting__theme-sidebar {
        background: var(--saber-sidebar-bg);
        border-right: 1px solid var(--saber-border);
      }

      .app-setting__theme-header {
        background: var(--saber-header-bg);
        border-bottom: 1px solid var(--saber-border);
      }

      .app-setting__theme-content {
        background: var(--saber-surface);
        border: 1px solid var(--saber-border);
      }
    }
  }

  &__theme-sidebar,
  &__theme-header,
  &__theme-content,
  &__layout-header,
  &__layout-sidebar,
  &__layout-content {
    position: absolute;
    display: block;
  }

  &__theme-sidebar {
    top: 0;
    bottom: 0;
    left: 0;
    width: 24%;
  }

  &__theme-header {
    top: 0;
    right: 0;
    left: 24%;
    height: 20%;
  }

  &__theme-content {
    top: 30%;
    right: 8%;
    bottom: 10%;
    left: 32%;
    border-radius: var(--saber-radius-xs);
  }

  &__layout-preview {
    background: var(--saber-page-bg);
  }

  &__swatches {
    display: flex;
    flex-wrap: wrap;
    gap: var(--saber-space-2);
  }

  &__swatch {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    width: 24px;
    height: 24px;
    padding: 0;
    color: var(--saber-text-on-primary);
    background: var(--swatch-color);
    border: 0;
    border-radius: var(--saber-radius-xs);
    cursor: pointer;
    transition: transform 0.2s, box-shadow 0.2s;

    &:hover {
      transform: translateY(-1px);
    }

    &.is-active {
      color: var(--saber-text-on-primary);
      box-shadow: 0 0 0 2px var(--saber-surface), 0 0 0 4px var(--swatch-color);
    }
  }

  &__layout-header {
    top: 0;
    right: 0;
    left: 0;
    height: 14px;
    background: var(--saber-header-bg);
    border-bottom: 1px solid var(--saber-border);
  }

  &__layout-sidebar {
    top: 0;
    bottom: 0;
    left: 0;
    width: 20px;
    background: var(--saber-sidebar-bg);
    border-right: 1px solid var(--saber-border);
  }

  &__layout-content {
    top: 24px;
    right: 8px;
    bottom: 8px;
    left: 29px;
    background: var(--saber-surface);
    border-radius: var(--saber-radius-xs);
  }

  &__layout-preview--side {
    .app-setting__layout-header {
      display: none;
    }

    .app-setting__layout-sidebar {
      top: 0;
    }

    .app-setting__layout-content {
      top: 8px;
    }
  }

  &__layout-preview--top {
    .app-setting__layout-header {
      z-index: 1;
      height: 18px;
      background: var(--saber-header-bg);
      border-bottom: 1px solid var(--saber-border);
    }

    .app-setting__layout-sidebar {
      display: none;
    }

    .app-setting__layout-content {
      top: 27px;
      left: 8px;
    }
  }

  &__layout-preview--mix {
    .app-setting__layout-header {
      z-index: 2;
      height: 16px;
      background: var(--saber-header-bg);
      border-bottom: 1px solid var(--saber-border);
    }

    .app-setting__layout-sidebar {
      top: 16px;
      width: 18px;
      background: var(--saber-sidebar-bg);
      border-right: 1px solid var(--saber-border);
    }

    .app-setting__layout-content {
      top: 25px;
      left: 27px;
    }
  }

  &__switches {
    display: grid;
    gap: var(--saber-space-4);

    &--spaced {
      margin-top: var(--saber-space-4);
      padding-top: var(--saber-space-4);
      border-top: 1px solid var(--saber-border);
    }
  }

  &__switch-row {
    display: flex;
    align-items: center;
    justify-content: space-between;
    min-height: 24px;
    font-size: 14px;
  }
}
</style>
