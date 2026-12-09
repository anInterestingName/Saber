<template>
  <div class="notice-viewer">
    <div v-if="showReloadMedia" class="notice-viewer__media-actions">
      <el-button size="small" :loading="loadingMedia" @click="refreshMedia(props.modelValue)">
        {{ t('desk.notice.reloadMedia') }}
      </el-button>
    </div>
    <div class="notice-editor__viewer" v-html="safeViewerHtml"></div>
  </div>
</template>

<script setup lang="ts">
import { computed, onBeforeUnmount, ref, watch } from 'vue';
import { useI18n } from 'vue-i18n';
import { resourceKey, resolveResourceLink } from '@/api/resource/file';
import { sanitizeNoticeHtml } from '@/utils/noticeHtml';

interface NoticeViewerProps {
  modelValue: string;
}

const props = defineProps<NoticeViewerProps>();

const { t } = useI18n();
const safeViewerHtml = ref('');
const loadingMedia = ref(false);
const mediaLoadFailed = ref(false);
let mediaVersion = 0;
let disposed = false;

const hasMediaNodes = computed(() => /<(?:img|video|source)\b/i.test(props.modelValue || ''));
const showReloadMedia = computed(() => hasMediaNodes.value || mediaLoadFailed.value);

const isPrivateResource = (link: string) => {
  try {
    return Boolean(resourceKey(link));
  } catch {
    return false;
  }
};

const refreshMedia = async (html: string) => {
  const version = ++mediaVersion;
  const sanitized = sanitizeNoticeHtml(html);
  mediaLoadFailed.value = false;

  if (!sanitized || !/<(?:img|video|source)\b/i.test(sanitized)) {
    safeViewerHtml.value = sanitized;
    loadingMedia.value = false;
    return;
  }

  const parsed = new DOMParser().parseFromString(sanitized, 'text/html');
  const privateTargets: Array<{ node: Element; attr: 'src' | 'poster'; stable: string }> = [];
  parsed.body.querySelectorAll('img,video,source').forEach(node => {
    for (const attr of ['src', 'poster'] as const) {
      const stable = node.getAttribute(attr);
      if (!stable) continue;
      if (isPrivateResource(stable)) {
        privateTargets.push({ node, attr, stable });
      }
    }
  });

  if (privateTargets.length === 0) {
    safeViewerHtml.value = sanitized;
    loadingMedia.value = false;
    return;
  }

  safeViewerHtml.value = '';
  loadingMedia.value = true;
  try {
    await Promise.all(
      privateTargets.map(async ({ node, attr, stable }) => {
        try {
          const preview = await resolveResourceLink(stable);
          if (version !== mediaVersion || disposed) return;
          if (preview) {
            node.setAttribute(attr, preview);
          } else {
            node.removeAttribute(attr);
            mediaLoadFailed.value = true;
          }
        } catch {
          node.removeAttribute(attr);
          if (version === mediaVersion && !disposed) mediaLoadFailed.value = true;
        }
      })
    );
    if (version !== mediaVersion || disposed) return;
    safeViewerHtml.value = sanitizeNoticeHtml(parsed.body.innerHTML);
  } finally {
    if (version === mediaVersion && !disposed) loadingMedia.value = false;
  }
};

watch(
  () => props.modelValue,
  value => {
    void refreshMedia(value);
  },
  { immediate: true }
);

onBeforeUnmount(() => {
  disposed = true;
  mediaVersion++;
});
</script>

<style scoped lang="scss">
.notice-viewer {
  min-width: 0;
  color: var(--saber-text-primary);
}

.notice-viewer__media-actions {
  display: flex;
  justify-content: flex-end;
  margin-bottom: var(--saber-space-2);
}

.notice-editor__viewer {
  min-height: 160px;
  overflow-wrap: anywhere;
  color: var(--saber-text-primary);

  :deep(img),
  :deep(video) {
    max-width: 100%;
    height: auto;
  }

  :deep(table) {
    display: block;
    max-width: 100%;
    overflow-x: auto;
    border-collapse: collapse;
  }

  :deep(th),
  :deep(td) {
    padding: var(--saber-space-2) var(--saber-space-3);
    border: 1px solid var(--saber-border);
  }

  :deep(pre) {
    max-width: 100%;
    overflow-x: auto;
    white-space: pre-wrap;
  }
}
</style>
