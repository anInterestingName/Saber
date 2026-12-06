import assert from 'node:assert/strict';
import { existsSync, readFileSync, statSync } from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import { runInNewContext } from 'node:vm';
import ts from 'typescript';
import { createI18n } from 'vue-i18n';

const read = filePath => readFileSync(filePath, 'utf8');
const plain = value => JSON.parse(JSON.stringify(value));

const loadTsModule = (entryFile, mocks = {}) => {
  const cache = new Map();
  const loadSync = target => {
    const abs = path.resolve(target);
    if (cache.has(abs)) return cache.get(abs);
    const out = ts.transpileModule(read(abs), {
      compilerOptions: {
        target: ts.ScriptTarget.ES2022,
        module: ts.ModuleKind.CommonJS,
        esModuleInterop: true,
      },
      fileName: abs,
    }).outputText;
    const mod = { exports: {} };
    cache.set(abs, mod.exports);
    runInNewContext(out, {
      exports: mod.exports,
      module: mod,
      URL,
      Map,
      Set,
      Object,
      Array,
      Math,
      Boolean,
      Number,
      String,
      RegExp,
      require: spec => {
        if (Object.hasOwn(mocks, spec)) return mocks[spec];
        const base = path.resolve(path.dirname(abs), spec);
        for (const candidate of [base, `${base}.ts`, path.join(base, 'index.ts')]) {
          if (existsSync(candidate) && statSync(candidate).isFile()) {
            return loadSync(candidate);
          }
        }
        throw new Error(`Unexpected module dependency: ${spec}`);
      },
    });
    cache.set(abs, mod.exports);
    return mod.exports;
  };
  return loadSync(entryFile);
};

const zhLocale = loadTsModule('src/lang/locales/zh-cn/index.ts').default;
const enLocale = loadTsModule('src/lang/locales/en/index.ts').default;
const getLocaleValue = (localeObj, key) =>
  key.split('.').reduce((acc, part) => acc?.[part], localeObj);

const mailPresets = loadTsModule('src/views/system/mailPresets.ts');

const loadMailApi = mockHandler => {
  const calls = [];
  const api = loadTsModule('src/api/system/mail.ts', {
    '@/axios': {
      __esModule: true,
      default: async config => {
        calls.push(config);
        const payload = mockHandler ? await mockHandler(config) : { ok: true };
        return { data: { code: 200, data: payload } };
      },
    },
  });
  return { api, calls };
};

test('服务商预设清单覆盖全部 7 项内置预设，安全传输与默认端口 helper 符合生产禁明文约束', () => {
  const presets = plain(mailPresets.MAIL_PROVIDER_PRESETS);
  assert.deepEqual(
    presets.map(item => item.code),
    ['resend', 'resend_api', 'qq_exmail', 'aliyun_dm', 'netease_qiye', 'aws_ses', 'custom']
  );

  for (const item of presets) {
    assert.ok(
      typeof getLocaleValue(zhLocale, item.labelKey) === 'string',
      `missing zh labelKey ${item.labelKey}`
    );
    assert.ok(
      typeof getLocaleValue(enLocale, item.labelKey) === 'string',
      `missing en labelKey ${item.labelKey}`
    );
    assert.ok(
      typeof getLocaleValue(zhLocale, item.hintKey) === 'string',
      `missing zh hintKey ${item.hintKey}`
    );
    assert.ok(
      typeof getLocaleValue(enLocale, item.hintKey) === 'string',
      `missing en hintKey ${item.hintKey}`
    );
  }

  assert.equal(mailPresets.getMailProviderPreset('  qq_exmail ')?.host, 'smtp.exmail.qq.com');
  assert.equal(mailPresets.getMailProviderPreset('nonexistent'), undefined);

  assert.deepEqual(plain(mailPresets.getAllowedSecurityModesForProvider('SMTP')), [
    'STARTTLS',
    'IMPLICIT_TLS',
  ]);
  assert.deepEqual(plain(mailPresets.getAllowedSecurityModesForProvider('RESEND_API')), ['HTTPS']);

  assert.equal(mailPresets.getDefaultPortForSecurityMode('STARTTLS'), 587);
  assert.equal(mailPresets.getDefaultPortForSecurityMode('IMPLICIT_TLS'), 465);
  assert.equal(mailPresets.getDefaultPortForSecurityMode('HTTPS'), 443);
});

test('applyMailProviderPreset 按预设准确回填驱动/主机/端口/加密方式并正确处理用户名与 custom 切换', () => {
  assert.deepEqual(plain(mailPresets.applyMailProviderPreset('resend')), {
    preset: 'resend',
    provider: 'SMTP',
    host: 'smtp.resend.com',
    port: 587,
    securityMode: 'STARTTLS',
    username: 'resend',
  });

  // 已有自定义用户名时切换至 resend 不强行覆盖。
  assert.equal(
    mailPresets.applyMailProviderPreset('resend', { username: 'custom-user' }).username,
    'custom-user'
  );

  // 切换至 Resend HTTP API 时清空 SMTP 用户名并锁定 HTTPS 443。
  assert.deepEqual(
    plain(mailPresets.applyMailProviderPreset('resend_api', { username: 'old-smtp-user' })),
    {
      preset: 'resend_api',
      provider: 'RESEND_API',
      host: 'https://api.resend.com',
      port: 443,
      securityMode: 'HTTPS',
      username: '',
    }
  );

  // 切换至国内企业邮预设自动填充隐式 TLS 465。
  assert.deepEqual(plain(mailPresets.applyMailProviderPreset('aliyun_dm')), {
    preset: 'aliyun_dm',
    provider: 'SMTP',
    host: 'smtpdm.aliyun.com',
    port: 465,
    securityMode: 'IMPLICIT_TLS',
    username: '',
  });
  assert.equal(mailPresets.applyMailProviderPreset('netease_qiye').host, 'smtphz.qiye.163.com');
  assert.equal(
    mailPresets.applyMailProviderPreset('aws_ses').host,
    'email-smtp.us-east-1.amazonaws.com'
  );

  // 从 HTTPS API Origin 切回 custom 时清空 API Origin；保留已有 SMTP 主机名。
  assert.equal(
    mailPresets.applyMailProviderPreset('custom', { host: 'https://api.resend.com' }).host,
    ''
  );
  assert.equal(
    mailPresets.applyMailProviderPreset('custom', { host: 'smtp.corp.example.com' }).host,
    'smtp.corp.example.com'
  );
  // 未知预设编码安全回退至 custom。
  assert.equal(mailPresets.applyMailProviderPreset('unknown_preset').preset, 'custom');
});

test('内置 5 个场景元数据与 buildDefaultSampleVariables 对齐变量白名单与优先级', () => {
  const scenes = plain(mailPresets.MAIL_SCENES);
  assert.deepEqual(
    scenes.map(item => item.sceneCode),
    [
      'auth.login_code',
      'auth.register_code',
      'auth.bind_email_code',
      'auth.reset_password_code',
      'system.test_mail',
    ]
  );

  for (const scene of scenes) {
    assert.ok(typeof getLocaleValue(zhLocale, scene.labelKey) === 'string');
    assert.ok(typeof getLocaleValue(enLocale, scene.labelKey) === 'string');
    assert.ok(typeof getLocaleValue(zhLocale, scene.descriptionKey) === 'string');
    assert.ok(typeof getLocaleValue(enLocale, scene.descriptionKey) === 'string');

    if (scene.sceneCode.startsWith('auth.')) {
      assert.equal(scene.ephemeral, true);
      assert.deepEqual(scene.requiredVariables, ['code']);
      assert.deepEqual(scene.optionalVariables, [
        'expiresMinutes',
        'brandName',
        'email',
        'supportEmail',
      ]);
    } else {
      assert.equal(scene.ephemeral, false);
      assert.deepEqual(scene.requiredVariables, []);
      assert.deepEqual(scene.optionalVariables, [
        'brandName',
        'channelName',
        'sentAt',
        'operatorName',
      ]);
    }

    for (const variable of scene.variables) {
      assert.ok(typeof getLocaleValue(zhLocale, variable.labelKey) === 'string');
      assert.ok(typeof getLocaleValue(enLocale, variable.labelKey) === 'string');
    }
  }

  const loginSamples = plain(
    mailPresets.buildDefaultSampleVariables('auth.login_code', {
      brandName: 'Acme Cloud',
      supportEmail: 'help@acme.example',
      channelName: 'IgnoredForAuthScene',
      serverVariables: [{ name: 'code', label: 'Code', required: true, example: '998877' }],
      overrides: { expiresMinutes: '10' },
    })
  );
  assert.equal(loginSamples.code, '998877');
  assert.equal(loginSamples.brandName, 'Acme Cloud');
  assert.equal(loginSamples.supportEmail, 'help@acme.example');
  assert.equal(loginSamples.expiresMinutes, '10');
  assert.equal('channelName' in loginSamples, false);

  const testSamples = plain(
    mailPresets.buildDefaultSampleVariables('system.test_mail', {
      brandName: 'Blade Ops',
      channelName: 'Resend Primary',
      operatorName: 'ops-admin',
    })
  );
  assert.equal(testSamples.brandName, 'Blade Ops');
  assert.equal(testSamples.channelName, 'Resend Primary');
  assert.equal(testSamples.operatorName, 'ops-admin');
  assert.ok(testSamples.sentAt.length > 0);
});

test('变量提取与模板强校验严格对齐后端 pkg/mail（缺失必选、未知变量、非法空白占位符与主/降级正文分层）', () => {
  assert.deepEqual(
    plain(
      mailPresets.extractTemplateVariables(
        'Code {{code}} valid {{expiresMinutes}}m, repeat {{code}}, bad {{ bad }} and {{}}'
      )
    ),
    ['code', 'expiresMinutes', 'bad', '{}']
  );
  assert.deepEqual(
    plain(mailPresets.extractTemplateVariablesFromTexts(['{{brandName}}', '{{code}}', null, ''])),
    ['brandName', 'code']
  );
  assert.equal(mailPresets.isValidMailVariableName('expiresMinutes'), true);
  assert.equal(mailPresets.isValidMailVariableName('code_1'), true);
  assert.equal(mailPresets.isValidMailVariableName('bad-var'), false);
  assert.equal(mailPresets.isValidMailVariableName(' code '), false);
  assert.equal(mailPresets.formatMailVariableToken('code'), '{{code}}');

  // HTML + STRUCTURED 合法模板通过
  const validStructured = plain(
    mailPresets.validateMailTemplateVariables({
      sceneCode: 'auth.login_code',
      format: 'HTML',
      editMode: 'STRUCTURED',
      subject: '[{{brandName}}] Sign-in code',
      structured: {
        heading: 'Verify sign-in',
        intro: 'Use {{code}} within {{expiresMinutes}} minutes.',
        highlightLabel: 'Code',
        bodyNote: 'Target: {{email}}',
        securityNotice: 'Contact {{supportEmail}}',
      },
      customText: 'Code: {{code}}',
    })
  );
  assert.equal(validStructured.valid, true);
  assert.deepEqual(validStructured.missingRequiredVariables, []);
  assert.deepEqual(validStructured.unknownVariables, []);

  // HTML 模式下必选变量仅写在可选 customText 降级正文中不满足主正文要求
  const fallbackOnly = plain(
    mailPresets.validateMailTemplateVariables({
      sceneCode: 'auth.login_code',
      format: 'HTML',
      editMode: 'STRUCTURED',
      subject: 'Sign-in code',
      structured: { intro: 'Missing code in HTML body' },
      customText: 'Code is {{code}}',
    })
  );
  assert.equal(fallbackOnly.valid, false);
  assert.deepEqual(fallbackOnly.missingRequiredVariables, ['code']);
  assert.deepEqual(fallbackOnly.unknownVariables, []);

  // 含花括号内空白 {{ code }}、空占位符 {{}} 与未授权变量 {{password}} 全部被拦截
  const badSyntax = plain(
    mailPresets.validateMailTemplateVariables({
      sceneCode: 'auth.register_code',
      format: 'HTML',
      editMode: 'CUSTOM_HTML',
      subject: 'Register {{ code }} {{}}',
      customHtml: '<p>Secret {{password}}</p>',
    })
  );
  assert.equal(badSyntax.valid, false);
  assert.deepEqual(badSyntax.missingRequiredVariables, ['code']);
  assert.deepEqual(badSyntax.unknownVariables, ['code', '{}', 'password']);

  // HTML + CUSTOM_HTML 忽略非活动的 structured 字段，但仍校验非空 customText 中的未知变量
  const customHtmlFallbackLeak = plain(
    mailPresets.validateMailTemplateVariables({
      sceneCode: 'auth.bind_email_code',
      format: 'HTML',
      editMode: 'CUSTOM_HTML',
      subject: 'Bind email',
      structured: { intro: '{{ignoredInCustomHtml}}' },
      customHtml: '<p>Code: {{code}}</p>',
      customText: 'Fallback leak {{secretToken}}',
    })
  );
  assert.equal(customHtmlFallbackLeak.valid, false);
  assert.deepEqual(customHtmlFallbackLeak.missingRequiredVariables, []);
  assert.deepEqual(customHtmlFallbackLeak.unknownVariables, ['secretToken']);

  // TEXT 格式优先校验 customText，customText 留空时回退 structured 字段（与后端 pkg/mail 对齐）
  const textValid = plain(
    mailPresets.validateMailTemplateVariables({
      sceneCode: 'auth.reset_password_code',
      format: 'TEXT',
      editMode: 'STRUCTURED',
      subject: 'Reset password',
      customText: 'Your reset code is {{code}} (valid {{expiresMinutes}}m).',
    })
  );
  assert.equal(textValid.valid, true);

  const textFallbackStructured = plain(
    mailPresets.validateMailTemplateVariables({
      sceneCode: 'auth.reset_password_code',
      format: 'TEXT',
      editMode: 'STRUCTURED',
      subject: 'Reset password',
      structured: { intro: 'Reset code: {{code}}' },
      customText: '',
    })
  );
  assert.equal(textFallbackStructured.valid, true);

  // system.test_mail 无必选变量，但禁止未授权变量
  const testSceneOk = plain(
    mailPresets.validateMailTemplateVariables({
      sceneCode: 'system.test_mail',
      format: 'HTML',
      editMode: 'STRUCTURED',
      subject: 'Diagnostic test',
      structured: { intro: 'Channel {{channelName}} sent at {{sentAt}}' },
    })
  );
  assert.equal(testSceneOk.valid, true);

  const testSceneUnknown = plain(
    mailPresets.validateVariablesForScene('system.test_mail', ['Leak {{code}}'])
  );
  assert.equal(testSceneUnknown.valid, false);
  assert.deepEqual(testSceneUnknown.unknownVariables, ['code']);
});

test('邮件头注入检测与品牌/发件人格式校验覆盖边界输入', () => {
  assert.equal(mailPresets.hasMailHeaderInjection('Normal subject'), false);
  assert.equal(mailPresets.hasMailHeaderInjection(''), false);
  assert.equal(mailPresets.hasMailHeaderInjection(null), false);
  assert.equal(mailPresets.hasMailHeaderInjection('Hi\r\nBcc: attacker@evil.test'), true);
  assert.equal(mailPresets.hasMailHeaderInjection('Hi\nInjected'), true);
  assert.equal(mailPresets.hasMailHeaderInjection('Null\x00Byte'), true);
  assert.equal(mailPresets.hasMailHeaderInjection('Del\x7fChar'), true);
  assert.deepEqual(
    plain(
      mailPresets.findHeaderInjectionFields({
        subject: 'Safe',
        fromName: 'Bad\rName',
        replyTo: 'ok@example.com',
        extra: 'Bad\nLine',
      })
    ),
    ['fromName', 'extra']
  );

  assert.equal(mailPresets.isValidMailHexColor('#1677FF'), true);
  assert.equal(mailPresets.isValidMailHexColor(' #00aa99 '), true);
  assert.equal(mailPresets.isValidMailHexColor('#fff'), false);
  assert.equal(mailPresets.isValidMailHexColor('1677FF'), false);
  assert.equal(mailPresets.isValidMailHexColor('#1677FFFF'), false);

  assert.equal(mailPresets.isValidOptionalHttpsUrl(''), true);
  assert.equal(mailPresets.isValidOptionalHttpsUrl('   '), true);
  assert.equal(mailPresets.isValidOptionalHttpsUrl('https://cdn.example.com/logo.png'), true);
  assert.equal(mailPresets.isValidOptionalHttpsUrl('http://cdn.example.com/logo.png'), false);
  assert.equal(mailPresets.isValidOptionalHttpsUrl('javascript:alert(1)'), false);
  assert.equal(mailPresets.isValidOptionalHttpsUrl('https://cdn.example.com/\r\nbad'), false);

  assert.equal(mailPresets.isValidMailAddress('no-reply@example.com'), true);
  assert.equal(mailPresets.isValidMailAddress('bad-email'), false);
  assert.equal(mailPresets.isValidMailAddress('a@b.com\r\n'), false);
  assert.equal(mailPresets.isValidMailAddress('<a@b.com>'), false);
});

test('src/api/system/mail.ts 全部 15 个接口路径、方法、CAMEL_CASE 载荷与响应解包严格对齐 mail.proto', async () => {
  const { api, calls } = loadMailApi(cfg => ({ echoedUrl: cfg.url, echoedMethod: cfg.method }));

  assert.deepEqual(plain(api.MAIL_PERMISSIONS), {
    view: 'system:mail:view',
    channelEdit: 'system:mail:channel:edit',
    templateEdit: 'system:mail:template:edit',
    test: 'system:mail:test',
    logView: 'system:mail:log:view',
  });
  assert.equal(api.MAIL_SECRET_MASK, '******');
  assert.equal(api.MAIL_ERROR_CODES.unavailable, 48401);
  assert.equal(api.MAIL_ERROR_CODES.channelConflict, 48403);
  assert.equal(api.MAIL_ERROR_CODES.ssrfBlocked, 48407);
  assert.equal(api.MAIL_ERROR_CODES.templateConflict, 48410);
  assert.equal(api.MAIL_ERROR_CODES.deliveryFailed, 48413);

  const controller = new AbortController();

  const overview = await api.getMailOverview({ silentError: true, signal: controller.signal });
  assert.equal(overview.echoedUrl, '/blade-system/mail/overview');

  await api.updateMailPolicy({ channelMode: 'CUSTOM', revision: '2' });
  await api.listMailChannels({ provider: 'SMTP' });
  await api.saveMailChannel({
    id: '0',
    name: 'Primary SMTP',
    provider: 'SMTP',
    preset: 'resend',
    host: 'smtp.resend.com',
    port: 587.9,
    securityMode: 'STARTTLS',
    username: 'resend',
    secret: 're_test_secret',
    fromAddress: 'no-reply@example.com',
    fromName: 'Blade',
    replyTo: '',
    remark: '',
    revision: 0,
  });
  await api.activateMailChannel({ id: '19001', revision: '1' });
  await api.deactivateMailChannel({ id: '19001', revision: '2' });
  await api.deleteMailChannel({ id: '19001', revision: '3' });
  await api.diagnoseMailChannel({
    channelId: '19001',
    testRecipient: ' ops@example.com ',
    locale: 'zh-CN',
    sceneCode: 'system.test_mail',
  });
  await api.getMailBrandProfile();
  await api.saveMailBrandProfile({
    brandName: 'Blade',
    logoUrl: '',
    primaryColor: '#1677FF',
    defaultFromName: 'Blade Mail',
    footerText: 'Auto email',
    supportEmail: 'support@example.com',
    supportUrl: '',
    revision: '0',
  });
  await api.listMailTemplates({ sceneCode: 'auth.login_code', locale: 'en-US' });
  await api.saveMailTemplate({
    sceneCode: 'auth.login_code',
    locale: 'en-US',
    format: 'HTML',
    editMode: 'STRUCTURED',
    subject: 'Sign in',
    structured: {
      heading: 'Sign in',
      intro: 'Code {{code}}',
      highlightLabel: 'Code',
      bodyNote: '',
      securityNotice: '',
    },
    customHtml: '',
    customText: '',
    revision: '0',
  });
  await api.previewMailTemplate({
    sceneCode: 'auth.login_code',
    locale: 'en-US',
    format: 'HTML',
    editMode: 'STRUCTURED',
    subject: 'Sign in',
    structured: {
      heading: 'Sign in',
      intro: 'Code {{code}}',
      highlightLabel: 'Code',
      bodyNote: '',
      securityNotice: '',
    },
    variables: { code: '123456' },
  });
  await api.resetMailTemplate({ sceneCode: 'auth.login_code', locale: 'en-US', revision: '1' });
  await api.listMailDeliveryLogs(2, 20, {
    sceneCode: 'auth.login_code',
    sendStatus: 'FAILED',
    recipientKeyword: ' a***e ',
    startTime: '2026-12-01 00:00:00',
    endTime: '2026-12-06 23:59:59',
  });

  const expectedCalls = [
    ['get', '/blade-system/mail/overview'],
    ['post', '/blade-system/mail/policy/save'],
    ['get', '/blade-system/mail/channels/list'],
    ['post', '/blade-system/mail/channel/save'],
    ['post', '/blade-system/mail/channel/activate'],
    ['post', '/blade-system/mail/channel/deactivate'],
    ['post', '/blade-system/mail/channel/delete'],
    ['post', '/blade-system/mail/channel/diagnose'],
    ['get', '/blade-system/mail/brand/detail'],
    ['post', '/blade-system/mail/brand/save'],
    ['get', '/blade-system/mail/templates/list'],
    ['post', '/blade-system/mail/template/save'],
    ['post', '/blade-system/mail/template/preview'],
    ['post', '/blade-system/mail/template/reset'],
    ['get', '/blade-system/mail/logs/list'],
  ];

  assert.equal(calls.length, 15);
  expectedCalls.forEach(([method, url], index) => {
    assert.equal(calls[index].method, method, `method mismatch at index ${index}`);
    assert.equal(calls[index].url, url, `url mismatch at index ${index}`);
  });

  assert.equal(calls[0].meta?.silentError, true);
  assert.equal(calls[0].signal, controller.signal);

  // saveMailChannel: 忽略新增态 '0' id，整型截断 port，保留显式清空的 replyTo/remark
  assert.equal('id' in calls[3].data, false);
  assert.equal(calls[3].data.port, 587);
  assert.equal(calls[3].data.replyTo, '');
  assert.equal(calls[3].data.remark, '');

  // diagnoseMailChannel: 默认 35s 超时覆盖后端 30s RPC 超时，自动 trim 收件人
  assert.equal(calls[7].timeout, 35000);
  assert.equal(calls[7].data.testRecipient, 'ops@example.com');
  assert.equal(calls[7].data.channelId, '19001');

  // GET 查询参数严格使用 camelCase 并去除空白
  assert.deepEqual(plain(calls[10].params), { sceneCode: 'auth.login_code', locale: 'en-US' });
  assert.deepEqual(plain(calls[14].params), {
    current: 2,
    size: 20,
    sceneCode: 'auth.login_code',
    sendStatus: 'FAILED',
    recipientKeyword: 'a***e',
    startTime: '2026-12-01 00:00:00',
    endTime: '2026-12-06 23:59:59',
  });
});

test('邮件配置中心双语词条（route.mailSettings、errors.48401..48413、system.mail.*）均可通过 vue-i18n 无错编译', () => {
  assert.equal(zhLocale.route.mailSettings, '邮件设置');
  assert.equal(enLocale.route.mailSettings, 'Mail Settings');

  const i18n = createI18n({
    legacy: false,
    locale: 'zh-cn',
    messages: { 'zh-cn': zhLocale, en: enLocale },
  });

  const sampleParams = {
    tenant: '000000',
    version: '1',
    name: 'Primary',
    ms: '42',
    revision: '3',
    token: '{{code}}',
    vars: '{{code}}',
    scene: 'Login',
    locale: 'zh-CN',
  };

  const renderAllLeaves = (node, prefix) => {
    for (const [key, value] of Object.entries(node)) {
      const fullKey = `${prefix}.${key}`;
      if (typeof value === 'string') {
        const rendered = i18n.global.t(fullKey, sampleParams);
        assert.ok(rendered.length > 0 && rendered !== fullKey, `failed to compile ${fullKey}`);
      } else if (value && typeof value === 'object') {
        renderAllLeaves(value, fullKey);
      }
    }
  };

  renderAllLeaves(zhLocale.system.mail, 'system.mail');
  assert.equal(
    i18n.global.t('system.mail.channels.fromAddressPlaceholder'),
    '例如：no-reply@example.com'
  );
  for (let code = 48401; code <= 48413; code += 1) {
    assert.ok(i18n.global.t(`errors.${code}`).length > 0);
  }

  i18n.global.locale.value = 'en';
  renderAllLeaves(enLocale.system.mail, 'system.mail');
  assert.equal(
    i18n.global.t('system.mail.channels.fromAddressPlaceholder'),
    'e.g. no-reply@example.com'
  );
  for (let code = 48401; code <= 48413; code += 1) {
    assert.ok(i18n.global.t(`errors.${code}`).length > 0);
  }
});
