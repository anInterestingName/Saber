// 隔离网络和计时器，验证忘记密码的两步流程及凭据清理。
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import vm from 'node:vm';
import { parse } from '@vue/compiler-sfc';
import ts from 'typescript';
import { computed, ref } from 'vue';

const source = parse(readFileSync('src/page/login/forgot-password.vue', 'utf8')).descriptor.scriptSetup.content;
const compiled = ts.transpileModule(source, {
  compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS },
}).outputText;

function fixture({ send } = {}) {
  const sent = [];
  const confirmed = [];
  const events = [];
  let clock = 0;
  let tick;
  let unmount;
  let captchaCalls = 0;
  const imports = {
    vue: {
      computed,
      ref,
      onMounted: callback => callback(),
      onBeforeUnmount: callback => { unmount = callback; },
    },
    'element-plus': { ElMessage: { success() {} } },
    'vue-i18n': { useI18n: () => ({ t: key => key }) },
    '@/api/user': { getCaptcha: async () => {
      captchaCalls++;
      return { data: { data: { captcha_key: 'image-key', image: 'synthetic-image' } } };
    } },
    '@/api/email': {
      sendPasswordResetCode: async (tenant, data) => {
        sent.push({ tenant, ...data });
        return send ? send(sent.length) : {
          data: { data: { accepted: true, transaction: String(sent.length).repeat(64), retryAfterSeconds: 60 } },
        };
      },
      confirmPasswordReset: async (tenant, data) => {
        confirmed.push({ tenant, ...data });
        return { data: { data: { reset: true } } };
      },
    },
  };
  const script = vm.runInNewContext(compiled + `
    ({ email, captchaCode, emailCode, newPassword, confirmPassword, transaction, validationError,
       remaining, resending, submit, editEmail, leave, startResending })
  `, {
    exports: {},
    require: name => imports[name],
    defineProps: () => ({ tenantId: '100001' }),
    defineEmits: () => (...args) => events.push(args),
    Date: { now: () => clock },
    TextEncoder,
    setInterval: callback => { tick = callback; return 1; },
    clearInterval: () => { tick = undefined; },
  });
  return {
    ...script,
    sent,
    confirmed,
    events,
    unmount,
    captchaCalls: () => captchaCalls,
    advance: seconds => { clock += seconds * 1000; tick?.(); },
  };
}

async function sendCode(form) {
  await new Promise(resolve => setImmediate(resolve));
  form.email.value = ' RESET1@example.test ';
  form.captchaCode.value = '0123';
  await form.submit();
}

function typePassword(form) {
  form.emailCode.value = '010203';
  form.newPassword.value = ' Reset-pass1 ';
  form.confirmPassword.value = ' Reset-pass1 ';
}

test('发送和确认仅传输必要字段，重置后只返回规范化邮箱', async () => {
  const form = fixture();
  await sendCode(form);
  assert.deepEqual(form.sent, [{ tenant: '100001', email: 'reset1@example.test', captchaKey: 'image-key', captchaCode: '0123' }]);
  assert.equal(form.remaining.value, 60);
  typePassword(form);
  await form.submit();
  assert.equal(form.confirmed[0].newPassword, ' Reset-pass1 ');
  assert.deepEqual(form.events, [['success', 'reset1@example.test']]);
  for (const field of ['newPassword', 'confirmPassword', 'emailCode', 'transaction', 'captchaCode']) {
    assert.equal(form[field].value, '');
  }
});

test('重发等待约定冷却并要求新图形验证码，修改邮箱清除重置凭据', async () => {
  const form = fixture();
  await sendCode(form);
  form.startResending();
  assert.equal(form.resending.value, false);
  form.advance(60);
  form.startResending();
  assert.equal(form.resending.value, true);
  await sendCode(form);
  assert.equal(form.transaction.value, '2'.repeat(64));
  assert.equal(form.captchaCalls(), 2);
  typePassword(form);
  form.editEmail();
  assert.equal(form.remaining.value, 60);
  assert.equal(form.transaction.value, '');
  assert.equal(form.newPassword.value, '');
  form.leave();
  assert.deepEqual(form.events, [['back']]);
});

test('重复提交只受理一次，卸载后丢弃晚到验证码事务', async () => {
  let reply;
  const form = fixture({ send: () => new Promise(resolve => { reply = resolve; }) });
  const sending = sendCode(form);
  await new Promise(resolve => setImmediate(resolve));
  await form.submit();
  assert.equal(form.sent.length, 1);
  form.unmount();
  reply({ data: { data: { accepted: true, transaction: 'a'.repeat(64), retryAfterSeconds: 60 } } });
  await sending;
  assert.equal(form.transaction.value, '');
  assert.equal(form.captchaCode.value, '');
  assert.deepEqual(form.events, []);
});

test('发送失败刷新图形验证码，字节超限和确认密码空格差异不会发出确认请求', async () => {
  const form = fixture({
    send: count => {
      if (count === 1) throw new Error('isolated request failure');
      return { data: { data: { accepted: true, transaction: 'a'.repeat(64) } } };
    },
  });
  await sendCode(form);
  assert.equal(form.captchaCalls(), 2);
  assert.equal(form.transaction.value, '');
  await sendCode(form);
  typePassword(form);
  form.newPassword.value = '密'.repeat(21) + 'a1';
  await form.submit();
  assert.equal(form.validationError.value, 'login.forgotPasswordRule');
  typePassword(form);
  form.confirmPassword.value = form.confirmPassword.value.trim();
  await form.submit();
  assert.equal(form.validationError.value, 'login.confirmPasswordRule');
  assert.equal(form.confirmed.length, 0);
});
