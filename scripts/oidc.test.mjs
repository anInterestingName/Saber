// 使用 Node 内置测试器运行实际 OIDC 工具；仅替换浏览器存储与协议传输。
import { registerHooks } from 'node:module';
import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { exportJWK, generateKeyPair, SignJWT } from 'jose';
import { createPinia } from 'pinia';

const harness = {
  config: {
    issuer: 'https://identity.example/',
    clientId: 'saber-spa',
    audience: 'blade-api',
    redirectUri: 'https://app.example/oidc/callback',
    postLogoutRedirectUri: 'https://app.example/oidc/signed-out',
  },
  session: null,
};
globalThis.__oidcTest = harness;
const sources = {
  '@/config/oidc': 'export const getOidcConfig = () => globalThis.__oidcTest.config;',
  '@/api/oidc':
    'export const oidcProtocolRequest = (...args) => globalThis.__oidcTest.transport(...args);',
  '@/utils/session': 'export const getAuthSession = () => globalThis.__oidcTest.session;',
  '@/api/user': 'export const sendLogs = async () => {};',
  '@/utils/store': 'export const getStore = () => []; export const setStore = () => {};',
  '@/lang': 'export const t = key => key;',
};
registerHooks({
  resolve(specifier, context, next) {
    if (specifier === '@/utils/oidcStorage') {
      return { url: new URL('../src/utils/oidcStorage.ts', import.meta.url).href, shortCircuit: true };
    }
    if (sources[specifier]) return { url: `oidc-test:${specifier}`, shortCircuit: true };
    return next(specifier, context);
  },
  load(url, context, next) {
    if (url.startsWith('oidc-test:'))
      return { format: 'module', source: sources[url.slice(10)], shortCircuit: true };
    return next(url, context);
  },
});
const {
  beginOidcLogin,
  finishOidcLogin,
  clearOidcLogin,
  followOidcRedirect,
  prepareOidcLogout,
  finishOidcLogout,
} = await import('../src/utils/oidc.ts');
const { useLogsStore } = await import('../src/store/logs.ts');
const { publicKey, privateKey } = await generateKeyPair('RS256');
const jwk = { ...(await exportJWK(publicKey)), kid: 'signing', alg: 'RS256', use: 'sig' };
const metadata = {
  issuer: harness.config.issuer,
  authorization_endpoint: 'https://identity.example/oauth2/auth',
  token_endpoint: 'https://identity.example/oauth2/token',
  jwks_uri: 'https://identity.example/.well-known/jwks.json',
  end_session_endpoint: 'https://identity.example/oauth2/sessions/logout',
  revocation_endpoint: 'https://identity.example/oauth2/revoke',
  code_challenge_methods_supported: ['S256'],
};
let storage;
let transaction;
let exchanges;
let tokenMutation;
let sentForms;
beforeEach(() => {
  storage = new Map();
  exchanges = 0;
  sentForms = [];
  tokenMutation = claims => claims;
  harness.session = null;
  globalThis.sessionStorage = {
    getItem: key => storage.get(key) ?? null,
    setItem: (key, value) => storage.set(key, value),
    removeItem: key => storage.delete(key),
  };
  globalThis.window = {
    location: {
      href: 'https://app.example/login',
      pathname: '/login',
      assign(url) {
        this.href = url;
      },
    },
    history: {
      replaceState(_state, _title, path) {
        window.location.href = new URL(path, 'https://app.example').href;
      },
    },
  };
  harness.transport = async (url, form) => {
    if (url.endsWith('/.well-known/openid-configuration')) return structuredClone(metadata);
    if (url === metadata.jwks_uri) return { keys: [jwk] };
    sentForms.push(form);
    if (url === metadata.revocation_endpoint) return;
    assert.equal(url, metadata.token_endpoint);
    exchanges++;
    assert.equal(form.get('code_verifier'), transaction.verifier);
    assert.equal(form.get('redirect_uri'), harness.config.redirectUri);
    assert.equal(form.has('client_secret'), false);
    const sign = claims =>
      new SignJWT(claims)
        .setProtectedHeader({ alg: 'RS256', kid: 'signing' })
        .setIssuedAt()
        .setExpirationTime('5m')
        .setIssuer(metadata.issuer)
        .sign(privateKey);
    const access = await sign({
      sub: '100001:9007199254740993',
      aud: 'blade-api',
      ext: { tenant_id: '100001', user_id: '9007199254740993', category: 'access_token' },
    });
    const identity = tokenMutation({
      sub: '100001:9007199254740993',
      aud: 'saber-spa',
      tenant_id: '100001',
      user_id: '9007199254740993',
      nonce: transaction.nonce,
      at_hash: createHash('sha256').update(access).digest().subarray(0, 16).toString('base64url'),
    });
    return {
      access_token: access,
      id_token: await sign(identity),
      token_type: 'Bearer',
      expires_in: 300,
    };
  };
});
const start = async () => {
  await beginOidcLogin('100001');
  const request = new URL(window.location.href);
  transaction = JSON.parse(storage.get('saber-oidc-transaction-v1'));
  return {
    request,
    callback: `${harness.config.redirectUri}?code=one-use-code&state=${transaction.state}`,
  };
};

test('S256 登录和双令牌校验成功，授权码只消费一次', async () => {
  const { request, callback } = await start();
  assert.equal(request.searchParams.get('code_challenge_method'), 'S256');
  assert.equal(
    request.searchParams.get('code_challenge'),
    createHash('sha256').update(transaction.verifier).digest('base64url')
  );
  const result = await finishOidcLogin(callback);
  assert.equal(result.tenantId, '100001');
  assert.equal(result.token.refresh_token, '');
  await assert.rejects(finishOidcLogin(callback));
  assert.equal(exchanges, 1);
  assert.equal(new URL(window.location.href).search, '');
});
for (const kind of [
  'state',
  'duplicate-state',
  'expired',
  'cancel',
  'wrong-redirect',
  'changed-session',
]) {
  test(`回调 ${kind} 不交换授权码`, async () => {
    let { callback } = await start();
    if (kind === 'state') callback = callback.replace(transaction.state, 'tampered');
    if (kind === 'duplicate-state') callback += `&state=${transaction.state}`;
    if (kind === 'expired') {
      transaction.createdAt -= 600001;
      storage.set('saber-oidc-transaction-v1', JSON.stringify(transaction));
    }
    if (kind === 'cancel') callback = callback.replace('code=one-use-code', 'error=access_denied');
    if (kind === 'wrong-redirect') callback = callback.replace('/oidc/callback', '/other');
    if (kind === 'changed-session') harness.session = { generation: 'new-login' };
    await assert.rejects(finishOidcLogin(callback));
    assert.equal(exchanges, 0);
  });
}
for (const kind of ['nonce', 'tenant_id', 'user_id', 'aud', 'at_hash', 'azp']) {
  test(`拒绝不匹配的 ID Token ${kind}`, async () => {
    const { callback } = await start();
    tokenMutation = claims => ({ ...claims, [kind]: 'other' });
    await assert.rejects(finishOidcLogin(callback));
  });
}
test('拒绝非身份服务源的 challenge 重定向', () => {
  assert.throws(() => followOidcRedirect('https://attacker.example/'));
  assert.throws(() => followOidcRedirect('javascript:alert(1)'));
  assert.throws(() => followOidcRedirect('blob:https://identity.example/test'));
});
test('前端错误日志不保留授权码和Challenge参数', () => {
  window.location.href =
    'https://app.example/oidc/callback?code=private-code&state=private-state&login_challenge=private-login&id_token_hint=private-id';
  const logs = useLogsStore(createPinia());
  logs.addLog({ message: '测试错误' });
  assert.equal(logs.logsList.length, 1);
  assert.doesNotMatch(JSON.stringify(logs.logsList), /private-/);
});
test('主动退出后旧登录回调不能恢复身份', async () => {
  const { callback } = await start();
  clearOidcLogin();
  await assert.rejects(finishOidcLogin(callback));
  assert.equal(exchanges, 0);
});
test('登出撤销后校验一次性 state，旧回调不能清除新会话', async () => {
  const redirect = new URL(await prepareOidcLogout('test-access', 'test-id'));
  assert.equal(sentForms[0].get('token_type_hint'), 'access_token');
  window.location.href = `${harness.config.postLogoutRedirectUri}?state=${redirect.searchParams.get(
    'state'
  )}`;
  finishOidcLogout();
  assert.throws(finishOidcLogout);
  const next = new URL(await prepareOidcLogout('test-access', 'test-id'));
  window.location.href = `${harness.config.postLogoutRedirectUri}?state=${next.searchParams.get(
    'state'
  )}`;
  harness.session = { generation: 'new-login' };
  assert.throws(finishOidcLogout);
});
