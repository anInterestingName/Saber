<template>
  <app-dialog
    v-model="visible"
    :title="dialogTitle"
    :subtitle="dialogSubtitle"
    size="md"
    destroy-on-close
  >
    <template v-if="versionLabel" #status>
      <status-tag tone="neutral" :dot="false" :label="versionLabel" />
    </template>

    <div class="legal-doc-dialog">
      <div v-if="isUrlMode" class="legal-doc-dialog__external">
        <template v-if="safeExternalUrl">
          <inline-hint tone="info" :text="t('login.legalExternalOpenHint')" />
          <a
            class="legal-doc-dialog__external-link"
            :href="safeExternalUrl"
            target="_blank"
            rel="noopener noreferrer"
          >
            {{ safeExternalUrl }}
          </a>
          <div class="legal-doc-dialog__external-actions">
            <el-button type="primary" @click="openExternalUrl">
              {{ t('settings.legal.openExternalLink') }}
            </el-button>
          </div>
        </template>
        <el-empty v-else :description="t('settings.legal.previewEmpty')" />
      </div>

      <article v-else-if="blocks.length > 0" class="legal-doc-dialog__content">
        <template v-for="(block, blockIndex) in blocks" :key="blockIndex">
          <h2
            v-if="block.type === 'heading' && block.level === 1"
            class="legal-doc-dialog__h1"
          >
            <template v-for="(token, tokenIndex) in block.tokens" :key="tokenIndex">
              <strong v-if="token.type === 'strong'">{{ token.text }}</strong>
              <code v-else-if="token.type === 'code'" class="legal-doc-dialog__code">{{ token.text }}</code>
              <a
                v-else-if="token.type === 'link'"
                class="legal-doc-dialog__link"
                :href="token.href"
                target="_blank"
                rel="noopener noreferrer"
              >
                {{ token.text }}
              </a>
              <template v-else>{{ token.text }}</template>
            </template>
          </h2>

          <h3
            v-else-if="block.type === 'heading' && block.level === 2"
            class="legal-doc-dialog__h2"
          >
            <template v-for="(token, tokenIndex) in block.tokens" :key="tokenIndex">
              <strong v-if="token.type === 'strong'">{{ token.text }}</strong>
              <code v-else-if="token.type === 'code'" class="legal-doc-dialog__code">{{ token.text }}</code>
              <a
                v-else-if="token.type === 'link'"
                class="legal-doc-dialog__link"
                :href="token.href"
                target="_blank"
                rel="noopener noreferrer"
              >
                {{ token.text }}
              </a>
              <template v-else>{{ token.text }}</template>
            </template>
          </h3>

          <h4 v-else-if="block.type === 'heading'" class="legal-doc-dialog__h3">
            <template v-for="(token, tokenIndex) in block.tokens" :key="tokenIndex">
              <strong v-if="token.type === 'strong'">{{ token.text }}</strong>
              <code v-else-if="token.type === 'code'" class="legal-doc-dialog__code">{{ token.text }}</code>
              <a
                v-else-if="token.type === 'link'"
                class="legal-doc-dialog__link"
                :href="token.href"
                target="_blank"
                rel="noopener noreferrer"
              >
                {{ token.text }}
              </a>
              <template v-else>{{ token.text }}</template>
            </template>
          </h4>

          <p v-else-if="block.type === 'paragraph'" class="legal-doc-dialog__paragraph">
            <template v-for="(line, lineIndex) in block.lines" :key="lineIndex">
              <br v-if="lineIndex > 0" />
              <template v-for="(token, tokenIndex) in line" :key="tokenIndex">
                <strong v-if="token.type === 'strong'">{{ token.text }}</strong>
                <code v-else-if="token.type === 'code'" class="legal-doc-dialog__code">{{ token.text }}</code>
                <a
                  v-else-if="token.type === 'link'"
                  class="legal-doc-dialog__link"
                  :href="token.href"
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  {{ token.text }}
                </a>
                <template v-else>{{ token.text }}</template>
              </template>
            </template>
          </p>

          <ul v-else-if="block.type === 'unordered-list'" class="legal-doc-dialog__list">
            <li v-for="(item, itemIndex) in block.items" :key="itemIndex">
              <template v-for="(token, tokenIndex) in item" :key="tokenIndex">
                <strong v-if="token.type === 'strong'">{{ token.text }}</strong>
                <code v-else-if="token.type === 'code'" class="legal-doc-dialog__code">{{ token.text }}</code>
                <a
                  v-else-if="token.type === 'link'"
                  class="legal-doc-dialog__link"
                  :href="token.href"
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  {{ token.text }}
                </a>
                <template v-else>{{ token.text }}</template>
              </template>
            </li>
          </ul>

          <ol
            v-else-if="block.type === 'ordered-list'"
            class="legal-doc-dialog__list legal-doc-dialog__list--ordered"
          >
            <li v-for="(item, itemIndex) in block.items" :key="itemIndex">
              <template v-for="(token, tokenIndex) in item" :key="tokenIndex">
                <strong v-if="token.type === 'strong'">{{ token.text }}</strong>
                <code v-else-if="token.type === 'code'" class="legal-doc-dialog__code">{{ token.text }}</code>
                <a
                  v-else-if="token.type === 'link'"
                  class="legal-doc-dialog__link"
                  :href="token.href"
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  {{ token.text }}
                </a>
                <template v-else>{{ token.text }}</template>
              </template>
            </li>
          </ol>

          <blockquote v-else-if="block.type === 'blockquote'" class="legal-doc-dialog__quote">
            <p v-for="(line, lineIndex) in block.lines" :key="lineIndex">
              <template v-for="(token, tokenIndex) in line" :key="tokenIndex">
                <strong v-if="token.type === 'strong'">{{ token.text }}</strong>
                <code v-else-if="token.type === 'code'" class="legal-doc-dialog__code">{{ token.text }}</code>
                <a
                  v-else-if="token.type === 'link'"
                  class="legal-doc-dialog__link"
                  :href="token.href"
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  {{ token.text }}
                </a>
                <template v-else>{{ token.text }}</template>
              </template>
            </p>
          </blockquote>

          <hr v-else-if="block.type === 'divider'" class="legal-doc-dialog__divider" />
        </template>
      </article>

      <el-empty v-else :description="t('settings.legal.previewEmpty')" />
    </div>

    <template #footer="{ close }">
      <el-button type="primary" @click="close">
        {{ t('login.legalDialogClose') }}
      </el-button>
    </template>
  </app-dialog>
</template>

<script setup lang="ts">
import { computed } from 'vue';
import { useI18n } from 'vue-i18n';
import type { LegalDocumentItem } from '@/api/system/settingsCenter';
import AppDialog from '@/components/app-dialog/main.vue';
import InlineHint from '@/components/inline-hint/main.vue';
import StatusTag from '@/components/status-tag/main.vue';
import { isSafeLegalUrl } from '@/store/siteConfig';
import { parseSafeLegalMarkdown } from './safeMarkdown';

const props = withDefaults(
  defineProps<{
    modelValue: boolean;
    document: LegalDocumentItem | null;
    fallbackTitle?: string;
    preview?: boolean;
  }>(),
  {
    fallbackTitle: '',
    preview: false,
  }
);

const emit = defineEmits<{
  'update:modelValue': [visible: boolean];
}>();

const { t } = useI18n();

const visible = computed({
  get: () => props.modelValue,
  set: value => emit('update:modelValue', value),
});

const dialogTitle = computed(
  () =>
    props.document?.title?.trim() ||
    props.fallbackTitle?.trim() ||
    t('login.legalTermsDefaultTitle')
);

const versionLabel = computed(() => props.document?.version?.trim() || '');

const dialogSubtitle = computed(() => {
  if (props.preview) {
    return versionLabel.value
      ? t('settings.legal.previewDialogSubtitle', { version: versionLabel.value })
      : t('settings.legal.previewDialogNoVersion');
  }
  return versionLabel.value
    ? t('login.legalDialogVersion', { version: versionLabel.value })
    : undefined;
});

const isUrlMode = computed(() => props.document?.mode === 'url');

const safeExternalUrl = computed(() => {
  const raw = props.document?.url?.trim() || '';
  return isSafeLegalUrl(raw) ? raw : '';
});

const blocks = computed(() =>
  isUrlMode.value ? [] : parseSafeLegalMarkdown(props.document?.content || '')
);

const openExternalUrl = () => {
  if (!safeExternalUrl.value) return;
  window.open(safeExternalUrl.value, '_blank', 'noopener,noreferrer');
};
</script>

<style scoped lang="scss">
.legal-doc-dialog {
  min-width: 0;
  color: var(--saber-text-primary);
}

.legal-doc-dialog__external {
  display: flex;
  flex-direction: column;
  gap: var(--saber-space-3);
}

.legal-doc-dialog__external-link {
  padding: var(--saber-space-3);
  border: 1px solid var(--saber-border);
  border-radius: var(--saber-radius-control);
  background: var(--saber-surface-muted);
  color: var(--saber-accent-text);
  font-family: var(--saber-font-mono);
  font-size: var(--saber-font-size-xs);
  word-break: break-all;
  text-decoration: none;

  &:hover {
    text-decoration: underline;
  }
}

.legal-doc-dialog__external-actions {
  display: flex;
  justify-content: flex-start;
}

.legal-doc-dialog__content {
  display: flex;
  flex-direction: column;
  gap: var(--saber-space-3);
  max-height: 60vh;
  overflow-y: auto;
  padding-right: var(--saber-space-1);
  font-size: var(--saber-font-size-base);
  line-height: var(--saber-line-height-relaxed);
  overflow-wrap: anywhere;
}

.legal-doc-dialog__h1,
.legal-doc-dialog__h2,
.legal-doc-dialog__h3 {
  margin: var(--saber-space-2) 0 0;
  color: var(--saber-text-primary);
  font-weight: 600;
  line-height: var(--saber-line-height-tight);
}

.legal-doc-dialog__h1 {
  font-size: var(--saber-font-size-xl);
}

.legal-doc-dialog__h2 {
  font-size: var(--saber-font-size-lg);
}

.legal-doc-dialog__h3 {
  font-size: var(--saber-font-size-md);
}

.legal-doc-dialog__paragraph {
  margin: 0;
  color: var(--saber-text-secondary);
}

.legal-doc-dialog__list {
  margin: 0;
  padding-left: var(--saber-space-5);
  color: var(--saber-text-secondary);
  display: flex;
  flex-direction: column;
  gap: var(--saber-space-1);
}

.legal-doc-dialog__quote {
  margin: 0;
  padding: var(--saber-space-2) var(--saber-space-3);
  border-left: 3px solid var(--saber-border-strong);
  border-radius: var(--saber-radius-xs);
  background: var(--saber-surface-muted);
  color: var(--saber-text-secondary);

  p {
    margin: 0;
  }
}

.legal-doc-dialog__divider {
  width: 100%;
  margin: var(--saber-space-2) 0;
  border: 0;
  border-top: 1px solid var(--saber-border);
}

.legal-doc-dialog__code {
  padding: 0 var(--saber-space-1);
  border-radius: var(--saber-radius-xs);
  background: var(--saber-surface-muted);
  font-family: var(--saber-font-mono);
  font-size: var(--saber-font-size-xs);
  color: var(--saber-text-primary);
}

.legal-doc-dialog__link {
  color: var(--saber-accent-text);
  text-decoration: underline;
  text-underline-offset: 2px;
}
</style>
