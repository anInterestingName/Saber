import Cookies from 'js-cookie';

const TokenKey = 'saber3-access-token';
const RefreshTokenKey = 'saber3-refresh-token';

// 升级时移除旧的可读 Token Cookie，新的短令牌只保存在标签页会话存储。
Cookies.remove(TokenKey);
Cookies.remove(RefreshTokenKey);

export function getToken() {
  return sessionStorage.getItem(TokenKey) || undefined;
}

export function setToken(token) {
  sessionStorage.setItem(TokenKey, token);
}

export function getRefreshToken() {
  return undefined;
}

export function setRefreshToken(_token) {
  removeRefreshToken();
}

export function removeToken() {
  sessionStorage.removeItem(TokenKey);
  return Cookies.remove(TokenKey);
}

export function removeRefreshToken() {
  sessionStorage.removeItem(RefreshTokenKey);
  return Cookies.remove(RefreshTokenKey);
}
