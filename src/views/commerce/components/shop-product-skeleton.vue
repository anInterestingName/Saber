<template>
  <div
    class="shop-skeleton-shell"
    role="status"
    aria-busy="true"
    :aria-label="ariaLabel || undefined"
  >
    <div
      v-for="rowIndex in rowIndices"
      :key="rowIndex"
      class="shop-skeleton-grid"
      :class="{ 'shop-skeleton-grid--fade': rowIndex === 1 }"
    >
      <article
        v-for="(preset, colIndex) in CARD_PRESETS"
        :key="`${rowIndex}-${colIndex}`"
        class="shop-skeleton-card"
        :style="{ '--shop-skeleton-delay': `${preset.delayMs + rowIndex * 60}ms` }"
      >
        <div class="shop-skeleton-card__cover shop-skeleton-bone">
          <div v-if="showCoverBadges" class="shop-skeleton-card__cover-badges">
            <span class="shop-skeleton-card__cover-pill shop-skeleton-card__cover-pill--left" />
            <span
              v-if="preset.showRightBadge"
              class="shop-skeleton-card__cover-pill shop-skeleton-card__cover-pill--right"
            />
          </div>
        </div>

        <div class="shop-skeleton-card__body">
          <span
            class="shop-skeleton-card__category shop-skeleton-bone"
            :style="{ width: preset.categoryWidth }"
          />

          <div class="shop-skeleton-card__header">
            <span
              class="shop-skeleton-card__title shop-skeleton-bone"
              :style="{ width: preset.titleWidth }"
            />
            <span
              class="shop-skeleton-card__desc shop-skeleton-bone"
              :style="{ width: preset.descWidth }"
            />
          </div>

          <div class="shop-skeleton-card__tags">
            <span
              v-for="(tagWidth, tagIndex) in preset.tagWidths"
              :key="tagIndex"
              class="shop-skeleton-card__tag shop-skeleton-bone"
              :style="{ width: tagWidth }"
            />
          </div>

          <footer class="shop-skeleton-card__footer">
            <span
              class="shop-skeleton-card__price shop-skeleton-bone"
              :style="{ width: preset.priceWidth }"
            />
            <span class="shop-skeleton-card__btn shop-skeleton-bone" />
          </footer>
        </div>
      </article>
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed } from 'vue';

interface SkeletonCardPreset {
  delayMs: number;
  categoryWidth: string;
  titleWidth: string;
  descWidth: string;
  tagWidths: [string, string];
  priceWidth: string;
  showRightBadge: boolean;
}

const CARD_PRESETS: SkeletonCardPreset[] = [
  {
    delayMs: 0,
    categoryWidth: '34%',
    titleWidth: '78%',
    descWidth: '62%',
    tagWidths: ['54px', '68px'],
    priceWidth: '32%',
    showRightBadge: true,
  },
  {
    delayMs: 90,
    categoryWidth: '28%',
    titleWidth: '64%',
    descWidth: '74%',
    tagWidths: ['64px', '48px'],
    priceWidth: '28%',
    showRightBadge: false,
  },
  {
    delayMs: 180,
    categoryWidth: '38%',
    titleWidth: '86%',
    descWidth: '56%',
    tagWidths: ['50px', '72px'],
    priceWidth: '36%',
    showRightBadge: true,
  },
  {
    delayMs: 270,
    categoryWidth: '30%',
    titleWidth: '70%',
    descWidth: '66%',
    tagWidths: ['60px', '56px'],
    priceWidth: '30%',
    showRightBadge: false,
  },
];

const props = withDefaults(
  defineProps<{
    rows?: 1 | 2;
    showCoverBadges?: boolean;
    ariaLabel?: string;
  }>(),
  {
    rows: 2,
    showCoverBadges: true,
    ariaLabel: '',
  }
);

const rowIndices = computed(() => (props.rows === 2 ? [0, 1] : [0]));
</script>

<style scoped lang="scss">
.shop-skeleton-shell {
  display: grid;
  gap: var(--saber-space-4);
}

.shop-skeleton-grid {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: var(--saber-space-4);
}

.shop-skeleton-grid--fade {
  -webkit-mask-image: linear-gradient(to bottom, var(--saber-surface) 14%, transparent 94%);
  mask-image: linear-gradient(to bottom, var(--saber-surface) 14%, transparent 94%);
  pointer-events: none;
}

.shop-skeleton-card {
  display: flex;
  min-width: 0;
  flex-direction: column;
  overflow: hidden;
  border: 1px solid var(--saber-border);
  border-radius: var(--saber-radius-surface);
  background: var(--saber-surface);
}

.shop-skeleton-bone {
  position: relative;
  overflow: hidden;
  background-color: color-mix(in srgb, var(--saber-text-primary) 7%, var(--saber-surface));
}

.shop-skeleton-bone::after {
  content: '';
  position: absolute;
  inset: 0;
  background: linear-gradient(
    108deg,
    transparent 22%,
    color-mix(in srgb, var(--saber-surface) 78%, transparent) 50%,
    transparent 78%
  );
  transform: translateX(-120%);
  animation: shop-skeleton-shimmer 1.6s cubic-bezier(0.22, 1, 0.36, 1) infinite;
  animation-delay: var(--shop-skeleton-delay, 0ms);
  will-change: transform;
}

:global(html.dark) .shop-skeleton-bone::after {
  background: linear-gradient(
    108deg,
    transparent 22%,
    color-mix(in srgb, var(--saber-text-primary) 9%, transparent) 50%,
    transparent 78%
  );
}

.shop-skeleton-card__cover {
  position: relative;
  width: 100%;
  aspect-ratio: 4 / 3;
  border-bottom: 1px solid var(--saber-border);
}

.shop-skeleton-card__cover-badges {
  position: absolute;
  top: var(--saber-space-2);
  left: var(--saber-space-2);
  right: var(--saber-space-2);
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--saber-space-2);
}

.shop-skeleton-card__cover-pill {
  height: 20px;
  background: color-mix(in srgb, var(--saber-surface) 72%, transparent);
}

.shop-skeleton-card__cover-pill--left {
  width: 56px;
  border-radius: var(--saber-radius-control);
}

.shop-skeleton-card__cover-pill--right {
  width: 48px;
  border-radius: var(--saber-radius-xs);
}

.shop-skeleton-card__body {
  display: flex;
  flex: 1 1 auto;
  flex-direction: column;
  gap: var(--saber-space-2);
  padding: var(--saber-space-4);
}

.shop-skeleton-card__category {
  display: block;
  height: 10px;
  border-radius: var(--saber-radius-round);
}

.shop-skeleton-card__header {
  display: grid;
  gap: var(--saber-space-1);
}

.shop-skeleton-card__title {
  display: block;
  height: 16px;
  border-radius: var(--saber-radius-xs);
}

.shop-skeleton-card__desc {
  display: block;
  height: 12px;
  border-radius: var(--saber-radius-xs);
}

.shop-skeleton-card__tags {
  display: flex;
  flex-wrap: wrap;
  gap: var(--saber-space-1);
  padding-top: var(--saber-space-1);
}

.shop-skeleton-card__tag {
  display: inline-block;
  height: 20px;
  border-radius: var(--saber-radius-xs);
}

.shop-skeleton-card__footer {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--saber-space-2);
  margin-top: auto;
  padding-top: var(--saber-space-3);
  border-top: 1px solid var(--saber-border);
}

.shop-skeleton-card__price {
  display: block;
  height: 20px;
  border-radius: var(--saber-radius-xs);
}

.shop-skeleton-card__btn {
  display: block;
  width: 72px;
  height: var(--saber-control-height-small);
  border-radius: var(--saber-radius-control);
  flex-shrink: 0;
}

@keyframes shop-skeleton-shimmer {
  0% {
    transform: translateX(-120%);
  }

  100% {
    transform: translateX(120%);
  }
}

@media (max-width: 1200px) {
  .shop-skeleton-grid {
    grid-template-columns: repeat(3, minmax(0, 1fr));
  }
}

@media (max-width: 860px) {
  .shop-skeleton-grid {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }

  .shop-skeleton-grid--fade {
    display: none;
  }
}

@media (max-width: 560px) {
  .shop-skeleton-grid {
    grid-template-columns: minmax(0, 1fr);
  }
}

@media (prefers-reduced-motion: reduce) {
  .shop-skeleton-bone::after {
    display: none;
    animation: none;
  }
}
</style>
