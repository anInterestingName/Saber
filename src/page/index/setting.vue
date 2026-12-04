<template>
  <el-button
    ref="triggerRef"
    class="app-setting-trigger"
    :class="[
      `app-setting-trigger--${triggerMode}`,
      {
        'is-dragging': isDragging,
        'is-snapping': isSnapping,
        'is-snapped-left': snappedSide === 'left',
      },
    ]"
    :style="floatingStyle"
    :type="isFloating ? 'primary' : undefined"
    :text="!isFloating"
    :circle="!isFloating"
    :icon="Setting"
    :aria-label="t('layout.settingTriggerAria')"
    @pointerdown="handlePointerDown"
    @pointermove="handlePointerMove"
    @pointerup="handlePointerUp"
    @pointercancel="handlePointerUp"
    @click="handleTriggerClick"
  />

  <detail-drawer
    v-model="show"
    class="app-setting-drawer"
    :title="t('layout.settingTitle')"
    size="320px"
    padding="none"
  >
    <div class="app-setting">
      <section class="app-setting__section">
        <h3 class="app-setting__title">{{ t('layout.settingStyleTitle') }}</h3>
        <div class="app-setting__choices app-setting__choices--theme">
          <el-tooltip
            v-for="item in themeOptions"
            :key="item.value"
            :content="item.label"
            placement="top"
          >
            <button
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
            </button>
          </el-tooltip>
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
              :class="{ 'is-active': setting.colorPrimary === item.value }"
              :style="{ '--swatch-color': item.value }"
              :aria-label="t(item.labelKey)"
              :aria-pressed="setting.colorPrimary === item.value"
              @click="setPrimaryColor(item.value)"
            >
              <el-icon v-if="setting.colorPrimary === item.value"><Check /></el-icon>
            </button>
          </el-tooltip>
        </div>
      </section>

      <el-divider />

      <section class="app-setting__section">
        <h3 class="app-setting__title">{{ t('layout.settingLayoutTitle') }}</h3>
        <div class="app-setting__choices app-setting__choices--layout">
          <el-tooltip
            v-for="item in layoutOptions"
            :key="item.value"
            :content="item.label"
            placement="top"
          >
            <button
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
            </button>
          </el-tooltip>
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
import { computed, onBeforeUnmount, onMounted, ref } from 'vue';
import { useI18n } from 'vue-i18n';
import { storeToRefs } from 'pinia';
import { Check, RefreshLeft, Setting } from '@element-plus/icons-vue';
import { ElMessage } from 'element-plus';
import DetailDrawer from '@/components/detail-drawer/main.vue';
import { useCommonStore } from '@/store/common';
import { applyTheme, primaryColorOptions } from '@/utils/theme';
import type { ContentWidthMode, LayoutMode, ThemeMode } from '@/types/setting';

type BooleanSettingKey = 'tag' | 'collapse' | 'search' | 'fullscreen' | 'lock' | 'debug';

interface SettingOption {
  label: string;
  key: BooleanSettingKey;
}

const props = withDefaults(
  defineProps<{
    triggerMode?: 'floating' | 'inline';
  }>(),
  {
    triggerMode: 'floating',
  }
);

const { t } = useI18n();
const commonStore = useCommonStore();
const { setting } = storeToRefs(commonStore);
const show = ref(false);

const triggerMode = computed(() => props.triggerMode);
const isFloating = computed(() => triggerMode.value === 'floating');
const themeMode = computed<ThemeMode>(() => setting.value.theme);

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
  applyTheme(setting.value);
};

const setPrimaryColor = (colorPrimary: string) => {
  commonStore.setSetting({ colorPrimary });
  applyTheme(setting.value);
};

const setLayout = (layout: LayoutMode) => {
  commonStore.setLayout(layout);
};

const setContentWidth = (contentWidth: string | number | boolean) => {
  if (contentWidth !== 'fluid' && contentWidth !== 'fixed') return;
  commonStore.setSetting({ contentWidth });
};

const updateSetting = (key: BooleanSettingKey, value: string | number | boolean) => {
  commonStore.setSetting({ [key]: Boolean(value) });
};

const resetSetting = () => {
  commonStore.resetSetting();
  applyTheme(setting.value);
  ElMessage.success(t('layout.settingResetSuccess'));
};

// 悬浮触发器支持拖拽并自动吸附到最近的左右边缘，吸附后保持完整可见、不做隐藏
const DRAG_THRESHOLD = 4;
const SNAP_DURATION = 220;
const triggerRef = ref<{ $el?: HTMLElement } | null>(null);
const customPosition = ref(false);
const isDragging = ref(false);
const isSnapping = ref(false);
const snappedSide = ref<'left' | 'right'>('right');
const position = ref({ x: 0, y: 0 });
let snapTimer = 0;
let dragOrigin = { x: 0, y: 0, pointerX: 0, pointerY: 0 };
let dragMoved = false;
let dragEndedAt = 0;

const triggerElement = () => triggerRef.value?.$el;
const triggerSize = () => {
  const el = triggerElement();
  return { width: el?.offsetWidth || 44, height: el?.offsetHeight || 44 };
};

const floatingStyle = computed(() => {
  if (!isFloating.value || !customPosition.value) return undefined;
  return {
    left: `${position.value.x}px`,
    top: `${position.value.y}px`,
    right: 'auto',
    transform: 'none',
  };
});

const clampToViewport = (x: number, y: number) => {
  const { width, height } = triggerSize();
  return {
    x: Math.min(Math.max(x, 0), Math.max(window.innerWidth - width, 0)),
    y: Math.min(Math.max(y, 0), Math.max(window.innerHeight - height, 0)),
  };
};

// 吸附到最近的左右边缘；水平方向保持完整可见，纵向限制在视口内
const snapToNearestEdge = () => {
  const { width, height } = triggerSize();
  const centerX = position.value.x + width / 2;
  snappedSide.value = centerX < window.innerWidth / 2 ? 'left' : 'right';
  const target = snappedSide.value === 'left' ? 0 : Math.max(window.innerWidth - width, 0);
  const targetY = Math.min(Math.max(position.value.y, 0), Math.max(window.innerHeight - height, 0));

  isSnapping.value = true;
  position.value = { x: target, y: targetY };
  window.clearTimeout(snapTimer);
  snapTimer = window.setTimeout(() => {
    isSnapping.value = false;
  }, SNAP_DURATION);
};

const handlePointerDown = (event: PointerEvent) => {
  if (!isFloating.value) return;
  const el = triggerElement();
  if (el && !customPosition.value) {
    // 首次拖拽时把当前的 CSS 定位换算成绝对坐标，避免起手跳动
    const rect = el.getBoundingClientRect();
    position.value = { x: rect.left, y: rect.top };
    snappedSide.value = rect.left + rect.width / 2 < window.innerWidth / 2 ? 'left' : 'right';
    customPosition.value = true;
  }
  el?.setPointerCapture?.(event.pointerId);
  dragMoved = false;
  isSnapping.value = false;
  isDragging.value = true;
  dragOrigin = {
    x: position.value.x,
    y: position.value.y,
    pointerX: event.clientX,
    pointerY: event.clientY,
  };
};

const handlePointerMove = (event: PointerEvent) => {
  if (!isDragging.value) return;
  const dx = event.clientX - dragOrigin.pointerX;
  const dy = event.clientY - dragOrigin.pointerY;
  if (!dragMoved && Math.abs(dx) + Math.abs(dy) < DRAG_THRESHOLD) return;
  dragMoved = true;
  position.value = clampToViewport(dragOrigin.x + dx, dragOrigin.y + dy);
};

const handlePointerUp = (event: PointerEvent) => {
  if (!isDragging.value) return;
  isDragging.value = false;
  triggerElement()?.releasePointerCapture?.(event.pointerId);
  if (dragMoved) {
    dragEndedAt = Date.now();
    snapToNearestEdge();
  }
};

// 拖拽结束紧接着触发的 click 不打开抽屉（用时间窗判断，避免重复派发导致误开）
const handleTriggerClick = () => {
  if (Date.now() - dragEndedAt < 300) return;
  show.value = true;
};

const handleViewportResize = () => {
  if (!isFloating.value || !customPosition.value) return;
  const { width, height } = triggerSize();
  position.value = {
    x: snappedSide.value === 'left' ? 0 : Math.max(window.innerWidth - width, 0),
    y: Math.min(Math.max(position.value.y, 0), Math.max(window.innerHeight - height, 0)),
  };
};

onMounted(() => window.addEventListener('resize', handleViewportResize));
onBeforeUnmount(() => {
  window.removeEventListener('resize', handleViewportResize);
  window.clearTimeout(snapTimer);
});
</script>

<style lang="scss">
.app-setting-trigger {
  flex: 0 0 auto;
  transition: color 0.2s, background-color 0.2s;

  &--floating {
    position: fixed;
    // 中心点落在视口高度 40% 处（略高于正中），比原来上移一档；拖拽后改为内联 left/top 定位
    top: 40%;
    right: 0;
    z-index: 2048;
    transform: translateY(-50%);
    // 边长取视口高度的 4.8%，限制在 44px（点击可达性下限）到 56px（不与主操作抢视觉）
    width: clamp(44px, 4.8vh, 56px);
    height: clamp(44px, 4.8vh, 56px);
    font-size: clamp(17px, 1.9vh, 21px);
    border-radius: var(--saber-radius-control) 0 0 var(--saber-radius-control);
    box-shadow: var(--saber-shadow-popover);
    cursor: grab;
    touch-action: none;
    user-select: none;

    .el-icon {
      font-size: inherit;
    }

    &.is-dragging {
      cursor: grabbing;
    }

    // 吸附动作本身带过渡，拖拽过程中不加过渡以免跟手延迟
    &.is-snapping {
      transition: left 220ms var(--saber-nav-ease), top 220ms var(--saber-nav-ease);
    }

    // 吸附到左侧时圆角镜像
    &.is-snapped-left {
      border-radius: 0 var(--saber-radius-control) var(--saber-radius-control) 0;
    }
  }

  &--inline {
    width: 100%;
    height: 100%;
    margin-left: 0;
    padding: 0;
    color: inherit;
    font-size: 16px;
    background: transparent;
    border: 0;

    &:hover,
    &:focus-visible {
      color: var(--el-color-primary);
      background-color: transparent;
    }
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
    display: flex;
    flex-wrap: wrap;
    gap: var(--saber-space-3);
  }

  &__choice {
    position: relative;
    width: 56px;
    padding: 0;
    background: transparent;
    border: 0;
    border-radius: var(--saber-radius-xs);
    cursor: pointer;
    transition: transform 0.2s;

    &:hover {
      transform: translateY(-1px);
    }
  }

  &__check {
    position: absolute;
    right: 4px;
    bottom: 4px;
    color: var(--el-color-primary);
    font-size: 15px;
  }

  &__theme-preview,
  &__layout-preview {
    position: relative;
    display: block;
    width: 56px;
    height: 44px;
    overflow: hidden;
    background: #f5f5f5;
    border-radius: var(--saber-radius-xs);
    box-shadow: var(--saber-shadow-popover);
  }

  &__theme-preview {
    &--light {
      background: #f5f5f5;

      .app-setting__theme-sidebar,
      .app-setting__theme-header {
        background: #ffffff;
      }

      .app-setting__theme-sidebar {
        border-right: 1px solid #e5e7eb;
      }

      .app-setting__theme-header {
        border-bottom: 1px solid #e5e7eb;
      }

      .app-setting__theme-content {
        background: #ffffff;
      }
    }

    &--dark {
      background: #0f1115;

      .app-setting__theme-sidebar {
        background: #171a21;
      }

      .app-setting__theme-header {
        background: #1d2028;
      }

      .app-setting__theme-content {
        background: #242832;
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
    color: var(--saber-text-on-accent);
    background: var(--swatch-color);
    border: 0;
    border-radius: var(--saber-radius-xs);
    cursor: pointer;
    transition: transform 0.2s, box-shadow 0.2s;

    &:hover {
      transform: translateY(-1px);
    }

    &.is-active {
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
