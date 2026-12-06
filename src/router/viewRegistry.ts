/** Vite 静态收集视图，后端只能引用已打包的组件。 */
export const viewModules = import.meta.glob<{ default: { name?: string } }>([
  '../views/**/*.vue',
  '!../views/**/components/**',
  '../page/index/index.vue',
  '../page/index/layout.vue',
  '../components/iframe/main.vue',
]);

const componentAliases: Record<string, string> = {
  // 保留后端 /system/role 路径，显式对齐当前前端角色页面。
  'views/system/role': 'views/authority/role',
};

export const resolveMenuComponent = (component: string) => {
  const canonical = componentAliases[component] ?? component;
  if (canonical === 'Layout') return canonical;
  if (canonical.split('/').includes('components')) return undefined;
  return viewModules[`../${canonical}.vue`] ? canonical : undefined;
};
