const createExceptions = (rule, path, values, category, reason, owner) =>
  values.map(match => ({
    rule,
    path,
    scope: 'source',
    match,
    category,
    reason,
    owner,
  }));

const createValueExceptions = (path, values, category, reason, owner) =>
  createExceptions('UI001', path, values, category, reason, owner);

export const ruleLevels = {
  UI001: 'error',
  UI002: 'error',
  UI003: 'error',
  UI004: 'error',
  UI005: 'error',
  UI006: 'error',
  UI007: 'error',
  UI008: 'error',
  UI009: 'error',
  UI010: 'error',
  UI011: 'error',
  UI012: 'error',
  UI013: 'error',
  UI014: 'error',
  UI015: 'error',
  UI016: 'error',
  UI017: 'error',
};

export const ruleNames = {
  UI001: 'raw-theme-color',
  UI002: 'raw-radius',
  UI003: 'raw-shadow',
  UI004: 'raw-spacing',
  UI005: 'direct-dialog',
  UI006: 'direct-drawer',
  UI007: 'element-internal',
  UI008: 'important',
  UI009: 'page-layout',
  UI010: 'forbidden-ui',
  UI011: 'raw-overlay-size',
  UI012: 'unscoped-global',
  UI013: 'raw-font-family',
  UI014: 'overlay-token-override',
  UI015: 'direct-descriptions',
  UI016: 'direct-basic-container',
  UI017: 'direct-pagination',
};

export const pageLayouts = {
  'src/views/asset/prompt.vue': 'content',
  'src/views/authority/apiscope.vue': 'workspace',
  'src/views/authority/datascope.vue': 'workspace',
  'src/views/authority/role.vue': 'workspace',
  'src/views/base/region.vue': 'workspace',
  'src/views/commerce/catalog.vue': 'workspace',
  'src/views/commerce/inventory.vue': 'workspace',
  'src/views/commerce/my-assets.vue': 'content',
  'src/views/commerce/my-orders.vue': 'content',
  'src/views/commerce/orders.vue': 'workspace',
  'src/views/commerce/payment-settings.vue': 'content',
  'src/views/commerce/points.vue': 'workspace',
  'src/views/commerce/promo-codes.vue': 'workspace',
  'src/views/commerce/reconciliation.vue': 'workspace',
  'src/views/commerce/settings.vue': 'content',
  'src/views/commerce/shop.vue': 'content',
  'src/views/desk/notice.vue': 'workspace',
  'src/views/monitor/log/api.vue': 'workspace',
  'src/views/monitor/log/error.vue': 'workspace',
  'src/views/monitor/log/usual.vue': 'workspace',
  'src/views/report/reportlist.vue': 'workspace',
  'src/views/resource/attach.vue': 'workspace',
  'src/views/resource/oss.vue': 'workspace',
  'src/views/system/client.vue': 'workspace',
  'src/views/system/dept.vue': 'workspace',
  'src/views/system/dict.vue': 'workspace',
  'src/views/system/mail.vue': 'content',
  'src/views/system/menu.vue': 'workspace',
  'src/views/system/param.vue': 'workspace',
  'src/views/system/post.vue': 'workspace',
  'src/views/system/tag.vue': 'workspace',
  'src/views/system/tenant.vue': 'workspace',
  'src/views/system/topmenu.vue': 'workspace',
  'src/views/system/user.vue': 'workspace',
  'src/views/tool/code.vue': 'workspace',
  'src/views/tool/datasource.vue': 'workspace',
  'src/views/user/info.vue': 'content',
  'src/views/vpn/accounts.vue': 'workspace',
  'src/views/vpn/my-subscriptions.vue': 'content',
  'src/views/vpn/panel.vue': 'workspace',
  'src/views/vpn/plans.vue': 'workspace',
  'src/views/vpn/settings.vue': 'content',
  'src/views/wel/index.vue': 'content',
};

// 模块内嵌子组件（由所属路由页承载 PageContainer，不单独声明页面布局）
export const routePageExceptions = [];

export const exceptions = [
  ...createExceptions(
    'UI004',
    'src/styles/normalize.scss',
    ['0.67em 0', '0 2px', '0.35em 0.625em 0.75em'],
    'third-party-adapter',
    '浏览器 normalize 保留标准元素默认间距。',
    'global-style'
  ),
  ...createExceptions(
    'UI004',
    'src/views/desk/components/notice-editor.vue',
    ['8px 10px'],
    'third-party-adapter',
    '富文本编辑器内部占位区域保持第三方适配间距。',
    'notice-editor'
  ),
  ...createExceptions(
    'UI007',
    'src/components/detail-drawer/main.vue',
    ['.el-drawer__'],
    'third-party-adapter',
    '公共 Drawer 壳层需要控制 Element Plus 的 header、body 和 footer。',
    'overlay'
  ),
  ...createExceptions(
    'UI007',
    'src/components/list-pagination/main.vue',
    ['.el-pagination__'],
    'third-party-adapter',
    '公共分页组件在移动端隐藏低优先级分页信息。',
    'list'
  ),
  ...createExceptions(
    'UI007',
    'src/components/list-panel/main.vue',
    ['.el-table'],
    'third-party-adapter',
    '公共列表面板统一表头、行、固定列和空状态。',
    'list'
  ),
  ...createExceptions(
    'UI007',
    'src/components/page-container/main.vue',
    ['.el-tabs__header'],
    'third-party-adapter',
    '公共页面容器移除页头 Tab 的重复外边距。',
    'page-layout'
  ),
  ...createExceptions(
    'UI007',
    'src/components/search-panel/main.vue',
    ['.el-input__wrapper'],
    'third-party-adapter',
    '公共查询面板统一输入与选择控件边界。',
    'search'
  ),
  ...createExceptions(
    'UI007',
    'src/views/asset/components/prompt-variable-editor.vue',
    ['.el-collapse-item__'],
    'third-party-adapter',
    '提示词变量编辑器需要收敛折叠面板公开结构的间距和边界。',
    'prompt'
  ),
  ...[
    [
      'src/components/detail-drawer/main.vue',
      '公共 Drawer 移动端覆盖 Element Plus 内联宽度。',
      'overlay',
    ],
    [
      'src/components/search-panel/main.vue',
      '查询折叠字段需要覆盖 Element Plus 栅格显示规则。',
      'search',
    ],
    [
      'src/styles/element-plus.scss',
      'Element Plus 全局兼容层需要覆盖组件库默认优先级。',
      'global-style',
    ],
    ['src/styles/iconfont.scss', '图标字体声明需要确保字体族和字号不被业务样式覆盖。', 'icon'],
    ['src/styles/normalize.scss', '浏览器 normalize 保留标准兼容优先级。', 'global-style'],
    ['src/styles/tags.scss', '标签栏工具定位需要覆盖历史内联定位。', 'navigation'],
    ['src/styles/top.scss', '顶部导航需要覆盖 Element Plus 横向菜单默认颜色和边界。', 'navigation'],
    [
      'src/views/desk/components/notice-editor.vue',
      '富文本编辑器高度需要覆盖第三方内联样式。',
      'notice-editor',
    ],
  ].map(([path, reason, owner]) => ({
    rule: 'UI008',
    path,
    scope: 'source',
    match: '!important',
    category: 'third-party-adapter',
    reason,
    owner,
  })),
  ...createValueExceptions(
    'src/config/website.ts',
    ['#1677ff'],
    'theme-preview',
    '默认主色与主题工具的默认值保持一致。',
    'website'
  ),
  ...createValueExceptions(
    'src/views/commerce/styles/pay-tokens.scss',
    [
      '#1677ff',
      '#07c160',
      '#6366f1',
      '#e1251b',
      '#4096ff',
      '#2bd47d',
      '#818cf8',
      '#f87171',
    ],
    'data-color',
    '支付渠道品牌识别色独立于应用主色并区分浅深主题。',
    'commerce'
  ),
  ...createValueExceptions(
    'src/styles/normalize.scss',
    ['#ff0', '#000', '#c0c0c0'],
    'third-party-adapter',
    '浏览器基础 normalize 规则保留标准兼容色值。',
    'global-style'
  ),
  ...createValueExceptions(
    'src/styles/mixin.scss',
    ['hsla(220, 4%, 58%, 0.3)'],
    'third-party-adapter',
    '全局滚动条兼容样式保留独立半透明色。',
    'global-style'
  ),
  ...createValueExceptions(
    'src/utils/theme.ts',
    [
      '#1677ff',
      '#1890ff',
      '#f5222d',
      '#fa541c',
      '#faad14',
      '#13c2c2',
      '#52c41a',
      '#2f54eb',
      '#722ed1',
      '#161b22',
      '#ffffff',
      '#000000',
    ],
    'theme-preview',
    '主色选项与动态色阶混合目标需要保留可验证的固定颜色。',
    'theme'
  ),
  ...createExceptions(
    'UI013',
    'src/styles/iconfont.scss',
    ['iconfont'],
    'third-party-adapter',
    '图标字体家族声明需要保留 iconfont 字体标识。',
    'icon'
  ),
];
