<template>
  <div
    ref="rootRef"
    class="product-cover-thumb"
    :class="[
      `product-cover-thumb--${size}`,
      `product-cover-thumb--ratio-${ratioClass}`,
      `product-cover-thumb--${toneClass}`,
      {
        'product-cover-thumb--interactive': interactive,
        'product-cover-thumb--frameless': frameless,
        'product-cover-thumb--has-image': hasImage,
      },
    ]"
    :aria-hidden="decorative ? 'true' : undefined"
  >
    <img
      v-if="resolvedSrc && !loadFailed && !fetchFailed"
      :src="resolvedSrc"
      :alt="alt"
      loading="lazy"
      decoding="async"
      class="product-cover-thumb__img"
      @error="handleImageError"
    />
    <div v-else class="product-cover-thumb__fallback">
      <div
        class="product-cover-thumb__fallback-icon"
        :class="{ 'product-cover-thumb__fallback-icon--plate': size === 'fluid' }"
      >
        <el-icon :size="iconSize">
          <Ticket v-if="deliveryType === 'CARD'" />
          <Connection v-else-if="deliveryType === 'SERVICE'" />
          <Document v-else />
        </el-icon>
      </div>
      <span
        v-if="size === 'fluid' && showFallbackLabel"
        class="product-cover-thumb__fallback-label"
      >
        {{ resolvedFallbackLabel }}
      </span>
    </div>
    <slot name="overlay" />
  </div>
</template>

<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue';
import { useI18n } from 'vue-i18n';
import { Connection, Document, Ticket } from '@element-plus/icons-vue';
import { parseCommerceCoverAttachId, useCommerceCoverUrl } from '../useCommerceCoverUrl';

const props = withDefaults(
  defineProps<{
    coverUrl?: string | null;
    deliveryType?: string;
    alt?: string;
    size?: 'xs' | 'sm' | 'md' | 'lg' | 'xl' | 'fluid';
    ratio?: '4/3' | '1/1';
    interactive?: boolean;
    frameless?: boolean;
    showFallbackLabel?: boolean;
    fallbackLabel?: string;
    decorative?: boolean;
  }>(),
  {
    coverUrl: '',
    deliveryType: 'FILE',
    alt: '',
    size: 'md',
    ratio: '4/3',
    interactive: false,
    frameless: false,
    showFallbackLabel: false,
    fallbackLabel: '',
    decorative: true,
  }
);

const { t } = useI18n();
const rootRef = ref<HTMLElement>();
const isVisible = ref(typeof IntersectionObserver === 'undefined');
const loadFailed = ref(false);
const retriedCurrentCover = ref(false);
let retrySeq = 0;

const isInternalLogicalCover = (raw?: string | null): boolean => {
  const trimmed = (raw ?? '').trim();
  if (!trimmed.startsWith('/')) return false;
  if (typeof parseCommerceCoverAttachId === 'function') {
    if (parseCommerceCoverAttachId(trimmed)) return true;
  } else if (trimmed.startsWith('/blade-commerce/shop/cover?')) {
    return true;
  }
  try {
    const parsed = new URL(trimmed, 'http://saber.local');
    return (
      parsed.origin === 'http://saber.local' &&
      parsed.pathname === '/blade-resource/attach/content' &&
      Boolean((parsed.searchParams.get('key') || '').trim())
    );
  } catch {
    return false;
  }
};

const {
  resolvedSrc,
  failed: fetchFailed,
  invalidateAndRetry,
} = useCommerceCoverUrl(() => (isVisible.value ? props.coverUrl : ''));
let observer: IntersectionObserver | null = null;

onMounted(() => {
  if (isVisible.value || !rootRef.value || typeof IntersectionObserver === 'undefined') {
    isVisible.value = true;
    return;
  }
  observer = new IntersectionObserver(
    entries => {
      if (entries.some(entry => entry.isIntersecting)) {
        isVisible.value = true;
        observer?.disconnect();
        observer = null;
      }
    },
    { rootMargin: '200px' }
  );
  observer.observe(rootRef.value);
});

onBeforeUnmount(() => {
  retrySeq += 1;
  observer?.disconnect();
  observer = null;
});

watch(
  () => props.coverUrl,
  () => {
    retrySeq += 1;
    retriedCurrentCover.value = false;
    loadFailed.value = false;
  }
);

watch(resolvedSrc, next => {
  if (next) {
    loadFailed.value = false;
  }
});

const handleImageError = async () => {
  if (
    retriedCurrentCover.value ||
    !isInternalLogicalCover(props.coverUrl) ||
    typeof invalidateAndRetry !== 'function'
  ) {
    loadFailed.value = true;
    return;
  }
  retriedCurrentCover.value = true;
  const seq = ++retrySeq;
  try {
    const refreshed = await invalidateAndRetry();
    if (seq !== retrySeq) return;
    if (refreshed === false || !resolvedSrc.value || fetchFailed.value) {
      loadFailed.value = true;
    }
  } catch {
    if (seq === retrySeq) {
      loadFailed.value = true;
    }
  }
};

const hasImage = computed(() => Boolean(resolvedSrc.value && !loadFailed.value && !fetchFailed.value));

const toneClass = computed(() => {
  if (props.deliveryType === 'CARD') return 'card';
  if (props.deliveryType === 'SERVICE') return 'service';
  return 'file';
});

const ratioClass = computed(() => (props.ratio === '1/1' ? 'square' : 'wide'));

const iconSize = computed(() => {
  if (props.size === 'fluid') return 28;
  if (props.size === 'lg' || props.size === 'xl') return 24;
  if (props.size === 'xs') return 14;
  if (props.size === 'sm') return 18;
  return 20;
});

const resolvedFallbackLabel = computed(() => {
  if (props.fallbackLabel) return props.fallbackLabel;
  const typeKey =
    props.deliveryType === 'CARD'
      ? 'commerce.deliveryType.card'
      : props.deliveryType === 'SERVICE'
        ? 'commerce.deliveryType.service'
        : 'commerce.deliveryType.file';
  return t('commerce.product.coverFallbackByType', { type: t(typeKey) });
});
</script>

<style scoped lang="scss">
@use '@/views/commerce/styles/cover-tokens';

.product-cover-thumb {
  position: relative;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
  overflow: hidden;
  border: 1px solid var(--saber-border);
  border-radius: var(--saber-radius-surface);
  background: var(--saber-commerce-cover-surface);
  color: var(--saber-text-secondary);
}

.product-cover-thumb--ratio-wide {
  aspect-ratio: 4 / 3;
}

.product-cover-thumb--ratio-square {
  aspect-ratio: 1 / 1;
}

.product-cover-thumb--xs {
  height: var(--saber-control-height-small);
  border-radius: var(--saber-radius-xs);
}

.product-cover-thumb--sm {
  height: var(--saber-control-height);
  border-radius: var(--saber-radius-control);
}

.product-cover-thumb--md {
  height: var(--saber-control-height-large);
}

.product-cover-thumb--lg {
  height: var(--saber-space-9);
}

.product-cover-thumb--xl {
  height: calc(var(--saber-space-9) + var(--saber-space-4));
}

.product-cover-thumb--fluid {
  display: flex;
  width: 100%;
  height: auto;
}

.product-cover-thumb--frameless {
  border: none;
  border-radius: 0;
}

.product-cover-thumb--card {
  color: var(--saber-commerce-cover-card-ink);
  background: var(--saber-commerce-cover-card-bg);
  border-color: var(--saber-commerce-cover-card-border);
}

.product-cover-thumb--service {
  color: var(--saber-commerce-cover-service-ink);
  background: var(--saber-commerce-cover-service-bg);
  border-color: var(--saber-commerce-cover-service-border);
}

.product-cover-thumb--file {
  color: var(--saber-commerce-cover-file-ink);
  background: var(--saber-commerce-cover-file-bg);
  border-color: var(--saber-commerce-cover-file-border);
}

.product-cover-thumb--has-image {
  background: var(--saber-commerce-cover-surface);
  border-color: var(--saber-border);
}

.product-cover-thumb__img {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
  object-fit: cover;
  display: block;
  transition: transform var(--saber-motion-normal) var(--saber-nav-ease);
}

.product-cover-thumb--interactive:hover .product-cover-thumb__img {
  transform: scale(1.03);
}

.product-cover-thumb__fallback {
  position: absolute;
  inset: 0;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: var(--saber-space-2);
  padding: var(--saber-space-2);
  text-align: center;
}

.product-cover-thumb--xs .product-cover-thumb__fallback,
.product-cover-thumb--sm .product-cover-thumb__fallback,
.product-cover-thumb--md .product-cover-thumb__fallback,
.product-cover-thumb--lg .product-cover-thumb__fallback,
.product-cover-thumb--xl .product-cover-thumb__fallback {
  gap: 0;
  padding: 0;
}

.product-cover-thumb__fallback-icon {
  display: inline-flex;
  align-items: center;
  justify-content: center;
}

.product-cover-thumb__fallback-icon--plate {
  width: var(--saber-space-9);
  height: var(--saber-space-9);
  border-radius: var(--saber-radius-overlay);
  background: var(--saber-commerce-cover-icon-plate-bg);
  border: 1px solid var(--saber-commerce-cover-icon-plate-border);
  box-shadow: var(--saber-shadow);
}

.product-cover-thumb__fallback-label {
  font-size: var(--saber-font-size-xs);
  font-weight: 500;
  line-height: var(--saber-line-height-tight);
  color: currentColor;
  opacity: 0.88;
  max-width: 100%;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

@media (prefers-reduced-motion: reduce) {
  .product-cover-thumb__img {
    transition: none;
  }

  .product-cover-thumb--interactive:hover .product-cover-thumb__img {
    transform: none;
  }
}
</style>
