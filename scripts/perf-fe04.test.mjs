import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import { test } from 'node:test';
import ts from 'typescript';
import * as IconsVue from '@element-plus/icons-vue';

const evaluateTs = (filePath, mocks = {}) => {
  const source = fs.readFileSync(filePath, 'utf8');
  const { outputText } = ts.transpileModule(source, {
    compilerOptions: {
      target: ts.ScriptTarget.ES2022,
      module: ts.ModuleKind.CommonJS,
      esModuleInterop: true,
    },
  });
  const mod = { exports: {} };
  vm.runInNewContext(outputText, {
    module: mod,
    exports: mod.exports,
    require: name => {
      if (name in mocks) return mocks[name];
      throw new Error(`Unexpected require in ${filePath}: ${name}`);
    },
  });
  return mod.exports;
};

test('PERF-FE-04: ELEMENT_MENU_ICONS 与 canonicalElementIcons 83 个白名单图标 100% 一致', () => {
  const menuSource = fs.readFileSync('src/router/menu.ts', 'utf8');
  const match = menuSource.match(/const canonicalElementIcons = \[(.*?)\] as const;/s);
  assert.ok(match, '必须存在 canonicalElementIcons 白名单');
  const canonical = [...match[1].matchAll(/'([A-Za-z0-9_]+)'/g)].map(m => m[1]);
  assert.equal(canonical.length, 83);

  const menuIconsMod = evaluateTs('src/router/menuIcons.ts', {
    '@element-plus/icons-vue': IconsVue,
  });
  const keys = Object.keys(menuIconsMod.ELEMENT_MENU_ICONS).sort();
  assert.deepEqual(keys, [...canonical].sort());
  for (const name of canonical) {
    assert.ok(
      menuIconsMod.resolveElementMenuIcon(name),
      `图标 ${name} 必须能从静态映射解析`
    );
  }
  assert.equal(menuIconsMod.resolveElementMenuIcon('icon-caidan'), undefined);
});

test('PERF-FE-04: main.ts 移除全量 ElementPlus 与全量图标注册，oidc.ts 懒加载 jose', () => {
  const mainSrc = fs.readFileSync('src/main.ts', 'utf8');
  assert.equal(mainSrc.includes('ElementPlusIconsVue'), false);
  assert.equal(mainSrc.includes('app.use(ElementPlus)'), false);
  assert.equal(mainSrc.includes('app.use(ElLoading)'), true);
  assert.equal(mainSrc.includes('await createAppI18n('), true);

  const oidcSrc = fs.readFileSync('src/utils/oidc.ts', 'utf8');
  assert.doesNotMatch(oidcSrc, /^import\s+\{[^}]*\}\s+from\s+['"]jose['"]/m);
  assert.match(oidcSrc, /await import\(['"]jose['"]\)/);
});
