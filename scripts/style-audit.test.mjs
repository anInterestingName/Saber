import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import { test } from 'node:test';
import {
  THEME_TOKEN_FILES,
  evaluateFindings,
  evaluateSaberTokens,
  scanCss,
  scanScript,
  scanVue,
  validateConfig,
} from './style-audit.mjs';

test('style-audit 配置合法且 UI018-UI023 基线零残留', async () => {
  validateConfig();
  const baseline = JSON.parse(
    await fs.readFile(new URL('./style-audit-baseline.json', import.meta.url), 'utf8')
  );
  const residual = baseline.findings.filter(item =>
    ['UI018', 'UI019', 'UI020', 'UI021', 'UI022', 'UI023'].includes(item.rule)
  );
  assert.deepEqual(residual, []);
  assert.deepEqual([...THEME_TOKEN_FILES].sort(), [
    'src/styles/theme/element-bridge.scss',
    'src/styles/theme/primitives.scss',
    'src/styles/theme/semantic.scss',
    'src/styles/theme/settings-tokens.scss',
    'src/styles/theme/tokens.scss',
  ]);
});

test('UI018 拦截非白名单 el-alert/ElAlert 并放行注释', () => {
  const source = `
<template>
  <div>
    <!-- <el-alert type="warning" title="commented" /> -->
    <el-alert type="warning" title="unlisted" />
    <ElAlert type="error" title="unlisted-pascal" />
  </div>
</template>
`;
  for (const file of [
    'src/views/demo/sample.vue',
    'src/components/demo/main.vue',
    'src/page/demo/index.vue',
  ]) {
    const { newErrors } = evaluateFindings(scanVue(source, file));
    const ui018Errors = newErrors.filter(item => item.rule === 'UI018');
    assert.equal(ui018Errors.length, 2, `${file} 应拦下 2 处非白名单 alert`);
  }
});

test('UI018 严禁 type="info" 或未声明 type（含白名单文件不可豁免）', () => {
  const cases = [
    '<el-alert v-if="sessionExpired" :title="t(\'report.sessionExpired\')" type="info" />',
    '<el-alert v-if="sessionExpired" :title="t(\'report.sessionExpired\')" type=\'info\' />',
    '<el-alert v-if="sessionExpired" :title="t(\'report.sessionExpired\')" :type="\'info\'" />',
    '<el-alert v-if="sessionExpired" :title="t(\'report.sessionExpired\')" :type="ok ? \'info\' : \'warning\'" />',
    '<el-alert v-if="sessionExpired" :title="t(\'report.sessionExpired\')" />',
  ];

  for (const tag of cases) {
    const { newErrors } = evaluateFindings(
      scanVue(`<template><div>${tag}</div></template>`, 'src/views/report/reportlist.vue')
    );
    const ui018Errors = newErrors.filter(item => item.rule === 'UI018');
    assert.equal(ui018Errors.length, 1, `应拦截违规 info/默认 type：${tag}`);
    assert.equal(ui018Errors[0].property, 'el-alert[info]');
  }
});

test('UI018 放行已登记单实例白名单、拦截同文件新增/重复 alert 并支持陈旧例外检测', async () => {
  const validSource = await fs.readFile('src/views/system/client.vue', 'utf8');
  const validEval = evaluateFindings(scanVue(validSource, 'src/views/system/client.vue'), [], {
    checkScope: 'src/views/system/client.vue',
  });
  assert.equal(validEval.newErrors.filter(item => item.rule === 'UI018').length, 0);
  assert.equal(validEval.staleExceptions.filter(item => item.rule === 'UI018').length, 0);

  // 向白名单文件新增第 3 条不同 alert 应报 UI018 error
  const extraDifferent = validSource.replace(
    '</template>',
    '<el-alert type="warning" :title="extra" /></template>'
  );
  const extraEval = evaluateFindings(scanVue(extraDifferent, 'src/views/system/client.vue'));
  assert.equal(extraEval.newErrors.filter(item => item.rule === 'UI018').length, 1);

  // 复制同一条白名单 alert 导致单实例数量 > 1 也应报 UI018 error
  const reportSource = await fs.readFile('src/views/report/reportlist.vue', 'utf8');
  const duplicateSource = reportSource
    .replace('type="error"', 'type="error"')
    .replace(
      '</template>',
      '<el-alert v-if="sessionExpired" :title="t(\'report.sessionExpired\')" type="error" :closable="false" show-icon /></template>'
    );
  const dupEval = evaluateFindings(scanVue(duplicateSource, 'src/views/report/reportlist.vue'));
  assert.equal(dupEval.newErrors.filter(item => item.rule === 'UI018').length, 1);

  // 移除白名单 alert 时应检出陈旧例外
  const removedEval = evaluateFindings(
    scanVue('<template><div /></template>', 'src/views/report/reportlist.vue'),
    [],
    { checkScope: 'src/views/report/reportlist.vue' }
  );
  assert.equal(removedEval.staleExceptions.filter(item => item.rule === 'UI018').length, 1);
});

test('UI019 拦截业务/组件/壳层/composables 直接调用 ElMessageBox.confirm', () => {
  const vueWithDirectConfirm = `
<template><button @click="onRemove">remove</button></template>
<script setup lang="ts">
import { ElMessageBox } from 'element-plus';
const onRemove = async () => {
  // ElMessageBox.confirm('comment ignored')
  await ElMessageBox.confirm('confirm?');
  await ElMessageBox?.confirm('optional?');
  await ElMessageBox['confirm']('bracket-single?');
  await ElMessageBox["confirm"]("bracket-double?");
};
</script>
`;

  for (const file of [
    'src/views/demo/sample.vue',
    'src/components/demo/main.vue',
    'src/page/demo/index.vue',
  ]) {
    const { newErrors } = evaluateFindings(scanVue(vueWithDirectConfirm, file));
    const ui019Count = newErrors
      .filter(item => item.rule === 'UI019')
      .reduce((sum, item) => sum + item.count, 0);
    assert.equal(ui019Count, 4, `${file} 应拦截 4 种 ElMessageBox.confirm 写法并忽略注释`);
  }

  const tsEval = evaluateFindings(
    scanScript(
      `export const removeItem = () => ElMessageBox.confirm('danger');`,
      'src/composables/useSampleConfirm.ts',
      'script',
      1
    )
  );
  assert.equal(tsEval.newErrors.filter(item => item.rule === 'UI019').length, 1);
});

test('UI019 放行 feedback.ts、el-popconfirm 与 confirmAction', () => {
  const feedbackEval = evaluateFindings(
    scanScript(
      `export const confirmAction = () => ElMessageBox.confirm('ok');`,
      'src/utils/feedback.ts',
      'script',
      1
    )
  );
  assert.equal(feedbackEval.newErrors.filter(item => item.rule === 'UI019').length, 0);

  const compliantVue = `
<template>
  <el-popconfirm title="确认停用吗？" @confirm="toggle">
    <template #reference><el-button link>停用</el-button></template>
  </el-popconfirm>
</template>
<script setup lang="ts">
import { confirmAction } from '@/utils/feedback';
const toggle = async () => {
  await confirmAction({ title: '确认停用', message: '将立即生效' });
};
</script>
`;
  const compliantEval = evaluateFindings(scanVue(compliantVue, 'src/views/demo/compliant.vue'));
  assert.equal(compliantEval.newErrors.filter(item => item.rule === 'UI019').length, 0);
});

test('src/styles/theme/ 仅 5 个规定主题文件免检 UI001-UI004/UI013/UI014，非规定文件与业务目录仍被拦截', async () => {
  const allowedThemeFiles = [
    'src/styles/theme/tokens.scss',
    'src/styles/theme/primitives.scss',
    'src/styles/theme/semantic.scss',
    'src/styles/theme/element-bridge.scss',
    'src/styles/theme/settings-tokens.scss',
  ];

  const hardCodedStyle = `
<template><div /></template>
<style scoped>
.demo {
  color: #2563eb;
  --custom-accent: #3b82f6;
  border-radius: 6px;
  box-shadow: 0 2px 8px rgba(0, 0, 0, 0.12);
  padding: 12px;
  font-family: Arial, sans-serif;
  --saber-overlay-header-height: 56px;
}
</style>
`;

  for (const file of allowedThemeFiles) {
    const { newErrors } = evaluateFindings(scanVue(hardCodedStyle, file));
    const exemptedRules = newErrors.filter(item =>
      ['UI001', 'UI002', 'UI003', 'UI004', 'UI013', 'UI014'].includes(item.rule)
    );
    assert.equal(exemptedRules.length, 0, `${file} 应免检 UI001-UI004/UI013/UI014`);

    const realScss = await fs.readFile(file, 'utf8');
    const realEval = evaluateFindings(
      scanVue(`<template><div /></template>\n<style>\n${realScss}\n</style>`, file)
    );
    assert.equal(realEval.newErrors.length, 0, `真实文件 ${file} 不应触发新增样式 error`);
  }

  for (const forbiddenFile of ['src/styles/theme/other.scss', 'src/views/demo/sample.vue']) {
    const { newErrors } = evaluateFindings(scanVue(hardCodedStyle, forbiddenFile));
    const hitRules = new Set(newErrors.map(item => item.rule));
    for (const rule of ['UI001', 'UI002', 'UI003', 'UI004', 'UI013', 'UI014']) {
      assert.ok(hitRules.has(rule), `${forbiddenFile} 应拦截 ${rule}`);
    }
  }
});

test('UI001 补强拦截 CSS 命名色与现代颜色函数，并精确放行关键字与非颜色属性', () => {
  const badVue = `
<template>
  <div style="color: white; background: oklch(0.62 0.14 250)">
    <span color="red" :style="{ backgroundColor: 'black' }" />
    <span :style="{ color: 'lab(55% 40 30)' }" />
  </div>
</template>
<script setup lang="ts">
const c1 = 'oklch(0.6 0.1 200)';
const c2 = 'oklab(0.5 0.1 -0.1)';
const c3 = 'lch(50% 40 200)';
const c4 = 'hwb(120 10% 20%)';
const c5 = 'color(display-p3 1 0.5 0)';
const inlineStyle = { color: 'white' };
</script>
<style scoped>
.demo {
  color: white;
  background: black;
  border-color: red;
  background-color: blue;
  outline-color: gray;
  fill: crimson;
  --local-bg: orange;
  background-image: linear-gradient(90deg, green, purple);
  stroke: oklch(0.7 0.12 180);
  caret-color: hwb(210 10% 20%);
  accent-color: color(display-p3 0.2 0.4 0.8);
  border-top-color: var(--saber-border, silver);
}
</style>
`;
  const badEval = evaluateFindings(scanVue(badVue, 'src/views/demo/raw-colors.vue'));
  const ui001 = badEval.newErrors.filter(item => item.rule === 'UI001');
  const cssCount = ui001
    .filter(item => item.blockKind === 'style')
    .reduce((s, i) => s + i.count, 0);
  const tplCount = ui001
    .filter(item => item.blockKind === 'template')
    .reduce((s, i) => s + i.count, 0);
  const scriptCount = ui001
    .filter(item => item.blockKind === 'script')
    .reduce((s, i) => s + i.count, 0);
  assert.equal(cssCount, 12, 'style 中 12 处命名色/现代函数应全部拦截');
  assert.equal(tplCount, 4, 'template 中 4 处内联命名色/现代函数应全部拦截');
  assert.equal(scriptCount, 6, 'script 中 6 处现代颜色函数/样式对象命名色应全部拦截');

  const safeVue = `
<template>
  <!-- <div style="color: white" /> -->
  <div style="white-space: nowrap; color: transparent; border-color: currentColor">
    <svg fill="none" stroke="currentColor" />
    <span :style="{ whiteSpace: 'nowrap', color: 'inherit' }" />
  </div>
</template>
<script setup lang="ts">
// const ignored = 'oklch(0.6 0.1 200)';
const color = (v: number) => v + 1;
const result = color(1);
const label = 'white-space';
</script>
<style scoped>
/* color: white; background: oklch(0.6 0.1 200); */
.safe {
  white-space: nowrap;
  color: transparent;
  border-color: currentColor;
  background-color: inherit;
  outline-color: initial;
  fill: unset;
  content: 'red';
  background: url('/images/black-white.png') no-repeat;
  background-image: linear-gradient(135deg, var(--saber-surface), color-mix(in srgb, var(--el-color-primary) 12%, transparent));
  color: var(--saber-text-primary);
}
</style>
`;
  const safeEval = evaluateFindings(scanVue(safeVue, 'src/views/demo/safe-colors.vue'));
  assert.deepEqual(
    safeEval.newErrors.filter(item => item.rule === 'UI001'),
    []
  );
});

test('UI020 拦截 UI 层文本 color 使用 var(--el-color-primary) 并精准放行非文本属性', () => {
  const badVue = `
<template>
  <!-- <span style="color: var(--el-color-primary)" /> -->
  <span style="color: var(--el-color-primary); border-color: var(--el-color-primary)" />
  <span :style="{ color: 'var(--el-color-primary)', borderColor: 'var(--el-color-primary)' }" />
  <el-icon color="var(--el-color-primary)" />
  <el-icon :color="'var(--el-color-primary)'" />
</template>
<script setup lang="ts">
// const ignored = 'color: var(--el-color-primary)';
const htmlStyle = 'margin-top: var(--saber-space-1); color: var(--el-color-primary);';
const styleObj = { color: 'var(--el-color-primary)', background: 'var(--el-color-primary)' };
</script>
<style scoped>
.demo {
  /* color: var(--el-color-primary); */
  color: var(--el-color-primary);
  border-color: var(--el-color-primary);
  background: var(--el-color-primary);
  background-color: var(--el-color-primary);
  fill: var(--el-color-primary);
}
.fallback {
  color: var(--auth-accent, var(--el-color-primary));
}
</style>
`;
  for (const file of [
    'src/views/demo/sample.vue',
    'src/components/demo/main.vue',
    'src/page/demo/index.vue',
  ]) {
    const { newErrors } = evaluateFindings(scanVue(badVue, file));
    const ui020 = newErrors.filter(item => item.rule === 'UI020');
    const total = ui020.reduce((sum, item) => sum + item.count, 0);
    assert.equal(total, 8, `${file} 应拦截 8 处文本主色误用并放行 border/background/fill`);
  }

  const compliantVue = `
<template>
  <span style="color: var(--saber-accent-text); border-color: var(--el-color-primary)" />
  <span :style="{ color: 'var(--saber-text-on-primary)', background: 'var(--el-color-primary)' }" />
</template>
<style scoped>
.ok {
  color: var(--saber-accent-text);
  border-color: var(--el-color-primary);
  background: var(--el-color-primary);
  fill: var(--el-color-primary);
}
</style>
`;
  const compliantEval = evaluateFindings(scanVue(compliantVue, 'src/views/demo/ok.vue'));
  assert.deepEqual(
    compliantEval.newErrors.filter(item => item.rule === 'UI020'),
    []
  );

  // 主题桥接核心文件不受 UI020 限制
  const bridgeFindings = scanCss(
    '.el-switch__action { color: var(--el-color-primary); }',
    'src/styles/theme/element-bridge.scss',
    'style',
    1,
    false
  );
  assert.deepEqual(
    bridgeFindings.filter(item => item.rule === 'UI020'),
    []
  );
});

test('UI021 拦截 UI 层覆写反馈弹层颜色与阴影并放行非视觉属性及 element-bridge', () => {
  const badVue = `
<template><div /></template>
<style scoped lang="scss">
.el-message {
  background: var(--saber-surface);
  color: var(--saber-text-primary);
  border-color: var(--saber-border);
  box-shadow: var(--saber-shadow);
  z-index: 3000;
}
.el-message-box {
  .el-message-box__header {
    background-color: var(--saber-surface-muted);
  }
}
:global(.el-notification) {
  box-shadow: var(--saber-shadow-overlay);
}
:deep(.el-tooltip__popper.is-dark) {
  background: var(--saber-surface-overlay);
  color: var(--saber-text-primary);
}
.el-message-list {
  background: var(--saber-surface);
}
</style>
`;
  for (const file of [
    'src/views/demo/sample.vue',
    'src/components/demo/main.vue',
    'src/page/demo/index.vue',
  ]) {
    const { newErrors } = evaluateFindings(scanVue(badVue, file));
    const ui021 = newErrors.filter(item => item.rule === 'UI021');
    const total = ui021.reduce((sum, item) => sum + item.count, 0);
    assert.equal(total, 8, `${file} 应拦截 8 处反馈弹层视觉覆写并放行 z-index 与 .el-message-list`);
  }

  const bridgeFindings = scanCss(
    '.el-message { background: var(--saber-surface-overlay); box-shadow: var(--saber-shadow-popover); }',
    'src/styles/theme/element-bridge.scss',
    'style',
    1,
    false
  );
  assert.deepEqual(
    bridgeFindings.filter(item => item.rule === 'UI021'),
    []
  );
});

test('UI022 拦截非 theme 目录直接引用原语色阶并放行语义 Token 与核心主题文件', () => {
  const leakVue = `
<template>
  <!-- <div style="color: var(--saber-neutral-100)" /> -->
  <div style="background: var(--saber-neutral-100)" />
</template>
<script setup lang="ts">
// const ignored = '--saber-sky-500';
const leaked = 'var(--saber-emerald-600)';
</script>
<style scoped>
.leak {
  /* background: var(--saber-neutral-200); */
  background: var(--saber-neutral-50);
  color: var(--saber-slate-600);
  border-color: var(--saber-red-500);
}
.safe {
  color: var(--saber-neutral-info-text);
  background: var(--saber-surface);
  border-color: var(--saber-status-info-border);
}
</style>
`;
  const leakEval = evaluateFindings(scanVue(leakVue, 'src/views/demo/leak.vue'));
  const ui022 = leakEval.newErrors.filter(item => item.rule === 'UI022');
  assert.equal(
    ui022.reduce((sum, item) => sum + item.count, 0),
    5,
    '应拦截 5 处原语泄漏并放行 --saber-neutral-info-text 等语义 Token'
  );

  // 非 src/styles/theme/ 下的全局样式同样受 UI022 约束
  const commonLeak = scanCss(
    ':root { --saber-border: var(--saber-neutral-500); }',
    'src/styles/common.scss',
    'style',
    1,
    false
  );
  assert.equal(commonLeak.filter(item => item.rule === 'UI022').length, 1);

  // 5 个 THEME_TOKEN_FILES 允许消费原语
  const semanticAllowed = scanCss(
    ':root { --saber-canvas: var(--saber-neutral-100); --saber-status-info-text: var(--saber-sky-700); }',
    'src/styles/theme/semantic.scss',
    'style',
    1,
    false
  );
  assert.deepEqual(
    semanticAllowed.filter(item => item.rule === 'UI022'),
    []
  );
});

test('UI023 拦截未定义幽灵 --saber-* 引用、放行动态前缀与局部/运行时定义，并精准报告孤儿 Token', () => {
  const filesData = [
    {
      relativePath: 'src/styles/theme/semantic.scss',
      source: `
:root {
  --saber-text-primary: #1f2329;
  --saber-dialog-size-sm: 600px;
  --saber-dialog-size-md: 760px;
  --saber-chart-1: #2563eb;
  --saber-unused-orphan: #ffffff;
}
`,
    },
    {
      relativePath: 'src/utils/theme.ts',
      source: `
export const apply = (root: HTMLElement) => {
  root.style.setProperty('--saber-accent-text', '#1d4ed8');
  return '--saber-chart-1';
};
`,
    },
    {
      relativePath: 'src/views/demo/sample.vue',
      source: `
<template>
  <div style="--saber-local-inline: 8px; gap: var(--saber-local-inline); color: var(--saber-ghost-tpl)" />
</template>
<script setup lang="ts">
const size = 'sm';
const dialogWidth = \`var(--saber-dialog-size-\${size})\`;
const badPrefix = \`var(--saber-ghost-prefix-\${size})\`;
</script>
<style scoped>
.demo {
  --saber-local-pad: var(--saber-text-primary);
  color: var(--saber-accent-text);
  border-color: var(--saber-local-pad);
  background: var(--saber-text-primry);
}
</style>
`,
    },
  ];

  const { findings, orphanTokens } = evaluateSaberTokens(filesData);
  const ui023Values = findings
    .filter(item => item.rule === 'UI023')
    .map(item => item.value)
    .sort();
  assert.deepEqual(ui023Values, [
    '--saber-ghost-prefix-${...}',
    '--saber-ghost-tpl',
    '--saber-text-primry',
  ]);
  assert.deepEqual(
    orphanTokens.map(item => item.token),
    ['--saber-unused-orphan']
  );
});
