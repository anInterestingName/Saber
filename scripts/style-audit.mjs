import fs from 'node:fs/promises';
import path from 'node:path';
import process from 'node:process';
import { fileURLToPath } from 'node:url';
import { parse } from '@vue/compiler-sfc';
import {
  exceptions,
  pageLayouts,
  routePageExceptions,
  ruleLevels,
  ruleNames,
} from './style-audit.config.mjs';

const root = process.cwd();
const baselinePath = path.join(root, 'scripts/style-audit-baseline.json');
const args = new Set(process.argv.slice(2));
const reportOnly = args.has('--report');
const writeBaseline = args.has('--write-baseline');
const failOnStale = args.has('--fail-on-stale');
const sourceExtensions = new Set(['.vue', '.scss', '.css', '.ts']);

const THEME_TOKEN_FILES = new Set([
  'src/styles/theme/tokens.scss',
  'src/styles/theme/primitives.scss',
  'src/styles/theme/semantic.scss',
  'src/styles/theme/element-bridge.scss',
  'src/styles/theme/settings-tokens.scss',
]);

const exceptionCategories = new Set([
  'data-color',
  'media-overlay',
  'theme-preview',
  'component-geometry',
  'third-party-adapter',
  'special-overlay',
  'restricted-alert-whitelist',
]);

// W3C CSS Color Module Level 4 标准命名色（精确放行 transparent/currentColor/inherit/initial/unset）
const CSS_NAMED_COLORS = [
  'aliceblue',
  'antiquewhite',
  'aqua',
  'aquamarine',
  'azure',
  'beige',
  'bisque',
  'black',
  'blanchedalmond',
  'blue',
  'blueviolet',
  'brown',
  'burlywood',
  'cadetblue',
  'chartreuse',
  'chocolate',
  'coral',
  'cornflowerblue',
  'cornsilk',
  'crimson',
  'cyan',
  'darkblue',
  'darkcyan',
  'darkgoldenrod',
  'darkgray',
  'darkgreen',
  'darkgrey',
  'darkkhaki',
  'darkmagenta',
  'darkolivegreen',
  'darkorange',
  'darkorchid',
  'darkred',
  'darksalmon',
  'darkseagreen',
  'darkslateblue',
  'darkslategray',
  'darkslategrey',
  'darkturquoise',
  'darkviolet',
  'deeppink',
  'deepskyblue',
  'dimgray',
  'dimgrey',
  'dodgerblue',
  'firebrick',
  'floralwhite',
  'forestgreen',
  'fuchsia',
  'gainsboro',
  'ghostwhite',
  'gold',
  'goldenrod',
  'gray',
  'green',
  'greenyellow',
  'grey',
  'honeydew',
  'hotpink',
  'indianred',
  'indigo',
  'ivory',
  'khaki',
  'lavender',
  'lavenderblush',
  'lawngreen',
  'lemonchiffon',
  'lightblue',
  'lightcoral',
  'lightcyan',
  'lightgoldenrodyellow',
  'lightgray',
  'lightgreen',
  'lightgrey',
  'lightpink',
  'lightsalmon',
  'lightseagreen',
  'lightskyblue',
  'lightslategray',
  'lightslategrey',
  'lightsteelblue',
  'lightyellow',
  'lime',
  'limegreen',
  'linen',
  'magenta',
  'maroon',
  'mediumaquamarine',
  'mediumblue',
  'mediumorchid',
  'mediumpurple',
  'mediumseagreen',
  'mediumslateblue',
  'mediumspringgreen',
  'mediumturquoise',
  'mediumvioletred',
  'midnightblue',
  'mintcream',
  'mistyrose',
  'moccasin',
  'navajowhite',
  'navy',
  'oldlace',
  'olive',
  'olivedrab',
  'orange',
  'orangered',
  'orchid',
  'palegoldenrod',
  'palegreen',
  'paleturquoise',
  'palevioletred',
  'papayawhip',
  'peachpuff',
  'peru',
  'pink',
  'plum',
  'powderblue',
  'purple',
  'rebeccapurple',
  'red',
  'rosybrown',
  'royalblue',
  'saddlebrown',
  'salmon',
  'sandybrown',
  'seagreen',
  'seashell',
  'sienna',
  'silver',
  'skyblue',
  'slateblue',
  'slategray',
  'slategrey',
  'snow',
  'springgreen',
  'steelblue',
  'tan',
  'teal',
  'thistle',
  'tomato',
  'turquoise',
  'violet',
  'wheat',
  'white',
  'whitesmoke',
  'yellow',
  'yellowgreen',
];

const CSS_NAMED_COLOR_RE = new RegExp(
  `(?<![-\\w$])(?:${CSS_NAMED_COLORS.join('|')})(?![-\\w])`,
  'i'
);

const RAW_CSS_COLOR_FUNC_RE =
  /#[0-9a-f]{3,8}\b|\brgba?\((?:[^()]|\([^()]*\))*\)|\bhsla?\((?:[^()]|\([^()]*\))*\)|\b(?:oklch|oklab|lch|lab|hwb|color)\((?:[^()]|\([^()]*\))*\)/i;

const RAW_SCRIPT_COLOR_LITERAL_RE =
  /#[0-9a-f]{3,8}\b|\brgba?\((?:[^()]|\([^()]*\))*\)|\bhsla?\((?:[^()]|\([^()]*\))*\)|\b(?:oklch|oklab|lch|lab|hwb)\((?:[^()]|\([^()]*\))*\)|\bcolor\(\s*(?:from\b|srgb(?:-linear)?|display-p3|a98-rgb|prophoto-rgb|rec2020|xyz(?:-d50|-d65)?|--[\w-]+)\b(?:[^()]|\([^()]*\))*\)/gi;

const CSS_RAW_COLOR_PROPERTY_RE =
  /^[\w-]*(?:color|background|border|fill|stroke|outline|text-decoration|column-rule|text-shadow)[\w-]*$/i;

const CSS_COLOR_PROPERTY_RE =
  /^(?:color|background|background-color|background-image|border|border-color|border-top|border-right|border-bottom|border-left|border-top-color|border-right-color|border-bottom-color|border-left-color|border-inline|border-inline-start|border-inline-end|border-inline-color|border-block|border-block-start|border-block-end|border-block-color|outline|outline-color|fill|stroke|caret-color|accent-color|text-decoration|text-decoration-color|column-rule|column-rule-color|stop-color|flood-color|lighting-color|text-shadow|scrollbar-color)$/i;

const JS_COLOR_STYLE_PROPERTY_RE =
  /(?<![-\w])(?:color|background|backgroundColor|borderColor|borderTopColor|borderRightColor|borderBottomColor|borderLeftColor|outlineColor|fill|stroke|caretColor|accentColor)\s*:\s*(['"])([^'"]*)\1/gi;

const RAW_ACCENT_TEXT_VALUE_RE = /\bvar\(\s*--el-color-primary\s*(?:,|\))/i;

const FEEDBACK_OVERLAY_SELECTOR_RE =
  /\.el-(?:message-box|message|notification|tooltip__popper)(?:__[\w-]+|--[\w-]+)?(?![a-zA-Z0-9_-])/i;

const FEEDBACK_OVERLAY_PROP_RE =
  /^(?:color|background(?:-[\w-]+)?|border(?:-(?:top|right|bottom|left|inline|block|inline-start|inline-end|block-start|block-end))?-color|box-shadow|--el-(?:message|messagebox|notification|tooltip)[\w-]*(?:color|bg|shadow)[\w-]*)$/i;

const PRIMITIVE_TOKEN_RE =
  /--saber-(?:neutral|emerald|amber|red|sky|slate|blue|violet|rose|teal|orange|indigo)-\d+\b/gi;

const isUiLayerFile = relativePath =>
  relativePath.startsWith('src/views/') ||
  relativePath.startsWith('src/components/') ||
  relativePath.startsWith('src/page/');

const isDirectConfirmTarget = relativePath =>
  isUiLayerFile(relativePath) || relativePath.startsWith('src/composables/');

const stripNonColorValueSegments = value =>
  value
    .replace(/url\((?:[^()]|\([^()]*\))*\)/gi, ' ')
    .replace(/(['"])(?:\\.|(?!\1)[^\\])*\1/g, ' ')
    .replace(/--[\w-]+/g, ' ');

const hasRawCssColor = (property, value) => {
  const isCustomProp = property.startsWith('--');
  if (
    (CSS_RAW_COLOR_PROPERTY_RE.test(property) || isCustomProp) &&
    RAW_CSS_COLOR_FUNC_RE.test(value)
  ) {
    return true;
  }
  if (
    (CSS_COLOR_PROPERTY_RE.test(property) || isCustomProp) &&
    CSS_NAMED_COLOR_RE.test(stripNonColorValueSegments(value))
  ) {
    return true;
  }
  return false;
};

const maskHtmlComments = text =>
  text.replace(/<!--[\s\S]*?-->/g, match => match.replace(/[^\n]/g, ' '));

const maskJsComments = text => {
  let out = '';
  let i = 0;
  let quote = '';
  while (i < text.length) {
    const ch = text[i];
    const next = text[i + 1];
    if (quote) {
      out += ch;
      if (ch === '\\' && next !== undefined) {
        out += next;
        i += 2;
        continue;
      }
      if (ch === quote) quote = '';
      i += 1;
      continue;
    }
    if (ch === "'" || ch === '"' || ch === '`') {
      quote = ch;
      out += ch;
      i += 1;
      continue;
    }
    if (ch === '/' && next === '/') {
      while (i < text.length && text[i] !== '\n') {
        out += ' ';
        i += 1;
      }
      continue;
    }
    if (ch === '/' && next === '*') {
      out += '  ';
      i += 2;
      while (i < text.length && !(text[i] === '*' && text[i + 1] === '/')) {
        out += text[i] === '\n' ? '\n' : ' ';
        i += 1;
      }
      if (i < text.length) {
        out += '  ';
        i += 2;
      }
      continue;
    }
    out += ch;
    i += 1;
  }
  return out;
};

const maskCssComments = text => {
  let out = '';
  let i = 0;
  let quote = '';
  while (i < text.length) {
    const ch = text[i];
    const next = text[i + 1];
    if (quote) {
      out += ch;
      if (ch === '\\' && next !== undefined) {
        out += next;
        i += 2;
        continue;
      }
      if (ch === quote) quote = '';
      i += 1;
      continue;
    }
    if (ch === "'" || ch === '"') {
      quote = ch;
      out += ch;
      i += 1;
      continue;
    }
    if (ch === '/' && next === '*') {
      out += '  ';
      i += 2;
      while (i < text.length && !(text[i] === '*' && text[i + 1] === '/')) {
        out += text[i] === '\n' ? '\n' : ' ';
        i += 1;
      }
      if (i < text.length) {
        out += '  ';
        i += 2;
      }
      continue;
    }
    if (ch === '/' && next === '/' && text[i - 1] !== ':') {
      while (i < text.length && text[i] !== '\n') {
        out += ' ';
        i += 1;
      }
      continue;
    }
    out += ch;
    i += 1;
  }
  return out;
};

const parseCssDeclarations = maskedText => {
  const declarations = [];
  const stack = [];
  let stmtStart = 0;
  let quote = '';
  let parenDepth = 0;
  let interpDepth = 0;

  const getCurrentSelectors = () => {
    const nonAt = stack.filter(item => !item.isAtRule).map(item => item.selector);
    return {
      selector: nonAt.length > 0 ? nonAt[nonAt.length - 1] : 'root',
      fullSelector: nonAt.length > 0 ? nonAt.join(' ') : 'root',
    };
  };

  const tryRecordDeclaration = (start, end) => {
    const rawStmt = maskedText.slice(start, end);
    const trimmed = rawStmt.trim();
    if (!trimmed || trimmed.startsWith('@') || trimmed.startsWith('$')) return;
    const match = trimmed.match(/^(--[\w-]+|[a-zA-Z][\w-]*)\s*:\s*([\s\S]+)$/);
    if (!match) return;
    const leadingWhitespace = rawStmt.length - rawStmt.trimStart().length;
    const { selector, fullSelector } = getCurrentSelectors();
    declarations.push({
      property: match[1],
      value: match[2].trim(),
      offset: start + leadingWhitespace,
      selector,
      fullSelector,
    });
  };

  for (let i = 0; i < maskedText.length; i += 1) {
    const ch = maskedText[i];
    const next = maskedText[i + 1];

    if (quote) {
      if (ch === '\\' && next !== undefined) {
        i += 1;
        continue;
      }
      if (ch === quote) quote = '';
      continue;
    }

    if (ch === "'" || ch === '"') {
      quote = ch;
      continue;
    }

    if (ch === '#' && next === '{') {
      interpDepth += 1;
      i += 1;
      continue;
    }

    if (interpDepth > 0) {
      if (ch === '{') interpDepth += 1;
      else if (ch === '}') interpDepth -= 1;
      continue;
    }

    if (ch === '(') {
      parenDepth += 1;
      continue;
    }

    if (ch === ')') {
      if (parenDepth > 0) parenDepth -= 1;
      continue;
    }

    if (parenDepth > 0) continue;

    if (ch === '{') {
      const header = normalize(maskedText.slice(stmtStart, i));
      stack.push({ selector: header, isAtRule: header.startsWith('@') });
      stmtStart = i + 1;
    } else if (ch === ';') {
      tryRecordDeclaration(stmtStart, i);
      stmtStart = i + 1;
    } else if (ch === '}') {
      tryRecordDeclaration(stmtStart, i);
      if (stack.length > 0) stack.pop();
      stmtStart = i + 1;
    }
  }

  tryRecordDeclaration(stmtStart, maskedText.length);
  return declarations;
};

const scanTagOpenings = (text, startRegex, callback) => {
  startRegex.lastIndex = 0;
  for (let match = startRegex.exec(text); match; match = startRegex.exec(text)) {
    let quote = '';
    let end = match.index + match[0].length;
    while (end < text.length) {
      const ch = text[end];
      if (quote) {
        if (ch === quote && text[end - 1] !== '\\') quote = '';
      } else if (ch === '"' || ch === "'") {
        quote = ch;
      } else if (ch === '>') {
        end += 1;
        break;
      }
      end += 1;
    }
    callback({ index: match.index, tag: text.slice(match.index, end) });
  }
};

const hasForbiddenAlertInfoType = tag => {
  const staticTypeMatch = tag.match(/(?:^|\s)type\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s/>]+))/i);
  if (staticTypeMatch) {
    const typeValue = (staticTypeMatch[1] ?? staticTypeMatch[2] ?? staticTypeMatch[3] ?? '')
      .trim()
      .toLowerCase();
    return typeValue === 'info';
  }
  const dynamicTypeMatch = tag.match(/(?:^|\s)(?::|v-bind:)type\s*=\s*(?:"([^"]*)"|'([^']*)')/i);
  if (dynamicTypeMatch) {
    const expr = (dynamicTypeMatch[1] ?? dynamicTypeMatch[2] ?? '').trim();
    return expr.toLowerCase() === 'info' || /['"]info['"]/i.test(expr);
  }
  // Element Plus <el-alert> 默认 type 为 info
  return true;
};

const directConfirmPattern =
  /\bElMessageBox\s*(?:\?\.\s*confirm\b|\.\s*confirm\b|(?:\?\.)?\s*\[\s*(['"])confirm\1\s*\])/g;

const scanDirectConfirmBox = (text, relativePath, blockKind, baseLine) => {
  if (!isDirectConfirmTarget(relativePath)) return [];
  const findings = [];
  scanMatches(text, directConfirmPattern, match => {
    findings.push(
      createFinding({
        rule: 'UI019',
        relativePath,
        blockKind,
        context: normalize(
          text.slice(Math.max(0, match.index - 40), match.index + match[0].length + 40)
        ),
        property: 'ElMessageBox.confirm',
        value: match[0],
        line: baseLine + text.slice(0, match.index).split('\n').length - 1,
      })
    );
  });
  return findings;
};

const scanPrimitiveTokens = (text, relativePath, blockKind, baseLine, contextFn) => {
  if (THEME_TOKEN_FILES.has(relativePath)) return [];
  const findings = [];
  scanMatches(text, PRIMITIVE_TOKEN_RE, match => {
    findings.push(
      createFinding({
        rule: 'UI022',
        relativePath,
        blockKind,
        context: contextFn ? contextFn(match.index) : blockKind,
        property: 'primitive-token',
        value: match[0],
        line: baseLine + text.slice(0, match.index).split('\n').length - 1,
      })
    );
  });
  return findings;
};

const toPosix = value => value.split(path.sep).join('/');
const normalize = value => value.replace(/\s+/g, ' ').trim();
const lineAt = (source, offset) => source.slice(0, offset).split('\n').length;

const walk = async directory => {
  const entries = await fs.readdir(directory, { withFileTypes: true });
  const files = [];
  for (const entry of entries) {
    const absolutePath = path.join(directory, entry.name);
    if (entry.isDirectory()) files.push(...(await walk(absolutePath)));
    else if (sourceExtensions.has(path.extname(entry.name))) files.push(absolutePath);
  }
  return files;
};

const validateConfig = () => {
  const invalidRules = Object.entries(ruleLevels).filter(
    ([rule, level]) => !ruleNames[rule] || !['error', 'warning'].includes(level)
  );
  if (invalidRules.length > 0) throw new Error(`非法规则配置：${JSON.stringify(invalidRules)}`);

  for (const exception of exceptions) {
    if (
      !ruleLevels[exception.rule] ||
      !exception.path ||
      !exception.match ||
      !exception.reason ||
      !exception.owner ||
      !exceptionCategories.has(exception.category)
    ) {
      throw new Error(`非法例外配置：${JSON.stringify(exception)}`);
    }
  }
};

const createFinding = ({
  rule,
  relativePath,
  blockKind,
  context,
  property,
  value,
  line,
  nonExempt = false,
}) => ({
  rule,
  name: ruleNames[rule],
  level: ruleLevels[rule],
  path: relativePath,
  blockKind,
  context: normalize(context || blockKind),
  property: normalize(property || ''),
  value: normalize(value || ''),
  line,
  ...(nonExempt ? { nonExempt: true } : {}),
});

const scanMatches = (text, regex, callback) => {
  regex.lastIndex = 0;
  for (let match = regex.exec(text); match; match = regex.exec(text)) callback(match);
};

const selectorAt = (text, offset) => {
  const lines = text.slice(0, offset).split('\n');
  for (let index = lines.length - 1; index >= 0; index -= 1) {
    const line = lines[index].trim();
    if (line.endsWith('{')) return normalize(line.slice(0, -1));
  }
  return 'root';
};

const scanCss = (text, relativePath, blockKind, baseLine, scoped) => {
  const findings = [];
  const maskedText = maskCssComments(text);
  const declarations = parseCssDeclarations(maskedText);
  const isThemeTokenFile = THEME_TOKEN_FILES.has(relativePath);
  const isUiLayer = isUiLayerFile(relativePath);

  const addDeclarationFinding = (rule, decl, property = decl.property, value = decl.value, ctx) => {
    if (isThemeTokenFile && ['UI001', 'UI002', 'UI003', 'UI004', 'UI013', 'UI014'].includes(rule)) {
      return;
    }
    findings.push(
      createFinding({
        rule,
        relativePath,
        blockKind,
        context: ctx || decl.selector,
        property,
        value,
        line: baseLine + maskedText.slice(0, decl.offset).split('\n').length - 1,
      })
    );
  };

  for (const decl of declarations) {
    const propLower = decl.property.toLowerCase();

    if (hasRawCssColor(decl.property, decl.value)) {
      addDeclarationFinding('UI001', decl);
    }

    if (propLower === 'border-radius' && /\d+(?:\.\d+)?(?:px|rem|em|%)/i.test(decl.value)) {
      addDeclarationFinding('UI002', decl, 'border-radius');
    }

    if (propLower === 'box-shadow' && !/\b(?:none|var\()/i.test(decl.value)) {
      addDeclarationFinding('UI003', decl, 'box-shadow');
    }

    if (
      /^((?:margin|padding)(?:-(?:top|right|bottom|left|inline|block))?|gap|row-gap|column-gap)$/i.test(
        propLower
      ) &&
      /\d+(?:\.\d+)?(?:px|rem|em)/i.test(decl.value)
    ) {
      addDeclarationFinding('UI004', decl);
    }

    if (propLower === 'font-family' && !/^\s*(?:inherit|var\(--saber-font-)\b/i.test(decl.value)) {
      addDeclarationFinding('UI013', decl, 'font-family');
    }

    if (/^--saber-(?:overlay|drawer)-[\w-]+$/i.test(decl.property)) {
      addDeclarationFinding('UI014', decl);
    }

    if (isUiLayer && propLower === 'color' && RAW_ACCENT_TEXT_VALUE_RE.test(decl.value)) {
      addDeclarationFinding('UI020', decl, 'color');
    }

    if (
      isUiLayer &&
      FEEDBACK_OVERLAY_SELECTOR_RE.test(decl.fullSelector) &&
      FEEDBACK_OVERLAY_PROP_RE.test(decl.property)
    ) {
      addDeclarationFinding('UI021', decl, decl.property, decl.value, decl.fullSelector);
    }
  }

  findings.push(
    ...scanPrimitiveTokens(maskedText, relativePath, blockKind, baseLine, offset =>
      selectorAt(maskedText, offset)
    )
  );

  scanMatches(
    maskedText,
    /([^{}]*(?::deep|:global)\([^{}]*\.el-[\w-]+__[\w-]+[^{}]*\)[^{}]*)\{/gi,
    match =>
      findings.push(
        createFinding({
          rule: 'UI007',
          relativePath,
          blockKind,
          context: match[1],
          property: 'selector',
          value: match[1],
          line: baseLine + maskedText.slice(0, match.index).split('\n').length - 1,
        })
      )
  );
  scanMatches(maskedText, /!important\b/gi, match =>
    findings.push(
      createFinding({
        rule: 'UI008',
        relativePath,
        blockKind,
        context: selectorAt(maskedText, match.index),
        property: '!important',
        value: '!important',
        line: baseLine + maskedText.slice(0, match.index).split('\n').length - 1,
      })
    )
  );

  if (!scoped && relativePath.startsWith('src/views/') && relativePath.endsWith('.vue')) {
    findings.push(
      createFinding({
        rule: 'UI012',
        relativePath,
        blockKind,
        context: 'style',
        property: 'scoped',
        value: 'missing-scoped',
        line: baseLine,
      })
    );
  } else if (!scoped && relativePath.startsWith('src/page/')) {
    scanMatches(maskedText, /(^|})\s*(\.el-[\w-]+__[\w-]+[^,{]*)[,\{]/gim, match =>
      findings.push(
        createFinding({
          rule: 'UI012',
          relativePath,
          blockKind,
          context: match[2],
          property: 'selector',
          value: match[2],
          line: baseLine + maskedText.slice(0, match.index).split('\n').length - 1,
        })
      )
    );
  }

  return findings;
};

const scanTemplate = (text, relativePath, baseLine) => {
  const findings = [];
  const maskedTemplate = maskHtmlComments(text);
  const isUiLayer = isUiLayerFile(relativePath);
  const addTagFinding = (rule, match, tag) => {
    findings.push(
      createFinding({
        rule,
        relativePath,
        blockKind: 'template',
        context: tag,
        property: tag,
        value: tag,
        line: baseLine + maskedTemplate.slice(0, match.index).split('\n').length - 1,
      })
    );
  };

  if (relativePath !== 'src/components/app-dialog/main.vue') {
    scanMatches(maskedTemplate, /<el-dialog\b/gi, match =>
      addTagFinding('UI005', match, 'el-dialog')
    );
  }
  if (relativePath !== 'src/components/detail-drawer/main.vue') {
    scanMatches(maskedTemplate, /<el-drawer\b/gi, match =>
      addTagFinding('UI006', match, 'el-drawer')
    );
  }
  scanMatches(maskedTemplate, /<basic-container\b/gi, match =>
    addTagFinding('UI016', match, 'basic-container')
  );
  if (relativePath.startsWith('src/views/')) {
    scanMatches(maskedTemplate, /<el-descriptions\b/gi, match =>
      addTagFinding('UI015', match, 'el-descriptions')
    );
    scanMatches(maskedTemplate, /<el-pagination\b/gi, match =>
      addTagFinding('UI017', match, 'el-pagination')
    );
  }

  // 静态内联 style="..."：按声明拆分精准检查 UI001 与 UI020（避免误伤 white-space 等非颜色属性）
  scanMatches(maskedTemplate, /(?<![:\w-])style\s*=\s*(["'])([^"']*)\1/gi, match => {
    const line = baseLine + maskedTemplate.slice(0, match.index).split('\n').length - 1;
    const styleBody = match[2];
    let hitUi001 = false;
    for (const part of styleBody.split(';')) {
      const colonIndex = part.indexOf(':');
      if (colonIndex === -1) continue;
      const prop = part.slice(0, colonIndex).trim();
      const val = part.slice(colonIndex + 1).trim();
      if (!prop || !val) continue;
      if (!hitUi001 && hasRawCssColor(prop, val)) {
        hitUi001 = true;
        findings.push(
          createFinding({
            rule: 'UI001',
            relativePath,
            blockKind: 'template',
            context: 'inline-style',
            property: 'style',
            value: match[0],
            line,
          })
        );
      }
      if (isUiLayer && prop.toLowerCase() === 'color' && RAW_ACCENT_TEXT_VALUE_RE.test(val)) {
        findings.push(
          createFinding({
            rule: 'UI020',
            relativePath,
            blockKind: 'template',
            context: 'inline-style',
            property: 'color',
            value: val,
            line,
          })
        );
      }
    }
  });

  // 静态颜色属性：color="..." / background-color="..." / border-color="..." / fill="..." / stroke="..."
  scanMatches(
    maskedTemplate,
    /(?<![:\w-])(color|background-color|border-color|fill|stroke)\s*=\s*(["'])([^"']*)\2/gi,
    match => {
      const line = baseLine + maskedTemplate.slice(0, match.index).split('\n').length - 1;
      const attrName = match[1];
      const attrValue = match[3];
      if (hasRawCssColor(attrName, attrValue)) {
        findings.push(
          createFinding({
            rule: 'UI001',
            relativePath,
            blockKind: 'template',
            context: 'inline-style',
            property: 'style',
            value: match[0],
            line,
          })
        );
      }
      if (
        isUiLayer &&
        attrName.toLowerCase() === 'color' &&
        RAW_ACCENT_TEXT_VALUE_RE.test(attrValue)
      ) {
        findings.push(
          createFinding({
            rule: 'UI020',
            relativePath,
            blockKind: 'template',
            context: 'inline-attr',
            property: 'color',
            value: attrValue,
            line,
          })
        );
      }
    }
  );

  // 动态 :style / v-bind:style 绑定
  scanMatches(maskedTemplate, /(?::|v-bind:)style\s*=\s*(["'])([\s\S]*?)\1/gi, match => {
    const line = baseLine + maskedTemplate.slice(0, match.index).split('\n').length - 1;
    const expr = match[2];
    let hitUi001 = RAW_CSS_COLOR_FUNC_RE.test(expr);
    if (!hitUi001) {
      scanMatches(
        expr,
        /(?<![-\w])(?:color|background|backgroundColor|borderColor|fill|stroke|outlineColor|caretColor)\s*:\s*([^,}]+)/gi,
        propMatch => {
          if (hitUi001) return;
          scanMatches(propMatch[1], /(['"`])([^'"`]+)\1/g, strMatch => {
            if (CSS_NAMED_COLOR_RE.test(stripNonColorValueSegments(strMatch[2]))) {
              hitUi001 = true;
            }
          });
        }
      );
    }
    if (hitUi001) {
      findings.push(
        createFinding({
          rule: 'UI001',
          relativePath,
          blockKind: 'template',
          context: 'inline-style',
          property: ':style',
          value: match[0],
          line,
        })
      );
    }
    if (isUiLayer) {
      scanMatches(expr, /(?<![-\w])color\s*:\s*([^,}]+)/gi, propMatch => {
        if (RAW_ACCENT_TEXT_VALUE_RE.test(propMatch[1])) {
          findings.push(
            createFinding({
              rule: 'UI020',
              relativePath,
              blockKind: 'template',
              context: 'inline-style',
              property: 'color',
              value: propMatch[1],
              line,
            })
          );
        }
      });
    }
  });

  // 动态 :color / v-bind:color 绑定
  if (isUiLayer) {
    scanMatches(maskedTemplate, /(?::|v-bind:)color\s*=\s*(["'])([\s\S]*?)\1/gi, match => {
      if (RAW_ACCENT_TEXT_VALUE_RE.test(match[2])) {
        findings.push(
          createFinding({
            rule: 'UI020',
            relativePath,
            blockKind: 'template',
            context: 'inline-attr',
            property: ':color',
            value: match[2],
            line: baseLine + maskedTemplate.slice(0, match.index).split('\n').length - 1,
          })
        );
      }
    });
  }

  findings.push(
    ...scanPrimitiveTokens(maskedTemplate, relativePath, 'template', baseLine, () => 'template')
  );

  scanMatches(
    maskedTemplate,
    /<(?:el-dialog|el-drawer|app-dialog|form-dialog|detail-drawer)\b[\s\S]*?>/gi,
    match => {
      const sizeMatch = match[0].match(
        /(?::?(?:width|size))\s*=\s*["']([^"']*(?:px|%)[^"']*)["']/i
      );
      if (!sizeMatch) return;
      findings.push(
        createFinding({
          rule: 'UI011',
          relativePath,
          blockKind: 'template',
          context: normalize(match[0].match(/^<[^\s>]+/)?.[0] || 'overlay'),
          property: 'width/size',
          value: sizeMatch[1],
          line: baseLine + maskedTemplate.slice(0, match.index).split('\n').length - 1,
        })
      );
    }
  );
  if (isUiLayer) {
    scanTagOpenings(maskedTemplate, /<(?:el-alert|ElAlert)(?=[\s/>])/gi, ({ index, tag }) => {
      const forbiddenInfo = hasForbiddenAlertInfoType(tag);
      findings.push(
        createFinding({
          rule: 'UI018',
          relativePath,
          blockKind: 'template',
          context: forbiddenInfo ? 'el-alert[info]' : 'el-alert',
          property: forbiddenInfo ? 'el-alert[info]' : 'el-alert',
          value: tag,
          line: baseLine + maskedTemplate.slice(0, index).split('\n').length - 1,
          nonExempt: forbiddenInfo,
        })
      );
    });
    findings.push(...scanDirectConfirmBox(maskedTemplate, relativePath, 'template', baseLine));
  }
  return findings;
};

const scanScript = (text, relativePath, blockKind, baseLine) => {
  const findings = [];
  const maskedScript = maskJsComments(text);

  scanMatches(maskedScript, RAW_SCRIPT_COLOR_LITERAL_RE, match =>
    findings.push(
      createFinding({
        rule: 'UI001',
        relativePath,
        blockKind,
        context: normalize(
          maskedScript.slice(Math.max(0, match.index - 60), match.index + match[0].length + 60)
        ),
        property: 'color-literal',
        value: match[0],
        line: baseLine + maskedScript.slice(0, match.index).split('\n').length - 1,
      })
    )
  );

  // 脚本样式对象中的命名色赋值，如 { color: 'white' } / { backgroundColor: 'red' }
  scanMatches(maskedScript, JS_COLOR_STYLE_PROPERTY_RE, match => {
    const rawVal = match[2];
    if (RAW_CSS_COLOR_FUNC_RE.test(rawVal)) return;
    if (!CSS_NAMED_COLOR_RE.test(stripNonColorValueSegments(rawVal))) return;
    findings.push(
      createFinding({
        rule: 'UI001',
        relativePath,
        blockKind,
        context: normalize(
          maskedScript.slice(Math.max(0, match.index - 40), match.index + match[0].length + 40)
        ),
        property: 'color-literal',
        value: match[0],
        line: baseLine + maskedScript.slice(0, match.index).split('\n').length - 1,
      })
    );
  });

  if (isUiLayerFile(relativePath)) {
    scanMatches(
      maskedScript,
      /(?<![-\w])color\s*:\s*([^,};\n]*\bvar\(\s*--el-color-primary\s*(?:,|\))[^,};'"`\n]*)/gi,
      match =>
        findings.push(
          createFinding({
            rule: 'UI020',
            relativePath,
            blockKind,
            context: normalize(
              maskedScript.slice(Math.max(0, match.index - 40), match.index + match[0].length + 40)
            ),
            property: 'color',
            value: match[1],
            line: baseLine + maskedScript.slice(0, match.index).split('\n').length - 1,
          })
        )
    );
  }

  findings.push(
    ...scanPrimitiveTokens(maskedScript, relativePath, blockKind, baseLine, offset =>
      normalize(maskedScript.slice(Math.max(0, offset - 40), offset + 60))
    )
  );

  findings.push(...scanDirectConfirmBox(maskedScript, relativePath, blockKind, baseLine));
  return findings;
};

const scanVue = (source, relativePath) => {
  const { descriptor, errors } = parse(source, { filename: relativePath });
  if (errors.length > 0) throw new Error(`${relativePath} 解析失败：${String(errors[0])}`);
  const findings = [];
  if (descriptor.template) {
    const baseLine = lineAt(source, descriptor.template.loc.start.offset);
    findings.push(...scanTemplate(descriptor.template.content, relativePath, baseLine));
  }
  for (const script of [descriptor.script, descriptor.scriptSetup].filter(Boolean)) {
    const baseLine = lineAt(source, script.loc.start.offset);
    findings.push(...scanScript(script.content, relativePath, 'script', baseLine));
  }
  for (const style of descriptor.styles) {
    const baseLine = lineAt(source, style.loc.start.offset);
    findings.push(
      ...scanCss(style.content, relativePath, 'style', baseLine, Boolean(style.scoped))
    );
  }
  return findings;
};

// --- UI023：全仓 --saber-* 定义/引用交叉校验与孤儿 Token 统计 ---

const collectSaberTokensInCss = (text, baseLine, blockKind, out) => {
  const masked = maskCssComments(text);
  for (const decl of parseCssDeclarations(masked)) {
    if (decl.property.startsWith('--saber-')) {
      out.defined.add(decl.property);
    }
  }
  scanMatches(masked, /\bvar\(\s*(--saber-[a-z0-9-]+)\s*(?=[,)])/gi, match => {
    out.varRefs.push({
      token: match[1],
      isPrefix: false,
      blockKind,
      context: selectorAt(masked, match.index),
      line: baseLine + masked.slice(0, match.index).split('\n').length - 1,
    });
  });
};

const collectSaberTokensInTemplate = (text, baseLine, out) => {
  const masked = maskHtmlComments(text);
  scanMatches(masked, /(?<![:\w-])style\s*=\s*(["'])([^"']*)\1/gi, match => {
    for (const part of match[2].split(';')) {
      const declMatch = part.trim().match(/^(--saber-[a-z0-9-]+)\s*:/i);
      if (declMatch) out.defined.add(declMatch[1]);
    }
  });
  scanMatches(masked, /(?::|v-bind:)style\s*=\s*(["'])([\s\S]*?)\1/gi, match => {
    scanMatches(match[2], /(['"])(--saber-[a-z0-9-]+)\1\s*:/gi, keyMatch => {
      out.defined.add(keyMatch[2]);
    });
  });
  scanMatches(masked, /\bvar\(\s*(--saber-[a-z0-9-]+)(\s*(?=[,)])|\$\{)/gi, match => {
    const isPrefix = match[2] === '${';
    out.varRefs.push({
      token: match[1],
      isPrefix,
      blockKind: 'template',
      context: 'template',
      line: baseLine + masked.slice(0, match.index).split('\n').length - 1,
    });
  });
};

const collectSaberTokensInScript = (text, baseLine, blockKind, out) => {
  const masked = maskJsComments(text);
  // setProperty('--saber-...', ...) 与样式对象键 '--saber-...':
  scanMatches(masked, /setProperty\(\s*(['"])(--saber-[a-z0-9-]+)\1/gi, match => {
    out.defined.add(match[2]);
  });
  scanMatches(masked, /(['"])(--saber-[a-z0-9-]+)\1\s*:/gi, match => {
    out.defined.add(match[2]);
  });

  // var(--saber-...) 与模板字符串动态前缀 `var(--saber-dialog-size-${props.size})`
  scanMatches(masked, /\bvar\(\s*(--saber-[a-z0-9-]+)(\s*(?=[,)])|\$\{)/gi, match => {
    const isPrefix = match[2] === '${';
    out.varRefs.push({
      token: match[1],
      isPrefix,
      blockKind,
      context: normalize(
        masked.slice(Math.max(0, match.index - 40), match.index + match[0].length + 40)
      ),
      line: baseLine + masked.slice(0, match.index).split('\n').length - 1,
    });
  });

  // 运行时字符串读取（用于孤儿 Token 精确统计，排除 setProperty/removeProperty）
  scanMatches(masked, /(['"`])(--saber-[a-z0-9-]+)\1/gi, match => {
    const before = masked.slice(Math.max(0, match.index - 24), match.index);
    if (/(?:setProperty|removeProperty)\(\s*$/i.test(before)) return;
    out.runtimeRefs.add(match[2]);
  });
  scanMatches(masked, /`(--saber-[a-z0-9-]+)\$\{/gi, match => {
    out.runtimePrefixes.add(match[1]);
  });
};

const extractSaberTokensFromSource = (source, relativePath) => {
  const result = {
    relativePath,
    defined: new Set(),
    varRefs: [],
    runtimeRefs: new Set(),
    runtimePrefixes: new Set(),
  };

  if (relativePath.endsWith('.vue')) {
    const { descriptor, errors } = parse(source, { filename: relativePath });
    if (errors.length > 0) throw new Error(`${relativePath} 解析失败：${String(errors[0])}`);
    if (descriptor.template) {
      collectSaberTokensInTemplate(
        descriptor.template.content,
        lineAt(source, descriptor.template.loc.start.offset),
        result
      );
    }
    for (const script of [descriptor.script, descriptor.scriptSetup].filter(Boolean)) {
      collectSaberTokensInScript(
        script.content,
        lineAt(source, script.loc.start.offset),
        'script',
        result
      );
    }
    for (const style of descriptor.styles) {
      collectSaberTokensInCss(
        style.content,
        lineAt(source, style.loc.start.offset),
        'style',
        result
      );
    }
    return result;
  }

  if (/\.(?:scss|css)$/.test(relativePath)) {
    collectSaberTokensInCss(source, 1, 'style', result);
    return result;
  }

  if (relativePath.endsWith('.ts')) {
    collectSaberTokensInScript(source, 1, 'script', result);
  }

  return result;
};

const evaluateSaberTokens = filesData => {
  const definedMap = new Map();
  const extractedList = filesData.map(({ relativePath, source }) =>
    extractSaberTokensFromSource(source, relativePath)
  );

  for (const item of extractedList) {
    for (const token of item.defined) {
      if (!definedMap.has(token)) definedMap.set(token, new Set());
      definedMap.get(token).add(item.relativePath);
    }
  }

  const allDefinedNames = [...definedMap.keys()];
  const referencedTokens = new Set();
  const findings = [];

  for (const item of extractedList) {
    for (const ref of item.varRefs) {
      if (ref.isPrefix) {
        const matched = allDefinedNames.filter(name => name.startsWith(ref.token));
        if (matched.length > 0) {
          matched.forEach(name => referencedTokens.add(name));
        } else {
          findings.push(
            createFinding({
              rule: 'UI023',
              relativePath: item.relativePath,
              blockKind: ref.blockKind,
              context: ref.context,
              property: 'var()',
              value: `${ref.token}\${...}`,
              line: ref.line,
            })
          );
        }
      } else if (definedMap.has(ref.token)) {
        referencedTokens.add(ref.token);
      } else {
        findings.push(
          createFinding({
            rule: 'UI023',
            relativePath: item.relativePath,
            blockKind: ref.blockKind,
            context: ref.context,
            property: 'var()',
            value: ref.token,
            line: ref.line,
          })
        );
      }
    }

    for (const token of item.runtimeRefs) {
      if (definedMap.has(token)) referencedTokens.add(token);
    }
    for (const prefix of item.runtimePrefixes) {
      for (const name of allDefinedNames) {
        if (name.startsWith(prefix)) referencedTokens.add(name);
      }
    }
  }

  const orphanTokens = [...definedMap.entries()]
    .filter(([token]) => !referencedTokens.has(token))
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([token, files]) => ({ token, files: [...files].sort() }));

  return {
    definedTokens: new Set(allDefinedNames),
    findings,
    orphanTokens,
  };
};

const scanPageLayouts = async findings => {
  const configuredPaths = new Set(Object.keys(pageLayouts));
  const viewFiles = (await walk(path.join(root, 'src/views')))
    .map(file => toPosix(path.relative(root, file)))
    .filter(file => file.endsWith('.vue') && !file.includes('/components/'));

  for (const relativePath of viewFiles) {
    if (routePageExceptions.includes(relativePath)) continue;
    if (!configuredPaths.has(relativePath)) {
      findings.push(
        createFinding({
          rule: 'UI009',
          relativePath,
          blockKind: 'template',
          context: 'page-layout-registry',
          property: 'layout',
          value: 'unregistered',
          line: 1,
        })
      );
      continue;
    }

    const source = await fs.readFile(path.join(root, relativePath), 'utf8');
    const expectedLayout = pageLayouts[relativePath];
    const pattern = new RegExp(
      `<page-container\\b[\\s\\S]*?\\blayout=["']${expectedLayout}["']`,
      'i'
    );
    if (!pattern.test(source)) {
      findings.push(
        createFinding({
          rule: 'UI009',
          relativePath,
          blockKind: 'template',
          context: 'page-container',
          property: 'layout',
          value: expectedLayout,
          line: 1,
        })
      );
    }
  }
};

const scanForbiddenUi = async findings => {
  const packageSource = JSON.parse(await fs.readFile(path.join(root, 'package.json'), 'utf8'));
  const dependencies = { ...packageSource.dependencies, ...packageSource.devDependencies };
  for (const dependency of Object.keys(dependencies)) {
    if (!/(?:avue|ant-design-vue)/i.test(dependency)) continue;
    findings.push(
      createFinding({
        rule: 'UI010',
        relativePath: 'package.json',
        blockKind: 'package',
        context: 'dependencies',
        property: dependency,
        value: dependencies[dependency],
        line: 1,
      })
    );
  }
};

const exceptionFor = finding => {
  if (finding.nonExempt) return undefined;
  return exceptions.find(
    exception =>
      exception.rule === finding.rule &&
      exception.path === finding.path &&
      (exception.scope === 'context' ? finding.context : finding.value).includes(exception.match)
  );
};

const groupFindings = findings => {
  const grouped = new Map();
  for (const finding of findings) {
    const signature = [
      finding.rule,
      finding.path,
      finding.blockKind,
      finding.context,
      finding.property,
      finding.value,
    ].join(' | ');
    const current = grouped.get(signature);
    if (current) current.count += 1;
    else grouped.set(signature, { ...finding, signature, count: 1 });
  }
  return [...grouped.values()].sort((a, b) => a.signature.localeCompare(b.signature));
};

const loadBaseline = async () => {
  try {
    return JSON.parse(await fs.readFile(baselinePath, 'utf8'));
  } catch (error) {
    if (error?.code === 'ENOENT') return undefined;
    throw error;
  }
};

const baselineRecord = finding => ({
  rule: finding.rule,
  path: finding.path,
  blockKind: finding.blockKind,
  context: finding.context,
  property: finding.property,
  value: finding.value,
  count: finding.count,
});

const evaluateFindings = (findings, baselineFindings = [], { checkScope = 'all' } = {}) => {
  const usedSingleExceptions = new Set();
  const grouped = groupFindings(findings).map(finding => {
    const matched = exceptionFor(finding);
    let exception = matched;
    if (matched && finding.rule === 'UI018') {
      if (finding.count > 1 || usedSingleExceptions.has(matched)) {
        exception = undefined;
      } else {
        usedSingleExceptions.add(matched);
      }
    }
    return {
      ...finding,
      exception,
    };
  });
  const active = grouped.filter(finding => !finding.exception);
  const matchedExceptions = new Set(grouped.map(finding => finding.exception).filter(Boolean));
  const staleExceptions = exceptions.filter(
    item => (checkScope === 'all' || item.path === checkScope) && !matchedExceptions.has(item)
  );
  const counts = Object.keys(ruleLevels).map(rule => ({
    rule,
    name: ruleNames[rule],
    count: grouped
      .filter(finding => finding.rule === rule)
      .reduce((sum, item) => sum + item.count, 0),
    exceptions: grouped
      .filter(finding => finding.rule === rule && finding.exception)
      .reduce((sum, item) => sum + item.count, 0),
  }));

  const baselineMap = new Map(
    baselineFindings.map(item => [
      [item.rule, item.path, item.blockKind, item.context, item.property, item.value].join(' | '),
      item.count,
    ])
  );
  const activeMap = new Map(active.map(item => [item.signature, item.count]));
  const newErrors = active.filter(
    finding =>
      finding.level === 'error' && finding.count > (baselineMap.get(finding.signature) || 0)
  );
  const stale = baselineFindings.filter(item => {
    const signature = [
      item.rule,
      item.path,
      item.blockKind,
      item.context,
      item.property,
      item.value,
    ].join(' | ');
    return (activeMap.get(signature) || 0) < item.count;
  });

  return { grouped, active, staleExceptions, counts, newErrors, stale };
};

const run = async () => {
  validateConfig();
  const files = await walk(path.join(root, 'src'));
  const findings = [];
  const filesData = [];
  for (const absolutePath of files.sort()) {
    const relativePath = toPosix(path.relative(root, absolutePath));
    const source = await fs.readFile(absolutePath, 'utf8');
    filesData.push({ relativePath, source });
    if (relativePath.endsWith('.vue')) findings.push(...scanVue(source, relativePath));
    else if (/\.(?:scss|css)$/.test(relativePath)) {
      findings.push(...scanCss(source, relativePath, 'style', 1, false));
    } else if (relativePath.endsWith('.ts')) {
      findings.push(...scanScript(source, relativePath, 'script', 1));
    }
  }
  const { findings: tokenFindings, orphanTokens } = evaluateSaberTokens(filesData);
  findings.push(...tokenFindings);
  await scanPageLayouts(findings);
  await scanForbiddenUi(findings);

  if (reportOnly) {
    const { grouped, counts } = evaluateFindings(findings);
    console.log('Saber 样式审计');
    for (const item of counts) {
      if (item.count > 0) {
        console.log(`  ${item.rule} ${item.name}: ${item.count}（例外 ${item.exceptions}）`);
      }
    }
    for (const finding of grouped) {
      const suffix = finding.exception
        ? ` [例外:${finding.exception.category}] ${finding.exception.reason}`
        : '';
      console.log(
        `${finding.level.toUpperCase()} ${finding.rule} ${finding.path}:${finding.line} ${
          finding.property
        }=${finding.value} x${finding.count}${suffix}`
      );
    }
    console.log(`孤儿 --saber-* Token（零引用，共 ${orphanTokens.length} 项）：`);
    for (const item of orphanTokens) {
      console.log(`  ${item.token} (${item.files.join(', ')})`);
    }
    return;
  }

  if (writeBaseline) {
    const { active, counts } = evaluateFindings(findings);
    console.log('Saber 样式审计');
    for (const item of counts) {
      if (item.count > 0) {
        console.log(`  ${item.rule} ${item.name}: ${item.count}（例外 ${item.exceptions}）`);
      }
    }
    const baseline = {
      version: 1,
      generatedAt: '2026-09-14',
      findings: active.map(baselineRecord),
    };
    await fs.writeFile(baselinePath, `${JSON.stringify(baseline, null, 2)}\n`, 'utf8');
    console.log(
      `已写入基线：${toPosix(path.relative(root, baselinePath))}（${baseline.findings.length} 项）`
    );
    return;
  }

  const baseline = await loadBaseline();
  if (!baseline || baseline.version !== 1 || !Array.isArray(baseline.findings)) {
    throw new Error('缺少有效样式基线，请先运行 node scripts/style-audit.mjs --write-baseline');
  }

  const { counts, newErrors, stale, staleExceptions } = evaluateFindings(
    findings,
    baseline.findings
  );

  console.log('Saber 样式审计');
  for (const item of counts) {
    if (item.count > 0) {
      console.log(`  ${item.rule} ${item.name}: ${item.count}（例外 ${item.exceptions}）`);
    }
  }

  for (const finding of newErrors) {
    console.error(
      `新增风险 ${finding.rule} ${finding.path}:${finding.line} ${finding.property}=${finding.value}`
    );
  }
  if (failOnStale) {
    for (const item of stale) {
      console.error(`陈旧基线 ${item.rule} ${item.path} ${item.property}=${item.value}`);
    }
    for (const item of staleExceptions) {
      console.error(`陈旧例外 ${item.rule} ${item.path} ${item.match}`);
    }
  }

  if (newErrors.length > 0 || (failOnStale && (stale.length > 0 || staleExceptions.length > 0))) {
    process.exitCode = 1;
  } else {
    console.log(`审计通过：无新增 error${failOnStale ? '，无陈旧基线与陈旧例外' : ''}。`);
  }
};

export {
  THEME_TOKEN_FILES,
  evaluateFindings,
  evaluateSaberTokens,
  extractSaberTokensFromSource,
  scanCss,
  scanScript,
  scanTemplate,
  scanVue,
  validateConfig,
};

const isDirectRun =
  Boolean(process.argv[1]) &&
  path.resolve(process.argv[1]) === path.resolve(fileURLToPath(import.meta.url));

if (isDirectRun) {
  run().catch(error => {
    console.error(`样式审计失败：${error instanceof Error ? error.message : String(error)}`);
    process.exitCode = 1;
  });
}
