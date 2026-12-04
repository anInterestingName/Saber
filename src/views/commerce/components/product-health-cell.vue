<template>
  <div class="product-health-cell">
    <div class="product-health-cell__tags">
      <el-tag :type="deliveryTone" size="small" effect="light">
        {{ deliveryLabel }}
      </el-tag>
      <el-tag :type="health.tagType" size="small" effect="light">
        {{ health.label }}
      </el-tag>
    </div>
    <span
      v-if="health.detail"
      class="product-health-cell__detail saber-mono"
      :title="health.detail"
    >
      {{ health.detail }}
    </span>
  </div>
</template>

<script setup lang="ts">
import { computed } from 'vue';
import { useI18n } from 'vue-i18n';
import type { TagProps } from 'element-plus';
import type { Product } from '@/api/commerce/catalog';
import { resolveProductHealthBadge } from '../catalogPresentation';

const props = defineProps<{
  product: Product;
}>();

const { t } = useI18n();

// 交付类型标签映射
const deliveryLabel = computed(() => {
  if (props.product.delivery_type === 'CARD') return t('commerce.product.deliveryCard');
  if (props.product.delivery_type === 'FILE') return t('commerce.product.deliveryFile');
  return t('commerce.product.deliveryService');
});

const deliveryTone = computed<TagProps['type']>(() => {
  if (props.product.delivery_type === 'CARD') return 'success';
  if (props.product.delivery_type === 'SERVICE') return 'primary';
  return 'info';
});

// 统一复用 catalogPresentation 的健康度计算契约
const health = computed(() => resolveProductHealthBadge(props.product));
</script>

<style scoped lang="scss">
.product-health-cell {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: var(--saber-space-1);
  min-width: 0;
}

.product-health-cell__tags {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--saber-space-1);
}

.product-health-cell__detail {
  max-width: 100%;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  color: var(--saber-text-secondary);
  font-size: var(--saber-font-size-xs);
}
</style>
