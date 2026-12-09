import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import vm from 'node:vm';
import ts from 'typescript';
import { createPinia, defineStore } from 'pinia';
import {
  THEME_TOKEN_FILES,
  evaluateSaberTokens,
  scanCss,
  scanScript,
  scanVue,
} from './style-audit.mjs';

const readText = filePath => fs.readFileSync(filePath, 'utf8');

const evaluateTs = (filePath, imports = {}, globals = {}) => {
  const output = ts.transpileModule(readText(filePath), {
    compilerOptions: {
      target: ts.ScriptTarget.ES2022,
      module: ts.ModuleKind.CommonJS,
      esModuleInterop: true,
    },
    fileName: filePath,
  }).outputText;

  const mod = { exports: {} };
  vm.runInNewContext(output, {
    exports: mod.exports,
    module: mod,
    require: name => {
      assert.ok(Object.hasOwn(imports, name), `未预期的模块依赖：${name}（位于 ${filePath}）`);
      return imports[name];
    },
    Error,
    Date,
    JSON,
    Map,
    Set,
    Math,
    Number,
    String,
    Boolean,
    Array,
    Object,
    RegExp,
    encodeURIComponent,
    ...globals,
  });
  return mod.exports;
};

const createStorage = () => {
  const map = new Map();
  return {
    get length() {
      return map.size;
    },
    key: index => Array.from(map.keys())[index] ?? null,
    getItem: key => (map.has(key) ? map.get(key) : null),
    setItem: (key, value) => map.set(key, String(value)),
    removeItem: key => map.delete(key),
    clear: () => map.clear(),
    _map: map,
  };
};

const createDomSandbox = ({
  prefersDark = false,
  reducedMotion = false,
  hasStartViewTransition = false,
  computedVars = new Map(),
  enableComputedStyle = true,
} = {}) => {
  const classSet = new Set();
  const bodyClassSet = new Set(['theme-legacy']);
  const cssVars = new Map();
  const dataset = {};
  const iconLink = { type: '', href: '' };
  let viewTransitionCalls = 0;

  const makeClassList = set => ({
    add: (...names) => names.forEach(name => set.add(name)),
    remove: (...names) => names.forEach(name => set.delete(name)),
    contains: name => set.has(name),
    toggle: (name, force) => {
      if (force === undefined) {
        if (set.has(name)) {
          set.delete(name);
          return false;
        }
        set.add(name);
        return true;
      }
      if (force) set.add(name);
      else set.delete(name);
      return Boolean(force);
    },
    [Symbol.iterator]: () => set.values(),
  });

  const documentElement = {
    classList: makeClassList(classSet),
    dataset,
    style: {
      setProperty: (name, value) => cssVars.set(name, String(value)),
      getPropertyValue: name => cssVars.get(name) ?? '',
      removeProperty: name => {
        const previous = cssVars.get(name) ?? '';
        cssVars.delete(name);
        return previous;
      },
    },
  };

  const body = {
    classList: makeClassList(bodyClassSet),
  };

  const documentMock = {
    documentElement,
    body,
    querySelector: selector => (selector === 'link[rel="icon"]' ? iconLink : null),
  };

  if (hasStartViewTransition) {
    documentMock.startViewTransition = callback => {
      viewTransitionCalls += 1;
      callback();
      return { finished: Promise.resolve() };
    };
  }

  const windowMock = {
    innerWidth: 1440,
    matchMedia: query => ({
      matches:
        (query.includes('prefers-color-scheme: dark') && prefersDark) ||
        (query.includes('prefers-reduced-motion: reduce') && reducedMotion),
      addEventListener() {},
      removeEventListener() {},
      addListener() {},
      removeListener() {},
    }),
  };

  if (enableComputedStyle) {
    windowMock.getComputedStyle = element => ({
      getPropertyValue: name => {
        if (element !== documentElement) return '';
        if (cssVars.has(name)) return cssVars.get(name);
        return computedVars.get(name) ?? '';
      },
    });
  }

  return {
    window: windowMock,
    document: documentMock,
    classSet,
    bodyClassSet,
    cssVars,
    computedVars,
    dataset,
    iconLink,
    getViewTransitionCalls: () => viewTransitionCalls,
  };
};

const loadThemeModule = (globals = {}) => evaluateTs('src/utils/theme.ts', {}, globals);

const loadStoreAndWebsite = (globals = {}) => {
  const theme = loadThemeModule(globals);
  const websiteMod = evaluateTs('src/config/website.ts', {});
  const website = websiteMod.default;
  const locale = evaluateTs('src/lang/locale.ts', {});
  const validate = evaluateTs('src/utils/validate.ts', { '@/lang': { t: key => key } });
  const store = evaluateTs(
    'src/utils/store.ts',
    {
      'utils/validate': validate,
      '@/config/website': websiteMod,
    },
    globals
  );
  const common = evaluateTs(
    'src/store/common.ts',
    {
      pinia: { defineStore },
      dayjs: Object.assign(() => ({}), { locale() {} }),
      'dayjs/locale/zh-cn': {},
      '@/config/website': websiteMod,
      '@/lang': { setI18nLanguage() {} },
      '@/lang/locale': locale,
      '@/utils/store': store,
      '@/utils/session': { getAuthSession: () => null },
      '@/utils/theme': theme,
      '@/utils/util': { SIDEBAR_MOBILE_BREAKPOINT: 992 },
    },
    globals
  );
  return { theme, website, store, common };
};

// --- 极简 SCSS Token 解析与 sRGB color-mix 计算器（直接从 CSS 文件抽取真源色值） ---

const stripCssComments = source =>
  source.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|\s)\/\/.*$/gm, '$1');

const normalizeCssValue = value => value.replace(/\s+/g, ' ').trim();

const extractBlockVars = (source, targetSelector) => {
  const cleaned = stripCssComments(source);
  const vars = new Map();
  const stack = [];
  let buffer = '';

  const parseDeclarations = body => {
    for (const stmt of body.split(';')) {
      const colonIndex = stmt.indexOf(':');
      if (colonIndex === -1) continue;
      const name = stmt.slice(0, colonIndex).trim();
      const value = normalizeCssValue(stmt.slice(colonIndex + 1));
      if (name.startsWith('--') && value) {
        vars.set(name, value);
      }
    }
  };

  for (let i = 0; i < cleaned.length; i += 1) {
    const ch = cleaned[i];
    if (ch === '{') {
      const lastSemi = buffer.lastIndexOf(';');
      if (stack.length > 0 && lastSemi !== -1) {
        stack[stack.length - 1].directBody += buffer.slice(0, lastSemi + 1);
        buffer = buffer.slice(lastSemi + 1);
      }
      const selector = normalizeCssValue(buffer);
      stack.push({ selector, directBody: '' });
      buffer = '';
    } else if (ch === '}') {
      const current = stack.pop();
      if (current) {
        current.directBody += buffer;
        if (stack.length === 0 && current.selector === targetSelector) {
          parseDeclarations(current.directBody);
        }
      }
      buffer = '';
    } else {
      buffer += ch;
    }
  }
  return vars;
};

const extractNestedBlockVars = (source, outerSelector, innerSelector) => {
  const cleaned = stripCssComments(source);
  const vars = new Map();
  const stack = [];
  let buffer = '';

  const parseDeclarations = body => {
    for (const stmt of body.split(';')) {
      const colonIndex = stmt.indexOf(':');
      if (colonIndex === -1) continue;
      const name = stmt.slice(0, colonIndex).trim();
      const value = normalizeCssValue(stmt.slice(colonIndex + 1));
      if (name.startsWith('--') && value) {
        vars.set(name, value);
      }
    }
  };

  for (let i = 0; i < cleaned.length; i += 1) {
    const ch = cleaned[i];
    if (ch === '{') {
      const lastSemi = buffer.lastIndexOf(';');
      if (stack.length > 0 && lastSemi !== -1) {
        stack[stack.length - 1].directBody += buffer.slice(0, lastSemi + 1);
        buffer = buffer.slice(lastSemi + 1);
      }
      const selector = normalizeCssValue(buffer);
      stack.push({ selector, directBody: '' });
      buffer = '';
    } else if (ch === '}') {
      const current = stack.pop();
      if (current) {
        current.directBody += buffer;
        if (
          stack.length === 1 &&
          stack[0].selector === outerSelector &&
          current.selector === innerSelector
        ) {
          parseDeclarations(current.directBody);
        }
      }
      buffer = '';
    } else {
      buffer += ch;
    }
  }
  return vars;
};

const extractBlockRaw = (source, targetSelector) => {
  const cleaned = stripCssComments(source);
  const stack = [];
  let buffer = '';
  for (let i = 0; i < cleaned.length; i += 1) {
    const ch = cleaned[i];
    if (ch === '{') {
      const selector = normalizeCssValue(buffer);
      stack.push({ selector, start: i + 1 });
      buffer = '';
    } else if (ch === '}') {
      const current = stack.pop();
      if (current && stack.length === 0 && current.selector === targetSelector) {
        return cleaned.slice(current.start, i);
      }
      buffer = '';
    } else {
      buffer += ch;
    }
  }
  return '';
};

const parseHexChannels = hex => {
  const clean = hex.trim().toLowerCase();
  assert.match(clean, /^#[0-9a-f]{6}$/, `非法 6 位 HEX：${hex}`);
  const value = Number.parseInt(clean.slice(1), 16);
  return [(value >> 16) & 0xff, (value >> 8) & 0xff, value & 0xff];
};

const srgbMixHex = (hexA, hexB, weightA) => {
  const [r1, g1, b1] = parseHexChannels(hexA);
  const [r2, g2, b2] = parseHexChannels(hexB);
  const channels = [
    Math.round(r1 * weightA + r2 * (1 - weightA)),
    Math.round(g1 * weightA + g2 * (1 - weightA)),
    Math.round(b1 * weightA + b2 * (1 - weightA)),
  ];
  return `#${channels.map(ch => ch.toString(16).padStart(2, '0')).join('')}`;
};

const splitTopLevelArgs = expr => {
  const parts = [];
  let depth = 0;
  let start = 0;
  for (let i = 0; i < expr.length; i += 1) {
    const ch = expr[i];
    if (ch === '(') depth += 1;
    else if (ch === ')') depth -= 1;
    else if (ch === ',' && depth === 0) {
      parts.push(expr.slice(start, i).trim());
      start = i + 1;
    }
  }
  parts.push(expr.slice(start).trim());
  return parts;
};

const splitMixComponent = part => {
  let depth = 0;
  let lastSpace = -1;
  for (let i = 0; i < part.length; i += 1) {
    const ch = part[i];
    if (ch === '(') depth += 1;
    else if (ch === ')') depth -= 1;
    else if (/\s/.test(ch) && depth === 0) lastSpace = i;
  }
  if (lastSpace === -1) return { colorExpr: part, pct: null };
  const tail = part.slice(lastSpace + 1).trim();
  const pctMatch = tail.match(/^(\d+(?:\.\d+)?)%$/);
  if (!pctMatch) return { colorExpr: part, pct: null };
  return { colorExpr: part.slice(0, lastSpace).trim(), pct: Number.parseFloat(pctMatch[1]) };
};

const resolveCssColor = (expr, varsMap, backdropHex, visited = new Set()) => {
  const value = expr.trim();
  if (/^#[0-9a-f]{6}$/i.test(value)) return value.toLowerCase();
  if (value === 'transparent') return backdropHex;

  const rgbaMatch = value.match(
    /^rgba?\(\s*(\d+(?:\.\d+)?)\s*,\s*(\d+(?:\.\d+)?)\s*,\s*(\d+(?:\.\d+)?)(?:\s*,\s*(\d*(?:\.\d+)?))?\s*\)$/i
  );
  if (rgbaMatch) {
    const r = Number.parseFloat(rgbaMatch[1]);
    const g = Number.parseFloat(rgbaMatch[2]);
    const b = Number.parseFloat(rgbaMatch[3]);
    const alpha = rgbaMatch[4] !== undefined ? Number.parseFloat(rgbaMatch[4]) : 1;
    const fgHex = `#${[r, g, b]
      .map(ch =>
        Math.min(255, Math.max(0, Math.round(ch)))
          .toString(16)
          .padStart(2, '0')
      )
      .join('')}`;
    return alpha >= 1 ? fgHex : srgbMixHex(fgHex, backdropHex, alpha);
  }

  if (value.startsWith('var(') && value.endsWith(')')) {
    const inner = value.slice(4, -1);
    const args = splitTopLevelArgs(inner);
    const varName = args[0];
    if (!visited.has(varName) && varsMap.has(varName)) {
      const nextVisited = new Set(visited);
      nextVisited.add(varName);
      return resolveCssColor(varsMap.get(varName), varsMap, backdropHex, nextVisited);
    }
    if (args[1]) {
      return resolveCssColor(args[1], varsMap, backdropHex, visited);
    }
    throw new Error(`无法解析 CSS 变量：${value}`);
  }

  if (value.startsWith('color-mix(') && value.endsWith(')')) {
    const inner = value.slice('color-mix('.length, -1);
    const args = splitTopLevelArgs(inner);
    assert.equal(args[0], 'in srgb', `预期 color-mix 使用 in srgb：${value}`);
    const first = splitMixComponent(args[1]);
    const second = splitMixComponent(args[2]);
    assert.notEqual(first.pct, null, `缺少混色百分比：${value}`);
    const weightA = first.pct / 100;
    const resolvedA = resolveCssColor(first.colorExpr, varsMap, backdropHex, visited);
    const resolvedB =
      second.colorExpr === 'transparent'
        ? backdropHex
        : resolveCssColor(second.colorExpr, varsMap, backdropHex, visited);
    return srgbMixHex(resolvedA, resolvedB, weightA);
  }

  throw new Error(`不支持的 CSS 颜色表达式：${value}`);
};

const theme = loadThemeModule();

test('7 组预设 x Light/Dark 双端对比度满足 WCAG 2.1 门禁', () => {
  assert.equal(theme.PRIMARY_COLOR_PRESETS.length, 7);
  assert.equal(theme.primaryColorOptions.length, 7);

  const LIGHT_CANVAS = '#f7f8fa';
  const LIGHT_CARD = '#ffffff';
  const DARK_CANVAS = '#0d1014';
  const DARK_CARD = '#161b22';
  const DARK_SIDEBAR = '#12151a';
  const WHITE = '#ffffff';
  const DARK_INK = '#1f2329';

  for (const preset of theme.PRIMARY_COLOR_PRESETS) {
    const lightPalette = theme.resolveThemePalette(preset.fill, 'light');
    assert.equal(lightPalette.fill, preset.fill);
    assert.equal(lightPalette.text, preset.text);
    assert.equal(lightPalette.darkText, preset.darkText);

    assert.ok(
      theme.getContrastRatio(lightPalette.text, LIGHT_CANVAS) >= 4.5,
      `${preset.labelKey} 浅色 --saber-accent-text 对画布对比度不足 4.5`
    );
    assert.ok(
      theme.getContrastRatio(lightPalette.text, LIGHT_CARD) >= 4.5,
      `${preset.labelKey} 浅色 --saber-accent-text 对卡片对比度不足 4.5`
    );
    assert.ok(
      theme.getContrastRatio(lightPalette.text, lightPalette.accentSoft) >= 4.5,
      `${preset.labelKey} 浅色 --saber-accent-text 对 --saber-accent-soft 对比度不足 4.5`
    );

    // 浅色主内容下开启深色侧栏时，--saber-accent-text-dark 对侧栏底 #12151a 与 --saber-accent-soft-dark 均 >= 4.5:1
    assert.ok(
      theme.getContrastRatio(lightPalette.darkText, DARK_SIDEBAR) >= 4.5,
      `${preset.labelKey} 深色侧栏 --saber-accent-text-dark 对 #12151a 对比度不足 4.5`
    );
    assert.ok(
      theme.getContrastRatio(lightPalette.darkText, lightPalette.accentSoftDark) >= 4.5,
      `${preset.labelKey} 深色侧栏 --saber-accent-text-dark 对 --saber-accent-soft-dark 对比度不足 4.5`
    );

    const lightWhiteContrast = theme.getContrastRatio(WHITE, lightPalette.fill);
    const lightInkContrast = theme.getContrastRatio(DARK_INK, lightPalette.fill);
    const expectedLightOnPrimary = lightWhiteContrast >= lightInkContrast ? WHITE : DARK_INK;
    assert.equal(lightPalette.onPrimary, expectedLightOnPrimary);
    assert.ok(
      theme.getContrastRatio(lightPalette.onPrimary, lightPalette.fill) >= 3.0,
      `${preset.labelKey} 浅色 --saber-text-on-primary 对比度不足 3.0`
    );

    const darkPalette = theme.resolveThemePalette(preset.fill, 'dark');
    assert.equal(darkPalette.fill, preset.darkFill);
    assert.equal(darkPalette.text, preset.darkText);

    // 传入暗黑填色同样命中同一预设
    const darkPaletteByDarkFill = theme.resolveThemePalette(preset.darkFill, 'dark');
    assert.equal(darkPaletteByDarkFill.fill, preset.darkFill);
    assert.equal(darkPaletteByDarkFill.text, preset.darkText);

    assert.ok(
      theme.getContrastRatio(darkPalette.text, DARK_CANVAS) >= 4.5,
      `${preset.labelKey} 暗黑 --saber-accent-text 对画布对比度不足 4.5`
    );
    assert.ok(
      theme.getContrastRatio(darkPalette.text, DARK_CARD) >= 4.5,
      `${preset.labelKey} 暗黑 --saber-accent-text 对卡片对比度不足 4.5`
    );
    assert.ok(
      theme.getContrastRatio(darkPalette.text, darkPalette.accentSoft) >= 4.5,
      `${preset.labelKey} 暗黑 --saber-accent-text 对 --saber-accent-soft 对比度不足 4.5`
    );

    const darkWhiteContrast = theme.getContrastRatio(WHITE, darkPalette.fill);
    const darkInkContrast = theme.getContrastRatio(DARK_INK, darkPalette.fill);
    const expectedDarkOnPrimary = darkWhiteContrast >= darkInkContrast ? WHITE : DARK_INK;
    assert.equal(darkPalette.onPrimary, expectedDarkOnPrimary);
    assert.ok(
      theme.getContrastRatio(darkPalette.onPrimary, darkPalette.fill) >= 3.0,
      `${preset.labelKey} 暗黑 --saber-text-on-primary 对比度不足 3.0`
    );

    if (preset.labelKey === 'layout.colorGraphite') {
      assert.equal(darkPalette.fill, '#f4f4f5');
      assert.equal(darkPalette.onPrimary, '#1f2329');
      assert.ok(
        theme.getContrastRatio(darkPalette.onPrimary, darkPalette.fill) >= 14.0,
        'Graphite 暗黑 #f4f4f5 反色对比度应 >= 14:1'
      );
    }

    assert.equal(theme.resolvePresetPreviewColor(preset, 'light'), preset.fill);
    assert.equal(theme.resolvePresetPreviewColor(preset, 'dark'), preset.darkFill);
    assert.equal(theme.resolvePresetPreviewColor(preset.fill, true), preset.darkFill);
    assert.equal(theme.resolvePresetPreviewColor(preset.darkFill, false), preset.fill);
  }
});

test('CSS Token 文件结构、浅色三级文字、单轨语义色与深色侧栏门禁', () => {
  const tokensSource = readText('src/styles/theme/tokens.scss');
  const primitivesSource = readText('src/styles/theme/primitives.scss');
  const semanticSource = readText('src/styles/theme/semantic.scss');
  const bridgeSource = readText('src/styles/theme/element-bridge.scss');

  // 1. tokens.scss 仅由 4 个子文件 @use 聚合
  const tokenLines = stripCssComments(tokensSource)
    .split('\n')
    .map(line => line.trim())
    .filter(Boolean);
  assert.deepEqual(tokenLines, [
    "@use './primitives';",
    "@use './semantic';",
    "@use './element-bridge';",
    "@use './settings-tokens';",
  ]);

  // 2. 解析 primitives / semantic / element-bridge 变量真源
  const primVars = extractBlockVars(primitivesSource, ':root');
  const semanticLightVars = extractBlockVars(semanticSource, ':root');
  const semanticDarkVars = extractBlockVars(semanticSource, 'html.dark');
  const bridgeLightVars = extractBlockVars(bridgeSource, ':root');
  const bridgeDarkVars = extractBlockVars(bridgeSource, 'html.dark');

  const lightVars = new Map([...primVars, ...semanticLightVars, ...bridgeLightVars]);
  const darkVars = new Map([
    ...primVars,
    ...semanticLightVars,
    ...semanticDarkVars,
    ...bridgeLightVars,
    ...bridgeDarkVars,
  ]);

  // 3. 浅色 --saber-text-tertiary (#6b7280) 对 #ffffff 与 #f7f8fa 对比度 >= 4.5
  const lightCanvas = resolveCssColor('var(--saber-canvas)', lightVars, '#ffffff');
  const lightSurface = resolveCssColor('var(--saber-surface)', lightVars, '#ffffff');
  const lightTextTertiary = resolveCssColor('var(--saber-text-tertiary)', lightVars, '#ffffff');
  assert.equal(lightCanvas, '#f7f8fa');
  assert.equal(lightSurface, '#ffffff');
  assert.equal(lightTextTertiary, '#6b7280');
  assert.ok(theme.getContrastRatio(lightTextTertiary, lightSurface) >= 4.5);
  assert.ok(theme.getContrastRatio(lightTextTertiary, lightCanvas) >= 4.5);

  // 4. 单轨语义色（success/warning/danger）、Neutral Slate (--el-color-info) 与 Sky (--saber-status-info-*) 分离门禁
  const darkSurface = resolveCssColor('var(--saber-surface)', darkVars, '#0d1014');
  const darkCanvas = resolveCssColor('var(--saber-canvas)', darkVars, '#0d1014');
  const inkOnBright = resolveCssColor('var(--saber-ink-on-bright)', lightVars, '#ffffff');
  assert.equal(darkSurface, '#161b22');
  assert.equal(darkCanvas, '#0d1014');
  assert.equal(inkOnBright, '#1f2329');

  const expectedBridgeBases = {
    success: { light: '#059669', dark: '#34d399' },
    warning: { light: '#d97706', dark: '#fbbf24' },
    danger: { light: '#dc2626', dark: '#f87171' },
    info: { light: '#64748b', dark: '#94a3b8' },
  };

  for (const [role, expected] of Object.entries(expectedBridgeBases)) {
    const elLightBase = resolveCssColor(`var(--el-color-${role})`, lightVars, lightSurface);
    const elDarkBase = resolveCssColor(`var(--el-color-${role})`, darkVars, darkSurface);
    assert.equal(elLightBase, expected.light);
    assert.equal(elDarkBase, expected.dark);

    const lightStatusText = resolveCssColor(
      `var(--saber-status-${role}-text)`,
      lightVars,
      lightSurface
    );
    const lightStatusSoft = resolveCssColor(
      `var(--saber-status-${role}-soft)`,
      lightVars,
      lightSurface
    );
    assert.ok(
      theme.getContrastRatio(lightStatusText, lightSurface) >= 4.5,
      `浅色 ${role} 文本对卡片对比度不足 4.5`
    );
    assert.ok(
      theme.getContrastRatio(lightStatusText, lightStatusSoft) >= 4.5,
      `浅色 ${role} 文本对柔底 --saber-status-${role}-soft 对比度不足 4.5`
    );

    const darkStatusText = resolveCssColor(
      `var(--saber-status-${role}-text)`,
      darkVars,
      darkSurface
    );
    const darkStatusSoft = resolveCssColor(
      `var(--saber-status-${role}-soft)`,
      darkVars,
      darkSurface
    );
    assert.ok(
      theme.getContrastRatio(darkStatusText, darkSurface) >= 4.5,
      `暗黑 ${role} 文本对卡片对比度不足 4.5`
    );
    assert.ok(
      theme.getContrastRatio(darkStatusText, darkCanvas) >= 4.5,
      `暗黑 ${role} 文本对画布对比度不足 4.5`
    );
    assert.ok(
      theme.getContrastRatio(darkStatusText, darkStatusSoft) >= 4.5,
      `暗黑 ${role} 文本对柔底 --saber-status-${role}-soft 对比度不足 4.5`
    );

    const expectedLightBorderPct = role === 'warning' ? '20%' : '18%';
    assert.match(
      semanticLightVars.get(`--saber-status-${role}-soft`) ?? '',
      /\b8%,\s*transparent\)/,
      `浅色 --saber-status-${role}-soft 混色比应收敛至 8%`
    );
    assert.match(
      semanticLightVars.get(`--saber-status-${role}-border`) ?? '',
      new RegExp(`\\b${expectedLightBorderPct},\\s*transparent\\)`),
      `浅色 --saber-status-${role}-border 混色比应收敛至 ${expectedLightBorderPct}`
    );
    assert.match(
      semanticDarkVars.get(`--saber-status-${role}-soft`) ?? '',
      /\b13%,\s*transparent\)/,
      `暗黑 --saber-status-${role}-soft 混色比应收敛至 13%`
    );
    assert.match(
      semanticDarkVars.get(`--saber-status-${role}-border`) ?? '',
      /\b22%,\s*transparent\)/,
      `暗黑 --saber-status-${role}-border 混色比应收敛至 22%`
    );

    const lightPrimaryText = resolveCssColor('var(--saber-text-primary)', lightVars, lightStatusSoft);
    const lightSecondaryText = resolveCssColor(
      'var(--saber-text-secondary)',
      lightVars,
      lightStatusSoft
    );
    assert.ok(
      theme.getContrastRatio(lightPrimaryText, lightStatusSoft) >= 4.5,
      `浅色 L3 Alert 主正文对 --saber-status-${role}-soft 对比度不足 4.5`
    );
    assert.ok(
      theme.getContrastRatio(lightSecondaryText, lightStatusSoft) >= 4.5,
      `浅色 L3 Alert 描述文字对 --saber-status-${role}-soft 对比度不足 4.5`
    );

    const darkPrimaryText = resolveCssColor('var(--saber-text-primary)', darkVars, darkStatusSoft);
    const darkSecondaryText = resolveCssColor(
      'var(--saber-text-secondary)',
      darkVars,
      darkStatusSoft
    );
    assert.ok(
      theme.getContrastRatio(darkPrimaryText, darkStatusSoft) >= 4.5,
      `暗黑 L3 Alert 主正文对 --saber-status-${role}-soft 对比度不足 4.5`
    );
    assert.ok(
      theme.getContrastRatio(darkSecondaryText, darkStatusSoft) >= 4.5,
      `暗黑 L3 Alert 描述文字对 --saber-status-${role}-soft 对比度不足 4.5`
    );

    if (role !== 'info') {
      assert.match(
        bridgeLightVars.get(`--el-color-${role}-light-9`) ?? '',
        /\b8%,\s*var\(--saber-neutral-0\)/,
        `浅色 --el-color-${role}-light-9 混色比应对齐 8%`
      );
      assert.match(
        bridgeDarkVars.get(`--el-color-${role}-light-9`) ?? '',
        /\b13%,\s*var\(--saber-surface\)/,
        `暗黑 --el-color-${role}-light-9 混色比应对齐 13%`
      );
      const lightElSoft = resolveCssColor(
        `var(--el-color-${role}-light-9)`,
        lightVars,
        lightSurface
      );
      const darkElSoft = resolveCssColor(`var(--el-color-${role}-light-9)`, darkVars, darkSurface);
      assert.ok(
        theme.getContrastRatio(lightStatusText, lightElSoft) >= 4.5,
        `浅色 ${role} 文本对 --el-color-${role}-light-9 对比度不足 4.5`
      );
      assert.ok(
        theme.getContrastRatio(darkStatusText, darkElSoft) >= 4.5,
        `暗黑 ${role} 文本对 --el-color-${role}-light-9 混后底色对比度不足 4.5`
      );
    }
  }

  // Neutral Slate (--el-color-info / --saber-neutral-info-*) 对比度精确门禁
  const lightNeutralFill = resolveCssColor('var(--el-color-info)', lightVars, lightSurface);
  const lightNeutralSoft = resolveCssColor('var(--el-color-info-light-9)', lightVars, lightSurface);
  const lightNeutralText = resolveCssColor(
    'var(--saber-neutral-info-text)',
    lightVars,
    lightSurface
  );
  assert.equal(lightNeutralFill, '#64748b');
  assert.equal(lightNeutralSoft, '#f1f5f9');
  assert.equal(lightNeutralText, '#475569');
  assert.ok(
    theme.getContrastRatio('#ffffff', lightNeutralFill) >= 4.7,
    '浅色 Neutral --el-color-info 实心白字对比度应 >= 4.7（实测 ~4.76）'
  );
  assert.ok(
    theme.getContrastRatio(lightNeutralText, lightNeutralSoft) >= 6.8,
    '浅色 Neutral --saber-neutral-info-text 对柔底对比度应 >= 6.8（实测 ~6.92）'
  );

  const darkNeutralFill = resolveCssColor('var(--el-color-info)', darkVars, darkSurface);
  const darkNeutralSoft = resolveCssColor('var(--el-color-info-light-9)', darkVars, darkSurface);
  const darkNeutralText = resolveCssColor('var(--saber-neutral-info-text)', darkVars, darkSurface);
  assert.equal(darkNeutralFill, '#94a3b8');
  assert.equal(darkNeutralText, '#94a3b8');
  assert.ok(
    theme.getContrastRatio(darkNeutralFill, darkSurface) >= 6.7,
    '暗黑 Neutral --el-color-info 对卡片表面对比度应 >= 6.7（实测 ~6.75）'
  );
  assert.ok(
    theme.getContrastRatio(darkNeutralText, darkNeutralSoft) >= 5.2,
    '暗黑 Neutral --saber-neutral-info-text 对柔底对比度应 >= 5.2（实测 ~5.33）'
  );
  assert.ok(
    theme.getContrastRatio(inkOnBright, darkNeutralFill) >= 6.0,
    '暗黑 Neutral 实心填充配深墨字对比度应 >= 6.0（实测 ~6.15）'
  );

  // Sky Status Info 与 Neutral Slate 严格分离：.el-tag--info 走中性，.el-alert--info 走 Sky
  assert.equal(
    resolveCssColor('var(--saber-status-info-text)', lightVars, lightSurface),
    '#0369a1'
  );
  assert.equal(resolveCssColor('var(--saber-status-info-text)', darkVars, darkSurface), '#38bdf8');
  assert.match(
    extractBlockRaw(bridgeSource, '.el-tag.el-tag--info:not(.el-tag--dark)'),
    /--saber-neutral-info-text/
  );
  for (const [selector, role] of [
    ['.el-alert--success.is-light', 'success'],
    ['.el-alert--warning.is-light', 'warning'],
    ['.el-alert--danger.is-light, .el-alert--error.is-light', 'danger'],
    ['.el-alert--info.is-light', 'info'],
  ]) {
    const alertBlock = extractBlockRaw(bridgeSource, selector);
    assert.match(alertBlock, /border:\s*1px solid var\(--saber-border\)/, `${selector} 应为中性外框`);
    assert.match(
      alertBlock,
      new RegExp(`border-left:\\s*3px solid var\\(--saber-status-${role}-dot\\)`),
      `${selector} 应包含左侧 3px 语义锚线`
    );
    assert.match(
      alertBlock,
      new RegExp(`background-color:\\s*var\\(--saber-status-${role}-soft\\)`),
      `${selector} 应使用柔底变量`
    );
    assert.match(alertBlock, /color:\s*var\(--saber-text-primary\)/, `${selector} 标题/正文应为高对比主文字`);
    assert.match(
      alertBlock,
      /\.el-alert__description\s*\{\s*color:\s*var\(--saber-text-secondary\)/,
      `${selector} 描述应为次要中性文字`
    );
    assert.match(
      alertBlock,
      new RegExp(`\\.el-alert__icon\\s*\\{\\s*color:\\s*var\\(--saber-status-${role}-text\\)`),
      `${selector} 图标应为语义文本色`
    );
  }

  // 暗黑实心语义按钮（danger #dc2626+#ffffff 4.83、success #047857+#ffffff 5.48、warning #f59e0b+#1f2329 7.35）
  const darkSolidButtons = [
    {
      selector: '.el-button--danger:not(.is-plain):not(.is-text):not(.is-link)',
      expectedBg: '#dc2626',
      expectedText: '#ffffff',
      expectedHoverBg: '#ef4444',
      minRatio: 4.8,
    },
    {
      selector: '.el-button--success:not(.is-plain):not(.is-text):not(.is-link)',
      expectedBg: '#047857',
      expectedText: '#ffffff',
      expectedHoverBg: '#059669',
      minRatio: 5.4,
    },
    {
      selector: '.el-button--warning:not(.is-plain):not(.is-text):not(.is-link)',
      expectedBg: '#f59e0b',
      expectedText: '#1f2329',
      expectedHoverBg: '#fbbf24',
      minRatio: 7.3,
    },
  ];
  for (const btn of darkSolidButtons) {
    const btnVars = extractNestedBlockVars(bridgeSource, 'html.dark', btn.selector);
    const bg = resolveCssColor(btnVars.get('--el-button-bg-color') ?? '', darkVars, darkSurface);
    const fg = resolveCssColor(btnVars.get('--el-button-text-color') ?? '', darkVars, darkSurface);
    const hoverBg = resolveCssColor(
      btnVars.get('--el-button-hover-bg-color') ?? '',
      darkVars,
      darkSurface
    );
    assert.equal(bg, btn.expectedBg, `${btn.selector} 暗黑背景色不匹配`);
    assert.equal(fg, btn.expectedText, `${btn.selector} 暗黑文字色不匹配`);
    assert.equal(hoverBg, btn.expectedHoverBg, `${btn.selector} 暗黑悬浮色不匹配`);
    assert.ok(
      theme.getContrastRatio(fg, bg) >= btn.minRatio,
      `${btn.selector} 暗黑实心按钮对比度低于 ${btn.minRatio}`
    );
  }

  assert.equal(resolveCssColor('var(--el-color-error)', lightVars, lightSurface), '#dc2626');
  assert.equal(resolveCssColor('var(--el-color-error)', darkVars, darkSurface), '#f87171');
  assert.ok(theme.getContrastRatio(inkOnBright, expectedBridgeBases.warning.light) >= 4.5);

  // 交互状态层、三档焦点环与财务增减色 Token 完整性
  for (const tokenName of [
    '--saber-state-hover',
    '--saber-state-active',
    '--saber-state-selected',
    '--saber-state-selected-hover',
    '--saber-state-disabled-bg',
    '--saber-state-disabled-text',
    '--saber-state-disabled-border',
    '--saber-focus-ring-primary',
    '--saber-focus-ring-danger',
    '--saber-focus-ring-inset',
    '--saber-delta-positive',
    '--saber-delta-negative',
  ]) {
    assert.ok(semanticLightVars.has(tokenName), `semantic.scss :root 缺少 ${tokenName}`);
  }

  // 5. semantic.scss 包含 --saber-chart-1..8 与 html[data-sidebar-tone='dark']
  for (let i = 1; i <= 8; i += 1) {
    const lightChart = resolveCssColor(`var(--saber-chart-${i})`, lightVars, lightSurface);
    const darkChart = resolveCssColor(`var(--saber-chart-${i})`, darkVars, darkSurface);
    assert.match(lightChart, /^#[0-9a-f]{6}$/);
    assert.match(darkChart, /^#[0-9a-f]{6}$/);
  }

  const sidebarVars = extractBlockVars(semanticSource, "html[data-sidebar-tone='dark']");
  assert.ok(sidebarVars.size > 0, "semantic.scss 应定义 html[data-sidebar-tone='dark']");
  assert.equal(
    resolveCssColor(sidebarVars.get('--saber-sidebar-bg'), lightVars, '#0d1014'),
    '#12151a'
  );
  assert.match(sidebarVars.get('--saber-sidebar-text-active') ?? '', /--saber-accent-text-dark/);

  // 确认深色侧栏兜底柔底上的预设暗色文本均 >= 4.5
  const darkSidebarSoftFallback = resolveCssColor(
    lightVars.get('--saber-accent-soft-dark'),
    lightVars,
    '#12151a'
  );
  const darkSidebarTextFallback = resolveCssColor(
    lightVars.get('--saber-accent-text-dark'),
    lightVars,
    '#12151a'
  );
  assert.ok(theme.getContrastRatio(darkSidebarTextFallback, darkSidebarSoftFallback) >= 4.5);
  assert.ok(
    extractBlockRaw(semanticSource, "html[data-sidebar-tone='dark']").includes('--saber-sidebar-bg')
  );
});

test('OKLCH 引擎暗黑 Hover 方向与任意非预设 HEX 色域裁剪兜底', () => {
  // 1. 7 组预设在暗黑模式下 --el-color-primary-light-3 相对 fill 的亮度方向
  for (const preset of theme.PRIMARY_COLOR_PRESETS) {
    const darkPalette = theme.resolveThemePalette(preset.fill, 'dark');
    const fillOklch = theme.hexToOklch(darkPalette.fill);
    const hoverOklch = theme.hexToOklch(darkPalette.light3);
    const fillLum = theme.relativeLuminance(darkPalette.fill);
    const hoverLum = theme.relativeLuminance(darkPalette.light3);

    if (preset.labelKey === 'layout.colorGraphite') {
      assert.ok(hoverOklch.l < fillOklch.l && hoverLum < fillLum, 'Graphite 暗黑 Hover 应反向微降');
    } else {
      assert.ok(
        hoverOklch.l > fillOklch.l && hoverLum > fillLum,
        `${preset.labelKey} 暗黑 Hover 应适度提亮`
      );
    }
  }

  // 2. 高饱和 / 极亮 / 极暗任意非预设 6 位 HEX 兜底
  const customHexes = ['#ffeb3b', '#00bcd4', '#0a0a0a', '#f06292', '#ff0000', '#00ff00'];
  const hexRe = /^#[0-9a-f]{6}$/;

  for (const hex of customHexes) {
    for (const mode of ['light', 'dark']) {
      const palette = theme.resolveThemePalette(hex, mode);
      for (const field of [
        'primary',
        'fill',
        'text',
        'darkText',
        'onPrimary',
        'light3',
        'light5',
        'light7',
        'light8',
        'light9',
        'dark2',
        'accentSoft',
        'accentSoftDark',
        'accentHover',
        'accentHoverStrong',
        'accentBorder',
        'focusRingColor',
      ]) {
        assert.match(palette[field], hexRe, `${hex} (${mode}) 字段 ${field} 应输出合法 #rrggbb`);
      }

      if (mode === 'light') {
        assert.ok(theme.getContrastRatio(palette.text, '#ffffff') >= 4.5);
        assert.ok(theme.getContrastRatio(palette.text, '#f7f8fa') >= 4.5);
        assert.ok(theme.getContrastRatio(palette.text, palette.accentSoft) >= 4.5);
      } else {
        assert.ok(theme.getContrastRatio(palette.text, '#161b22') >= 4.5);
        assert.ok(theme.getContrastRatio(palette.text, '#0d1014') >= 4.5);
        assert.ok(theme.getContrastRatio(palette.text, '#12151a') >= 4.5);
        assert.ok(theme.getContrastRatio(palette.text, palette.accentSoft) >= 4.5);
      }

      assert.ok(['#ffffff', '#1f2329'].includes(palette.onPrimary));
      assert.ok(theme.getContrastRatio(palette.onPrimary, palette.fill) >= 3.0);
    }
  }
});

test('历史 9 色一对一幂等迁移、createSetting 归一化与 applyTheme DOM 行为', () => {
  const expectedLegacyMap = {
    '#1677ff': '#2563eb',
    '#1890ff': '#2563eb',
    '#2f54eb': '#4f46e5',
    '#722ed1': '#7c3aed',
    '#13c2c2': '#0d9488',
    '#52c41a': '#059669',
    '#f5222d': '#e11d48',
    '#fa541c': '#e11d48',
    '#faad14': '#e11d48',
  };

  assert.deepEqual(JSON.parse(JSON.stringify(theme.LEGACY_PRIMARY_COLOR_MAP)), expectedLegacyMap);

  for (const [legacyColor, targetColor] of Object.entries(expectedLegacyMap)) {
    assert.equal(theme.normalizePrimaryColor(legacyColor), targetColor);
    assert.equal(theme.normalizePrimaryColor(` ${legacyColor.toUpperCase()} `), targetColor);
    assert.equal(theme.normalizePrimaryColor(targetColor), targetColor);
  }

  for (const preset of theme.PRIMARY_COLOR_PRESETS) {
    assert.equal(theme.normalizePrimaryColor(preset.fill), preset.fill);
    assert.equal(theme.normalizePrimaryColor(preset.darkFill), preset.darkFill);
  }

  for (const bad of [undefined, null, '', '   ', '#fff', 'red', '#zzzzzz', '#12345']) {
    assert.equal(theme.normalizePrimaryColor(bad), '#2563eb');
  }

  // createSetting 默认值与归一化
  const local = createStorage();
  const session = createStorage();
  const sandbox = createDomSandbox({ prefersDark: false });
  sandbox.window.localStorage = local;
  sandbox.window.sessionStorage = session;
  const { website, common } = loadStoreAndWebsite({
    window: sandbox.window,
    document: sandbox.document,
    localStorage: local,
    sessionStorage: session,
  });

  assert.equal(website.setting.theme, 'system');
  assert.equal(website.setting.colorPrimary, '#2563eb');
  assert.equal(website.setting.sidebarTheme, 'auto');

  const defaults = common.createSetting();
  assert.equal(defaults.theme, 'system');
  assert.equal(defaults.colorPrimary, '#2563eb');
  assert.equal(defaults.sidebarTheme, 'auto');
  assert.equal(defaults.layout, 'mix');

  // 存量用户偏好保留 + 旧主色迁移 + 非法 sidebarTheme 修复
  const legacyLightUser = common.createSetting({
    theme: 'light',
    colorPrimary: '#722ed1',
    sidebarTheme: 'invalid-tone',
    layout: 'side',
  });
  assert.equal(legacyLightUser.theme, 'light');
  assert.equal(legacyLightUser.colorPrimary, '#7c3aed');
  assert.equal(legacyLightUser.sidebarTheme, 'auto');
  assert.equal(legacyLightUser.layout, 'side');

  const legacyDarkUser = common.createSetting({
    theme: 'dark',
    colorPrimary: '#faad14',
    sidebarTheme: 'dark',
  });
  assert.equal(legacyDarkUser.theme, 'dark');
  assert.equal(legacyDarkUser.colorPrimary, '#e11d48');
  assert.equal(legacyDarkUser.sidebarTheme, 'dark');

  // Pinia store resetSetting / setSetting 保持一致性
  const pinia = createPinia();
  const commonStore = common.useCommonStore(pinia);
  commonStore.setSetting({ theme: 'dark', colorPrimary: '#1677ff', sidebarTheme: 'dark' });
  assert.equal(commonStore.setting.theme, 'dark');
  assert.equal(commonStore.setting.colorPrimary, '#2563eb');
  assert.equal(commonStore.setting.sidebarTheme, 'dark');
  commonStore.resetSetting();
  assert.equal(commonStore.setting.theme, 'system');
  assert.equal(commonStore.setting.colorPrimary, '#2563eb');
  assert.equal(commonStore.setting.sidebarTheme, 'auto');
  commonStore.$dispose();

  // applyTheme 变量注入、html.dark、dataset.sidebarTone 与 View Transition 安全分支
  const expectedVars = [
    '--el-color-primary',
    '--el-color-primary-rgb',
    '--el-color-primary-light-3',
    '--el-color-primary-light-5',
    '--el-color-primary-light-7',
    '--el-color-primary-light-8',
    '--el-color-primary-light-9',
    '--el-color-primary-dark-2',
    '--saber-accent',
    '--saber-accent-text',
    '--saber-accent-text-dark',
    '--saber-accent-soft',
    '--saber-accent-soft-dark',
    '--saber-accent-hover',
    '--saber-accent-hover-strong',
    '--saber-accent-border',
    '--saber-focus-ring-color',
    '--saber-text-on-primary',
  ];

  const lightDom = createDomSandbox({
    prefersDark: false,
    reducedMotion: false,
    hasStartViewTransition: true,
  });
  const lightTheme = loadThemeModule({ window: lightDom.window, document: lightDom.document });
  lightTheme.applyTheme(
    { theme: 'light', colorPrimary: '#2563eb', sidebarTheme: 'dark', layout: 'mix' },
    { transition: true }
  );
  assert.equal(lightDom.getViewTransitionCalls(), 1);
  assert.equal(lightDom.classSet.has('dark'), false);
  assert.equal(lightDom.bodyClassSet.has('theme-legacy'), false);
  assert.equal(lightDom.bodyClassSet.has('theme-dark'), false);
  assert.equal(lightDom.dataset.sidebarTone, 'dark');
  for (const name of expectedVars) {
    assert.ok(
      lightDom.cssVars.has(name) && lightDom.cssVars.get(name).length > 0,
      `缺少 CSS 变量 ${name}`
    );
  }
  assert.ok(lightDom.iconLink.href.includes('%232563eb'));

  // layout === 'top' 时不挂载 dark sidebarTone
  lightTheme.applyTheme({
    theme: 'light',
    colorPrimary: '#2563eb',
    sidebarTheme: 'dark',
    layout: 'top',
  });
  assert.equal(lightDom.dataset.sidebarTone, undefined);
  assert.equal(lightDom.getViewTransitionCalls(), 1);

  // dark 模式下不挂载 data-sidebar-tone，且 prefers-reduced-motion: reduce 禁止 startViewTransition
  const reducedDom = createDomSandbox({
    prefersDark: true,
    reducedMotion: true,
    hasStartViewTransition: true,
  });
  const reducedTheme = loadThemeModule({
    window: reducedDom.window,
    document: reducedDom.document,
  });
  reducedTheme.applyTheme(
    { theme: 'system', colorPrimary: '#18181b', sidebarTheme: 'dark', layout: 'side' },
    { transition: true }
  );
  assert.equal(reducedDom.getViewTransitionCalls(), 0);
  assert.equal(reducedDom.classSet.has('dark'), true);
  assert.equal(reducedDom.bodyClassSet.has('theme-dark'), true);
  assert.equal(reducedDom.dataset.sidebarTone, undefined);
  assert.equal(reducedDom.cssVars.get('--el-color-primary'), '#f4f4f5');
  assert.equal(reducedDom.cssVars.get('--saber-text-on-primary'), '#1f2329');

  // 回归：applyTheme 清理 index.html Pre-Paint 注入的 --saber-canvas / --saber-text-primary 内联残留
  const html = readText('index.html');
  const prePaintScript = Array.from(html.matchAll(/<script>([\s\S]*?)<\/script>/gi))[0][1];
  const transitionDom = createDomSandbox({ prefersDark: false });
  const transitionStorage = createStorage();
  transitionStorage.setItem(
    'saber-setting',
    JSON.stringify({ content: { theme: 'light', colorPrimary: '#2563eb' } })
  );
  transitionDom.window.localStorage = transitionStorage;
  vm.runInNewContext(prePaintScript, {
    window: transitionDom.window,
    document: transitionDom.document,
    JSON,
    RegExp,
  });
  assert.equal(transitionDom.cssVars.get('--saber-canvas'), '#f7f8fa');
  assert.equal(transitionDom.cssVars.get('--saber-text-primary'), '#1f2329');

  const transitionTheme = loadThemeModule({
    window: transitionDom.window,
    document: transitionDom.document,
  });
  transitionTheme.applyTheme({ theme: 'dark', colorPrimary: '#2563eb' });
  assert.equal(transitionDom.classSet.has('dark'), true);
  assert.equal(transitionDom.cssVars.has('--saber-canvas'), false);
  assert.equal(transitionDom.cssVars.has('--saber-text-primary'), false);
  assert.equal(transitionDom.cssVars.get('--el-color-primary'), '#3b82f6');

  // 轻量 mock：root.style 仅实现 setProperty、无 removeProperty 时不得抛错
  const minimalVars = new Map([
    ['--saber-canvas', '#f7f8fa'],
    ['--saber-text-primary', '#1f2329'],
  ]);
  const minimalDom = createDomSandbox({ prefersDark: false });
  minimalDom.document.documentElement.style = {
    setProperty: (name, value) => minimalVars.set(name, String(value)),
  };
  const minimalTheme = loadThemeModule({
    window: minimalDom.window,
    document: minimalDom.document,
  });
  assert.doesNotThrow(() => {
    minimalTheme.applyTheme({ theme: 'dark', colorPrimary: '#2563eb' });
  });
  assert.equal(minimalVars.get('--el-color-primary'), '#3b82f6');
});

test('index.html Pre-Paint FOUC 脚本沙箱覆盖存储包装、裸 JSON、旧 9 色、损坏容错与侧栏边界', () => {
  const html = readText('index.html');
  const scriptMatches = Array.from(html.matchAll(/<script>([\s\S]*?)<\/script>/gi));
  assert.equal(scriptMatches.length, 1, 'index.html 应仅包含 1 个内联 head Pre-Paint 脚本');
  const prePaintScript = scriptMatches[0][1];

  const runPrePaint = ({ rawSetting, prefersDark = false } = {}) => {
    const local = createStorage();
    if (rawSetting !== undefined) {
      local.setItem('saber-setting', rawSetting);
    }
    const dom = createDomSandbox({ prefersDark });
    dom.window.localStorage = local;
    vm.runInNewContext(prePaintScript, {
      window: dom.window,
      document: dom.document,
      JSON,
      RegExp,
    });
    return dom;
  };

  // 1. { content: ... } 包装结构（与 utils/store.ts 一致）
  const wrappedDom = runPrePaint({
    rawSetting: JSON.stringify({
      dataType: 'object',
      content: { theme: 'dark', colorPrimary: '#722ed1', sidebarTheme: 'dark', layout: 'mix' },
    }),
    prefersDark: false,
  });
  assert.equal(wrappedDom.classSet.has('dark'), true);
  assert.equal(wrappedDom.dataset.sidebarTone, undefined);
  assert.equal(wrappedDom.cssVars.get('--el-color-primary'), '#8b5cf6');
  assert.equal(wrappedDom.cssVars.get('--saber-canvas'), '#0d1014');

  // 2. 裸 JSON + theme: 'light' 在系统暗黑下不被置 dark + 旧色迁移 + 深色侧栏
  const bareDom = runPrePaint({
    rawSetting: JSON.stringify({
      theme: 'light',
      colorPrimary: '#1677ff',
      sidebarTheme: 'dark',
      layout: 'mix',
    }),
    prefersDark: true,
  });
  assert.equal(bareDom.classSet.has('dark'), false);
  assert.equal(bareDom.dataset.sidebarTone, 'dark');
  assert.equal(bareDom.cssVars.get('--el-color-primary'), '#2563eb');
  assert.equal(bareDom.cssVars.get('--saber-canvas'), '#f7f8fa');

  // 3. 全部旧 9 色在 Pre-Paint 脚本中与 theme.ts 映射完全一致
  for (const [legacyColor, targetColor] of Object.entries(theme.LEGACY_PRIMARY_COLOR_MAP)) {
    const lightPre = runPrePaint({
      rawSetting: JSON.stringify({ content: { theme: 'light', colorPrimary: legacyColor } }),
      prefersDark: false,
    });
    assert.equal(
      lightPre.cssVars.get('--el-color-primary'),
      theme.resolveThemePalette(targetColor, 'light').fill
    );

    const darkPre = runPrePaint({
      rawSetting: JSON.stringify({ content: { theme: 'dark', colorPrimary: legacyColor } }),
      prefersDark: false,
    });
    assert.equal(
      darkPre.cssVars.get('--el-color-primary'),
      theme.resolveThemePalette(targetColor, 'dark').fill
    );
  }

  // 4. 损坏 JSON 容错：不抛出未捕获异常并安全回退系统偏好与 Ocean 蓝
  const corruptLight = runPrePaint({ rawSetting: '{invalid-json', prefersDark: false });
  assert.equal(corruptLight.classSet.has('dark'), false);
  assert.equal(corruptLight.cssVars.get('--el-color-primary'), '#2563eb');
  assert.equal(corruptLight.cssVars.get('--saber-canvas'), '#f7f8fa');

  const corruptDark = runPrePaint({ rawSetting: '{invalid-json', prefersDark: true });
  assert.equal(corruptDark.classSet.has('dark'), true);
  assert.equal(corruptDark.cssVars.get('--el-color-primary'), '#3b82f6');
  assert.equal(corruptDark.cssVars.get('--saber-canvas'), '#0d1014');

  // 5. sidebarTheme: 'dark' 在 mix vs top（含历史 sidebar: 'horizontal'）表现
  const mixSidebar = runPrePaint({
    rawSetting: JSON.stringify({
      theme: 'light',
      sidebarTheme: 'dark',
      layout: 'mix',
    }),
    prefersDark: false,
  });
  assert.equal(mixSidebar.dataset.sidebarTone, 'dark');

  const topSidebar = runPrePaint({
    rawSetting: JSON.stringify({
      theme: 'light',
      sidebarTheme: 'dark',
      layout: 'top',
    }),
    prefersDark: false,
  });
  assert.equal(topSidebar.dataset.sidebarTone, undefined);

  const legacyTopSidebar = runPrePaint({
    rawSetting: JSON.stringify({
      theme: 'light',
      sidebarTheme: 'dark',
      sidebar: 'horizontal',
    }),
    prefersDark: false,
  });
  assert.equal(legacyTopSidebar.dataset.sidebarTone, undefined);

  // 6. public/css/loading.css 暗黑兜底校验
  const loadingCss = readText('public/css/loading.css');
  assert.ok(loadingCss.includes('var(--saber-canvas, #f7f8fa)'));
  assert.ok(loadingCss.includes('var(--saber-canvas, #0d1014)'));
  assert.ok(loadingCss.includes('@media (prefers-color-scheme: dark)'));
  assert.ok(loadingCss.includes('html.dark'));
});

test('ElMessage (Toast)、ElTooltip 与 Graphite 暗黑 ElSwitch 滑块对比度门禁', () => {
  const primitivesSource = readText('src/styles/theme/primitives.scss');
  const semanticSource = readText('src/styles/theme/semantic.scss');
  const bridgeSource = readText('src/styles/theme/element-bridge.scss');

  const primVars = extractBlockVars(primitivesSource, ':root');
  const semanticLightVars = extractBlockVars(semanticSource, ':root');
  const semanticDarkVars = extractBlockVars(semanticSource, 'html.dark');
  const bridgeLightVars = extractBlockVars(bridgeSource, ':root');
  const bridgeDarkVars = extractBlockVars(bridgeSource, 'html.dark');

  const lightVars = new Map([...primVars, ...semanticLightVars, ...bridgeLightVars]);
  const darkVars = new Map([
    ...primVars,
    ...semanticLightVars,
    ...semanticDarkVars,
    ...bridgeLightVars,
    ...bridgeDarkVars,
  ]);

  // 1. ElMessage（Toast）现代卡片皮肤与明/暗正文对比度 >= 12:1
  const toastBlock = extractBlockRaw(bridgeSource, '.el-message');
  assert.match(toastBlock, /--el-message-bg-color:\s*var\(--saber-surface-overlay\)/);
  assert.match(toastBlock, /--el-message-text-color:\s*var\(--saber-text-primary\)/);
  for (const [cls, statusRole] of [
    ['.el-message--success', 'success'],
    ['.el-message--warning', 'warning'],
    ['.el-message--error', 'danger'],
    ['.el-message--info', 'info'],
  ]) {
    assert.match(
      extractBlockRaw(bridgeSource, cls),
      new RegExp(`border-left:\\s*3px solid var\\(--saber-status-${statusRole}-dot\\)`)
    );
  }

  const lightOverlay = resolveCssColor('var(--saber-surface-overlay)', lightVars, '#ffffff');
  const lightToastText = resolveCssColor('var(--saber-text-primary)', lightVars, lightOverlay);
  const lightToastContrast = theme.getContrastRatio(lightToastText, lightOverlay);
  assert.ok(
    lightToastContrast >= 12.0,
    `浅色 ElMessage 正文对比度应 >= 12:1（实测 ${lightToastContrast.toFixed(2)}）`
  );

  const darkOverlay = resolveCssColor('var(--saber-surface-overlay)', darkVars, '#0d1014');
  const darkToastText = resolveCssColor('var(--saber-text-primary)', darkVars, darkOverlay);
  const darkToastContrast = theme.getContrastRatio(darkToastText, darkOverlay);
  assert.ok(
    darkToastContrast >= 12.0,
    `暗黑 ElMessage 正文对比度应 >= 12:1（实测 ${darkToastContrast.toFixed(2)}）`
  );

  // 2. ElTooltip 浅色 (~17.07:1) 与暗黑冷灰浮层 (~11.48:1) 对比度与箭头同步
  const tooltipBlock = extractBlockRaw(bridgeSource, '.el-popper.is-dark');
  const tooltipArrowBlock = extractBlockRaw(
    bridgeSource,
    '.el-popper.is-dark > .el-popper__arrow::before'
  );
  assert.match(tooltipBlock, /background:\s*var\(--saber-tooltip-bg\)/);
  assert.match(tooltipBlock, /color:\s*var\(--saber-tooltip-text\)/);
  assert.match(tooltipArrowBlock, /background:\s*var\(--saber-tooltip-bg\)/);

  const lightTooltipBg = resolveCssColor('var(--saber-tooltip-bg)', lightVars, '#ffffff');
  const lightTooltipText = resolveCssColor('var(--saber-tooltip-text)', lightVars, lightTooltipBg);
  assert.equal(lightTooltipBg, '#181c24');
  assert.equal(lightTooltipText, '#ffffff');
  const lightTooltipContrast = theme.getContrastRatio(lightTooltipText, lightTooltipBg);
  assert.ok(
    lightTooltipContrast >= 17.0,
    `浅色 ElTooltip 对比度应 >= 17:1（实测 ${lightTooltipContrast.toFixed(2)}）`
  );

  const darkTooltipBg = resolveCssColor('var(--saber-tooltip-bg)', darkVars, '#0d1014');
  const darkTooltipBorder = resolveCssColor('var(--saber-tooltip-border)', darkVars, '#0d1014');
  const darkTooltipText = resolveCssColor('var(--saber-tooltip-text)', darkVars, darkTooltipBg);
  assert.equal(darkTooltipBg, '#27303e');
  assert.equal(darkTooltipBorder, '#374151');
  const darkTooltipContrast = theme.getContrastRatio(darkTooltipText, darkTooltipBg);
  assert.ok(
    darkTooltipContrast >= 11.4,
    `暗黑 ElTooltip 对比度应 >= 11.4:1（实测 ${darkTooltipContrast.toFixed(2)}）`
  );

  // 3. Graphite 暗黑 ElSwitch 滑块绑定 --saber-text-on-primary，对 #f4f4f5 对比度 >= 14:1
  const switchActionBlock = extractBlockRaw(
    bridgeSource,
    '.el-switch.is-checked .el-switch__core .el-switch__action'
  );
  assert.match(switchActionBlock, /background-color:\s*var\(--saber-text-on-primary\)/);
  assert.match(switchActionBlock, /color:\s*var\(--el-color-primary\)/);

  const graphiteDark = theme.resolveThemePalette('#18181b', 'dark');
  assert.equal(graphiteDark.fill, '#f4f4f5');
  assert.equal(graphiteDark.onPrimary, '#1f2329');
  const switchContrast = theme.getContrastRatio(graphiteDark.onPrimary, graphiteDark.fill);
  assert.ok(
    switchContrast >= 14.0,
    `Graphite 暗黑 ElSwitch 滑块对比度应 >= 14:1（实测 ${switchContrast.toFixed(2)}）`
  );
});

const assertClosedThemeDirectory = (actualEntries, allowedTokenFiles = THEME_TOKEN_FILES) => {
  const allowedBasenames = new Set([
    ...[...allowedTokenFiles].map(file => path.posix.basename(file)),
    'tokens.schema.json',
  ]);
  const unexpected = actualEntries.filter(name => !allowedBasenames.has(name)).sort();
  const missing = [...allowedBasenames].filter(name => !actualEntries.includes(name)).sort();
  assert.deepEqual(
    unexpected,
    [],
    `src/styles/theme/ 存在未在 THEME_TOKEN_FILES 登记的文件，请迁回对应业务模块目录：${unexpected.join(
      ', '
    )}`
  );
  assert.deepEqual(missing, [], `src/styles/theme/ 缺少核心主题资产：${missing.join(', ')}`);
};

test('src/styles/theme/ 封闭目录守卫：严格仅允许 THEME_TOKEN_FILES (5 个 .scss) + tokens.schema.json', () => {
  const actualEntries = fs.readdirSync('src/styles/theme');
  assertClosedThemeDirectory(actualEntries);

  // 负向校验：擅自放入未登记业务 .scss 必须被拦截
  assert.throws(
    () => assertClosedThemeDirectory([...actualEntries, 'business-leak.scss']),
    /未在 THEME_TOKEN_FILES 登记/
  );
  // 负向校验：缺失核心主题文件必须被拦截
  assert.throws(
    () => assertClosedThemeDirectory(actualEntries.filter(name => name !== 'semantic.scss')),
    /缺少核心主题资产/
  );
});

const collectSchemaLeaves = (node, trail = [], leaves = []) => {
  if (!node || typeof node !== 'object' || Array.isArray(node)) return leaves;
  if (Object.hasOwn(node, '$value') && Object.hasOwn(node, '$type')) {
    leaves.push({ path: trail.join('.'), token: node });
    return leaves;
  }
  for (const [key, value] of Object.entries(node)) {
    if (key.startsWith('$')) continue;
    collectSchemaLeaves(value, [...trail, key], leaves);
  }
  return leaves;
};

const assertExactMapEqual = (actualMap, expectedMap, label) => {
  const missingInSchema = [...expectedMap.keys()].filter(key => !actualMap.has(key)).sort();
  const extraInSchema = [...actualMap.keys()].filter(key => !expectedMap.has(key)).sort();
  const drifted = [];
  for (const [key, expectedVal] of expectedMap.entries()) {
    if (!actualMap.has(key)) continue;
    const actualVal = actualMap.get(key);
    if (actualVal !== expectedVal) {
      drifted.push(`${key}: schema="${actualVal}" !== scss="${expectedVal}"`);
    }
  }
  assert.deepEqual(missingInSchema, [], `${label}：Schema 遗漏键 ${missingInSchema.join(', ')}`);
  assert.deepEqual(extraInSchema, [], `${label}：Schema 存在多余键 ${extraInSchema.join(', ')}`);
  assert.deepEqual(drifted, [], `${label}：Schema 与 SCSS 值漂移：${drifted.join(' | ')}`);
};

const assertSchemaMatchesScss = (schema, { primitivesSource, semanticSource, bridgeSource }) => {
  assert.ok(schema && typeof schema === 'object', 'tokens.schema.json 必须为合法 JSON 对象');
  assert.ok(schema.primitive && typeof schema.primitive === 'object', 'Schema 缺少 primitive 分组');
  assert.ok(schema.semantic && typeof schema.semantic === 'object', 'Schema 缺少 semantic 分组');

  const leaves = collectSchemaLeaves(schema);
  assert.ok(leaves.length > 0, 'Schema 叶子节点不能为空');

  const validSources = new Set(['primitives.scss', 'semantic.scss', 'element-bridge.scss']);
  const seenSourceVar = new Set();

  const schemaPrimitive = new Map();
  const schemaSemanticRoot = new Map();
  const schemaSemanticDark = new Map();
  const schemaSemanticSidebarDark = new Map();
  const schemaComponentRoot = new Map();
  const schemaComponentDark = new Map();

  for (const { path: leafPath, token } of leaves) {
    assert.equal(typeof token.$type, 'string', `${leafPath} 缺少 $type`);
    assert.ok(token.$type.trim().length > 0, `${leafPath} $type 不能为空`);
    assert.equal(typeof token.$value, 'string', `${leafPath} 缺少字符串 $value`);
    assert.ok(token.$value.trim().length > 0, `${leafPath} $value 不能为空`);
    assert.equal(typeof token.$description, 'string', `${leafPath} 缺少 $description`);
    assert.ok(token.$description.trim().length > 0, `${leafPath} $description 不能为空`);

    const saberExt = token.$extensions?.saber;
    assert.ok(saberExt && typeof saberExt === 'object', `${leafPath} 缺少 $extensions.saber`);
    assert.match(saberExt.cssVar ?? '', /^--[a-z0-9-]+$/, `${leafPath} 非法 cssVar`);
    assert.ok(
      validSources.has(saberExt.source),
      `${leafPath} 非法 source：${String(saberExt.source)}`
    );

    const uniqueKey = `${saberExt.source}::${saberExt.cssVar}`;
    assert.ok(!seenSourceVar.has(uniqueKey), `Schema 存在重复 Token：${uniqueKey}`);
    seenSourceVar.add(uniqueKey);

    const normalizedValue = normalizeCssValue(token.$value);
    const modes = saberExt.modes;
    if (modes !== undefined) {
      assert.ok(modes && typeof modes === 'object', `${leafPath} modes 必须为对象`);
      if (Object.hasOwn(modes, 'light')) {
        assert.equal(
          normalizeCssValue(String(modes.light)),
          normalizedValue,
          `${leafPath} modes.light 必须与 $value 一致`
        );
      }
    }

    if (saberExt.source === 'primitives.scss') {
      schemaPrimitive.set(saberExt.cssVar, normalizedValue);
    } else if (saberExt.source === 'semantic.scss') {
      schemaSemanticRoot.set(saberExt.cssVar, normalizedValue);
      if (modes && Object.hasOwn(modes, 'dark')) {
        schemaSemanticDark.set(saberExt.cssVar, normalizeCssValue(String(modes.dark)));
      }
      if (modes && Object.hasOwn(modes, 'sidebarDark')) {
        schemaSemanticSidebarDark.set(
          saberExt.cssVar,
          normalizeCssValue(String(modes.sidebarDark))
        );
      }
    } else if (saberExt.source === 'element-bridge.scss') {
      schemaComponentRoot.set(saberExt.cssVar, normalizedValue);
      if (modes && Object.hasOwn(modes, 'dark')) {
        schemaComponentDark.set(saberExt.cssVar, normalizeCssValue(String(modes.dark)));
      }
    }
  }

  const scssPrimitive = extractBlockVars(primitivesSource, ':root');
  const scssSemanticRoot = extractBlockVars(semanticSource, ':root');
  const scssSemanticDark = extractBlockVars(semanticSource, 'html.dark');
  const scssSemanticSidebarDark = extractBlockVars(
    semanticSource,
    "html[data-sidebar-tone='dark']"
  );

  assertExactMapEqual(schemaPrimitive, scssPrimitive, 'primitives.scss :root');
  assertExactMapEqual(schemaSemanticRoot, scssSemanticRoot, 'semantic.scss :root');
  assertExactMapEqual(schemaSemanticDark, scssSemanticDark, 'semantic.scss html.dark');
  assertExactMapEqual(
    schemaSemanticSidebarDark,
    scssSemanticSidebarDark,
    "semantic.scss html[data-sidebar-tone='dark']"
  );

  if (schemaComponentRoot.size > 0 && bridgeSource) {
    const scssBridgeRoot = extractBlockVars(bridgeSource, ':root');
    const scssBridgeDark = extractBlockVars(bridgeSource, 'html.dark');
    for (const [cssVar, val] of schemaComponentRoot.entries()) {
      assert.ok(scssBridgeRoot.has(cssVar), `element-bridge.scss :root 不存在 ${cssVar}`);
      assert.equal(
        val,
        scssBridgeRoot.get(cssVar),
        `element-bridge.scss :root ${cssVar} 与 Schema 不一致`
      );
    }
    for (const [cssVar, val] of schemaComponentDark.entries()) {
      assert.ok(scssBridgeDark.has(cssVar), `element-bridge.scss html.dark 不存在 ${cssVar}`);
      assert.equal(
        val,
        scssBridgeDark.get(cssVar),
        `element-bridge.scss html.dark ${cssVar} 与 Schema 不一致`
      );
    }
  }
};

test('tokens.schema.json 与 primitives.scss / semantic.scss 100% 全量键值双向一致（含负向单测）', () => {
  const schema = JSON.parse(readText('src/styles/theme/tokens.schema.json'));
  const sources = {
    primitivesSource: readText('src/styles/theme/primitives.scss'),
    semanticSource: readText('src/styles/theme/semantic.scss'),
    bridgeSource: readText('src/styles/theme/element-bridge.scss'),
  };

  // 正向：真实文件 100% 双向一致
  assertSchemaMatchesScss(schema, sources);

  // 负向 1：模拟漏 1 个 primitive key
  const missingPrim = structuredClone(schema);
  const firstPrimLeaf = collectSchemaLeaves(missingPrim.primitive)[0];
  const deleteByPath = (rootObj, dotPath) => {
    const parts = dotPath.split('.');
    let cursor = rootObj;
    for (let i = 0; i < parts.length - 1; i += 1) cursor = cursor[parts[i]];
    delete cursor[parts[parts.length - 1]];
  };
  deleteByPath(missingPrim.primitive, firstPrimLeaf.path);
  assert.throws(() => assertSchemaMatchesScss(missingPrim, sources), /Schema 遗漏键/);

  // 负向 2：模拟漏 1 个 semantic key
  const missingSem = structuredClone(schema);
  const firstSemLeaf = collectSchemaLeaves(missingSem.semantic)[0];
  deleteByPath(missingSem.semantic, firstSemLeaf.path);
  assert.throws(() => assertSchemaMatchesScss(missingSem, sources), /Schema 遗漏键/);

  // 负向 3：模拟漏 1 个 html.dark 覆写
  const missingDark = structuredClone(schema);
  const darkLeaf = collectSchemaLeaves(missingDark.semantic).find(
    item =>
      item.token.$extensions?.saber?.modes &&
      Object.hasOwn(item.token.$extensions.saber.modes, 'dark')
  );
  assert.ok(darkLeaf, '应存在含 modes.dark 的 semantic 叶子');
  delete darkLeaf.token.$extensions.saber.modes.dark;
  assert.throws(() => assertSchemaMatchesScss(missingDark, sources), /Schema 遗漏键/);

  // 负向 4：模拟漏 1 个 html[data-sidebar-tone='dark'] 覆写
  const missingSidebar = structuredClone(schema);
  const sidebarLeaf = collectSchemaLeaves(missingSidebar.semantic).find(
    item =>
      item.token.$extensions?.saber?.modes &&
      Object.hasOwn(item.token.$extensions.saber.modes, 'sidebarDark')
  );
  assert.ok(sidebarLeaf, '应存在含 modes.sidebarDark 的 semantic 叶子');
  delete sidebarLeaf.token.$extensions.saber.modes.sidebarDark;
  assert.throws(() => assertSchemaMatchesScss(missingSidebar, sources), /Schema 遗漏键/);

  // 负向 5：模拟值不一致（漂移）
  const driftedSchema = structuredClone(schema);
  const driftedLeaf = collectSchemaLeaves(driftedSchema.primitive)[0];
  driftedLeaf.token.$value = '#000001';
  assert.throws(() => assertSchemaMatchesScss(driftedSchema, sources), /值漂移/);

  // 负向 6：模拟 Schema 多出未在 SCSS 定义的幽灵键
  const extraKeySchema = structuredClone(schema);
  extraKeySchema.primitive.__phantomTest = {
    $type: 'color',
    $value: '#123456',
    $description: 'phantom',
    $extensions: {
      saber: { cssVar: '--saber-phantom-999', source: 'primitives.scss' },
    },
  };
  assert.throws(() => assertSchemaMatchesScss(extraKeySchema, sources), /存在多余键/);
});

test('src/utils/theme.ts JS/Canvas 运行时取色 API（有 DOM 浅/暗切换与回调、无 DOM 安全回退）', () => {
  const primitivesSource = readText('src/styles/theme/primitives.scss');
  const semanticSource = readText('src/styles/theme/semantic.scss');
  const primVars = extractBlockVars(primitivesSource, ':root');
  const semLight = extractBlockVars(semanticSource, ':root');
  const semDark = extractBlockVars(semanticSource, 'html.dark');
  const lightVars = new Map([...primVars, ...semLight]);
  const darkVars = new Map([...primVars, ...semLight, ...semDark]);

  const expectedLightChart = Array.from({ length: 8 }, (_, idx) =>
    resolveCssColor(`var(--saber-chart-${idx + 1})`, lightVars, '#ffffff')
  );
  const expectedDarkChart = Array.from({ length: 8 }, (_, idx) =>
    resolveCssColor(`var(--saber-chart-${idx + 1})`, darkVars, '#161b22')
  );

  // 1. 无 DOM（SSR / Node）环境安全回退
  const ssrTheme = loadThemeModule();
  assert.equal(ssrTheme.readCssColor('--saber-surface', '#123456'), '#123456');
  assert.equal(ssrTheme.readCssColor('   ', '#abcdef'), '#abcdef');
  assert.deepEqual([...ssrTheme.getChartPalette()], expectedLightChart);
  assert.deepEqual([...ssrTheme.getChartPalette('light')], expectedLightChart);
  assert.deepEqual([...ssrTheme.getChartPalette('dark')], expectedDarkChart);

  const ssrLightSemantic = ssrTheme.getSemanticColors('light');
  const ssrDarkSemantic = ssrTheme.getSemanticColors('dark');
  for (const field of [
    'primary',
    'accentText',
    'onPrimary',
    'canvas',
    'surface',
    'border',
    'textPrimary',
    'textSecondary',
    'textTertiary',
    'success',
    'warning',
    'danger',
    'info',
  ]) {
    assert.ok(
      typeof ssrLightSemantic[field] === 'string' && ssrLightSemantic[field].length > 0,
      `SSR 浅色语义字段 ${field} 不能为空`
    );
    assert.ok(
      typeof ssrDarkSemantic[field] === 'string' && ssrDarkSemantic[field].length > 0,
      `SSR 暗黑语义字段 ${field} 不能为空`
    );
  }
  assert.equal(ssrLightSemantic.canvas, '#f7f8fa');
  assert.equal(ssrLightSemantic.surface, '#ffffff');
  assert.equal(ssrDarkSemantic.canvas, '#0d1014');
  assert.equal(ssrDarkSemantic.surface, '#161b22');

  const ssrVersions = [];
  const offSsr = ssrTheme.onThemeApplied(v => ssrVersions.push(v));
  assert.equal(ssrTheme.getThemeVersion(), 0);
  assert.doesNotThrow(() => ssrTheme.applyTheme({ theme: 'dark', colorPrimary: '#2563eb' }));
  assert.equal(ssrTheme.getThemeVersion(), 0);
  assert.deepEqual(ssrVersions, []);
  offSsr();

  // 2. 有 DOM 沙盒：computedStyle 优先、浅/暗实时切换、跨模式显式参数与 onThemeApplied 订阅/退订
  const computedVars = new Map([
    ['--saber-canvas', '#f7f8fa'],
    ['--saber-surface', '#ffffff'],
    ['--saber-border', '#e7ebf0'],
    ['--saber-text-primary', '#1f2329'],
    ['--saber-text-secondary', '#5f6875'],
    ['--saber-text-tertiary', '#6b7280'],
    ['--saber-status-success-text', '#047857'],
    ['--saber-status-warning-text', '#b45309'],
    ['--saber-status-danger-text', '#b91c1c'],
    ['--saber-status-info-text', '#0369a1'],
    ['--saber-chart-1', '#2563eb'],
    ['--saber-chart-2', '#059669'],
  ]);
  const dom = createDomSandbox({
    prefersDark: false,
    hasStartViewTransition: true,
    computedVars,
  });
  const domTheme = loadThemeModule({ window: dom.window, document: dom.document });

  const receivedA = [];
  const receivedB = [];
  let offB = () => {};
  const offA = domTheme.onThemeApplied(version => {
    receivedA.push(version);
    if (version === 2) offB();
  });
  offB = domTheme.onThemeApplied(version => receivedB.push(version));

  assert.equal(domTheme.getThemeVersion(), 0);
  domTheme.applyTheme({ theme: 'light', colorPrimary: '#7c3aed' });
  assert.equal(domTheme.getThemeVersion(), 1);
  assert.deepEqual(receivedA, [1]);
  assert.deepEqual(receivedB, [1]);

  // 有 DOM 浅色态读取 live CSS 变量（--el-color-primary / --saber-accent-text 由 applyTheme 注入）
  assert.equal(domTheme.readCssColor('--el-color-primary', '#000000'), '#7c3aed');
  assert.equal(domTheme.readCssColor('--saber-nonexistent', '#112233'), '#112233');
  const lightSnap = domTheme.getSemanticColors();
  assert.equal(lightSnap.primary, '#7c3aed');
  assert.equal(lightSnap.accentText, '#6d28d9');
  assert.equal(lightSnap.surface, '#ffffff');
  assert.equal(domTheme.getChartPalette()[0], '#2563eb');

  // 浅色 DOM 下显式请求 dark 模式，不误读浅色 DOM 变量，返回暗黑基准
  assert.equal(domTheme.getSemanticColors('dark').surface, '#161b22');
  assert.deepEqual([...domTheme.getChartPalette('dark')], expectedDarkChart);

  // 切换至暗黑模式（走 startViewTransition 路径）并模拟 CSS 变量随 html.dark 切换
  computedVars.set('--saber-canvas', '#0d1014');
  computedVars.set('--saber-surface', '#161b22');
  computedVars.set('--saber-chart-1', '#60a5fa');
  computedVars.set('--saber-chart-2', '#34d399');
  domTheme.applyTheme({ theme: 'dark', colorPrimary: '#18181b' }, { transition: true });
  assert.equal(domTheme.getThemeVersion(), 2);
  assert.deepEqual(receivedA, [1, 2]);
  // A 在 version === 2 时取消了 B，B 不应再收到 version 2
  assert.deepEqual(receivedB, [1]);

  const darkSnap = domTheme.getSemanticColors();
  assert.equal(darkSnap.primary, '#f4f4f5');
  assert.equal(darkSnap.onPrimary, '#1f2329');
  assert.equal(darkSnap.surface, '#161b22');
  assert.equal(domTheme.getChartPalette()[0], '#60a5fa');
  assert.equal(domTheme.getChartPalette()[1], '#34d399');

  offA();
  domTheme.applyTheme({ theme: 'light', colorPrimary: '#2563eb' });
  assert.equal(domTheme.getThemeVersion(), 3);
  assert.deepEqual(receivedA, [1, 2]);

  // 无 getComputedStyle 时回退 inline root.style.getPropertyValue
  const inlineDom = createDomSandbox({ enableComputedStyle: false });
  const inlineTheme = loadThemeModule({ window: inlineDom.window, document: inlineDom.document });
  inlineTheme.applyTheme({ theme: 'light', colorPrimary: '#059669' });
  assert.equal(inlineTheme.readCssColor('--el-color-primary', '#000000'), '#059669');
  assert.equal(inlineTheme.readCssColor('--saber-missing', '#998877'), '#998877');
});

test('全仓 UI 层（views/components/page）文本 color: var(--el-color-primary) 残留与 UI021/UI022/UI023 归零', () => {
  const walkSync = dir => {
    const out = [];
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const fullPath = path.join(dir, entry.name);
      if (entry.isDirectory()) out.push(...walkSync(fullPath));
      else if (/\.(?:vue|scss|css|ts)$/.test(entry.name)) out.push(fullPath);
    }
    return out;
  };

  const allFiles = walkSync('src').map(file => file.split(path.sep).join('/'));
  const filesData = [];
  const ui020 = [];
  const ui021 = [];
  const ui022 = [];

  for (const relativePath of allFiles) {
    const source = readText(relativePath);
    filesData.push({ relativePath, source });
    let findings = [];
    if (relativePath.endsWith('.vue')) findings = scanVue(source, relativePath);
    else if (/\.(?:scss|css)$/.test(relativePath)) {
      findings = scanCss(source, relativePath, 'style', 1, false);
    } else if (relativePath.endsWith('.ts')) {
      findings = scanScript(source, relativePath, 'script', 1);
    }
    for (const f of findings) {
      if (f.rule === 'UI020') ui020.push(`${f.path}:${f.line} ${f.property}=${f.value}`);
      if (f.rule === 'UI021') ui021.push(`${f.path}:${f.line} ${f.context} ${f.property}`);
      if (f.rule === 'UI022') ui022.push(`${f.path}:${f.line} ${f.value}`);
    }
  }

  const { findings: tokenFindings } = evaluateSaberTokens(filesData);
  const ui023 = tokenFindings.map(f => `${f.path}:${f.line} ${f.value}`);

  assert.deepEqual(
    ui020,
    [],
    `UI 层存在残留 color: var(--el-color-primary)：\n${ui020.join('\n')}`
  );
  assert.deepEqual(ui021, [], `UI 层存在私改反馈弹层样式：\n${ui021.join('\n')}`);
  assert.deepEqual(ui022, [], `非 theme 目录存在原语变量泄漏：\n${ui022.join('\n')}`);
  assert.deepEqual(ui023, [], `存在未定义 --saber-* 幽灵变量引用：\n${ui023.join('\n')}`);
});
