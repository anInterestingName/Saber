import fs from 'node:fs/promises';
import path from 'node:path';
import process from 'node:process';
import { createRequire } from 'node:module';
import vm from 'node:vm';
import { parse } from '@vue/compiler-sfc';
import ts from 'typescript';
import { whitelist } from './i18n-audit.config.mjs';

const root = process.cwd();
const srcRoot = path.join(root, 'src');
const requireFromRoot = createRequire(path.join(root, 'package.json'));
const hanRegex = /[\u4e00-\u9fff]/;

const toPosix = value => value.split(path.sep).join('/');

const walk = async directory => {
  const entries = await fs.readdir(directory, { withFileTypes: true });
  const files = [];
  for (const entry of entries) {
    const fullPath = path.join(directory, entry.name);
    if (entry.isDirectory()) {
      files.push(...(await walk(fullPath)));
    } else if (/\.(vue|ts|tsx|js|jsx)$/.test(entry.name)) {
      files.push(fullPath);
    }
  }
  return files;
};

/** 编译并加载 TS 模块树（不依赖运行期 Vite 别名解析）。 */
const loadTsModule = async entryFile => {
  const fsSync = requireFromRoot('fs');
  const cache = new Map();
  const loadSync = target => {
    const abs = path.resolve(target);
    if (cache.has(abs)) return cache.get(abs);
    const code = fsSync.readFileSync(abs, 'utf8');
    const out = ts.transpileModule(code, {
      compilerOptions: {
        target: ts.ScriptTarget.ES2022,
        module: ts.ModuleKind.CommonJS,
        esModuleInterop: true,
      },
      fileName: abs,
    }).outputText;
    const m = { exports: {} };
    cache.set(abs, m.exports);
    vm.runInNewContext(out, {
      exports: m.exports,
      module: m,
      require: spec => {
        const base = path.resolve(path.dirname(abs), spec);
        for (const candidate of [
          base,
          `${base}.ts`,
          `${base}.js`,
          path.join(base, 'index.ts'),
          path.join(base, 'index.js'),
        ]) {
          if (fsSync.existsSync(candidate) && fsSync.statSync(candidate).isFile()) {
            return loadSync(candidate);
          }
        }
        throw new Error(`Unexpected locale import "${spec}" in ${abs}`);
      },
      __filename: abs,
      __dirname: path.dirname(abs),
    });
    cache.set(abs, m.exports);
    return m.exports;
  };

  const result = loadSync(path.resolve(entryFile));
  return result.default ?? result;
};

const flattenMessages = (obj, prefix = '', out = new Map()) => {
  if (typeof obj === 'string') {
    out.set(prefix, obj);
    return out;
  }
  if (!obj || typeof obj !== 'object' || Array.isArray(obj)) {
    throw new Error(`Invalid locale node at "${prefix}"`);
  }
  for (const [key, val] of Object.entries(obj)) {
    const nextKey = prefix ? `${prefix}.${key}` : key;
    flattenMessages(val, nextKey, out);
  }
  return out;
};

const extractPlaceholders = text => {
  const placeholders = new Set();
  for (const match of text.matchAll(/\{([a-zA-Z0-9_]+)\}/g)) {
    placeholders.add(match[1]);
  }
  return [...placeholders].sort();
};

const auditLocales = async () => {
  const errors = [];
  const zh = await loadTsModule(path.join(srcRoot, 'lang/locales/zh-cn/index.ts'));
  const en = await loadTsModule(path.join(srcRoot, 'lang/locales/en/index.ts'));
  const zhMap = flattenMessages(zh);
  const enMap = flattenMessages(en);

  for (const [key, val] of zhMap.entries()) {
    if (!enMap.has(key)) {
      errors.push(`[locale-parity] Missing English key: ${key}`);
      continue;
    }
    if (!val.trim()) errors.push(`[locale-empty] Empty zh-cn value for key: ${key}`);
    const enVal = enMap.get(key);
    if (!enVal.trim()) errors.push(`[locale-empty] Empty en value for key: ${key}`);
    const zhPh = extractPlaceholders(val);
    const enPh = extractPlaceholders(enVal);
    if (zhPh.join(',') !== enPh.join(',')) {
      errors.push(
        `[locale-placeholder] Mismatch for "${key}": zh=[${zhPh.join(', ')}] vs en=[${enPh.join(', ')}]`
      );
    }
  }
  for (const key of enMap.keys()) {
    if (!zhMap.has(key)) {
      errors.push(`[locale-parity] Extra English key missing in zh-cn: ${key}`);
    }
  }
  return { errors, keyCount: zhMap.size };
};

const scanScriptAst = (code, relativePath, baseLine, findings) => {
  const sourceFile = ts.createSourceFile(
    relativePath,
    code,
    ts.ScriptTarget.Latest,
    true,
    relativePath.endsWith('.tsx') || relativePath.endsWith('.jsx')
      ? ts.ScriptKind.TSX
      : ts.ScriptKind.TS
  );

  const visit = node => {
    if (
      ts.isStringLiteral(node) ||
      ts.isNoSubstitutionTemplateLiteral(node) ||
      ts.isTemplateHead(node) ||
      ts.isTemplateMiddle(node) ||
      ts.isTemplateTail(node)
    ) {
      if (hanRegex.test(node.text)) {
        const { line } = sourceFile.getLineAndCharacterOfPosition(node.getStart(sourceFile));
        findings.push({
          path: relativePath,
          line: baseLine + line,
          snippet: node.text.replace(/\s+/g, ' ').trim().slice(0, 80),
        });
      }
    }
    ts.forEachChild(node, visit);
  };
  visit(sourceFile);
};

const scanTemplate = (content, relativePath, baseLine, findings) => {
  const withoutComments = content.replace(/<!--[\s\S]*?-->/g, match =>
    match.replace(/[^\n]/g, ' ')
  );
  const lines = withoutComments.split(/\r?\n/);
  lines.forEach((lineText, idx) => {
    if (hanRegex.test(lineText)) {
      findings.push({
        path: relativePath,
        line: baseLine + idx,
        snippet: lineText.trim().slice(0, 80),
      });
    }
  });
};

const isWhitelisted = relativePath =>
  whitelist.some(prefix => relativePath.startsWith(prefix));

const auditSourceFiles = async () => {
  const allFiles = (await walk(srcRoot)).sort();
  const findings = [];
  let scanned = 0;

  for (const fullPath of allFiles) {
    const relativePath = toPosix(path.relative(root, fullPath));
    if (relativePath.startsWith('src/lang/') || isWhitelisted(relativePath)) continue;
    scanned += 1;
    const source = await fs.readFile(fullPath, 'utf8');
    if (relativePath.endsWith('.vue')) {
      const { descriptor, errors } = parse(source, { filename: relativePath });
      if (errors.length > 0) {
        throw new Error(`Failed to parse ${relativePath}: ${String(errors[0])}`);
      }
      if (descriptor.template) {
        scanTemplate(
          descriptor.template.content,
          relativePath,
          descriptor.template.loc.start.line,
          findings
        );
      }
      for (const script of [descriptor.script, descriptor.scriptSetup].filter(Boolean)) {
        scanScriptAst(script.content, relativePath, script.loc.start.line, findings);
      }
    } else {
      scanScriptAst(source, relativePath, 1, findings);
    }
  }
  return { findings, scanned };
};

const main = async () => {
  const { errors: localeErrors, keyCount } = await auditLocales();
  const { findings, scanned } = await auditSourceFiles();

  console.log(
    `Saber i18n audit: ${keyCount} locale keys checked, ${scanned} source files scanned (whitelist entries: ${whitelist.length}).`
  );

  for (const err of localeErrors) console.error(err);
  for (const item of findings) {
    console.error(`[hardcoded-zh] ${item.path}:${item.line} -> ${item.snippet}`);
  }

  if (localeErrors.length > 0 || findings.length > 0) {
    process.exitCode = 1;
  } else {
    console.log('i18n-audit passed.');
  }
};

main().catch(err => {
  console.error(`i18n-audit failed: ${err instanceof Error ? err.message : String(err)}`);
  process.exitCode = 1;
});
