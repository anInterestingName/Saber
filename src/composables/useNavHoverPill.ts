import { computed, onBeforeUnmount, ref, watch } from 'vue';
import type { CSSProperties, Ref } from 'vue';

interface PillRect {
  x: number;
  y: number;
  width: number;
  height: number;
}

interface UseNavHoverPillOptions {
  hostRef: Ref<HTMLElement | null>;
  itemSelector?: string;
}

const DEFAULT_ITEM_SELECTOR = '.el-menu-item, .el-sub-menu__title';

/**
 * 导航磁吸悬浮胶囊控制器：
 * 在宿主容器内通过事件委托追踪指针悬停的菜单项，
 * 首次显影同步落位避免从左上角飞入，连续切换时使用 GPU transform 平滑滑行。
 */
export function useNavHoverPill(options: UseNavHoverPillOptions) {
  const { hostRef, itemSelector = DEFAULT_ITEM_SELECTOR } = options;

  const visible = ref(false);
  const instant = ref(false);
  const rect = ref<PillRect>({ x: 0, y: 0, width: 0, height: 0 });

  let showRaf = 0;
  let settleRaf = 0;
  let boundHost: HTMLElement | null = null;
  let boundScrollEl: HTMLElement | null = null;

  const cancelFrames = () => {
    if (showRaf) {
      cancelAnimationFrame(showRaf);
      showRaf = 0;
    }
    if (settleRaf) {
      cancelAnimationFrame(settleRaf);
      settleRaf = 0;
    }
  };

  const hidePill = () => {
    cancelFrames();
    visible.value = false;
    instant.value = false;
  };

  const measureItem = (host: HTMLElement, item: HTMLElement): PillRect => {
    const hostRect = host.getBoundingClientRect();
    const itemRect = item.getBoundingClientRect();
    return {
      x: Math.round(itemRect.left - hostRect.left),
      y: Math.round(itemRect.top - hostRect.top),
      width: Math.round(itemRect.width),
      height: Math.round(itemRect.height),
    };
  };

  const movePillToTarget = (target: EventTarget | null) => {
    const host = hostRef.value;
    if (!host || !(target instanceof Element)) return;

    const item = target.closest(itemSelector);
    if (!(item instanceof HTMLElement) || !host.contains(item)) return;
    if (item.classList.contains('is-disabled') || item.getAttribute('aria-disabled') === 'true') {
      return;
    }

    const nextRect = measureItem(host, item);
    if (nextRect.width <= 0 || nextRect.height <= 0) return;

    if (!visible.value) {
      cancelFrames();
      instant.value = true;
      rect.value = nextRect;
      showRaf = requestAnimationFrame(() => {
        showRaf = 0;
        visible.value = true;
        settleRaf = requestAnimationFrame(() => {
          settleRaf = 0;
          instant.value = false;
        });
      });
      return;
    }

    rect.value = nextRect;
  };

  const handlePointerOver = (event: PointerEvent) => {
    if (event.pointerType === 'touch') return;
    movePillToTarget(event.target);
  };

  const handlePointerLeave = () => {
    hidePill();
  };

  const handleFocusIn = (event: FocusEvent) => {
    movePillToTarget(event.target);
  };

  const handleFocusOut = (event: FocusEvent) => {
    const host = hostRef.value;
    const nextTarget = event.relatedTarget;
    if (host && nextTarget instanceof Node && host.contains(nextTarget)) return;
    hidePill();
  };

  const unbindHost = () => {
    if (!boundHost) return;
    boundHost.removeEventListener('pointerover', handlePointerOver);
    boundHost.removeEventListener('pointerleave', handlePointerLeave);
    boundHost.removeEventListener('focusin', handleFocusIn);
    boundHost.removeEventListener('focusout', handleFocusOut);
    boundHost = null;
  };

  const bindHost = (host: HTMLElement | null) => {
    if (host === boundHost) return;
    unbindHost();
    if (!host) {
      hidePill();
      return;
    }
    boundHost = host;
    host.addEventListener('pointerover', handlePointerOver);
    host.addEventListener('pointerleave', handlePointerLeave);
    host.addEventListener('focusin', handleFocusIn);
    host.addEventListener('focusout', handleFocusOut);
  };

  const unbindScrollHide = () => {
    if (!boundScrollEl) return;
    boundScrollEl.removeEventListener('scroll', hidePill);
    boundScrollEl = null;
  };

  /** 绑定滚动容器，滚动瞬间立即隐藏悬浮胶囊，防止位置漂移。 */
  const bindScrollHide = (el?: HTMLElement | null) => {
    if (el === boundScrollEl) return;
    unbindScrollHide();
    if (!el) return;
    boundScrollEl = el;
    el.addEventListener('scroll', hidePill, { passive: true });
  };

  watch(
    hostRef,
    host => {
      bindHost(host);
    },
    { immediate: true, flush: 'post' }
  );

  onBeforeUnmount(() => {
    unbindHost();
    unbindScrollHide();
    hidePill();
  });

  const pillClasses = computed(() => ({
    'is-visible': visible.value,
    'is-instant': instant.value,
  }));

  const pillStyle = computed<CSSProperties>(() => ({
    transform: `translate3d(${rect.value.x}px, ${rect.value.y}px, 0)`,
    width: `${rect.value.width}px`,
    height: `${rect.value.height}px`,
  }));

  return {
    pillClasses,
    pillStyle,
    hidePill,
    bindScrollHide,
  };
}
