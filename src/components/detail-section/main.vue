<template>
  <section
    class="detail-section"
    :class="[{ 'detail-section--divided': divided }, `detail-section--${variant}`]"
  >
    <header v-if="title || description || $slots.title" class="detail-section__header">
      <slot name="title">
        <h3 v-if="title" class="detail-section__title">{{ title }}</h3>
      </slot>
      <p v-if="description" class="detail-section__description">{{ description }}</p>
    </header>
    <dl class="detail-section__grid" :class="`detail-section__grid--${columns}`">
      <slot />
    </dl>
  </section>
</template>

<script setup lang="ts">
interface DetailSectionProps {
  title?: string;
  description?: string;
  columns?: 1 | 2 | 3;
  divided?: boolean;
  variant?: 'plain' | 'bordered';
}

withDefaults(defineProps<DetailSectionProps>(), {
  title: undefined,
  description: undefined,
  columns: 2,
  divided: true,
  variant: 'plain',
});
</script>

<style scoped lang="scss">
.detail-section {
  min-width: 0;
  container-type: inline-size;
}

.detail-section + .detail-section,
.detail-section--divided {
  margin-top: var(--saber-section-gap, var(--saber-space-6));
  padding-top: var(--saber-section-gap, var(--saber-space-6));
  border-top: 1px solid var(--saber-border);
}

.detail-section:first-child.detail-section--divided {
  margin-top: 0;
  padding-top: 0;
  border-top: 0;
}

.detail-section__header {
  margin-bottom: var(--saber-space-4);
}

.detail-section__title {
  margin: 0;
  color: var(--saber-text-primary);
  font-size: var(--saber-font-size-md);
  font-weight: 600;
  line-height: var(--saber-line-height-tight);
  letter-spacing: 0;
}

.detail-section__description {
  margin: var(--saber-space-1) 0 0;
  color: var(--saber-text-secondary);
  font-size: var(--saber-font-size-sm);
  line-height: var(--saber-line-height-normal);
}

.detail-section__grid {
  display: grid;
  padding: 0;
  margin: 0;
  column-gap: var(--saber-space-6);
  row-gap: var(--saber-space-1);
  grid-template-columns: minmax(0, 1fr);
}

.detail-section--bordered .detail-section__grid {
  gap: 0;
  border-top: 1px solid var(--saber-border);
  border-left: 1px solid var(--saber-border);
  border-radius: var(--saber-radius-control);
  background: var(--saber-surface);
  overflow: hidden;

  > :deep(.field-value) {
    padding: 0;
    gap: 0;
    border-right: 1px solid var(--saber-border);
    border-bottom: 1px solid var(--saber-border);
    grid-template-columns: minmax(120px, 30%) minmax(0, 1fr);
  }

  > :deep(.field-value > .field-value__label) {
    display: flex;
    align-items: center;
    padding: var(--saber-space-2) var(--saber-space-3);
    background: var(--saber-surface-muted);
    border-right: 1px solid var(--saber-border);
    font-size: var(--saber-font-size-xs);
  }

  > :deep(.field-value > .field-value__content) {
    align-items: center;
    padding: var(--saber-space-2) var(--saber-space-3);
    font-size: var(--saber-font-size-sm);
  }

  > :deep(.field-value.field-value--multiline > .field-value__label),
  > :deep(.field-value.field-value--multiline > .field-value__content) {
    align-items: flex-start;
  }
}

.detail-section--bordered .detail-section__grid--2,
.detail-section--bordered .detail-section__grid--3 {
  > :deep(.field-value) {
    grid-template-columns: 112px minmax(0, 1fr);
  }
}

.detail-section__grid--2 {
  grid-template-columns: repeat(2, minmax(0, 1fr));
}

.detail-section__grid--3 {
  grid-template-columns: repeat(3, minmax(0, 1fr));
}

@container (max-width: 760px) {
  .detail-section__grid--3 {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
}

@container (max-width: 520px) {
  .detail-section__grid--2,
  .detail-section__grid--3 {
    grid-template-columns: minmax(0, 1fr);
  }
}

@media (max-width: 479px) {
  .detail-section--bordered .detail-section__grid,
  .detail-section--bordered .detail-section__grid--2,
  .detail-section--bordered .detail-section__grid--3 {
    > :deep(.field-value) {
      grid-template-columns: minmax(0, 1fr);
    }

    > :deep(.field-value > .field-value__label) {
      border-right: 0;
      border-bottom: 1px solid var(--saber-border);
    }
  }
}
</style>
