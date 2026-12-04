import { onScopeDispose, ref, watch } from 'vue';

export const useVpnListWidth = () => {
  const container = ref<HTMLElement>();
  const width = ref(0);
  let observer: ResizeObserver | undefined;

  watch(
    container,
    element => {
      observer?.disconnect();
      if (!element) return;
      width.value = element.clientWidth;
      observer = new ResizeObserver(([entry]) => {
        if (entry.contentRect.width) width.value = entry.contentRect.width;
      });
      observer.observe(element);
    },
    { flush: 'post' }
  );

  onScopeDispose(() => observer?.disconnect());
  return { container, width };
};
