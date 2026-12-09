export const OIDC_TRANSACTION_KEY = 'saber-oidc-transaction-v1';
export const OIDC_LOGOUT_KEY = 'saber-oidc-logout-v1';

/** 主动退出或改用其他登录方式时，旧授权回调不得恢复会话。 */
export const clearOidcLogin = () => sessionStorage.removeItem(OIDC_TRANSACTION_KEY);
