// 类型环境声明：仅服务编辑器类型服务与 vue-tsc 门禁，不参与构建；
// vite/client 与 element-plus/global 环境类型由 tsconfig 的 `types` 数组引入。

// 扩展目标使用 '@vue/runtime-core'，为 Options API 页面补齐运行时全局属性；
// @vue/runtime-core 以 devDependency 钉在与 vue 一致的版本，保证根目录可解析。
declare module '@vue/runtime-core' {
  // main.ts 挂载的 globalProperties，仅 Options API 可经 this 取用
  interface ComponentCustomProperties {
    $dayjs: typeof import('dayjs');
    website: typeof import('@/config/website').default;
    getScreen: typeof import('@/utils/util').getScreen;
    $route: import('vue-router').RouteLocationNormalizedLoaded;
    $router: import('vue-router').Router;
  }
}

declare module 'vue-router' {
  // src/router/dynamic-router.ts 运行时挂载
  interface Router {
    $dynamicRouter: import('@/router/dynamic-router').DynamicRouterManager;
  }
}

declare module 'axios' {
  // src/axios.ts 拦截器约定的自定义配置字段
  interface AxiosRequestConfig {
    /** 请求元信息：isToken 是否携带令牌（默认携带）；isSerialize 是否表单序列化提交 */
    meta?: {
      isToken?: boolean;
      isSerialize?: boolean;
      /** 标准 OIDC 协议响应不使用 Blade 业务响应格式。 */
      oidcProtocol?: boolean;
      skipRefresh?: boolean;
      skipUnauthorized?: boolean;
      /** 仅供匿名邮箱发码/验码端点使用，认证请求仍以会话租户为准。 */
      anonymousTenantId?: string;
      /** 流式通知失败在局部展示，避免后台重连弹出全局提示。 */
      silentError?: boolean;
      /** 后台长连接或静默请求跳过顶部 NProgress 加载条。 */
      skipProgress?: boolean;
      browserSessionAccessToken?: string;
    };
    /** 防止旧登录/租户的在途响应覆盖当前界面；刷新沿用同一generation */
    sessionGeneration?: string;
    /** 认证过期响应最多重放一次，避免刷新重试循环 */
    authRetried?: boolean;
    /** 以 AES 加密令牌头（crypto 前缀） */
    cryptoToken?: boolean;
  }
}

declare global {
  // utils/util.ts 全屏三函数的旧内核兜底分支所需的浏览器前缀成员（标准 lib.dom 未收录）
  interface Document {
    webkitIsFullScreen?: boolean;
    webkitFullscreenElement?: Element | null;
    mozFullScreenElement?: Element | null;
    webkitExitFullscreen?: () => void;
    mozCancelFullScreen?: () => void;
  }
  interface HTMLElement {
    webkitRequestFullscreen?: () => void;
    mozRequestFullScreen?: () => void;
  }

  // utils/util.ts openWindow 的 Firefox 旧属性兜底分支
  interface Screen {
    left?: number;
    top?: number;
  }
}

export {};
