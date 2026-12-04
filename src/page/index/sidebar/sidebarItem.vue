<template>
  <template v-for="item in menu">
    <el-menu-item
      v-if="validateNull(item[childrenKey]) && validRoles(item)"
      :index="getPath(item)"
      @click="open(item)"
      :key="item[labelKey]"
    >
      <el-icon v-if="isElementMenuIcon(item[iconKey])" class="saber-menu-icon">
        <component :is="item[iconKey]" />
      </el-icon>
      <i v-else class="saber-menu-icon" :class="item[iconKey]"></i>
      <template #title>
        <span :alt="item[pathKey]">{{ getTitle(item) }}</span>
      </template>
    </el-menu-item>
    <el-sub-menu
      v-else-if="!validateNull(item[childrenKey]) && validRoles(item)"
      :index="getPath(item)"
      :key="item[labelKey]"
    >
      <template #title>
        <el-icon v-if="isElementMenuIcon(item[iconKey])" class="saber-menu-icon">
          <component :is="item[iconKey]" />
        </el-icon>
        <i v-else class="saber-menu-icon" :class="item[iconKey]"></i>
        <span>{{ getTitle(item) }}</span>
      </template>
      <template v-for="(child, cindex) in item[childrenKey]" :key="child[labelKey]">
        <el-menu-item
          :index="getPath(child)"
          @click="open(child)"
          v-if="validateNull(child[childrenKey])"
        >
          <el-icon v-if="isElementMenuIcon(child[iconKey])" class="saber-menu-icon">
            <component :is="child[iconKey]" />
          </el-icon>
          <i v-else class="saber-menu-icon" :class="child[iconKey]"></i>
          <template #title>
            <span>{{ getTitle(child) }}</span>
          </template>
        </el-menu-item>
        <sidebar-item v-else :menu="[child]" :key="cindex"></sidebar-item>
      </template>
    </el-sub-menu>
  </template>
</template>
<script>
import { mapActions, mapState } from 'pinia';
import { validateNull } from 'utils/validate';
import website from '@/config/website';
import { useCommonStore } from '@/store/common';
import { useUserStore } from '@/store/user';
import { isElementMenuIcon } from '@/router/menu';
export default {
  name: 'sidebarItem',
  data() {
    return {
      props: website.menu,
    };
  },
  props: {
    menu: Array,
  },
  computed: {
    ...mapState(useUserStore, ['roles']),
    labelKey() {
      return this.props.label;
    },
    pathKey() {
      return this.props.path;
    },
    queryKey() {
      return this.props.query;
    },
    iconKey() {
      return this.props.icon;
    },
    childrenKey() {
      return this.props.children;
    },
  },
  methods: {
    ...mapActions(useCommonStore, ['closeMobileMenu']),
    validateNull,
    isElementMenuIcon,
    getPath(item) {
      return item[this.pathKey];
    },
    getTitle(item) {
      return this.$router.$dynamicRouter.generateTitle(item, this.props);
    },
    validRoles(item) {
      item.meta = item.meta || {};
      return item.meta.roles ? this.roles.some(role => item.meta.roles.includes(role)) : true;
    },
    open(item) {
      this.$router.push({
        path: item[this.pathKey],
        query: item[this.queryKey],
      });
      this.closeMobileMenu();
    },
  },
};
</script>
