import assert from 'node:assert/strict';
import fs from 'node:fs';
import { test } from 'node:test';
import vm from 'node:vm';
import ts from 'typescript';

const loadPresentation = () => {
  const file = 'src/views/vpn/subscriptionPresentation.ts';
  const source = fs.readFileSync(file, 'utf8');
  const code = ts.transpileModule(source, {
    compilerOptions: {
      target: ts.ScriptTarget.ES2022,
      module: ts.ModuleKind.CommonJS,
      esModuleInterop: true,
    },
    fileName: file,
  }).outputText;
  const mod = { exports: {} };
  vm.runInNewContext(code, {
    exports: mod.exports,
    module: mod,
    require: name => {
      assert.equal(name, '@/lang');
      return { t: key => key, te: () => false };
    },
    URL,
    TextEncoder,
    btoa,
  });
  return mod.exports;
};

test('maskSubscriptionLink masks Marzban path tokens and preserves non-percent-encoded bullets', () => {
  const { maskSubscriptionLink } = loadPresentation();
  const marzban = 'https://panel.example.com/sub/a8K9mP2xQ7vL4nR1zW6cT3yH5bJ8dF0e';
  const masked = maskSubscriptionLink(marzban);
  assert.equal(masked, 'https://panel.example.com/sub/a8K9mP••••••dF0e');
  assert.equal(masked.includes('%E2%80%A2'), false);
  assert.notEqual(masked, marzban);

  const shortPath = 'https://panel.example.com/sub/short123';
  assert.equal(maskSubscriptionLink(shortPath), 'https://panel.example.com/sub/••••••');

  const singleSegment = 'https://panel.example.com/mysecrettoken123456';
  assert.equal(maskSubscriptionLink(singleSegment), 'https://panel.example.com/mysecr••••••3456');
});

test('maskSubscriptionLink masks sensitive query parameters and keeps extra parameters intact', () => {
  const { maskSubscriptionLink } = loadPresentation();
  const queryUrl =
    'https://panel.example.com/api/v1/client/subscribe?flag=clash&token=9f3a8b2c1d4e5f6a7b8c9d0e1f2a3b4c';
  assert.equal(
    maskSubscriptionLink(queryUrl),
    'https://panel.example.com/api/v1/client/subscribe?flag=clash&token=9f3a8b••••••3b4c'
  );
  assert.equal(
    maskSubscriptionLink('https://panel.example.com/sub?key=abcdef1234567890'),
    'https://panel.example.com/sub?key=abcdef••••••7890'
  );
  assert.equal(
    maskSubscriptionLink('https://panel.example.com/sub?secret=short'),
    'https://panel.example.com/sub?secret=••••••'
  );
  assert.equal(
    maskSubscriptionLink('https://panel.example.com/sub?auth=1234567890abcdef'),
    'https://panel.example.com/sub?auth=123456••••••cdef'
  );
});

test('maskSubscriptionLink falls back safely for bare origins, invalid URLs, and empty strings', () => {
  const { maskSubscriptionLink } = loadPresentation();
  assert.equal(maskSubscriptionLink(''), '');

  const bareOrigin = 'https://panel.example.com/';
  const maskedOrigin = maskSubscriptionLink(bareOrigin);
  assert.notEqual(maskedOrigin, bareOrigin);
  assert.equal(maskedOrigin.includes('••••••'), true);

  const nonUrl = 'invalid-raw-subscription-string-12345';
  const maskedRaw = maskSubscriptionLink(nonUrl);
  assert.notEqual(maskedRaw, nonUrl);
  assert.equal(maskedRaw, 'invalid-raw-su••••••-12345');

  assert.equal(maskSubscriptionLink('short-secret'), '••••••');
});

test('buildClientImportUrls generates protocol URIs for all clients with optional UTF-8 plan name', () => {
  const { buildClientImportUrls, encodeBase64Utf8 } = loadPresentation();
  assert.deepEqual(
    { ...buildClientImportUrls('') },
    {
      flclash: '',
      clash: '',
      singbox: '',
      shadowrocket: '',
    }
  );

  const raw = 'https://panel.example.com/sub/a8K9mP2xQ7vL4nR1z';
  const withoutName = buildClientImportUrls(raw);
  assert.equal(withoutName.flclash, `flclash://install-config?url=${encodeURIComponent(raw)}`);
  assert.equal(withoutName.clash, `clash://install-config?url=${encodeURIComponent(raw)}`);
  assert.equal(
    withoutName.singbox,
    `sing-box://import-remote-profile?url=${encodeURIComponent(raw)}`
  );
  assert.equal(withoutName.shadowrocket, `shadowrocket://add/sub://${encodeBase64Utf8(raw)}`);

  const withName = buildClientImportUrls(raw, '标准套餐 V1');
  const encodedPlan = encodeURIComponent('标准套餐 V1');
  assert.equal(withName.flclash, `flclash://install-config?url=${encodeURIComponent(raw)}`);
  assert.equal(
    withName.clash,
    `clash://install-config?url=${encodeURIComponent(raw)}&name=${encodedPlan}`
  );
  assert.equal(
    withName.singbox,
    `sing-box://import-remote-profile?url=${encodeURIComponent(raw)}#${encodedPlan}`
  );
  assert.equal(
    withName.shadowrocket,
    `shadowrocket://add/sub://${encodeBase64Utf8(raw)}?remark=${encodedPlan}`
  );
});
