/**
 * 全局配置文件
 */
import type { AppSetting } from '@/types/setting';

const setting: AppSetting = {
  theme: 'system',
  colorPrimary: '#2563eb',
  sidebarTheme: 'auto',
  layout: 'mix',
  contentWidth: 'fixed',
  sidebar: 'vertical',
  tag: false,
  debug: false,
  collapse: true,
  search: false,
  lock: false,
  fullscreen: true,
  menu: true,
};

export default {
  title: 'staratlas',
  logo: 'S',
  key: 'saber', //配置主键,目前用于存储
  indexTitle: 'staratlas',
  clientId: 'saber', // 客户端id
  clientSecret: 'saber_secret', // 客户端密钥
  tenantMode: true, // 是否开启租户模式
  loginTenantVisible: false, // 登录与注册入口隐藏租户选择，沿用配置或既有认证上下文
  captchaMode: true, // 新认证中心强制图形验证码
  defaultTenantId: '000000', // 未登录时使用的默认租户
  tokenTime: 3000, // 历史配置；新会话刷新以expires_in为准
  Authorization: 'Blade-Auth',
  //http的status默认放行不才用统一处理的,
  statusWhiteList: [],
  //配置首页不可关闭
  setting,
  firstPage: {
    name: 'dashboard',
    path: '/wel/index',
    meta: {
      i18n: 'dashboard',
    },
  },
  //配置菜单的属性
  menu: {
    iconDefault: 'icon-caidan',
    label: 'name',
    path: 'path',
    icon: 'source',
    children: 'children',
    query: 'query',
    href: 'path',
    meta: 'meta',
  },
  //auth配置
  auth: {
    // 使用后端工程 @org.springblade.test.Sm2KeyGenerator 获取
    publicKey:
      '04d4c3073bfff5ebc0a25d9266e7b037a64143829f099151ab340689675a9bcb6124c61ddb7de78984129a003b35b2b92e972349d6836c955febf44a1e3c2439ff',
  },
  // 授权地址
  authUrl: 'http://localhost/blade-auth/oauth/render',
  // 报表设计器地址(cloud端口为8108,boot端口为80)
  reportUrl: 'http://localhost:8108/ureport',
};
