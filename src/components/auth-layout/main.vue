<template>
  <div class="auth-shell" :class="{ 'is-dark': isDark }">
    <header class="auth-topbar">
      <div class="auth-toolbar">
        <top-lang show-label />
        <span class="auth-toolbar__divider" />
        <el-popover placement="bottom-end" :width="228" trigger="click">
          <template #reference>
            <button
              class="auth-toolbar__button"
              type="button"
              :aria-label="t('login.themeColorAria')"
              :title="t('login.themeColorAria')"
            >
              <span
                class="auth-toolbar__color-dot"
                :style="{ '--swatch-color': resolvePresetPreviewColor(setting.colorPrimary, setting.theme) }"
              />
            </button>
          </template>
          <div class="auth-color-popover">
            <div class="auth-color-popover__title">{{ t('login.themeColorLabel') }}</div>
            <div class="auth-color-popover__swatches">
              <el-tooltip
                v-for="item in primaryColorOptions"
                :key="item.value"
                :content="t(item.labelKey)"
                placement="top"
              >
                <button
                  type="button"
                  class="auth-color-popover__swatch"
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
          </div>
        </el-popover>
        <span class="auth-toolbar__divider" />
        <button
          class="auth-toolbar__button"
          type="button"
          :aria-label="t(isDark ? 'login.switchToLight' : 'login.switchToDark')"
          :title="t(isDark ? 'login.switchToLight' : 'login.switchToDark')"
          @click="toggleTheme"
        >
          <el-icon><Sunny v-if="isDark" /><Moon v-else /></el-icon>
        </button>
      </div>
    </header>

    <div class="auth-stage">
      <div class="auth-float-card">
        <section class="auth-visual" :aria-label="t('login.brandWorkspace')">
          <img class="auth-visual__image" :src="gildedDunesUrl" alt="" aria-hidden="true" />
          <div class="auth-visual__scrim" aria-hidden="true" />

          <div class="auth-visual__header">
            <div class="auth-brand">
              <div class="auth-brand__badge">
                <brand-mark class="auth-brand__mark" />
              </div>
              <div class="auth-brand__text">
                <strong>{{ t('login.brandShortName') }}</strong>
                <span class="auth-brand__eyebrow">STARATLAS</span>
              </div>
            </div>
          </div>

          <div class="auth-visual__body">
            <div class="auth-visual__copy">
              <h2>
                {{ t('login.brandHeadlineTop') }}<br />{{ t('login.brandHeadlineBottom') }}
              </h2>
              <p>{{ t('login.brandDescription') }}</p>
            </div>
            <ul class="auth-pills">
              <li v-for="capability in capabilities" :key="capability">
                <span class="auth-pills__dot" aria-hidden="true" />
                <span>{{ t(capability) }}</span>
              </li>
            </ul>
          </div>
        </section>

        <main class="auth-panel">
          <div class="auth-panel__inner">
            <slot />
          </div>
        </main>
      </div>

      <footer class="auth-footer">
        <div class="auth-footer__meta">
          <span class="auth-footer__access">
            <el-icon><CircleCheck /></el-icon>
            <span>{{ t('login.workspaceAccess') }}</span>
          </span>
          <span aria-hidden="true">·</span>
          <span>{{ t('login.brandWorkspace') }} © {{ currentYear }}</span>
        </div>
      </footer>
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed, onMounted } from 'vue';
import { Check, CircleCheck, Moon, Sunny } from '@element-plus/icons-vue';
import { useI18n } from 'vue-i18n';
import { storeToRefs } from 'pinia';
import BrandMark from '@/components/brand-mark/main.vue';
import topLang from '@/page/index/top/top-lang.vue';
import { useCommonStore } from '@/store/common';
import {
  applyTheme,
  normalizePrimaryColor,
  primaryColorOptions,
  resolvePresetPreviewColor,
  resolveThemeMode,
  type PrimaryColorOption,
} from '@/utils/theme';
import type { ThemeMode } from '@/types/setting';

const commonStore = useCommonStore();
const { setting } = storeToRefs(commonStore);
const { t } = useI18n();
const currentYear = new Date().getFullYear();
const isDark = computed(() => resolveThemeMode(setting.value.theme) === 'dark');
const normalizedColorPrimary = computed(() => normalizePrimaryColor(setting.value.colorPrimary));
const isPrimaryColorActive = (item: PrimaryColorOption) =>
  normalizedColorPrimary.value === item.value || normalizedColorPrimary.value === item.darkValue;
const gildedDunesUrl = `${import.meta.env?.BASE_URL || '/'}img/auth-gilded-dunes.jpg`;
const capabilities = ['login.brandDesk', 'login.brandSystem', 'login.brandResource'] as const;

const setThemeMode = (theme: ThemeMode) => {
  commonStore.setSetting({ theme });
  applyTheme(setting.value, { transition: true });
};

const setPrimaryColor = (colorPrimary: string) => {
  commonStore.setSetting({ colorPrimary });
  applyTheme(setting.value, { transition: true });
};

const toggleTheme = () => {
  setThemeMode(isDark.value ? 'light' : 'dark');
};

onMounted(() => {
  applyTheme(setting.value);
});
</script>
