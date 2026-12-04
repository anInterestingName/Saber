import type { BladeResponse } from '@/types/option';

/** 新网关只在认证结果内返回令牌，不包含用户资料。 */
export interface TokenResult {
  access_token: string;
  refresh_token: string;
  token_type: string;
  expires_in: number;
  license?: string;
}

export interface AuthResponse<T> extends BladeResponse<T> {
  success: boolean;
}

export interface BackendUser {
  id: string;
  tenant_id: string;
  account: string;
  name: string;
  real_name: string;
  email: string;
  phone: string;
  dept_id: string;
  post_id?: string;
  role_id: string;
  status: number;
  avatar?: string;
}

export interface UserContext {
  user: BackendUser;
  roles: string[];
  permissions: string[];
}

export interface CaptchaResult {
  captcha_key: string;
  image: string;
}
