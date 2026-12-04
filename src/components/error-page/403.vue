<template>
  <div class="error-page">
    <div class="img" style="background-image: url('/img/403.svg')"></div>
    <div class="content">
      <h1>403</h1>
      <div class="desc">{{ $t('common.errorPage.forbiddenDesc') }}</div>
      <div class="actions">
        <router-link :to="{ path: '/' }">
          <el-button type="primary">{{ $t('common.errorPage.backHome') }}</el-button>
        </router-link>
      </div>
    </div>
  </div>
</template>

<script>
export default {
  name: 'error-403',
};
</script>
<style lang="scss" scoped>
@use './style';
</style>
