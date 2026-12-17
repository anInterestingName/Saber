<template>
  <section class="page-container" :class="`page-container--${layout}`">
    <header v-if="hasHeader" class="page-container__header">
      <div v-if="showBreadcrumb && hasBreadcrumb" class="page-container__breadcrumb">
        <slot name="breadcrumb">
          <el-breadcrumb separator="/">
            <el-breadcrumb-item v-for="item in breadcrumbs" :key="item.key" :to="item.to">
              {{ item.label }}
            </el-breadcrumb-item>
          </el-breadcrumb>
        </slot>
      </div>
      <div v-else-if="resolvedEyebrow" class="page-container__eyebrow">
        {{ resolvedEyebrow }}
      </div>

      <div class="page-container__heading">
        <div class="page-container__summary">
          <div
            v-if="resolvedTitle || $slots.title || $slots.status"
            class="page-container__title-row"
          >
            <slot name="title">
              <h1 v-if="resolvedTitle" class="page-container__title">{{ resolvedTitle }}</h1>
            </slot>
            <div v-if="$slots.status" class="page-container__status">
              <slot name="status" />
            </div>
          </div>
          <p v-if="description" class="page-container__description">{{ description }}</p>
        </div>
        <div v-if="$slots.actions" class="page-container__actions">
          <slot name="actions" />
        </div>
      </div>

      <div v-if="$slots.tabs" class="page-container__tabs">
        <slot name="tabs" />
      </div>
    </header>

    <div
      class="page-container__content"
      :class="{ 'page-container__content--padded': contentPadding }"
    >
      <slot />
    </div>
  </section>
</template>

<script setup lang="ts">
import { computed, useSlots } from 'vue';
import { useI18n } from 'vue-i18n';
import { getActivePinia } from 'pinia';
import { useRoute } from 'vue-router';
import type { RouteRecordNameGeneric } from 'vue-router';
import { useUserStore } from '@/store/user';
import type { MenuItem } from '@/types/menu';
import type { PageLayout } from '@/types/page';

interface PageContainerProps {
  layout?: PageLayout;
  title?: string;
  eyebrow?: string;
  description?: string;
  showBreadcrumb?: boolean;
  contentPadding?: boolean;
}

interface BreadcrumbItem {
  key: string;
  label: string;
  to?: string;
}

const props = withDefaults(defineProps<PageContainerProps>(), {
  layout: 'workspace',
  title: undefined,
  eyebrow: undefined,
  description: undefined,
  showBreadcrumb: true,
  contentPadding: false,
});

const route = useRoute();
const slots = useSlots();
const { t, te } = useI18n();

const getI18nKey = (meta?: object) => {
  if (!meta || !('i18n' in meta) || typeof meta.i18n !== 'string') return undefined;
  return meta.i18n;
};

const resolveRouteLabel = (name: RouteRecordNameGeneric | null | undefined, i18nKey?: string) => {
  if (i18nKey && te(`route.${i18nKey}`)) return t(`route.${i18nKey}`);
  const raw = String(name ?? '')
    .split(',')[0]
    .trim();
  return raw.startsWith('menu-shell:') ? '' : raw;
};

const normalizePath = (value?: string) => {
  const trimmed = value?.trim() ?? '';
  if (!trimmed) return '';
  return trimmed.length > 1 ? trimmed.replace(/\/+$/, '') : trimmed;
};

const findMenuAncestors = (
  items: MenuItem[],
  targetPath: string,
  ancestors: MenuItem[] = []
): MenuItem[] | null => {
  for (const item of items) {
    if (normalizePath(item.path) === targetPath) {
      return ancestors;
    }
    if (item.children?.length) {
      const found = findMenuAncestors(item.children, targetPath, [...ancestors, item]);
      if (found) return found;
    }
  }
  return null;
};

const resolveMenuNodeLabel = (node: MenuItem) => {
  const i18nKey = node.meta?.i18n;
  if (i18nKey && te(`route.${i18nKey}`)) return t(`route.${i18nKey}`);
  return String(node.name ?? '')
    .split(',')[0]
    .trim();
};

const dedupeAdjacentLabels = (labels: string[]) =>
  labels.filter((label, index) => label !== labels[index - 1]);

const menuItems = computed<MenuItem[]>(() => {
  if (!getActivePinia()) return [];
  const userStore = useUserStore();
  return userStore.menuAll?.length ? userStore.menuAll : userStore.menu ?? [];
});

const resolvedTitle = computed(() => {
  if (props.title) return props.title;
  const queryTitle = Array.isArray(route.query?.name) ? route.query.name[0] : route.query?.name;
  return queryTitle || resolveRouteLabel(route.name, getI18nKey(route.meta));
});

const breadcrumbs = computed<BreadcrumbItem[]>(() => {
  const items = (route.matched ?? [])
    .map((record, index) => ({
      key: `${record.path}-${index}`,
      label: resolveRouteLabel(record.name, getI18nKey(record.meta)),
      to:
        record.path &&
        !record.path.includes(':') &&
        (Boolean(record.redirect) || record.children.length > 0)
          ? record.path
          : undefined,
    }))
    .filter(item => item.label);

  const deduped = items.filter((item, index) => item.label !== items[index - 1]?.label);
  return deduped.map((item, index) => ({
    ...item,
    to: index < deduped.length - 1 && item.to !== route.path ? item.to : undefined,
  }));
});

const resolvedEyebrow = computed(() => {
  if (props.eyebrow !== undefined) return props.eyebrow.trim();
  const titleText = String(resolvedTitle.value ?? '').trim();
  const targetPath = normalizePath(route.path);
  const ancestors = targetPath ? findMenuAncestors(menuItems.value, targetPath) : null;
  if (ancestors && ancestors.length > 0) {
    const labels = dedupeAdjacentLabels(
      ancestors.map(resolveMenuNodeLabel).filter(label => Boolean(label) && label !== titleText)
    );
    if (labels.length > 0) return labels.join(' / ');
  }
  const matchedLabels = dedupeAdjacentLabels(
    breadcrumbs.value
      .slice(0, -1)
      .map(item => item.label.trim())
      .filter(label => Boolean(label) && label !== titleText)
  );
  return matchedLabels.join(' / ');
});

const hasBreadcrumb = computed(() => Boolean(slots.breadcrumb) || breadcrumbs.value.length > 1);
const hasHeader = computed(
  () =>
    (props.showBreadcrumb && hasBreadcrumb.value) ||
    Boolean(
      resolvedEyebrow.value ||
        resolvedTitle.value ||
        props.description ||
        slots.title ||
        slots.status ||
        slots.actions ||
        slots.tabs
    )
);
</script>

<style scoped lang="scss">
.page-container {
  width: 100%;
  min-width: 0;
}

.page-container--immersive {
  min-height: 100%;
}

.page-container__header {
  margin-bottom: var(--saber-space-5);
  padding-bottom: var(--saber-space-4);
  border-bottom: 1px solid var(--saber-border);
  background: transparent;
}

.page-container__header:has(.page-container__tabs > *) {
  padding-bottom: 0;
}

.page-container__breadcrumb {
  margin-bottom: var(--saber-space-2);
}

.page-container__eyebrow {
  margin: 0 0 var(--saber-space-1);
  color: var(--saber-text-tertiary);
  font-size: var(--saber-font-size-xs);
  font-weight: 500;
  line-height: var(--saber-line-height-tight);
  letter-spacing: 0.01em;
}

.page-container__heading,
.page-container__title-row,
.page-container__actions,
.page-container__status {
  display: flex;
  min-width: 0;
  align-items: center;
}

.page-container__heading {
  align-items: flex-start;
  justify-content: space-between;
  gap: var(--saber-space-6);
}

.page-container__summary {
  min-width: 0;
}

.page-container__title-row {
  flex-wrap: wrap;
  gap: var(--saber-space-3);
  min-height: 30px;
}

.page-container__title {
  margin: 0;
  color: var(--saber-text-primary);
  font-size: 22px;
  font-weight: 650;
  line-height: 1.35;
  letter-spacing: var(--saber-tracking-display);
}

.page-container__description {
  max-width: 64ch;
  margin: var(--saber-space-1) 0 0;
  color: var(--saber-text-tertiary);
  font-size: var(--saber-font-size-sm);
  line-height: var(--saber-line-height-normal);
}

.page-container__actions {
  flex: 0 0 auto;
  justify-content: flex-end;
  flex-wrap: wrap;
  gap: var(--saber-space-2);

  :deep(.el-button + .el-button) {
    margin-left: 0;
  }
}

.page-container__tabs {
  margin-top: var(--saber-space-3);
  min-width: 0;

  &:empty {
    display: none;
  }

  :deep(.el-tabs__header) {
    margin-bottom: 0;
  }
}

.page-container__content {
  min-width: 0;
}

.page-container__header + .page-container__content {
  padding-top: 0;
}

.page-container__content--padded {
  padding: var(--saber-space-4);
}

@media (max-width: 767px) {
  .page-container__header {
    margin-bottom: var(--saber-space-4);
    padding-bottom: var(--saber-space-3);
  }

  .page-container__header:has(.page-container__tabs > *) {
    padding-bottom: 0;
  }

  .page-container__heading {
    align-items: flex-start;
    flex-direction: column;
    gap: var(--saber-space-3);
  }

  .page-container__actions {
    width: 100%;
    justify-content: flex-start;
  }
}
</style>
