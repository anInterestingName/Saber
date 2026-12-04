<template><span hidden aria-hidden="true" /></template>
<script setup lang="ts">
import { onMounted, onBeforeUnmount, watch } from 'vue';
import { useI18n } from 'vue-i18n';
import { ElNotification } from 'element-plus';
import { useNoticeRealtimeStore } from '@/store/noticeRealtime';
const { t } = useI18n();
const notices = useNoticeRealtimeStore();
let notification: ReturnType<typeof ElNotification> | undefined;
watch(
  () => notices.latest,
  item => {
    notification?.close();
    if (item)
      notification = ElNotification({
        title: t('common.noticeRealtime.updatedTitle'),
        message: item.title,
        duration: 5000,
      });
  }
);
onMounted(notices.start);
onBeforeUnmount(() => {
  notification?.close();
  notices.stop();
});
</script>
