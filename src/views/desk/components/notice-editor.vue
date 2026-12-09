<template>
  <div class="notice-editor" :style="editorStyle">
    <div v-if="showReloadMedia" class="notice-editor__media-actions">
      <el-button
        size="small"
        :disabled="activeUploadCount > 0"
        @click="refreshMedia(props.modelValue)"
      >
        {{ t('desk.notice.reloadMedia') }}
      </el-button>
    </div>
    <div v-if="disabled" class="notice-editor__viewer" v-html="safeViewerHtml"></div>
    <div v-else class="notice-editor__shell">
      <el-skeleton v-if="!editorReady && !editorFailed" class="notice-editor__loading" animated />
      <template v-if="!editorFailed">
        <Toolbar
          :key="`toolbar-${editorLang}`"
          class="notice-editor__toolbar"
          :editor="editorRef"
          :default-config="toolbarConfig"
          mode="default"
        />
        <Editor
          :key="`editor-${editorLang}`"
          v-model="editorHtml"
          class="notice-editor__content"
          :default-config="editorConfig"
          mode="default"
          @on-created="handleCreated"
          @on-change="handleChange"
          @on-blur="flushPendingChange"
        />
      </template>
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onErrorCaptured, ref, shallowRef, watch } from 'vue';
import { useI18n } from 'vue-i18n';
import { ElMessage } from 'element-plus';
import { Editor, Toolbar } from '@wangeditor/editor-for-vue';
import {
  i18nChangeLanguage,
  type IDomEditor,
  type IEditorConfig,
  type IToolbarConfig,
} from '@wangeditor/editor';
import '@wangeditor/editor/dist/css/style.css';
import { uploadFile, resolveResourceLink } from '@/api/resource/file';
import { useCommonStore } from '@/store/common';
import { isNoticeHtmlEmpty, sanitizeNoticeHtml } from '@/utils/noticeHtml';
import { BladeBusinessError } from '@/axios';

interface NoticeEditorProps {
  modelValue: string;
  disabled?: boolean;
  rows?: number;
  placeholder?: string;
}

type InsertImage = (src: string, alt: string, href: string) => void;
type InsertVideo = (src: string, poster: string) => void;

const props = withDefaults(defineProps<NoticeEditorProps>(), {
  disabled: false,
  rows: 3,
  placeholder: undefined,
});

const emit = defineEmits<{
  'update:modelValue': [value: string];
  ready: [];
  error: [error: Error];
  uploading: [value: boolean];
}>();

const { t } = useI18n();
const commonStore = useCommonStore();
const resolveEditorLang = (lang: string) => (lang === 'en' ? 'en' : 'zh-CN');
const editorLang = ref(resolveEditorLang(commonStore.language));
i18nChangeLanguage(editorLang.value);

const editorRef = shallowRef<IDomEditor>();
const editorHtml = ref('');
const editorReady = ref(false);
const editorFailed = ref(false);
const mediaLoadFailed = ref(false);
const settingExternalValue = ref(false);
const lastEmittedValue = ref('');
const activeUploadCount = ref(0);
let disposed = false;

const hasMediaNodes = computed(() => /<(?:img|video|source)\b/i.test(props.modelValue || ''));
const showReloadMedia = computed(
  () => !editorFailed.value && (hasMediaNodes.value || mediaLoadFailed.value)
);

const editorHeight = computed(() => Math.max(Number(props.rows) * 150, 300));
const editorStyle = computed(() => ({ '--notice-editor-height': `${editorHeight.value}px` }));
const safeViewerHtml = ref('');
const mediaSources = new Map<string, string>();
const rememberMedia = (preview: string, stable: string) => {
  mediaSources.set(preview, stable);
  mediaSources.set(new URL(preview, window.location.origin).href, stable);
};
let mediaVersion = 0;
const restoreMedia = (html: string) => {
  if (!html || mediaSources.size === 0 || !/<(?:img|video|source)\b/i.test(html)) {
    return html;
  }
  const parsed = new DOMParser().parseFromString(html, 'text/html');
  parsed.body.querySelectorAll('img,video,source').forEach(node => {
    for (const attr of ['src', 'poster']) {
      const url = node.getAttribute(attr);
      if (url && mediaSources.has(url)) node.setAttribute(attr, mediaSources.get(url));
    }
  });
  return parsed.body.innerHTML;
};

const setUploading = (delta: number) => {
  activeUploadCount.value = Math.max(activeUploadCount.value + delta, 0);
  if (!disposed) emit('uploading', activeUploadCount.value > 0);
};

const uploadImage = async (file: File, insert: InsertImage) => {
  if (!file.type.startsWith('image/')) {
    ElMessage.warning(t('desk.notice.selectImageFile'));
    return;
  }
  setUploading(1);
  try {
    const result = await uploadFile(file);
    if (!disposed) {
      rememberMedia(result.previewLink, result.link);
      insert(result.previewLink, result.originalName ?? result.name ?? '', '');
    }
  } catch (error) {
    if (error instanceof Error && !(error instanceof BladeBusinessError)) {
      ElMessage.error(error.message);
    }
  } finally {
    setUploading(-1);
  }
};

const uploadVideo = async (file: File, insert: InsertVideo) => {
  if (!file.type.startsWith('video/')) {
    ElMessage.warning(t('desk.notice.selectVideoFile'));
    return;
  }
  setUploading(1);
  try {
    const result = await uploadFile(file);
    if (!disposed) {
      rememberMedia(result.previewLink, result.link);
      insert(result.previewLink, '');
    }
  } catch (error) {
    if (error instanceof Error && error.message === t('errors.api.resourceUrlMissing')) {
      ElMessage.error(error.message);
    }
  } finally {
    setUploading(-1);
  }
};

const editorConfig = computed<Partial<IEditorConfig>>(() => ({
  placeholder: props.placeholder || t('desk.notice.contentPlaceholder'),
  autoFocus: false,
  scroll: true,
  customPaste: (editor, event) => {
    const html = event.clipboardData?.getData('text/html');
    if (!html) return true;
    event.preventDefault();
    editor.dangerouslyInsertHtml(sanitizeNoticeHtml(html));
    return false;
  },
  MENU_CONF: {
    uploadImage: {
      allowedFileTypes: ['image/*'],
      customUpload: uploadImage,
    },
    uploadVideo: {
      allowedFileTypes: ['video/*'],
      customUpload: uploadVideo,
    },
  },
}));

const toolbarConfig: Partial<IToolbarConfig> = {
  toolbarKeys: [
    'headerSelect',
    'bold',
    'italic',
    'underline',
    'through',
    'color',
    'bgColor',
    'fontSize',
    'bulletedList',
    'numberedList',
    'blockquote',
    'codeBlock',
    'insertLink',
    'uploadImage',
    'uploadVideo',
    'insertTable',
    'sub',
    'sup',
    'clearStyle',
    'undo',
    'redo',
  ],
  modalAppendToBody: true,
};

const handleCreated = (editor: IDomEditor) => {
  if (disposed) {
    editor.destroy();
    return;
  }
  editorRef.value = editor;
  const externalValue = editorHtml.value;
  if (editor.getHtml() !== externalValue) {
    settingExternalValue.value = true;
    editor.setHtml(externalValue);
    void nextTick(() => {
      settingExternalValue.value = false;
    });
  }
  editorReady.value = true;
  editorFailed.value = false;
  emit('ready');
};

let changeTimer: ReturnType<typeof setTimeout> | undefined;
let pendingChangeEditor: IDomEditor | undefined;

const commitChange = (editor: IDomEditor) => {
  if (settingExternalValue.value || disposed) return;
  const nextValue = sanitizeNoticeHtml(restoreMedia(editor.getHtml()));
  if (nextValue === props.modelValue) return;
  if (isNoticeHtmlEmpty(nextValue) && isNoticeHtmlEmpty(props.modelValue)) return;
  lastEmittedValue.value = nextValue;
  emit('update:modelValue', nextValue);
};

const flushPendingChange = () => {
  if (changeTimer !== undefined) {
    clearTimeout(changeTimer);
    changeTimer = undefined;
  }
  const target = pendingChangeEditor;
  pendingChangeEditor = undefined;
  if (target) commitChange(target);
};

const handleChange = (editor: IDomEditor) => {
  if (settingExternalValue.value || disposed) return;
  pendingChangeEditor = editor;
  if (changeTimer !== undefined) {
    clearTimeout(changeTimer);
  }
  changeTimer = setTimeout(() => {
    changeTimer = undefined;
    const target = pendingChangeEditor;
    pendingChangeEditor = undefined;
    if (target) commitChange(target);
  }, 200);
};

defineExpose({ flush: flushPendingChange });

const reportEditorError = (error: unknown) => {
  const normalized =
    error instanceof Error ? error : new Error(t('desk.notice.editorInitFailed'));
  editorReady.value = false;
  editorFailed.value = true;
  editorRef.value?.destroy();
  editorRef.value = undefined;
  emit('error', normalized);
};

watch(
  () => commonStore.language,
  lang => {
    const nextLang = resolveEditorLang(lang);
    if (nextLang === editorLang.value) return;
    editorReady.value = false;
    editorRef.value?.destroy();
    editorRef.value = undefined;
    i18nChangeLanguage(nextLang);
    editorLang.value = nextLang;
  }
);

onErrorCaptured(error => {
  reportEditorError(error);
  return false;
});

const refreshMedia = async (html: string) => {
  const version = ++mediaVersion;
  settingExternalValue.value = true;
  mediaLoadFailed.value = false;
  setUploading(1);
  try {
    const parsed = new DOMParser().parseFromString(sanitizeNoticeHtml(html), 'text/html');
    const tasks: Promise<void>[] = [];
    parsed.body.querySelectorAll('img,video,source').forEach(node => {
      for (const attr of ['src', 'poster']) {
        const stable = node.getAttribute(attr);
        if (!stable) continue;
        tasks.push(
          (async () => {
            try {
              const preview = await resolveResourceLink(stable);
              if (version !== mediaVersion || disposed) return;
              rememberMedia(preview, stable);
              node.setAttribute(attr, preview);
            } catch (err) {
              if (version === mediaVersion && !disposed) mediaLoadFailed.value = true;
              throw err;
            }
          })()
        );
      }
    });
    await Promise.all(tasks);
    if (version !== mediaVersion || disposed) return;
    safeViewerHtml.value = sanitizeNoticeHtml(parsed.body.innerHTML);
    editorHtml.value = safeViewerHtml.value;
    if (editorRef.value && editorRef.value.getHtml() !== editorHtml.value)
      editorRef.value.setHtml(editorHtml.value);
    await nextTick();
  } catch (error) {
    if (version === mediaVersion && !disposed) {
      mediaLoadFailed.value = true;
      reportEditorError(error);
    }
  } finally {
    if (version === mediaVersion) settingExternalValue.value = false;
    setUploading(-1);
  }
};
watch(
  () => props.modelValue,
  value => {
    if (value === lastEmittedValue.value) {
      lastEmittedValue.value = '';
      return;
    }
    void refreshMedia(value);
  },
  { immediate: true }
);

onBeforeUnmount(() => {
  if (changeTimer !== undefined) {
    clearTimeout(changeTimer);
    changeTimer = undefined;
  }
  pendingChangeEditor = undefined;
  if (activeUploadCount.value > 0) emit('uploading', false);
  disposed = true;
  mediaVersion++;
  mediaSources.clear();
  activeUploadCount.value = 0;
  editorRef.value?.destroy();
  editorRef.value = undefined;
});
</script>

<style scoped lang="scss">
.notice-editor {
  --w-e-toolbar-bg-color: var(--saber-surface-elevated);
  --w-e-toolbar-color: var(--saber-text-secondary);
  --w-e-toolbar-active-bg-color: var(--saber-surface-muted);
  --w-e-toolbar-active-color: var(--saber-text-primary);
  --w-e-toolbar-disabled-color: var(--saber-text-disabled);
  --w-e-toolbar-border-color: var(--saber-border);
  --w-e-textarea-bg-color: var(--saber-surface-elevated);
  --w-e-textarea-color: var(--saber-text-primary);
  --w-e-textarea-border-color: var(--saber-border);
  --w-e-textarea-slight-bg-color: var(--saber-surface-muted);
  --w-e-textarea-slight-color: var(--saber-text-tertiary);
  --w-e-textarea-slight-border-color: var(--saber-border);
  --w-e-textarea-selected-border-color: var(--saber-accent-border);
  --w-e-textarea-handler-bg-color: var(--el-color-primary);
  --w-e-modal-button-bg-color: var(--saber-surface-muted);
  --w-e-modal-button-border-color: var(--saber-border-strong);
  min-width: 0;
  min-height: var(--notice-editor-height);
  color: var(--saber-text-primary);
}

.notice-editor__media-actions {
  display: flex;
  justify-content: flex-end;
  margin-bottom: var(--saber-space-2);
}

.notice-editor__shell {
  position: relative;
  min-height: var(--notice-editor-height);
  border: 1px solid var(--saber-border);
  background: var(--saber-surface-elevated);
}

.notice-editor__loading {
  position: absolute;
  inset: 52px 16px 16px;
  z-index: 2;
  background: var(--saber-surface-elevated);
}

.notice-editor__toolbar {
  position: sticky;
  top: 0;
  z-index: 1;
  border-bottom: 1px solid var(--saber-border);
  overflow-x: auto;
  overflow-y: hidden;
}

.notice-editor__content {
  flex: 0 0 auto;
  height: calc(var(--notice-editor-height) - 42px) !important;
  min-height: 300px;
  overflow-y: auto;
}

:deep(.notice-editor__toolbar .w-e-bar) {
  width: max-content;
  min-width: 100%;
  flex-wrap: nowrap;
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
    padding: 8px 10px;
    border: 1px solid var(--saber-border);
  }

  :deep(pre) {
    max-width: 100%;
    overflow-x: auto;
    white-space: pre-wrap;
  }
}

:deep(.w-e-toolbar),
:deep(.w-e-text-container),
:deep(.w-e-hover-bar),
:deep(.w-e-drop-panel),
:deep(.w-e-select-list),
:global(.w-e-modal) {
  --w-e-toolbar-bg-color: var(--saber-surface-elevated);
  --w-e-toolbar-color: var(--saber-text-secondary);
  --w-e-toolbar-active-bg-color: var(--saber-surface-muted);
  --w-e-toolbar-active-color: var(--saber-text-primary);
  --w-e-toolbar-disabled-color: var(--saber-text-disabled);
  --w-e-toolbar-border-color: var(--saber-border);
  --w-e-textarea-bg-color: var(--saber-surface-elevated);
  --w-e-textarea-color: var(--saber-text-primary);
  --w-e-textarea-border-color: var(--saber-border);
  --w-e-textarea-slight-bg-color: var(--saber-surface-muted);
  --w-e-textarea-slight-color: var(--saber-text-tertiary);
  --w-e-textarea-slight-border-color: var(--saber-border);
  --w-e-textarea-selected-border-color: var(--saber-accent-border);
  --w-e-textarea-handler-bg-color: var(--el-color-primary);
  --w-e-modal-button-bg-color: var(--saber-surface-muted);
  --w-e-modal-button-border-color: var(--saber-border-strong);
}

:deep(.w-e-hover-bar),
:deep(.w-e-drop-panel),
:deep(.w-e-select-list),
:deep(.w-e-bar-item-menus-container),
:global(.w-e-modal) {
  box-shadow: var(--saber-shadow-popover);
}

:global(html.dark) .notice-editor,
:global(html.dark .w-e-modal) {
  --w-e-toolbar-bg-color: var(--saber-surface-elevated);
  --w-e-toolbar-color: var(--saber-text-secondary);
  --w-e-toolbar-active-bg-color: var(--saber-surface-subtle);
  --w-e-toolbar-active-color: var(--saber-text-primary);
  --w-e-toolbar-disabled-color: var(--saber-text-disabled);
  --w-e-toolbar-border-color: var(--saber-border-strong);
  --w-e-textarea-bg-color: var(--saber-surface-elevated);
  --w-e-textarea-color: var(--saber-text-primary);
  --w-e-textarea-border-color: var(--saber-border);
  --w-e-textarea-slight-bg-color: var(--saber-surface-muted);
  --w-e-textarea-slight-color: var(--saber-text-tertiary);
  --w-e-textarea-slight-border-color: var(--saber-border-strong);
  --w-e-textarea-selected-border-color: var(--saber-accent-border);
  --w-e-textarea-handler-bg-color: var(--el-color-primary);
  --w-e-modal-button-bg-color: var(--saber-surface-muted);
  --w-e-modal-button-border-color: var(--saber-border-strong);
}

:global(html.dark) .notice-editor :deep(.w-e-text-container [data-slate-editor] pre > code) {
  text-shadow: none;
}

:global(html.dark) .notice-editor :deep(.w-e-textarea-video-container) {
  background-image: none;
  background-color: var(--saber-surface-muted);
}

:global(html.dark .w-e-modal input[type='number']),
:global(html.dark .w-e-modal input[type='text']),
:global(html.dark .w-e-modal textarea) {
  background-color: var(--saber-input-bg);
  color: var(--saber-text-primary);
}

:global(html.dark .w-e-modal button:hover) {
  background-color: var(--saber-surface-subtle);
  color: var(--saber-text-primary);
}
</style>
