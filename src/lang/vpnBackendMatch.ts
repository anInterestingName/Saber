/** VPN 后端错误文案匹配常量（供双语字典与前端精确错误识别共享，避免启动阶段双语全量加载）。 */
export const VPN_BACKEND_MATCH_ZH = {
  panelAccountMissing: '面板账户不存在',
  panelConfigChanged: '面板配置已变化，请刷新后重试',
  planChanged: '套餐已变化',
  operatorGrantConfig: '运营发放配置',
  noValidBinding: '无有效开通绑定',
} as const;

export const VPN_BACKEND_MATCH_EN = {
  panelAccountMissing: 'Panel account does not exist',
  panelConfigChanged: 'Panel configuration has changed, please refresh and retry',
  planChanged: 'Plan has changed',
  operatorGrantConfig: 'Operator grant configuration',
  noValidBinding: 'No valid provisioning binding',
} as const;

export type VpnBackendMatchKey = keyof typeof VPN_BACKEND_MATCH_ZH;

/** 全局搜索中工作台/首页的跨语言检索关键词。 */
export const WORKSPACE_HOME_KEYWORDS = ['首页', '工作台'] as const;
