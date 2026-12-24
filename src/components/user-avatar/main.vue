<template>
  <span
    class="user-avatar"
    :class="[
      `user-avatar--${size}`,
      {
        'user-avatar--image': showImage,
        'user-avatar--single': isSingle,
        'user-avatar--wide-single': isWideSingle,
        'user-avatar--wide-double': isWideDouble,
      },
    ]"
    :role="alt ? 'img' : undefined"
    :aria-label="alt || undefined"
    :aria-hidden="alt ? undefined : 'true'"
  >
    <img
      v-if="showImage"
      class="user-avatar__img"
      :src="trimmedSrc"
      alt=""
      @error="handleImageError"
    />
    <span v-else-if="avatarText" class="user-avatar__text" :aria-hidden="alt ? 'true' : undefined">
      {{ avatarText }}
    </span>
    <el-icon v-else class="user-avatar__icon" :aria-hidden="alt ? 'true' : undefined">
      <UserFilled />
    </el-icon>
  </span>
</template>

<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import { UserFilled } from '@element-plus/icons-vue';
import { isWideAvatarText, resolveAvatarText } from '@/utils/avatar';

export type UserAvatarSize = 'xs' | 'sm' | 'md' | 'lg' | 'xl';

export interface UserAvatarProps {
  src?: string;
  realName?: string | null;
  nickName?: string | null;
  name?: string | null;
  account?: string | null;
  size?: UserAvatarSize;
  loadError?: boolean;
  compact?: boolean;
  alt?: string;
}

const props = withDefaults(defineProps<UserAvatarProps>(), {
  src: '',
  realName: undefined,
  nickName: undefined,
  name: undefined,
  account: undefined,
  size: 'sm',
  loadError: false,
  compact: undefined,
  alt: '',
});

const emit = defineEmits<{
  error: [event: Event];
}>();

const internalLoadError = ref(false);

watch(
  () => props.src,
  () => {
    internalLoadError.value = false;
  }
);

watch(
  () => props.loadError,
  next => {
    if (!next) internalLoadError.value = false;
  }
);

const trimmedSrc = computed(() => props.src?.trim() || '');
const showImage = computed(
  () => Boolean(trimmedSrc.value) && !props.loadError && !internalLoadError.value
);

const effectiveCompact = computed(() => props.compact ?? props.size === 'xs');

const avatarText = computed(() =>
  resolveAvatarText(
    {
      realName: props.realName,
      nickName: props.nickName,
      name: props.name,
      account: props.account,
    },
    { compact: effectiveCompact.value }
  )
);

const avatarTextLength = computed(() => Array.from(avatarText.value).length);
const hasWideText = computed(() => isWideAvatarText(avatarText.value));
const isSingle = computed(() => avatarTextLength.value === 1);
const isWideSingle = computed(() => hasWideText.value && avatarTextLength.value === 1);
const isWideDouble = computed(() => hasWideText.value && avatarTextLength.value >= 2);

const handleImageError = (event: Event) => {
  internalLoadError.value = true;
  emit('error', event);
};
</script>

<style scoped lang="scss">
.user-avatar {
  --avatar-bg: var(--saber-accent-soft);
  --avatar-color: var(--saber-accent-text);
  --avatar-border: var(--saber-accent-border);
  display: inline-flex;
  flex: 0 0 auto;
  align-items: center;
  justify-content: center;
  padding: 0;
  overflow: hidden;
  box-sizing: border-box;
  border: 1px solid var(--avatar-border);
  border-radius: var(--saber-radius-round);
  background: var(--avatar-bg);
  color: var(--avatar-color);
  font-weight: 600;
  line-height: 1;
  user-select: none;
  vertical-align: middle;
}

.user-avatar--image {
  --avatar-bg: var(--saber-surface-muted);
  --avatar-border: var(--saber-border);
}

.user-avatar__img {
  display: block;
  width: 100%;
  height: 100%;
  object-fit: cover;
}

.user-avatar__text {
  display: inline-block;
  line-height: 1;
  white-space: nowrap;
}

.user-avatar__icon {
  display: inline-flex;
  align-items: center;
  justify-content: center;
}

.user-avatar--xs {
  width: 22px;
  height: 22px;
  font-size: 10px;
  letter-spacing: -0.02em;

  &.user-avatar--wide-single {
    font-size: 11px;
    letter-spacing: 0;
  }

  .user-avatar__icon {
    font-size: 12px;
  }
}

.user-avatar--sm {
  width: 30px;
  height: 30px;
  font-size: var(--saber-font-size-xs);

  &.user-avatar--wide-double {
    font-size: 11px;
    letter-spacing: -0.02em;
  }

  .user-avatar__icon {
    font-size: 15px;
  }
}

.user-avatar--md {
  width: 34px;
  height: 34px;
  font-size: var(--saber-font-size-xs);

  .user-avatar__icon {
    font-size: 16px;
  }
}

.user-avatar--lg {
  width: 64px;
  height: 64px;
  font-size: var(--saber-font-size-2xl);

  &.user-avatar--single {
    font-size: var(--saber-font-size-3xl);
  }

  .user-avatar__icon {
    font-size: 28px;
  }
}

.user-avatar--xl {
  width: 72px;
  height: 72px;
  font-size: var(--saber-font-size-3xl);

  &.user-avatar--single {
    font-size: 28px;
  }

  .user-avatar__icon {
    font-size: 30px;
  }
}
</style>
