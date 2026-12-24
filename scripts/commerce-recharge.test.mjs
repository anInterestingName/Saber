import assert from 'node:assert/strict';
import { webcrypto } from 'node:crypto';
import { existsSync, readFileSync, statSync } from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import { runInNewContext } from 'node:vm';
import { compileScript, parse } from '@vue/compiler-sfc';
import ts from 'typescript';
import * as vue from 'vue';

const read = filePath => readFileSync(filePath, 'utf8');

const loadLocaleObject = entryFile => {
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
      require: spec => {
        const base = path.resolve(path.dirname(abs), spec);
        for (const candidate of [base, `${base}.ts`, path.join(base, 'index.ts')]) {
          if (existsSync(candidate) && statSync(candidate).isFile()) {
            return loadSync(candidate);
          }
        }
        throw new Error(`缺少语言包依赖 ${spec}`);
      },
    });
    cache.set(abs, mod.exports);
    return mod.exports;
  };
  const loaded = loadSync(entryFile);
  return loaded.default ?? loaded;
};

const zhLocale = loadLocaleObject('src/lang/locales/zh-cn/index.ts');
const t = (key, params = {}) => {
  const msg = key.split('.').reduce((acc, part) => acc?.[part], zhLocale);
  if (msg === undefined) return key;
  return String(msg).replace(/\{(\w+)\}/g, (_, k) =>
    Object.hasOwn(params, k) ? String(params[k]) : `{${k}}`
  );
};
const langModule = { t };

let moneyModule;
const evaluate = (source, modules = {}, globals = {}) => {
  const code = ts.transpileModule(source, {
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2022,
    },
  }).outputText;
  const exports = {};
  const mergedModules = {
    '@/lang': langModule,
    ...(moneyModule ? { './money': moneyModule, '../money': moneyModule } : {}),
    ...modules,
  };
  runInNewContext(code, {
    exports,
    require: name => {
      if (Object.hasOwn(mergedModules, name)) return mergedModules[name];
      if (name.endsWith('.vue')) return { default: {} };
      throw new Error(`缺少测试依赖 ${name}`);
    },
    TextDecoder,
    TextEncoder,
    URL,
    URLSearchParams,
    AbortController,
    setTimeout,
    clearTimeout,
    crypto: webcrypto,
    ...globals,
  });
  return exports;
};

moneyModule = evaluate(read('src/views/commerce/money.ts'), {
  '@/utils/money': evaluate(read('src/utils/money.ts')),
});
const qrCode = evaluate(read('src/utils/qrCode.ts'));
const rechargePresentation = evaluate(read('src/views/commerce/rechargePresentation.ts'));
const promoPresentation = evaluate(read('src/views/commerce/promoPresentation.ts'), {
  './rechargePresentation': rechargePresentation,
});
const selfServicePresentation = evaluate(read('src/views/commerce/selfServicePresentation.ts'), {
  dayjs: () => ({ isValid: () => true, format: () => '2026-12-02 10:00:00' }),
});
const pagedList = evaluate(read('src/composables/usePagedList.ts'), { vue });
const remoteDetail = evaluate(read('src/composables/useRemoteDetail.ts'), { vue });

class BladeBusinessError extends Error {
  constructor(code, message) {
    super(message);
    this.code = code;
  }
}

// ---------- 独立 ISO/IEC 18004 标准二维码解码校验器 ----------
// 严格对照 ISO/IEC 18004 Table 9 / Annex C / Annex D / Annex E 独立实现，不复用 qrCode.ts 内部代码

const ISO_L_BLOCKS = {
  1: { total: 26, ec: 7, groups: [[1, 19]] },
  2: { total: 44, ec: 10, groups: [[1, 34]] },
  3: { total: 70, ec: 15, groups: [[1, 55]] },
  4: { total: 100, ec: 20, groups: [[1, 80]] },
  5: { total: 134, ec: 26, groups: [[1, 108]] },
  6: { total: 172, ec: 18, groups: [[2, 68]] },
  7: { total: 196, ec: 20, groups: [[2, 78]] },
  8: { total: 242, ec: 24, groups: [[2, 97]] },
  9: { total: 292, ec: 30, groups: [[2, 116]] },
  10: { total: 346, ec: 18, groups: [[2, 68], [2, 69]] },
  11: { total: 404, ec: 20, groups: [[4, 81]] },
  12: { total: 466, ec: 24, groups: [[2, 92], [2, 93]] },
  13: { total: 532, ec: 26, groups: [[4, 107]] },
  14: { total: 581, ec: 30, groups: [[3, 115], [1, 116]] },
  15: { total: 655, ec: 22, groups: [[5, 87], [1, 88]] },
  16: { total: 733, ec: 24, groups: [[5, 98], [1, 99]] },
  17: { total: 815, ec: 28, groups: [[1, 107], [5, 108]] },
  18: { total: 901, ec: 30, groups: [[5, 120], [1, 121]] },
  19: { total: 991, ec: 28, groups: [[3, 113], [4, 114]] },
  20: { total: 1085, ec: 28, groups: [[3, 107], [5, 108]] },
};

const isoAlignmentCoords = version => {
  if (version === 1) return [];
  const size = version * 4 + 17;
  const count = Math.floor(version / 7) + 2;
  const step = Math.ceil((size - 13) / (count * 2 - 2)) * 2;
  const coords = [6];
  for (let pos = size - 7; coords.length < count; pos -= step) {
    coords.splice(1, 0, pos);
  }
  return coords;
};

const VALID_FORMAT_TABLE = (() => {
  const table = new Map();
  for (let data = 0; data < 32; data++) {
    let rem = data << 10;
    for (let bit = 14; bit >= 10; bit--) {
      if ((rem >>> bit) & 1) rem ^= 0x537 << (bit - 10);
    }
    const masked = ((data << 10) | rem) ^ 0x5412;
    table.set(masked, { ecc: data >>> 3, mask: data & 0x7 });
  }
  return table;
})();

const VALID_VERSION_TABLE = (() => {
  const table = new Map();
  for (let ver = 7; ver <= 40; ver++) {
    let rem = ver << 12;
    for (let bit = 17; bit >= 12; bit--) {
      if ((rem >>> bit) & 1) rem ^= 0x1f25 << (bit - 12);
    }
    table.set((ver << 12) | rem, ver);
  }
  return table;
})();

const GF_EXP = new Uint8Array(512);
const GF_LOG = new Uint8Array(256);
(() => {
  let x = 1;
  for (let i = 0; i < 255; i++) {
    GF_EXP[i] = x;
    GF_LOG[x] = i;
    x <<= 1;
    if (x & 0x100) x ^= 0x11d;
  }
  for (let i = 255; i < 512; i++) GF_EXP[i] = GF_EXP[i - 255];
})();

const gfMul = (a, b) => (a === 0 || b === 0 ? 0 : GF_EXP[GF_LOG[a] + GF_LOG[b]]);

const assertZeroSyndromes = (blockBytes, ecLen) => {
  for (let k = 0; k < ecLen; k++) {
    let sum = 0;
    const root = GF_EXP[k];
    for (const byte of blockBytes) {
      sum = gfMul(sum, root) ^ byte;
    }
    assert.equal(sum, 0, `RS 伴随式 S_${k} 应为 0，实际为 ${sum}`);
  }
};

const isoMaskPredicate = (mask, r, c) => {
  switch (mask) {
    case 0:
      return (r + c) % 2 === 0;
    case 1:
      return r % 2 === 0;
    case 2:
      return c % 3 === 0;
    case 3:
      return (r + c) % 3 === 0;
    case 4:
      return (Math.floor(r / 2) + Math.floor(c / 3)) % 2 === 0;
    case 5:
      return ((r * c) % 2) + ((r * c) % 3) === 0;
    case 6:
      return (((r * c) % 2) + ((r * c) % 3)) % 2 === 0;
    case 7:
      return (((r + c) % 2) + ((r * c) % 3)) % 2 === 0;
    default:
      throw new Error(`未知 mask ${mask}`);
  }
};

const decodeIsoQrMatrix = matrix => {
  assert.ok(Array.isArray(matrix) && matrix.length >= 21, '矩阵应至少为 21x21');
  const size = matrix.length;
  assert.equal((size - 17) % 4, 0, `非法 QR 尺寸 ${size}`);
  const version = (size - 17) / 4;
  for (let r = 0; r < size; r++) {
    assert.equal(matrix[r].length, size, `第 ${r} 行长度不等于 ${size}`);
  }

  // 1. 核验固定暗模块 (4*V + 9, 8) === true
  assert.equal(matrix[4 * version + 9][8], true, `Version ${version} 固定暗模块必须为 true`);

  // 2. 核验三个 7x7 定位符 + 白色分隔区与时序图
  const isFunction = Array.from({ length: size }, () => new Array(size).fill(false));
  const verifyFinder = (r0, c0) => {
    for (let dr = -1; dr <= 7; dr++) {
      for (let dc = -1; dc <= 7; dc++) {
        const r = r0 + dr;
        const c = c0 + dc;
        if (r < 0 || r >= size || c < 0 || c >= size) continue;
        const inBox = dr >= 0 && dr <= 6 && dc >= 0 && dc <= 6;
        const expected =
          inBox &&
          (dr === 0 ||
            dr === 6 ||
            dc === 0 ||
            dc === 6 ||
            (dr >= 2 && dr <= 4 && dc >= 2 && dc <= 4));
        assert.equal(matrix[r][c], expected, `定位符模块 (${r},${c}) 不符`);
        isFunction[r][c] = true;
      }
    }
  };
  verifyFinder(0, 0);
  verifyFinder(0, size - 7);
  verifyFinder(size - 7, 0);

  // 3. 核验对齐图案
  const aligns = isoAlignmentCoords(version);
  for (const r0 of aligns) {
    for (const c0 of aligns) {
      if (isFunction[r0][c0]) continue;
      for (let dr = -2; dr <= 2; dr++) {
        for (let dc = -2; dc <= 2; dc++) {
          const expected = Math.max(Math.abs(dr), Math.abs(dc)) !== 1;
          assert.equal(matrix[r0 + dr][c0 + dc], expected, `对齐图案 (${r0 + dr},${c0 + dc}) 不符`);
          isFunction[r0 + dr][c0 + dc] = true;
        }
      }
    }
  }

  // 4. 核验时序图
  for (let i = 8; i < size - 8; i++) {
    assert.equal(matrix[6][i], i % 2 === 0, `水平时序图 (6,${i}) 不符`);
    assert.equal(matrix[i][6], i % 2 === 0, `垂直时序图 (${i},6) 不符`);
    isFunction[6][i] = true;
    isFunction[i][6] = true;
  }

  // 5. 严格按 ISO/IEC 18004 Figure 25 提取两份 15-bit 格式信息并校验 BCH(15,5) 汉明距离为 0
  let fmt1 = 0;
  for (let i = 0; i <= 5; i++) fmt1 |= (matrix[i][8] ? 1 : 0) << i;
  fmt1 |= (matrix[7][8] ? 1 : 0) << 6;
  fmt1 |= (matrix[8][8] ? 1 : 0) << 7;
  fmt1 |= (matrix[8][7] ? 1 : 0) << 8;
  for (let i = 9; i < 15; i++) fmt1 |= (matrix[8][14 - i] ? 1 : 0) << i;

  let fmt2 = 0;
  for (let i = 0; i < 8; i++) fmt2 |= (matrix[8][size - 1 - i] ? 1 : 0) << i;
  for (let i = 8; i < 15; i++) fmt2 |= (matrix[size - 15 + i][8] ? 1 : 0) << i;

  assert.equal(fmt1, fmt2, `两份格式信息不一致: 0x${fmt1.toString(16)} vs 0x${fmt2.toString(16)}`);
  const formatDecoded = VALID_FORMAT_TABLE.get(fmt1);
  assert.ok(formatDecoded, `格式信息 0x${fmt1.toString(16)} 未通过 BCH(15,5) 精确校验`);
  assert.equal(formatDecoded.ecc, 0b01, 'ECC 等级应为 Level L (01)');

  // 标记格式信息与暗模块为功能区
  isFunction[size - 8][8] = true;
  for (let i = 0; i < 9; i++) {
    isFunction[8][i] = true;
    isFunction[i][8] = true;
  }
  for (let i = 0; i < 8; i++) {
    isFunction[8][size - 1 - i] = true;
    isFunction[size - 1 - i][8] = true;
  }

  // 6. Version >= 7 时提取两份 18-bit 版本信息并校验 Golay(18,6) 精确匹配
  if (version >= 7) {
    let ver1 = 0;
    let ver2 = 0;
    for (let i = 0; i < 18; i++) {
      const r = Math.floor(i / 3);
      const c = size - 11 + (i % 3);
      ver1 |= (matrix[r][c] ? 1 : 0) << i;
      ver2 |= (matrix[c][r] ? 1 : 0) << i;
      isFunction[r][c] = true;
      isFunction[c][r] = true;
    }
    assert.equal(ver1, ver2, '两份版本信息不一致');
    assert.equal(VALID_VERSION_TABLE.get(ver1), version, '版本信息未通过 Golay(18,6) 精确校验');
  }

  // 7. 解 mask 后逆向按标准 zigzag 读出所有数据/纠错码字
  const spec = ISO_L_BLOCKS[version];
  assert.ok(spec, `不支持的版本 ${version}`);
  const bits = [];
  let upward = true;
  for (let right = size - 1; right >= 1; right -= 2) {
    if (right === 6) right = 5;
    for (let step = 0; step < size; step++) {
      const r = upward ? size - 1 - step : step;
      for (const c of [right, right - 1]) {
        if (!isFunction[r][c]) {
          const unmasked = matrix[r][c] !== isoMaskPredicate(formatDecoded.mask, r, c);
          bits.push(unmasked ? 1 : 0);
        }
      }
    }
    upward = !upward;
  }

  const totalCodewords = Math.floor(bits.length / 8);
  assert.equal(totalCodewords, spec.total, `Version ${version} 码字容量不符`);
  // 余数位应全部为 0
  for (let i = totalCodewords * 8; i < bits.length; i++) {
    assert.equal(bits[i], 0, '余数位必须为 0');
  }

  const codewords = [];
  for (let i = 0; i < totalCodewords; i++) {
    let cw = 0;
    for (let b = 0; b < 8; b++) cw = (cw << 1) | bits[i * 8 + b];
    codewords.push(cw);
  }

  // 8. 去交错并对每一块做 GF(256) RS 伴随式零校验
  const dataBlocks = [];
  const ecBlocks = [];
  for (const [count, dataLen] of spec.groups) {
    for (let i = 0; i < count; i++) {
      dataBlocks.push(new Array(dataLen));
      ecBlocks.push(new Array(spec.ec));
    }
  }
  const maxDataLen = Math.max(...dataBlocks.map(b => b.length));
  let cursor = 0;
  for (let i = 0; i < maxDataLen; i++) {
    for (const block of dataBlocks) {
      if (i < block.length) block[i] = codewords[cursor++];
    }
  }
  for (let i = 0; i < spec.ec; i++) {
    for (const block of ecBlocks) block[i] = codewords[cursor++];
  }
  assert.equal(cursor, spec.total);

  for (let i = 0; i < dataBlocks.length; i++) {
    assertZeroSyndromes([...dataBlocks[i], ...ecBlocks[i]], spec.ec);
  }

  // 9. 按 Byte mode 解码数据流，完全还原 UTF-8 原始字符串
  const dataBits = [];
  for (const block of dataBlocks) {
    for (const byte of block) {
      for (let b = 7; b >= 0; b--) dataBits.push((byte >>> b) & 1);
    }
  }
  let pos = 0;
  const readBits = count => {
    let val = 0;
    for (let i = 0; i < count; i++) val = (val << 1) | dataBits[pos++];
    return val;
  };
  const mode = readBits(4);
  assert.equal(mode, 0b0100, '模式指示符应为 Byte Mode (0100)');
  const charCountBits = version <= 9 ? 8 : 16;
  const byteLen = readBits(charCountBits);
  const payload = new Uint8Array(byteLen);
  for (let i = 0; i < byteLen; i++) payload[i] = readBits(8);

  return {
    version,
    mask: formatDecoded.mask,
    text: new TextDecoder('utf-8', { fatal: true }).decode(payload),
  };
};

// ---------- 1. QR 矩阵生成与 ISO/IEC 18004 完整解码测试 ----------

test('qrCode 生成的 Version 1/3/7/10/12/16/20 及真实支付长链均可严格通过 ISO/IEC 18004 解码校验', () => {
  const cases = [
    { name: 'V1 短串', text: 'hello', expectedVersion: 1 },
    { name: 'V1 满容量 17B', text: 'A'.repeat(17), expectedVersion: 1 },
    {
      name: 'V3 微信 Native 支付码',
      text: 'weixin://wxpay/bizpayurl?pr=AbCdEfGh1234567890xyz',
      expectedVersion: 3,
    },
    { name: 'V7 含版本信息 154B', text: `https://qr.alipay.com/${'b'.repeat(132)}`, expectedVersion: 7 },
    { name: 'V10 16位长度字段 271B', text: `https://pay.allinpay.example/${'c'.repeat(242)}`, expectedVersion: 10 },
    { name: 'V12 原上限 367B', text: `https://pay.epay.example/q?d=${'d'.repeat(338)}`, expectedVersion: 12 },
    {
      name: 'V16 超长支付宝/易支付签名链 550B',
      text: `https://openapi.alipay.com/gateway.do?app_id=2021000001&charset=utf-8&sign_type=RSA2&biz_content=${'e'.repeat(450)}`,
      expectedVersion: 16,
    },
    {
      name: 'V20 最大容量 858B',
      text: `https://cashier.epay.example/submit.php?pid=1001&sig=${'f'.repeat(805)}`,
      expectedVersion: 20,
    },
    {
      name: '含中文 UTF-8 支付链接',
      text: 'https://pay.example.com/order?subject=积分充值套餐100元&out_trade_no=R202612020001',
      expectedVersion: 5,
    },
  ];

  for (const item of cases) {
    const matrix = qrCode.generateQrMatrix(item.text);
    assert.ok(matrix, `${item.name} 应成功生成矩阵`);
    const decoded = decodeIsoQrMatrix(matrix);
    assert.equal(decoded.version, item.expectedVersion, `${item.name} 版本不符`);
    assert.equal(decoded.text, item.text, `${item.name} 解码原文不符`);
  }

  assert.equal(qrCode.generateQrMatrix(''), undefined);
  assert.equal(qrCode.generateQrMatrix('x'.repeat(859)), undefined);
});

test('qrCode Version 1 到 20 全部 20 个版本的满容量边界均可精确解码且 RS 伴随式全零', () => {
  for (let ver = 1; ver <= 20; ver++) {
    const spec = ISO_L_BLOCKS[ver];
    const totalData = spec.groups.reduce((sum, [count, dataLen]) => sum + count * dataLen, 0);
    const maxBytes = totalData - (ver <= 9 ? 2 : 3);
    const payload = `V${String(ver).padStart(2, '0')}:`.padEnd(maxBytes, '0123456789abcdef');
    const matrix = qrCode.generateQrMatrix(payload);
    assert.ok(matrix, `Version ${ver} (${maxBytes}B) 应生成矩阵`);
    const decoded = decodeIsoQrMatrix(matrix);
    assert.equal(decoded.version, ver, `Version ${ver} 实际版本应为 ${ver}`);
    assert.equal(decoded.text, payload, `Version ${ver} 解码内容应完全一致`);
  }
});

// ---------- 2. rechargePresentation.ts 单元测试 ----------

test('rechargeRedirect 支持支付宝与易支付等安全 HTTPS 收银台，并阻断 XSS 与非法 URL', () => {
  const mk = (method, kind, value) => ({
    order: { method },
    instruction: kind ? { kind, value } : undefined,
  });

  // 合法 HTTPS 重定向（支付宝、易支付支付宝、易支付微信、带端口）
  assert.equal(
    rechargePresentation.rechargeRedirect(
      mk('ALIPAY', 'REDIRECT', 'https://openapi.alipay.com/gateway.do?charset=utf-8&sign=abc')
    ),
    'https://openapi.alipay.com/gateway.do?charset=utf-8&sign=abc'
  );
  assert.equal(
    rechargePresentation.rechargeRedirect(
      mk('ALIPAY', 'REDIRECT', 'https://epay.merchant.example/submit.php?pid=1001&type=alipay')
    ),
    'https://epay.merchant.example/submit.php?pid=1001&type=alipay'
  );
  assert.equal(
    rechargePresentation.rechargeRedirect(
      mk('WECHAT', 'REDIRECT', 'https://epay.merchant.example:8443/submit.php?pid=1001&type=wxpay')
    ),
    'https://epay.merchant.example:8443/submit.php?pid=1001&type=wxpay'
  );

  // 非 REDIRECT 指令
  assert.equal(rechargePresentation.rechargeRedirect(mk('WECHAT', 'QR', 'https://pay.example/q')), '');
  assert.equal(rechargePresentation.rechargeRedirect(mk('ALIPAY', undefined, '')), '');
  assert.equal(rechargePresentation.rechargeRedirect(undefined), '');

  // 恶意或非法 URL 全部拦截
  const blocked = [
    'javascript:alert(1)',
    'JAVASCRIPT:alert(1)',
    'data:text/html,<script>alert(1)</script>',
    'http://openapi.alipay.com/gateway.do?a=1',
    'http://epay.merchant.example/submit.php',
    'https://pay.example/cashier#fragment',
    'https://pay.example/cashier#',
    'https://user@pay.example/cashier',
    'https://user:pass@pay.example/cashier',
    'https://evil.example\\@pay.example/cashier',
    'https://pay.example/a\\b',
    'https://pay.example/cashier\nX-Injected: 1',
    'https://pay.example/cashier\r\n',
    'https://pay.example/\tcashier',
    ' https://pay.example/cashier',
    'https://pay.example/cashier ',
    'not-a-url',
  ];
  for (const bad of blocked) {
    assert.equal(
      rechargePresentation.rechargeRedirect(mk('ALIPAY', 'REDIRECT', bad)),
      '',
      `应拦截非法重定向: ${JSON.stringify(bad)}`
    );
  }
});

test('rechargeStatus 与 formatRechargeMoney 完整覆盖所有状态及大数分格式化', () => {
  const order = overrides => ({
    id: '1',
    package_name: '基础档',
    amount_fen: '100',
    currency: 'CNY',
    points: '100',
    method: 'ALIPAY',
    payment_state: 'CREATED',
    credit_state: 'UNPAID',
    created_at: '2026-12-02T10:00:00Z',
    expires_at: '2026-12-02T10:15:00Z',
    ...overrides,
  });

  assert.equal(rechargePresentation.rechargeStatus(order({ payment_state: 'CREATED' })), 'checking');
  assert.equal(rechargePresentation.rechargeStatus(order({ payment_state: 'UNKNOWN' })), 'checking');
  assert.equal(rechargePresentation.rechargeStatus(order({ payment_state: 'PENDING' })), 'paymentPending');
  assert.equal(rechargePresentation.rechargeStatus(order({ payment_state: 'CLOSED' })), 'closed');
  assert.equal(
    rechargePresentation.rechargeStatus(order({ payment_state: 'CLOSED', credit_state: 'CANCELLED' })),
    'closed'
  );
  assert.equal(
    rechargePresentation.rechargeStatus(order({ payment_state: 'PENDING', credit_state: 'CANCELLED' })),
    'paymentPending'
  );
  assert.equal(rechargePresentation.rechargeStatus(order({ payment_state: 'PAID', credit_state: 'PENDING' })), 'creditPending');
  assert.equal(rechargePresentation.rechargeStatus(order({ payment_state: 'PAID', credit_state: 'CREDITED' })), 'credited');
  assert.equal(rechargePresentation.rechargeStatus(order({ payment_state: 'PAID', credit_state: 'REFUND_HELD' })), 'refund-PENDING');
  assert.equal(rechargePresentation.rechargeStatus(order({ payment_state: 'PAID', credit_state: 'CANCELLED' })), 'refund-SUCCEEDED');
  assert.equal(
    rechargePresentation.rechargeStatus(order({ payment_state: 'PAID', credit_state: 'CREDITED', refund_state: 'NEEDS_REVIEW' })),
    'refund-NEEDS_REVIEW'
  );
  assert.equal(
    rechargePresentation.rechargeStatus(order({ payment_state: 'PAID', credit_state: 'CREDITED', refund_state: 'RESTORE_PENDING' })),
    'refund-RESTORE_PENDING'
  );
  assert.equal(
    rechargePresentation.rechargeStatus(order({ payment_state: 'PAID', credit_state: 'CREDITED', refund_state: 'FAILED' })),
    'credited'
  );

  assert.equal(rechargePresentation.formatRechargeMoney('0'), '¥0.00');
  assert.equal(rechargePresentation.formatRechargeMoney('1'), '¥0.01');
  assert.equal(rechargePresentation.formatRechargeMoney('50'), '¥0.50');
  assert.equal(rechargePresentation.formatRechargeMoney('100'), '¥1.00');
  assert.equal(rechargePresentation.formatRechargeMoney('9223372036854775807'), '¥92233720368547758.07');
  assert.equal(rechargePresentation.formatRechargeMoney('-5'), '-¥0.05');
});

const enLocale = loadLocaleObject('src/lang/locales/en/index.ts');
const resolveLocaleKey = (localeObj, key) =>
  key.split('.').reduce((acc, part) => acc?.[part], localeObj);

test('yuanTextToFen 与 fenToYuanInput 全程使用字符串与 BigInt 精确互转，无浮点误差', () => {
  const validCases = [
    ['10', '1000'],
    ['10.5', '1050'],
    ['10.05', '1005'],
    ['0.01', '1'],
    ['0.1', '10'],
    ['0.29', '29'],
    ['1.15', '115'],
    ['19.99', '1999'],
    ['  25.50  ', '2550'],
    ['0010.50', '1050'],
    ['90071992547409.93', '9007199254740993'],
    ['92233720368547758.07', '9223372036854775807'],
  ];
  for (const [yuan, expectedFen] of validCases) {
    assert.equal(
      rechargePresentation.yuanTextToFen(yuan),
      expectedFen,
      `yuanTextToFen(${JSON.stringify(yuan)}) 应返回 ${expectedFen}`
    );
  }

  const invalidCases = [
    '',
    '   ',
    '0',
    '0.0',
    '0.00',
    '-10',
    '+10',
    '.5',
    '10.',
    '10.005',
    '10.5.5',
    '1,000',
    '1e2',
    'abc',
  ];
  for (const bad of invalidCases) {
    assert.equal(
      rechargePresentation.yuanTextToFen(bad),
      null,
      `yuanTextToFen(${JSON.stringify(bad)}) 应拒绝非法输入`
    );
  }

  assert.equal(rechargePresentation.fenToYuanInput('1000'), '10');
  assert.equal(rechargePresentation.fenToYuanInput('1050'), '10.5');
  assert.equal(rechargePresentation.fenToYuanInput('1005'), '10.05');
  assert.equal(rechargePresentation.fenToYuanInput('10'), '0.1');
  assert.equal(rechargePresentation.fenToYuanInput('1'), '0.01');
  assert.equal(rechargePresentation.fenToYuanInput('0'), '0');
  assert.equal(rechargePresentation.fenToYuanInput('-50'), '-0.5');
  assert.equal(rechargePresentation.fenToYuanInput('9223372036854775807'), '92233720368547758.07');
  assert.equal(rechargePresentation.fenToYuanInput(''), '');
  assert.equal(rechargePresentation.fenToYuanInput('abc'), '');

  for (const fen of ['1', '10', '100', '500', '1050', '1999', '9223372036854775807']) {
    assert.equal(rechargePresentation.yuanTextToFen(rechargePresentation.fenToYuanInput(fen)), fen);
  }
});

test('calculateCustomRechargeQuote 与后端 BE-03 纯整数算术、界限、阶梯加赠最高比例及防溢出完全一致', () => {
  const basePolicy = {
    enabled: true,
    points_per_yuan: '100',
    min_amount_fen: '500',
    max_amount_fen: '500000',
    integer_yuan_only: true,
    apply_tier_bonus: true,
    quick_amounts_fen: ['2000', '5000', '20000'],
    revision: '1',
  };
  const mkPkg = overrides => ({
    id: '1',
    name: '标准档',
    amount_fen: '10000',
    points: '11000',
    sort: 1,
    enabled: true,
    revision: '1',
    badge: '',
    ...overrides,
  });

  // 1. 策略关闭与非法边界
  const disabled = rechargePresentation.calculateCustomRechargeQuote(
    '1000',
    { ...basePolicy, enabled: false },
    []
  );
  assert.equal(disabled.valid, false);
  assert.equal(disabled.errorKey, 'commerce.recharge.customDisabled');

  const invalidPolicy = rechargePresentation.calculateCustomRechargeQuote(
    '1000',
    { ...basePolicy, min_amount_fen: '5000', max_amount_fen: '1000' },
    []
  );
  assert.equal(invalidPolicy.valid, false);
  assert.equal(invalidPolicy.errorKey, 'commerce.recharge.customPolicyInvalid');

  // 2. 空值、非法金额、超上下限与整数元限制
  const errorExpectations = [
    ['', basePolicy, 'commerce.recharge.customAmountRequired'],
    ['0', basePolicy, 'commerce.recharge.customAmountInvalid'],
    ['-100', basePolicy, 'commerce.recharge.customAmountInvalid'],
    ['10.5', basePolicy, 'commerce.recharge.customAmountInvalid'],
    ['400', basePolicy, 'commerce.recharge.customBelowMin'],
    ['500100', basePolicy, 'commerce.recharge.customAboveMax'],
    ['1050', basePolicy, 'commerce.recharge.customIntegerOnly'],
  ];
  for (const [amountFen, policy, expectedKey] of errorExpectations) {
    const quote = rechargePresentation.calculateCustomRechargeQuote(amountFen, policy, []);
    assert.equal(quote.valid, false);
    assert.equal(quote.errorKey, expectedKey);
    assert.equal(typeof resolveLocaleKey(zhLocale, expectedKey), 'string');
    assert.equal(typeof resolveLocaleKey(enLocale, expectedKey), 'string');
  }

  // 3. 小数元开启时的向下取整与不足 1 积分拦截
  const decimalPolicy = {
    ...basePolicy,
    points_per_yuan: '3',
    min_amount_fen: '10',
    integer_yuan_only: false,
    apply_tier_bonus: false,
  };
  const floorQuote = rechargePresentation.calculateCustomRechargeQuote('50', decimalPolicy, []);
  assert.equal(floorQuote.valid, true);
  assert.equal(floorQuote.basePoints, '1'); // floor(50 * 3 / 100) = 1
  assert.equal(floorQuote.bonusPoints, '0');
  assert.equal(floorQuote.totalPoints, '1');

  const tooSmallQuote = rechargePresentation.calculateCustomRechargeQuote(
    '50',
    { ...decimalPolicy, points_per_yuan: '1' },
    []
  );
  assert.equal(tooSmallQuote.valid, false);
  assert.equal(tooSmallQuote.errorKey, 'commerce.recharge.customPointsTooSmall');

  // 4. 满额阶梯加赠：忽略停用档与未达门槛档，严格以交叉乘法命中最高加赠比例
  const packages = [
    mkPkg({ id: '1', name: '停用高赠档', amount_fen: '500', points: '1000', enabled: false }),
    mkPkg({ id: '2', name: '50元高赠档', amount_fen: '5000', points: '6000', enabled: true }), // +20%
    mkPkg({ id: '3', name: '100元常规档', amount_fen: '10000', points: '11000', enabled: true }), // +10%
    mkPkg({ id: '4', name: '500元未达门槛档', amount_fen: '50000', points: '75000', enabled: true }), // +50%
  ];
  const highestRateQuote = rechargePresentation.calculateCustomRechargeQuote(
    '15000',
    basePolicy,
    packages
  );
  assert.equal(highestRateQuote.valid, true);
  assert.equal(highestRateQuote.amountFen, '15000');
  assert.equal(highestRateQuote.basePoints, '15000');
  assert.equal(highestRateQuote.bonusPoints, '3000'); // 15000 * 1000 / 5000 = 3000 (+20%)
  assert.equal(highestRateQuote.bonusPercent, 20);
  assert.equal(highestRateQuote.matchedPackageName, '50元高赠档');
  assert.equal(highestRateQuote.totalPoints, '18000');

  // 关闭 apply_tier_bonus 后不触发加赠
  const noBonusQuote = rechargePresentation.calculateCustomRechargeQuote(
    '15000',
    { ...basePolicy, apply_tier_bonus: false },
    packages
  );
  assert.equal(noBonusQuote.valid, true);
  assert.equal(noBonusQuote.bonusPoints, '0');
  assert.equal(noBonusQuote.bonusPercent, 0);
  assert.equal(noBonusQuote.matchedPackageName, '');
  assert.equal(noBonusQuote.totalPoints, '15000');

  // 相同加赠率时积分一致且优先展示更高门槛档位名
  const tiedPackages = [
    mkPkg({ id: '1', name: '100元档', amount_fen: '10000', points: '11000' }), // +10%
    mkPkg({ id: '2', name: '200元档', amount_fen: '20000', points: '22000' }), // +10%
  ];
  const tiedQuote = rechargePresentation.calculateCustomRechargeQuote(
    '25000',
    basePolicy,
    tiedPackages
  );
  assert.equal(tiedQuote.valid, true);
  assert.equal(tiedQuote.bonusPoints, '2500');
  assert.equal(tiedQuote.matchedPackageName, '200元档');

  // 非整除加赠比例（+1/3）保持 BigInt 精确向下取整
  const thirdPkg = [mkPkg({ id: '1', name: '30元加赠档', amount_fen: '3000', points: '4000' })]; // +1000/3000 = +1/3
  const thirdQuote = rechargePresentation.calculateCustomRechargeQuote(
    '10000',
    basePolicy,
    thirdPkg
  );
  assert.equal(thirdQuote.valid, true);
  assert.equal(thirdQuote.basePoints, '10000');
  assert.equal(thirdQuote.bonusPoints, '3333'); // floor(10000 * 1000 / 3000)
  assert.equal(thirdQuote.bonusPercent, 33.3);
  assert.equal(thirdQuote.totalPoints, '13333');

  // 大额 BigInt 精度与溢出上限（10_000_000_000_000_000）校验
  const hugePolicy = {
    ...basePolicy,
    points_per_yuan: '10000000',
    max_amount_fen: '100000000000',
    apply_tier_bonus: false,
  };
  const exactCap = rechargePresentation.calculateCustomRechargeQuote(
    '100000000000',
    hugePolicy,
    []
  );
  assert.equal(exactCap.valid, true);
  assert.equal(exactCap.totalPoints, '10000000000000000');

  const overCap = rechargePresentation.calculateCustomRechargeQuote(
    '100000000100',
    { ...hugePolicy, max_amount_fen: '100000000100' },
    []
  );
  assert.equal(overCap.valid, false);
  assert.equal(overCap.errorKey, 'commerce.recharge.customPointsOverflow');
  assert.equal(typeof resolveLocaleKey(zhLocale, overCap.errorKey), 'string');
  assert.equal(typeof resolveLocaleKey(enLocale, overCap.errorKey), 'string');

  // 单个档位加赠辅助计算
  const bonusHit = rechargePresentation.calculatePackageBonus(
    { amount_fen: '5000', points: '6000' },
    '100'
  );
  assert.deepEqual(
    { ...bonusHit },
    { basePoints: '5000', bonusPoints: '1000', bonusPercent: 20 }
  );
  const bonusNone = rechargePresentation.calculatePackageBonus(
    { amount_fen: '1000', points: '1000' },
    '100'
  );
  assert.deepEqual(
    { ...bonusNone },
    { basePoints: '1000', bonusPoints: '0', bonusPercent: 0 }
  );
});

test('getChannelCapabilities、getTerminalDeliveryInfo 与 buildMerchantNotifyUrl 对齐后端能力契约', () => {
  const alipayOff = rechargePresentation.getChannelCapabilities('ALIPAY', { wap_enabled: false });
  assert.equal(alipayOff.category, 'direct');
  assert.deepEqual(Array.from(alipayOff.methods), ['ALIPAY']);
  assert.equal(alipayOff.desktop, true);
  assert.equal(alipayOff.mobile, false);
  assert.equal(alipayOff.mobileConfigurable, true);
  assert.equal(alipayOff.refund, true);
  assert.equal(alipayOff.reconcile, true);

  const alipayOn = rechargePresentation.getChannelCapabilities('ALIPAY', { wap_enabled: true });
  assert.equal(alipayOn.mobile, true);
  assert.equal(alipayOn.mobileDelivery, 'REDIRECT');

  const wechat = rechargePresentation.getChannelCapabilities('WECHAT');
  assert.equal(wechat.category, 'direct');
  assert.equal(wechat.desktop, true);
  assert.equal(wechat.desktopDelivery, 'QR');
  assert.equal(wechat.mobile, false);
  assert.equal(wechat.refund, true);
  assert.equal(wechat.reconcile, true);

  const allinpay = rechargePresentation.getChannelCapabilities('ALLINPAY');
  assert.equal(allinpay.category, 'aggregator');
  assert.deepEqual(Array.from(allinpay.methods), ['ALIPAY', 'WECHAT']);
  assert.equal(allinpay.desktop, true);
  assert.equal(allinpay.desktopDelivery, 'QR');
  assert.equal(allinpay.mobile, false);
  assert.equal(allinpay.refund, true);
  assert.equal(allinpay.reconcileMode, 'QUERY_ONLY');

  const epay = rechargePresentation.getChannelCapabilities('EPAY');
  assert.equal(epay.category, 'aggregator');
  assert.deepEqual(Array.from(epay.methods), ['ALIPAY', 'WECHAT']);
  assert.equal(epay.desktop, true);
  assert.equal(epay.mobile, true);
  assert.equal(epay.refund, true);
  assert.equal(epay.refundQuery, false);
  assert.equal(epay.activeClose, false);
  assert.equal(epay.reconcileMode, 'QUERY_ONLY');
  assert.equal(rechargePresentation.supportsRefundQuery('EPAY'), false);

  const epayV2 = rechargePresentation.getChannelCapabilities('EPAY_V2');
  assert.equal(epayV2.category, 'aggregator');
  assert.deepEqual(Array.from(epayV2.methods), ['ALIPAY', 'WECHAT']);
  assert.equal(epayV2.desktop, true);
  assert.equal(epayV2.mobile, true);
  assert.equal(epayV2.desktopDelivery, 'QR_OR_REDIRECT');
  assert.equal(epayV2.mobileDelivery, 'REDIRECT');
  assert.equal(epayV2.refund, true);
  assert.equal(epayV2.refundQuery, true);
  assert.equal(epayV2.activeClose, true);
  assert.equal(epayV2.reconcile, false);
  assert.equal(epayV2.reconcileMode, 'QUERY_ONLY');
  assert.equal(rechargePresentation.supportsRefundQuery('EPAY_V2'), true);
  assert.equal(rechargePresentation.channelSupportsMethod('EPAY_V2', 'ALIPAY'), true);
  assert.equal(rechargePresentation.channelSupportsMethod('EPAY_V2', 'WECHAT'), true);
  assert.deepEqual(
    Array.from(rechargePresentation.getChannelCredentialFields('EPAY_V2')),
    ['private_key', 'public_key']
  );

  // 所有终端交付文案键在双语词典中均有定义
  for (const channel of ['ALIPAY', 'WECHAT', 'ALLINPAY', 'EPAY', 'EPAY_V2']) {
    for (const terminal of ['DESKTOP', 'MOBILE']) {
      for (const merchant of [undefined, { wap_enabled: true }, { wap_enabled: false }]) {
        const info = rechargePresentation.getTerminalDeliveryInfo(channel, terminal, merchant);
        assert.equal(
          typeof resolveLocaleKey(zhLocale, info.labelKey),
          'string',
          `zh-cn 缺少 ${info.labelKey}`
        );
        assert.equal(
          typeof resolveLocaleKey(enLocale, info.labelKey),
          'string',
          `en 缺少 ${info.labelKey}`
        );
        assert.equal(
          typeof resolveLocaleKey(zhLocale, info.hintKey),
          'string',
          `zh-cn 缺少 ${info.hintKey}`
        );
        assert.equal(
          typeof resolveLocaleKey(enLocale, info.hintKey),
          'string',
          `en 缺少 ${info.hintKey}`
        );
      }
    }
  }

  for (const method of ['ALIPAY', 'WECHAT']) {
    for (const terminal of ['DESKTOP', 'MOBILE']) {
      const key = rechargePresentation.getBuyerMethodDeliveryKey(method, terminal);
      assert.equal(typeof resolveLocaleKey(zhLocale, key), 'string');
      assert.equal(typeof resolveLocaleKey(enLocale, key), 'string');
    }
  }

  assert.equal(
    rechargePresentation.buildMerchantNotifyUrl('https://api.example.com/', 'ALIPAY', '12345'),
    'https://api.example.com/blade-commerce/payment/notify/ALIPAY/12345'
  );
  assert.equal(rechargePresentation.buildMerchantNotifyUrl('', 'ALIPAY', '12345'), '');
  assert.equal(rechargePresentation.buildMerchantNotifyUrl('https://api.example.com', 'EPAY', ''), '');
});

test('payment.ts 新增 saveCustomRechargePolicy 与 testPaymentMerchant 接口路径与载荷符合后端契约', async () => {
  const posts = [];
  const paymentApi = evaluate(read('src/api/commerce/payment.ts'), {
    '@/axios': {
      default: {
        get: async () => ({ data: { data: null } }),
        post: async (url, body, cfg) => {
          posts.push({ url, body, cfg });
          return { data: { data: body } };
        },
      },
    },
  });

  const policy = {
    enabled: true,
    points_per_yuan: '100',
    min_amount_fen: '500',
    max_amount_fen: '500000',
    integer_yuan_only: true,
    apply_tier_bonus: true,
    quick_amounts_fen: ['2000', '5000'],
    revision: '0',
  };
  await paymentApi.saveCustomRechargePolicy(policy);
  await paymentApi.testPaymentMerchant('998877');

  assert.equal(posts.length, 2);
  assert.equal(posts[0].url, '/blade-commerce/payment/custom-policy/submit');
  assert.deepEqual(JSON.parse(JSON.stringify(posts[0].body)), policy);
  assert.deepEqual(JSON.parse(JSON.stringify(posts[0].cfg)), { meta: { silentError: true } });

  assert.equal(posts[1].url, '/blade-commerce/payment/merchant/test');
  assert.deepEqual(JSON.parse(JSON.stringify(posts[1].body)), { id: '998877' });
  assert.deepEqual(JSON.parse(JSON.stringify(posts[1].cfg)), { meta: { silentError: true } });
});

// ---------- 3. Vue 组件测试辅助 ----------

const createMemoryStorage = initial => {
  const store = new Map(Object.entries(initial ?? {}));
  return {
    store,
    api: {
      getItem: key => (store.has(key) ? store.get(key) : null),
      setItem: (key, value) => store.set(key, String(value)),
      removeItem: key => store.delete(key),
    },
  };
};

const createFakeTimers = () => {
  let nextId = 1;
  const intervals = new Map();
  const timeouts = new Map();
  return {
    intervals,
    timeouts,
    setInterval(fn, ms) {
      const id = nextId++;
      intervals.set(id, { fn, ms });
      return id;
    },
    clearInterval(id) {
      intervals.delete(id);
    },
    setTimeout(fn, ms) {
      const id = nextId++;
      timeouts.set(id, { fn, ms });
      return id;
    },
    clearTimeout(id) {
      timeouts.delete(id);
    },
    tickAll() {
      for (const item of [...intervals.values()]) item.fn();
    },
    runTimeouts() {
      for (const [id, item] of [...timeouts.entries()]) {
        timeouts.delete(id);
        item.fn();
      }
    },
  };
};

const setupComponent = (relFile, modules = {}, globals = {}, props = {}, emitSpy = () => {}) => {
  const filename = `src/views/commerce/${relFile}`;
  const { content } = compileScript(parse(read(filename), { filename }).descriptor, {
    id: relFile.replace(/[^a-z0-9]/gi, '_'),
  });
  const unmountedHooks = [];
  const vueHooks = {
    ...vue,
    useModel(targetProps, name) {
      return vue.computed({
        get: () => targetProps[name],
        set: val => emitSpy(`update:${name}`, val),
      });
    },
    onMounted() {},
    onUnmounted(fn) {
      unmountedHooks.push(fn);
    },
    onBeforeUnmount() {},
    onActivated() {},
    onDeactivated() {},
  };
  let session = { generation: 'gen-1' };
  const elementPlusStub = modules['element-plus'] ?? {
    ElMessage: { warning() {}, success() {}, error() {}, info() {} },
    ElMessageBox: { confirm: async () => 'confirm' },
  };
  const feedbackModule =
    modules['@/utils/feedback'] ??
    evaluate(read('src/utils/feedback.ts'), {
      vue: vueHooks,
      'element-plus': elementPlusStub,
    });
  const defaultRealtimeStore = vue.reactive({
    status: 'off',
    onEvent() {
      return () => {};
    },
  });
  const paymentRealtimeModule =
    modules['../composables/usePaymentRealtimeSync'] ??
    evaluate(
      read('src/views/commerce/composables/usePaymentRealtimeSync.ts'),
      {
        vue: vueHooks,
        '@/store/realtime': {
          useRealtimeStore: () => defaultRealtimeStore,
        },
      },
      globals
    );
  const deps = {
    vue: vueHooks,
    'vue-i18n': { useI18n: () => ({ t }) },
    'vue-router': {
      useRouter: () => ({ push() {}, replace() {} }),
      useRoute: () => ({ query: {} }),
    },
    '@element-plus/icons-vue': new Proxy({}, { get: () => ({}) }),
    'element-plus': elementPlusStub,
    '@/axios': { BladeBusinessError },
    '@/store/realtime': {
      useRealtimeStore: () => defaultRealtimeStore,
    },
    '@/store/myAsset': {
      useMyAssetStore: () => ({
        account: vue.ref(null),
        loading: vue.ref(false),
        failed: vue.ref(false),
        isFrozen: vue.computed(() => false),
        isUnopened: vue.computed(() => false),
        displayAmount: vue.computed(() => '—'),
        startRealtimeSync() {},
        stopRealtimeSync() {},
        ensureLoaded: async () => null,
        refresh: async () => null,
        syncFromAccount() {},
        reset() {},
      }),
    },
    '@/api/commerce/promo': {
      previewRechargePromo: async () => {
        throw new Error('unexpected previewRechargePromo call');
      },
    },
    '@/composables/usePagedList': pagedList,
    '@/composables/useRemoteDetail': remoteDetail,
    '@/utils/clipboard': { copyText: async () => true, copyWithToast: async () => true },
    '@/utils/feedback': feedbackModule,
    '@/utils/qrCode': qrCode,
    '@/utils/session': {
      getAuthSession: () => session,
      isSessionCurrent: generation => generation === session?.generation,
    },
    '@/store/user': { useUserStore: () => ({ permission: {} }) },
    './adminSupport': { useCommerceAction: () => vue.ref(true) },
    '../composables/usePaymentRealtimeSync': paymentRealtimeModule,
    './composables/usePaymentRealtimeSync': paymentRealtimeModule,
    '../promoPresentation': promoPresentation,
    './promoPresentation': promoPresentation,
    '../rechargePresentation': rechargePresentation,
    './rechargePresentation': rechargePresentation,
    '../selfServicePresentation': selfServicePresentation,
    './selfServicePresentation': selfServicePresentation,
    './entitlementPresentation': { formatVpnAllowance: () => '100 GiB' },
    ...modules,
  };
  const { default: component } = evaluate(content, deps, globals);
  const state = component.setup(props, { emit: emitSpy, expose() {} });
  return {
    state,
    unmount: () => unmountedHooks.forEach(fn => fn()),
  };
};

// ---------- 4. recharge-dialog.vue 异常态、轮询生命周期与历史表测试 ----------

test('recharge-dialog 恢复 pending 展示详情且支持放弃重选，确定性 4xx/业务错误自动清理不锁死', async () => {
  const pendingPayload = {
    package_id: '101',
    package_revision: '2',
    method: 'ALIPAY',
    terminal: 'DESKTOP',
    request_id: 'req_1234567890abcdef',
    meta: { package_name: '10元档', amount_fen: '1000', points: '100' },
  };
  const storage = createMemoryStorage({
    'commerce:recharge:gen-1': JSON.stringify(pendingPayload),
  });
  const timers = createFakeTimers();
  let optionsCalls = 0;
  let checkoutError = new Error('network timeout');
  const checkoutSent = [];

  const visibleModel = vue.ref(true);
  const { state, unmount } = setupComponent(
    'components/recharge-dialog.vue',
    {
      '@/api/commerce/payment': {
        getRechargeOptions: async () => {
          optionsCalls += 1;
          return {
            enabled: true,
            methods: ['ALIPAY', 'WECHAT'],
            packages: [{ id: '101', name: '10元档', amount_fen: '1000', points: '100', revision: '3', enabled: true, sort: 1 }],
          };
        },
        checkoutRecharge: async payload => {
          checkoutSent.push(payload);
          throw checkoutError;
        },
        getMyRecharge: async () => ({}),
        getMyRecharges: async () => ({ records: [], total: '0' }),
      },
    },
    {
      sessionStorage: storage.api,
      window: { setInterval: timers.setInterval, clearInterval: timers.clearInterval, location: { assign() {} } },
      document: { hidden: false },
      navigator: { userAgent: 'Mozilla/5.0' },
    },
    {
      modelValue: true,
      'onUpdate:modelValue': val => {
        visibleModel.value = val;
      },
      frozen: false,
    }
  );

  // 恢复 pending 时不发 options，保留展示摘要且协议载荷干净（不含 meta）
  assert.equal(optionsCalls, 0);
  assert.equal(state.pending.value.package_id, '101');
  assert.equal(Object.hasOwn(state.pending.value, 'meta'), false);
  assert.equal(state.pendingDisplay.value.packageName, '10元档');
  assert.equal(state.pendingDisplay.value.amountFen, '1000');

  // 网络超时：保留 pending 供幂等回查
  await state.submit(state.pending.value);
  assert.equal(checkoutSent.length, 1);
  assert.ok(state.pending.value);
  assert.equal(storage.store.size, 1);

  // 确定性不可重试错误（400/403/404/48201/48205/48206/48209/48211/48214/48221）：全部自动清理 pending 不锁死
  for (const code of [400, 403, 404, 48201, 48205, 48206, 48209, 48211, 48214, 48221]) {
    storage.api.setItem('commerce:recharge:gen-1', JSON.stringify(pendingPayload));
    state.readPending();
    assert.ok(state.pending.value, `错误码 ${code} 测试前应存在 pending`);
    checkoutError = new BladeBusinessError(code, `err-${code}`);
    await state.submit(state.pending.value);
    assert.equal(state.pending.value, undefined, `错误码 ${code} 后应清理 pending`);
    assert.equal(storage.store.size, 0, `错误码 ${code} 后应清理 sessionStorage`);
  }

  // 再次注入 pending 并点击放弃重试（discardPending）
  const beforeDiscardCalls = optionsCalls;
  storage.api.setItem('commerce:recharge:gen-1', JSON.stringify(pendingPayload));
  state.readPending();
  assert.ok(state.pending.value);
  state.discardPending();
  await Promise.resolve();
  assert.equal(state.pending.value, undefined);
  assert.equal(storage.store.size, 0);
  assert.equal(optionsCalls, beforeDiscardCalls + 1);

  unmount();
});

test('recharge-dialog 处理二维码降级、订单过期、轮询上限/连续失败及关闭停表', async () => {
  const storage = createMemoryStorage();
  const timers = createFakeTimers();
  let detailCalls = 0;
  let nextDetailResponse = null;

  const props = vue.reactive({
    modelValue: false,
    initialId: undefined,
    frozen: false,
  });

  const { state, unmount } = setupComponent(
    'components/recharge-dialog.vue',
    {
      '@/api/commerce/payment': {
        getRechargeOptions: async () => ({ enabled: true, methods: ['WECHAT'], packages: [] }),
        checkoutRecharge: async () => ({}),
        getMyRecharge: async () => {
          detailCalls += 1;
          if (nextDetailResponse instanceof Error) throw nextDetailResponse;
          return nextDetailResponse;
        },
        getMyRecharges: async () => ({ records: [], total: '0' }),
      },
    },
    {
      sessionStorage: storage.api,
      window: { setInterval: timers.setInterval, clearInterval: timers.clearInterval, location: { assign() {} } },
      document: { hidden: false },
      navigator: { userAgent: 'Mozilla/5.0' },
    },
    props,
    (event, val) => {
      if (event === 'update:modelValue') props.modelValue = val;
    }
  );

  // 关闭态不启动定时器
  assert.equal(timers.intervals.size, 0);

  // 1. 打开弹窗加载超长 QR 订单 -> qrUnavailable = true
  const future = new Date(Date.now() + 600_000).toISOString();
  nextDetailResponse = {
    order: {
      id: '9001',
      package_name: '大额档',
      amount_fen: '5000',
      currency: 'CNY',
      points: '500',
      method: 'WECHAT',
      payment_state: 'PENDING',
      credit_state: 'UNPAID',
      created_at: new Date().toISOString(),
      expires_at: future,
    },
    instruction: { kind: 'QR', value: 'x'.repeat(900) },
  };
  const flushMicrotasks = async () => {
    for (let i = 0; i < 4; i++) await Promise.resolve();
  };

  props.initialId = '9001';
  props.modelValue = true;
  await vue.nextTick();
  await flushMicrotasks();

  // 离线兜底模式下打开待支付订单后：1 个 8000ms 状态轮询定时器 + 1 个 1000ms 倒计时刷新定时器
  assert.equal(timers.intervals.size, 2);
  assert.deepEqual(
    [...timers.intervals.values()].map(item => item.ms).sort((a, b) => a - b),
    [1000, 8000]
  );
  assert.equal(state.qr.value, undefined);
  assert.equal(state.qrUnavailable.value, true);
  assert.equal(state.isExpired.value, false);
  assert.equal(state.canContinuePay(nextDetailResponse.order), true);

  // 2. 后台轮询连续 3 次失败 -> pollFailed = true，随后成功恢复清零
  nextDetailResponse = new Error('transient error');
  for (let i = 0; i < 3; i++) {
    timers.tickAll();
    await flushMicrotasks();
  }
  assert.equal(state.pollFailed.value, true);

  nextDetailResponse = {
    order: {
      id: '9001',
      package_name: '大额档',
      amount_fen: '5000',
      currency: 'CNY',
      points: '500',
      method: 'WECHAT',
      payment_state: 'PENDING',
      credit_state: 'UNPAID',
      created_at: new Date().toISOString(),
      expires_at: future,
    },
    instruction: { kind: 'QR', value: 'weixin://wxpay/bizpayurl?pr=valid123' },
  };
  timers.tickAll();
  await flushMicrotasks();
  assert.equal(state.pollFailed.value, false);
  assert.ok(state.qr.value);

  // 3. 达到 180 次自动轮询上限后暂停，手动刷新可重置恢复
  const callsBeforeCap = detailCalls;
  for (let i = 0; i < 185; i++) {
    timers.tickAll();
    await flushMicrotasks();
  }
  assert.equal(state.pollPaused.value, true);
  assert.equal(detailCalls - callsBeforeCap, 176); // 前面已自动轮询 4 次，合计正好 180 次

  await state.refreshDetail(false);
  assert.equal(state.pollPaused.value, false);

  // 4. 订单过期 -> isExpired = true，倒计时与兜底轮询定时器均自动释放，不再继续自动轮询，且 canContinuePay = false
  const expiredOrder = {
    ...nextDetailResponse.order,
    expires_at: new Date(Date.now() - 10_000).toISOString(),
  };
  nextDetailResponse = { order: expiredOrder, instruction: { kind: 'QR', value: 'weixin://expired' } };
  await state.refreshDetail(false);
  await vue.nextTick();
  assert.equal(state.isExpired.value, true);
  assert.equal(state.usableInstruction.value, undefined);
  assert.equal(state.canContinuePay(expiredOrder), false);
  assert.equal(timers.intervals.size, 0);

  const callsAfterExpired = detailCalls;
  timers.tickAll();
  await flushMicrotasks();
  assert.equal(detailCalls, callsAfterExpired);

  // 5. 关闭弹窗立刻清理定时器
  props.modelValue = false;
  await vue.nextTick();
  assert.equal(timers.intervals.size, 0);

  unmount();
});

// ---------- 5. my-assets.vue 同步传入订单 ID 防竞态 & 退款筛选 ----------

test('my-assets 点击查看充值订单同步设置 activeRechargeId 避免闪现选档，并补齐退款流水筛选', async () => {
  const replaceCalls = [];
  const entryQueries = [];
  const { state } = setupComponent('my-assets.vue', {
    'vue-router': {
      useRouter: () => ({
        push() {},
        replace: async payload => {
          // 刻意模拟异步延迟，确认 activeRechargeId 不依赖异步路由完成
          await new Promise(resolve => setTimeout(resolve, 20));
          replaceCalls.push(payload.query);
        },
      }),
      useRoute: () => ({ query: {} }),
    },
    '@/store/user': { useUserStore: () => ({ permission: { 'commerce:me:recharge': true } }) },
    '@/api/commerce/payment': {
      getMyRecharges: async () => ({ records: [], total: '0', current: 1, size: 10 }),
      cancelMyRecharge: async () => ({}),
      applyMyRefund: async () => ({}),
      cancelMyRefund: async () => ({}),
    },
    '@/api/commerce/selfService': {
      getMyAsset: async () => ({ id: '1', available: '100', status: 1 }),
      getMyEntries: async (current, size, query) => {
        entryQueries.push({ current, size, ...query });
        return { records: [], total: 0 };
      },
    },
  });

  state.showRecharge('778899');
  assert.equal(state.activeRechargeId.value, '778899');
  assert.equal(state.rechargeOpen.value, true);

  state.openNewRecharge();
  assert.equal(state.activeRechargeId.value, undefined);
  assert.equal(state.rechargeOpen.value, true);

  const tabValues = Array.from(state.directionTabs.value, item => item.value);
  assert.deepEqual(tabValues, ['', 'INCOME', 'EXPENSE']);

  await state.selectDirection('INCOME');
  assert.equal(entryQueries.at(-1).direction, 'INCOME');
  assert.equal(entryQueries.at(-1).include_direct_pass_through, false);
  await state.selectDirection('EXPENSE');
  assert.equal(entryQueries.at(-1).direction, 'EXPENSE');
  assert.equal(entryQueries.at(-1).include_direct_pass_through, false);
});

// ---------- 6. shop.vue 积分不足原位打开充值并在到账后自动刷新可继续兑换 ----------

test('shop 积分不足时按 commerce:me:recharge 精确权限开放原位充值，到账后自动刷新余额与报价', async () => {
  const storage = createMemoryStorage();
  let availablePoints = '10';
  let previewCalls = 0;
  const userStore = vue.reactive({
    tenantId: '000000',
    userInfo: { userId: '5' },
    permission: {},
  });

  const { state } = setupComponent(
    'shop.vue',
    {
      '@/store/user': { useUserStore: () => userStore },
      '@/api/commerce/payment': {
        getDirectPayOptions: async () => ({
          enabled: false,
          methods: [],
          min_amount_fen: '1',
          max_amount_fen: '100000000',
          points_per_yuan: '100',
        }),
        checkoutDirectPurchase: async () => ({}),
        getMyDirectPurchase: async () => ({}),
        cancelMyDirectPurchase: async () => ({}),
      },
      '@/api/commerce/selfService': {
        getShopProducts: async () => ({ records: [], total: 0 }),
        getShopCategories: async () => ({ records: [], total: 0 }),
        getBuyerShopPolicy: async () => ({ default_exchange_notice: '', lock_version: '0' }),
        getShopProduct: async id => ({
          product: { id, name: '加速包', delivery_type: 'SERVICE' },
          skus: [
            {
              id: '7',
              name: '月卡',
              points_price: '50',
              sale_revision: '1',
              redeemable: true,
              vpn_purchase_preview: true,
              entitlement_version: { max_quantity: 1 },
            },
          ],
        }),
        getVpnPurchasePreview: async () => {
          previewCalls += 1;
          return {
            action: 'activate',
            points_price: '50',
            sale_revision: '1',
            confirmation: 'a'.repeat(64),
          };
        },
        getMyAsset: async () => ({ id: '9', available: availablePoints, status: 1 }),
        redeem: async () => ({}),
      },
    },
    {
      sessionStorage: storage.api,
      window: { setTimeout, clearTimeout },
    }
  );

  // 无精确权限时不可充值
  assert.equal(state.canRecharge.value, false);
  state.openRecharge();
  assert.equal(state.rechargeOpen.value, false);

  // 授予精确权限 commerce:me:recharge
  userStore.permission = { 'commerce:me:recharge': true };
  assert.equal(state.canRecharge.value, true);

  await state.openCheckout('3', '7');
  assert.match(state.pointsFeedback.value, /¥0\.40/);
  assert.equal(state.canConfirm.value, false);

  // 原位打开充值弹窗
  state.openRecharge();
  assert.equal(state.rechargeOpen.value, true);

  // 充值到账 100 积分 -> 触发 credited 回调自动刷新余额和 VPN 报价
  availablePoints = '110';
  const beforePreview = previewCalls;
  await state.handleRechargeCredited();
  assert.equal(state.balance.value.available, '110');
  assert.equal(previewCalls, beforePreview + 1);
  assert.equal(state.pointsFeedback.value, '');
  assert.equal(state.canConfirm.value, true);

  // 确认模板使用约定精确 i18n Key
  const modalTemplate = read('src/views/commerce/components/shop-redemption-modal.vue');
  assert.match(modalTemplate, /t\('commerce\.recharge\.rechargeNow'\)/);
  const dialogTemplate = read('src/views/commerce/components/recharge-dialog.vue');
  const cashierTemplate = read('src/views/commerce/components/recharge-cashier-panel.vue');
  const historyTemplate = read('src/views/commerce/components/recharge-history-panel.vue');
  const checkoutTemplates = `${dialogTemplate}\n${cashierTemplate}\n${historyTemplate}`;
  for (const key of [
    'commerce.recharge.openCashier',
    'commerce.recharge.discardPending',
    'commerce.recharge.pendingSummary',
    'commerce.recharge.expired',
    'commerce.recharge.continuePay',
    'commerce.recharge.pollPaused',
    'commerce.recharge.pollFailed',
    'commerce.recharge.qrUnavailable',
  ]) {
    assert.ok(checkoutTemplates.includes(`t('${key}')`), `充值弹窗与收银台模板应引用 ${key}`);
  }
});

test('recharge-dialog 支持自定义金额无缝计价、48206 报价刷新重确认及 CUSTOM 挂起态恢复', async () => {
  const storage = createMemoryStorage();
  const timers = createFakeTimers();
  let optionsRevision = '1';
  let checkoutAttempts = 0;
  let lastPayload = null;

  const props = vue.reactive({
    modelValue: false,
    initialId: undefined,
    frozen: false,
    availablePoints: '2500',
  });

  const { state, unmount } = setupComponent(
    'components/recharge-dialog.vue',
    {
      '@/api/commerce/payment': {
        getRechargeOptions: async () => ({
          enabled: true,
          methods: ['WECHAT', 'ALIPAY'],
          packages: [
            {
              id: '501',
              name: '进阶档',
              amount_fen: '10000',
              points: '12000',
              sort: 1,
              enabled: true,
              revision: '1',
              badge: '最划算',
            },
          ],
          custom_policy: {
            enabled: true,
            points_per_yuan: optionsRevision === '1' ? '100' : '120',
            min_amount_fen: '500',
            max_amount_fen: '500000',
            integer_yuan_only: true,
            apply_tier_bonus: true,
            quick_amounts_fen: ['2000', '5000', '20000'],
            revision: optionsRevision,
          },
        }),
        checkoutRecharge: async payload => {
          checkoutAttempts += 1;
          lastPayload = payload;
          if (checkoutAttempts === 1) {
            optionsRevision = '2';
            throw new BladeBusinessError(48206, '成交条件已变化');
          }
          return {
            order: {
              id: '88001',
              package_name: '自定义金额充值',
              amount_fen: payload.amount_fen,
              currency: 'CNY',
              points: payload.expected_points,
              method: payload.method,
              payment_state: 'PENDING',
              credit_state: 'UNPAID',
              created_at: new Date().toISOString(),
              expires_at: new Date(Date.now() + 600_000).toISOString(),
              pricing_mode: 'CUSTOM',
              bonus_points: '3600',
            },
            instruction: { kind: 'QR', value: 'weixin://wxpay/bizpayurl?pr=custom01' },
          };
        },
        getMyRecharge: async () => ({}),
        getMyRecharges: async () => ({ records: [], total: '0' }),
      },
    },
    {
      sessionStorage: storage.api,
      window: { setInterval: timers.setInterval, clearInterval: timers.clearInterval, location: { assign() {} } },
      document: { hidden: false },
      navigator: { userAgent: 'Mozilla/5.0' },
      crypto: { randomUUID: () => 'custom-recharge-req-0001' },
    },
    props,
    (event, val) => {
      if (event === 'update:modelValue') props.modelValue = val;
    }
  );

  const flushMicrotasks = async () => {
    for (let i = 0; i < 6; i++) await Promise.resolve();
  };

  props.modelValue = true;
  await vue.nextTick();
  await flushMicrotasks();

  // 切换到自定义金额模式并输入 ¥150（命中 ¥100 档位 +20% 加赠：15000 + 3000 = 18000）
  state.selectOffer('CUSTOM');
  state.customYuanInput.value = '150';
  await vue.nextTick();
  assert.equal(state.isCustomMode.value, true);
  assert.equal(state.customQuote.value.valid, true);
  assert.equal(state.customQuote.value.totalPoints, '18000');
  assert.equal(state.customQuote.value.bonusPoints, '3000');
  assert.equal(state.projectedAfterPoints.value, '20500');
  assert.equal(state.canSubmit.value, true);

  // 非整数元被立即拦截
  state.customYuanInput.value = '150.5';
  await vue.nextTick();
  assert.equal(state.customQuote.value.valid, false);
  assert.equal(state.canSubmit.value, false);

  // 恢复合法输入提交：首次遇到 48206 自动刷新最新汇率（120/元）并保留自定义输入让用户重确认
  state.customYuanInput.value = '150';
  await vue.nextTick();
  state.confirm();
  await flushMicrotasks();
  assert.equal(checkoutAttempts, 1);
  assert.equal(lastPayload.pricing_mode, 'CUSTOM');
  assert.equal(lastPayload.amount_fen, '15000');
  assert.equal(lastPayload.expected_points, '18000');
  assert.equal(state.pending.value, undefined);
  assert.equal(state.isCustomMode.value, true);
  assert.equal(state.customYuanInput.value, '150');
  assert.equal(state.options.value.custom_policy.revision, '2');
  assert.match(state.error.value, /汇率|加赠规则|刷新最新方案/);
  // 120/元下 100 元档位 12000 积分无加赠，因此新报价为 150 * 120 = 18000
  assert.equal(state.customQuote.value.totalPoints, '18000');

  // 二次确认下单成功
  state.confirm();
  await flushMicrotasks();
  assert.equal(checkoutAttempts, 2);
  assert.equal(lastPayload.policy_revision, '2');
  assert.equal(state.started.value.order.id, '88001');
  assert.equal(state.started.value.order.pricing_mode, 'CUSTOM');

  // 关闭再模拟带 CUSTOM pending 的恢复
  props.modelValue = false;
  await vue.nextTick();
  storage.api.setItem(
    'commerce:recharge:gen-1',
    JSON.stringify({
      pricing_mode: 'CUSTOM',
      amount_fen: '20000',
      policy_revision: '2',
      expected_points: '24000',
      method: 'ALIPAY',
      terminal: 'DESKTOP',
      request_id: 'custom-pending-req-0001',
      meta: {
        pricing_mode: 'CUSTOM',
        package_name: '自定义金额充值',
        amount_fen: '20000',
        points: '24000',
        bonus_points: '0',
      },
    })
  );
  props.modelValue = true;
  await vue.nextTick();
  await flushMicrotasks();
  assert.equal(state.pending.value.pricing_mode, 'CUSTOM');
  assert.equal(state.pending.value.amount_fen, '20000');
  assert.equal(state.pendingDisplay.value.points, '24000');

  props.modelValue = false;
  await vue.nextTick();
  unmount();
});

// ---------- 7. FE-04 买家优惠码试算防漂移、主动取消释放与订单快照测试 ----------

test('recharge-dialog 优惠码实时试算、最低实付托底、切换防过期提交与不适配自动清除', async () => {
  const storage = createMemoryStorage();
  const timers = createFakeTimers();
  const previewCalls = [];
  let previewImpl = async payload => ({
    display_code: 'VIP2026',
    campaign_name: '周年立减',
    benefit_type: 'CASH_OFF',
    original_amount_fen: payload.pricing_mode === 'PACKAGE' ? '10000' : payload.amount_fen,
    discount_amount_fen: '2000',
    payable_amount_fen: '8000',
    min_payable_fen: '100',
    capped_by_min_payable: false,
    base_points: '12000',
    tier_bonus_points: '0',
    promo_bonus_points: '0',
    final_points: '12000',
    tier_bonus_stacked: false,
    allow_epay: true,
  });

  const props = vue.reactive({
    modelValue: false,
    initialId: undefined,
    frozen: false,
    availablePoints: '500',
  });

  const { state, unmount } = setupComponent(
    'components/recharge-dialog.vue',
    {
      '@/api/commerce/payment': {
        getRechargeOptions: async () => ({
          enabled: true,
          promo_enabled: true,
          methods: ['WECHAT', 'ALIPAY'],
          packages: [
            {
              id: '601',
              name: '100元档',
              amount_fen: '10000',
              points: '12000',
              sort: 1,
              enabled: true,
              revision: '1',
              badge: '',
            },
            {
              id: '602',
              name: '10元档',
              amount_fen: '1000',
              points: '1000',
              sort: 2,
              enabled: true,
              revision: '1',
              badge: '',
            },
          ],
          custom_policy: {
            enabled: true,
            points_per_yuan: '100',
            min_amount_fen: '100',
            max_amount_fen: '500000',
            integer_yuan_only: true,
            apply_tier_bonus: true,
            quick_amounts_fen: ['2000', '10000'],
            revision: '3',
          },
        }),
        checkoutRecharge: async () => ({}),
        cancelMyRecharge: async () => ({}),
        getMyRecharge: async () => ({}),
        getMyRecharges: async () => ({ records: [], total: '0' }),
      },
      '@/api/commerce/promo': {
        previewRechargePromo: async payload => {
          previewCalls.push(payload);
          return previewImpl(payload);
        },
      },
    },
    {
      sessionStorage: storage.api,
      window: {
        setInterval: timers.setInterval,
        clearInterval: timers.clearInterval,
        setTimeout: timers.setTimeout,
        clearTimeout: timers.clearTimeout,
        location: { assign() {} },
      },
      document: { hidden: false },
      navigator: { userAgent: 'Mozilla/5.0' },
    },
    props,
    (event, val) => {
      if (event === 'update:modelValue') props.modelValue = val;
    }
  );

  const flushMicrotasks = async () => {
    for (let i = 0; i < 6; i++) await Promise.resolve();
  };

  props.modelValue = true;
  await vue.nextTick();
  await flushMicrotasks();

  assert.equal(state.promoEnabled.value, true);
  assert.equal(state.selectedKey.value, '601');

  // 1. 粘贴含空白与横杠的小写优惠码 -> 自动规范化发起 PACKAGE 试算（含最低实付封底场景）
  previewImpl = async payload => ({
    display_code: 'VIP2026',
    campaign_name: '周年立减',
    benefit_type: 'CASH_OFF',
    original_amount_fen: payload.pricing_mode === 'PACKAGE' ? '10000' : payload.amount_fen,
    discount_amount_fen: '9900',
    payable_amount_fen: '100',
    min_payable_fen: '100',
    capped_by_min_payable: true,
    base_points: '12000',
    tier_bonus_points: '0',
    promo_bonus_points: '0',
    final_points: '12000',
    tier_bonus_stacked: false,
    allow_epay: true,
  });
  state.promoInput.value = '  vip-2026  ';
  state.applyPromoCode();
  assert.equal(state.promoLoading.value, true);
  assert.equal(state.canSubmit.value, false);
  await flushMicrotasks();

  assert.equal(previewCalls.length, 1);
  assert.equal(previewCalls[0].pricing_mode, 'PACKAGE');
  assert.equal(previewCalls[0].package_id, '601');
  assert.equal(previewCalls[0].promo_code, 'VIP2026');
  assert.equal(previewCalls[0].method, 'WECHAT');
  assert.equal(state.activePromoPreview.value.payable_amount_fen, '100');
  assert.equal(state.activePromoPreview.value.capped_by_min_payable, true);
  assert.match(
    promoPresentation.formatCappedMinPayableHint(state.activePromoPreview.value.min_payable_fen),
    /最低实付.*¥1\.00/
  );
  assert.match(state.submitButtonLabel.value, /¥1\.00/);
  assert.equal(state.projectedAfterPoints.value, '12500');
  assert.equal(state.canSubmit.value, true);

  // 2. 切换至自定义金额并输入 150 元 -> 防抖完成前同步锁死 canSubmit，触发防抖后重算（不叠加阶梯加赠 + 比例加赠）
  previewImpl = async payload => ({
    display_code: 'VIP2026',
    campaign_name: '加赠活动',
    benefit_type: 'BONUS_POINTS_PCT',
    original_amount_fen: payload.amount_fen,
    discount_amount_fen: '0',
    payable_amount_fen: payload.amount_fen,
    min_payable_fen: '100',
    capped_by_min_payable: false,
    base_points: '15000',
    tier_bonus_points: '0',
    promo_bonus_points: '3000',
    final_points: '18000',
    tier_bonus_stacked: false,
    allow_epay: true,
  });

  state.selectOffer('CUSTOM');
  state.customYuanInput.value = '150';
  // 同步断言：未等待 watch 或防抖前，旧试算已立即失活，canSubmit 必须为 false
  assert.equal(state.isPromoOutOfSync.value, true);
  assert.equal(state.canSubmit.value, false);
  await vue.nextTick();
  assert.equal(timers.timeouts.size, 1);
  assert.equal(state.canSubmit.value, false);

  timers.runTimeouts();
  await flushMicrotasks();
  assert.equal(previewCalls.length, 2);
  assert.equal(previewCalls[1].pricing_mode, 'CUSTOM');
  assert.equal(previewCalls[1].amount_fen, '15000');
  assert.equal(state.activePromoPreview.value.final_points, '18000');
  assert.equal(state.projectedAfterPoints.value, '18500');
  assert.match(state.promoTierStackNotice.value, /不叠加/);
  assert.match(state.promoPointsBreakdownText.value, /¥150\.00.*¥30\.00.*¥180\.00/);
  assert.equal(state.canSubmit.value, true);

  // 切换至叠加阶梯加赠模式 -> 展示叠加提示与三段积分明细
  previewImpl = async payload => ({
    display_code: 'VIP2026',
    campaign_name: '加赠叠加活动',
    benefit_type: 'BONUS_POINTS_FIXED',
    original_amount_fen: payload.amount_fen,
    discount_amount_fen: '0',
    payable_amount_fen: payload.amount_fen,
    min_payable_fen: '100',
    capped_by_min_payable: false,
    base_points: '15000',
    tier_bonus_points: '3000',
    promo_bonus_points: '500',
    final_points: '18500',
    tier_bonus_stacked: true,
    allow_epay: true,
  });
  state.method.value = 'ALIPAY';
  assert.equal(state.isPromoOutOfSync.value, true);
  assert.equal(state.canSubmit.value, false);
  await vue.nextTick();
  timers.runTimeouts();
  await flushMicrotasks();
  assert.match(state.promoTierStackNotice.value, /已叠加.*¥30\.00/);
  assert.match(state.promoPointsBreakdownText.value, /¥150\.00.*¥30\.00.*¥5\.00.*¥185\.00/);
  assert.equal(state.canSubmit.value, true);

  // 3. 切回小额档位触发 48224（不满足门槛/零优惠）-> 自动清除已用码并高亮原因提示
  previewImpl = async () => {
    throw new BladeBusinessError(48224, '当前充值金额或方式不满足该优惠码条件');
  };
  state.selectOffer('602');
  await vue.nextTick();
  await flushMicrotasks();
  assert.equal(state.appliedPromoCode.value, '');
  assert.equal(state.activePromoPreview.value, undefined);
  assert.match(state.promoError.value, /不再适用|已自动清除/);
  // 清除后买家可继续按原价下单
  assert.equal(state.canSubmit.value, true);
  assert.match(state.submitButtonLabel.value, /¥10\.00/);

  props.modelValue = false;
  await vue.nextTick();
  unmount();
});

test('recharge-dialog 带优惠码下单防漂移（48206 刷新重算）、48226 挂起引导与 promo pending 恢复清理', async () => {
  const storage = createMemoryStorage();
  const timers = createFakeTimers();
  const checkoutPayloads = [];
  let historyLoads = 0;
  let pkgRevision = '1';
  let previewDiscount = '2000';
  let previewPayable = '8000';
  let nextCheckoutError = null;

  const props = vue.reactive({
    modelValue: false,
    initialId: undefined,
    frozen: false,
    availablePoints: '100',
  });

  const { state, unmount } = setupComponent(
    'components/recharge-dialog.vue',
    {
      '@/api/commerce/payment': {
        getRechargeOptions: async () => ({
          enabled: true,
          promo_enabled: true,
          methods: ['ALIPAY'],
          packages: [
            {
              id: '701',
              name: '100元档',
              amount_fen: '10000',
              points: '10000',
              sort: 1,
              enabled: true,
              revision: pkgRevision,
              badge: '',
            },
          ],
          custom_policy: {
            enabled: false,
            points_per_yuan: '100',
            min_amount_fen: '100',
            max_amount_fen: '500000',
            integer_yuan_only: true,
            apply_tier_bonus: false,
            quick_amounts_fen: [],
            revision: '1',
          },
        }),
        checkoutRecharge: async payload => {
          checkoutPayloads.push(payload);
          if (nextCheckoutError) throw nextCheckoutError;
          return {
            order: {
              id: '99101',
              package_name: '100元档',
              amount_fen: payload.expected_amount_fen,
              original_amount_fen: '10000',
              discount_amount_fen: previewDiscount,
              promo_bonus_points: '500',
              promo_code: payload.promo_code,
              currency: 'CNY',
              points: payload.expected_points,
              bonus_points: '0',
              method: payload.method,
              pricing_mode: 'PACKAGE',
              payment_state: 'PENDING',
              credit_state: 'UNPAID',
              created_at: new Date().toISOString(),
              expires_at: new Date(Date.now() + 600_000).toISOString(),
            },
            instruction: { kind: 'QR', value: 'weixin://wxpay/bizpayurl?pr=promo01' },
          };
        },
        cancelMyRecharge: async () => ({}),
        getMyRecharge: async () => ({}),
        getMyRecharges: async () => {
          historyLoads += 1;
          return { records: [], total: '0' };
        },
      },
      '@/api/commerce/promo': {
        previewRechargePromo: async () => ({
          display_code: 'SAVE20',
          campaign_name: '立减活动',
          benefit_type: 'CASH_OFF',
          original_amount_fen: '10000',
          discount_amount_fen: previewDiscount,
          payable_amount_fen: previewPayable,
          min_payable_fen: '100',
          capped_by_min_payable: false,
          base_points: '10000',
          tier_bonus_points: '0',
          promo_bonus_points: '500',
          final_points: '10500',
          tier_bonus_stacked: false,
          allow_epay: true,
        }),
      },
    },
    {
      sessionStorage: storage.api,
      window: {
        setInterval: timers.setInterval,
        clearInterval: timers.clearInterval,
        setTimeout: timers.setTimeout,
        clearTimeout: timers.clearTimeout,
        location: { assign() {} },
      },
      document: { hidden: false },
      navigator: { userAgent: 'Mozilla/5.0' },
      crypto: { randomUUID: () => 'promo-checkout-req-0001' },
    },
    props,
    (event, val) => {
      if (event === 'update:modelValue') props.modelValue = val;
    }
  );

  const flushMicrotasks = async () => {
    for (let i = 0; i < 20; i++) await Promise.resolve();
  };

  props.modelValue = true;
  await vue.nextTick();
  await flushMicrotasks();

  // 应用优惠码并提交：首次遇 48206 漂移 -> 自动刷新选项 + 重新试算并要求买家重确认
  state.promoInput.value = 'SAVE20';
  state.applyPromoCode();
  await flushMicrotasks();

  pkgRevision = '2';
  previewDiscount = '1500';
  previewPayable = '8500';
  nextCheckoutError = new BladeBusinessError(48206, '成交条件已变化');
  state.confirm();
  await flushMicrotasks();

  assert.equal(checkoutPayloads.length, 1);
  assert.equal(checkoutPayloads[0].promo_code, 'SAVE20');
  assert.equal(checkoutPayloads[0].expected_amount_fen, '8000');
  assert.equal(checkoutPayloads[0].expected_points, '10500');
  assert.equal(state.pending.value, undefined);
  assert.equal(storage.store.size, 0);
  assert.equal(state.activePromoPreview.value.payable_amount_fen, '8500');
  assert.match(state.error.value, /刷新最新试算|确认后再支付/);

  // 48226 活跃预占冲突 -> 设置引导态并支持快捷跳转充值记录
  nextCheckoutError = new BladeBusinessError(48226, '您有一笔待支付的优惠订单');
  state.confirm();
  await flushMicrotasks();
  assert.equal(state.activeReserveConflict.value, true);
  assert.equal(state.pending.value, undefined);
  state.goToHistory();
  await vue.nextTick();
  await flushMicrotasks();
  assert.equal(state.tab.value, 'history');
  assert.equal(historyLoads, 1);

  // 回到 checkout，带优惠码提交成功
  state.switchTab('checkout');
  await vue.nextTick();
  state.promoInput.value = 'SAVE20';
  state.applyPromoCode();
  await flushMicrotasks();
  nextCheckoutError = null;
  state.confirm();
  await flushMicrotasks();
  assert.equal(state.started.value.order.id, '99101');
  assert.equal(state.started.value.order.promo_code, 'SAVE20');
  assert.equal(state.appliedPromoCode.value, '');

  // 验证 sessionStorage 恢复带优惠码的 PACKAGE pending，且 48222-48227 确定性错误全部自动清理
  const promoPending = {
    pricing_mode: 'PACKAGE',
    package_id: '701',
    package_revision: '2',
    promo_code: 'SAVE20',
    expected_amount_fen: '8500',
    expected_points: '10500',
    method: 'ALIPAY',
    terminal: 'DESKTOP',
    request_id: 'promo-pending-req-0001',
    meta: {
      pricing_mode: 'PACKAGE',
      package_name: '100元档',
      amount_fen: '8500',
      original_amount_fen: '10000',
      discount_amount_fen: '1500',
      points: '10500',
      promo_bonus_points: '500',
      promo_code: 'SAVE20',
    },
  };
  for (const code of [48222, 48223, 48224, 48225, 48226, 48227]) {
    storage.api.setItem('commerce:recharge:gen-1', JSON.stringify(promoPending));
    state.readPending();
    assert.equal(state.pending.value.promo_code, 'SAVE20');
    assert.equal(state.pending.value.expected_amount_fen, '8500');
    assert.equal(state.pendingDisplay.value.promoCode, 'SAVE20');
    assert.equal(state.pendingDisplay.value.amountFen, '8500');
    nextCheckoutError = new BladeBusinessError(code, `promo-err-${code}`);
    await state.submit(state.pending.value);
    assert.equal(state.pending.value, undefined, `优惠错误码 ${code} 后应清理 pending`);
    assert.equal(storage.store.size, 0, `优惠错误码 ${code} 后应清理 sessionStorage`);
  }

  // 缺失 expected_amount_fen 的残缺 promo pending 必须被 readPending 拒绝
  storage.api.setItem(
    'commerce:recharge:gen-1',
    JSON.stringify({ ...promoPending, expected_amount_fen: '' })
  );
  state.readPending();
  assert.equal(state.pending.value, undefined);

  props.modelValue = false;
  await vue.nextTick();
  unmount();
});

test('recharge-dialog 支持主动取消未支付订单释放优惠码，及渠道已支付 48205 切回同步到账', async () => {
  const storage = createMemoryStorage();
  const timers = createFakeTimers();
  const confirmCalls = [];
  const cancelCalls = [];
  const messages = { success: [], info: [] };
  let confirmShouldReject = false;
  let cancelImpl = async id => ({
    id,
    package_name: '100元档',
    amount_fen: '8000',
    original_amount_fen: '10000',
    discount_amount_fen: '2000',
    promo_bonus_points: '0',
    promo_code: 'VIP2026',
    currency: 'CNY',
    points: '10000',
    bonus_points: '0',
    method: 'WECHAT',
    pricing_mode: 'PACKAGE',
    payment_state: 'CLOSED',
    credit_state: 'CANCELLED',
    created_at: new Date().toISOString(),
    expires_at: new Date(Date.now() + 600_000).toISOString(),
  });

  const unpaidOrder = {
    id: '95001',
    package_name: '100元档',
    amount_fen: '8000',
    original_amount_fen: '10000',
    discount_amount_fen: '2000',
    promo_bonus_points: '0',
    promo_code: 'VIP2026',
    currency: 'CNY',
    points: '10000',
    bonus_points: '0',
    method: 'WECHAT',
    pricing_mode: 'PACKAGE',
    payment_state: 'PENDING',
    credit_state: 'UNPAID',
    created_at: new Date().toISOString(),
    expires_at: new Date(Date.now() + 600_000).toISOString(),
  };

  let detailResponse = {
    order: unpaidOrder,
    instruction: { kind: 'QR', value: 'weixin://wxpay/bizpayurl?pr=cancel01' },
  };
  let detailCalls = 0;

  const props = vue.reactive({
    modelValue: false,
    initialId: '95001',
    frozen: false,
  });

  const { state, unmount } = setupComponent(
    'components/recharge-dialog.vue',
    {
      'element-plus': {
        ElMessage: {
          warning() {},
          error() {},
          success: msg => messages.success.push(typeof msg === 'string' ? msg : (msg?.message ?? '')),
          info: msg => messages.info.push(typeof msg === 'string' ? msg : (msg?.message ?? '')),
        },
        ElMessageBox: {
          confirm: async msg => {
            confirmCalls.push(msg);
            if (confirmShouldReject) throw new Error('cancel');
            return 'confirm';
          },
        },
      },
      '@/api/commerce/payment': {
        getRechargeOptions: async () => ({ enabled: true, promo_enabled: true, methods: ['WECHAT'], packages: [] }),
        checkoutRecharge: async () => ({}),
        cancelMyRecharge: async id => {
          cancelCalls.push(id);
          return cancelImpl(id);
        },
        getMyRecharge: async () => {
          detailCalls += 1;
          return detailResponse;
        },
        getMyRecharges: async () => ({ records: [], total: '0' }),
      },
    },
    {
      sessionStorage: storage.api,
      window: {
        setInterval: timers.setInterval,
        clearInterval: timers.clearInterval,
        setTimeout: timers.setTimeout,
        clearTimeout: timers.clearTimeout,
        location: { assign() {} },
      },
      document: { hidden: false },
      navigator: { userAgent: 'Mozilla/5.0' },
    },
    props,
    (event, val) => {
      if (event === 'update:modelValue') props.modelValue = val;
    }
  );

  const flushMicrotasks = async () => {
    for (let i = 0; i < 6; i++) await Promise.resolve();
  };

  props.modelValue = true;
  await vue.nextTick();
  await flushMicrotasks();

  assert.equal(state.canCancelOrder(state.started.value.order), true);

  // 1. 买家点取消确认框 -> 不调用接口
  confirmShouldReject = true;
  await state.cancelOrder(state.started.value.order);
  assert.equal(cancelCalls.length, 0);
  assert.match(confirmCalls[0], /释放已占用的优惠码/);

  // 2. 确认取消 -> 关单并更新为 CLOSED/CANCELLED（展示为已关闭而非已退款，且不生成退款工单进度）
  confirmShouldReject = false;
  await state.cancelOrder(state.started.value.order);
  assert.deepEqual(cancelCalls, ['95001']);
  assert.equal(state.started.value.order.payment_state, 'CLOSED');
  assert.equal(state.started.value.order.credit_state, 'CANCELLED');
  assert.equal(state.started.value.instruction, undefined);
  assert.equal(state.refundProgress.value, null);
  assert.equal(state.statusLabel(state.started.value.order), '已关闭');
  assert.equal(state.canCancelOrder(state.started.value.order), false);
  assert.match(messages.success[0], /优惠码已释放/);

  // 3. 渠道确认已付款返回 48205 -> 提示并自动刷新订单进入已到账同步
  state.started.value = { order: unpaidOrder };
  const callsBefore48205 = detailCalls;
  detailResponse = {
    order: { ...unpaidOrder, payment_state: 'PAID', credit_state: 'CREDITED' },
  };
  cancelImpl = async () => {
    throw new BladeBusinessError(48205, '订单状态冲突');
  };
  await state.cancelOrder(unpaidOrder);
  await flushMicrotasks();
  assert.equal(detailCalls, callsBefore48205 + 1);
  assert.equal(state.started.value.order.credit_state, 'CREDITED');
  assert.match(messages.info[0], /已完成支付|同步到账/);

  // 4. 模板关键契约核对（买家收银台 & 运营充值订单页）
  const dialogTpl = [
    read('src/views/commerce/components/recharge-dialog.vue'),
    read('src/views/commerce/components/recharge-promo-panel.vue'),
    read('src/views/commerce/components/recharge-cashier-panel.vue'),
  ].join('\n');
  for (const key of [
    'commerce.promo.checkout.toggleAdd',
    'commerce.promo.checkout.recalculating',
    'commerce.promo.checkout.goToHistoryAction',
    'commerce.promo.checkout.cancelOrderWithPromoAction',
    'commerce.promo.checkout.promoCodeSnapshotLabel',
    'commerce.recharge.closedNotice',
  ]) {
    assert.ok(dialogTpl.includes(key), `recharge-dialog 模板应引用 ${key}`);
  }
  const adminOrdersTpl = read('src/views/commerce/components/recharge-orders.vue');
  for (const field of ['promo_code', 'original_amount_fen', 'discount_amount_fen', 'promo_bonus_points']) {
    assert.ok(adminOrdersTpl.includes(field), `recharge-orders 模板应展示 ${field}`);
  }

  props.modelValue = false;
  await vue.nextTick();
  unmount();
});

// ---------- 8. 买家充值退款申请、撤销、通用工单进度与深链测试 (P1-FE-03) ----------

test('rechargePresentation 新增退款审核态、不可退原因映射与脱敏进度轴', () => {
  const mkOrder = overrides => ({
    id: '2001',
    package_name: '基础档',
    amount_fen: '1000',
    currency: 'CNY',
    points: '1000',
    method: 'ALIPAY',
    payment_state: 'PAID',
    credit_state: 'CREDITED',
    created_at: '2026-12-01T10:00:00Z',
    expires_at: '2026-12-01T10:15:00Z',
    bonus_points: '0',
    pricing_mode: 'PACKAGE',
    user_refundable: false,
    ...overrides,
  });

  // 1. 新增退款状态映射与双语词条校验
  for (const state of ['PENDING_REVIEW', 'REJECTED', 'CANCELLED']) {
    const statusKey = rechargePresentation.rechargeStatus(mkOrder({ refund_state: state }));
    assert.equal(statusKey, `refund-${state}`);
    assert.equal(typeof resolveLocaleKey(zhLocale, `commerce.recharge.status.${statusKey}`), 'string');
    assert.equal(typeof resolveLocaleKey(enLocale, `commerce.recharge.status.${statusKey}`), 'string');
  }

  // 2. 服务端 user_refund_disabled_reason 映射与未知码安全降级
  const reasonCodes = [
    'NOT_PAID',
    'MERCHANT_REFUND_DISABLED',
    'USER_REFUND_DISABLED',
    'WINDOW_EXPIRED',
    'ACTIVE_REFUND_EXISTS',
    'REJECTED_LIMIT_REACHED',
    'CANCEL_LIMIT_REACHED',
    'ACCOUNT_FROZEN',
    'CREDIT_PENDING_GRACE',
  ];
  for (const code of reasonCodes) {
    const key = rechargePresentation.getUserRefundDisabledReasonKey(code);
    assert.equal(key, `commerce.recharge.userDisabledReason.${code}`);
    assert.equal(typeof resolveLocaleKey(zhLocale, key), 'string');
    assert.equal(typeof resolveLocaleKey(enLocale, key), 'string');
  }
  assert.equal(rechargePresentation.getUserRefundDisabledReasonKey(''), '');
  assert.equal(
    rechargePresentation.getUserRefundDisabledReasonKey('INTERNAL_SECRET_REASON'),
    'commerce.recharge.userDisabledReason.USER_REFUND_DISABLED'
  );

  // 3. 常规已到账单无退款进度且展示到账成功态
  const creditedOrder = mkOrder();
  assert.equal(rechargePresentation.buildUserRefundProgress(creditedOrder), null);
  assert.equal(rechargePresentation.isUserRechargeCreditedView(creditedOrder), true);
  assert.equal(rechargePresentation.canCancelUserRefundTicket(creditedOrder), false);

  // 3.1 未支付与已关闭订单（含 CLOSED/CANCELLED）绝不生成退款工单进度
  for (const nonPaidOrder of [
    mkOrder({ payment_state: 'CLOSED', credit_state: 'CANCELLED' }),
    mkOrder({ payment_state: 'PENDING', credit_state: 'UNPAID' }),
    mkOrder({ payment_state: 'CREATED', credit_state: 'UNPAID' }),
    mkOrder({ payment_state: 'UNKNOWN', credit_state: 'UNPAID' }),
  ]) {
    assert.equal(rechargePresentation.buildUserRefundProgress(nonPaidOrder), null);
    assert.equal(rechargePresentation.isUserRechargeCreditedView(nonPaidOrder), false);
    assert.equal(rechargePresentation.canCancelUserRefundTicket(nonPaidOrder), false);
  }
  assert.equal(typeof resolveLocaleKey(zhLocale, 'commerce.recharge.closedNotice'), 'string');
  assert.equal(typeof resolveLocaleKey(enLocale, 'commerce.recharge.closedNotice'), 'string');

  // 4. PENDING_REVIEW 工单可撤销且处于 4 步审核中
  const pendingReviewOrder = mkOrder({
    refund_state: 'PENDING_REVIEW',
    user_refund_ticket: {
      id: '91001',
      state: 'PENDING_REVIEW',
      reason: '充值档位选错',
      revision: '1',
      created_at: '2026-12-02T08:00:00Z',
    },
  });
  assert.equal(rechargePresentation.canCancelUserRefundTicket(pendingReviewOrder), true);
  assert.equal(rechargePresentation.isUserRechargeCreditedView(pendingReviewOrder), false);
  const pendingSteps = rechargePresentation.buildUserRefundProgress(pendingReviewOrder);
  assert.deepEqual(
    JSON.parse(JSON.stringify(pendingSteps.map(s => [s.key, s.status]))),
    [
      ['submitted', 'finish'],
      ['reviewing', 'process'],
      ['processing', 'wait'],
      ['succeeded', 'wait'],
    ]
  );

  // 5. 内部态 NEEDS_REVIEW / UNKNOWN / RESTORE_PENDING 统一脱敏收敛为审核通过退款中
  for (const internalState of ['PENDING', 'UNKNOWN', 'NEEDS_REVIEW', 'RESTORE_PENDING']) {
    const steps = rechargePresentation.buildUserRefundProgress(
      mkOrder({
        refund_state: internalState,
        user_refund_ticket: {
          id: '91002',
          state: internalState,
          reason: '测试',
          revision: '2',
          created_at: '2026-12-02T08:00:00Z',
          reviewed_at: '2026-12-02T09:00:00Z',
        },
      })
    );
    assert.deepEqual(
      JSON.parse(JSON.stringify(steps.map(s => [s.key, s.status]))),
      [
        ['submitted', 'finish'],
        ['reviewing', 'finish'],
        ['processing', 'process'],
        ['succeeded', 'wait'],
      ]
    );
  }

  // 6. REJECTED / CANCELLED / SUCCEEDED 分支及全部步骤词条存在
  const rejectedSteps = rechargePresentation.buildUserRefundProgress(
    mkOrder({
      refund_state: 'REJECTED',
      user_refund_ticket: {
        id: '91003',
        state: 'REJECTED',
        reason: '误充值',
        review_note: '积分已消费兑换卡密',
        revision: '2',
        created_at: '2026-12-02T08:00:00Z',
        reviewed_at: '2026-12-02T09:00:00Z',
      },
    })
  );
  assert.deepEqual(
    JSON.parse(JSON.stringify(rejectedSteps.map(s => [s.key, s.status]))),
    [
      ['submitted', 'finish'],
      ['reviewing', 'finish'],
      ['rejected', 'error'],
    ]
  );
  assert.equal(rechargePresentation.canCancelUserRefundTicket(mkOrder({
    refund_state: 'REJECTED',
    user_refund_ticket: { id: '91003', state: 'REJECTED', reason: 'x', revision: '2', created_at: '' },
  })), false);

  const cancelledSteps = rechargePresentation.buildUserRefundProgress(
    mkOrder({
      refund_state: 'CANCELLED',
      user_refund_ticket: {
        id: '91004',
        state: 'CANCELLED',
        reason: '误操作',
        revision: '2',
        created_at: '2026-12-02T08:00:00Z',
        cancelled_at: '2026-12-02T08:05:00Z',
      },
    })
  );
  assert.deepEqual(
    JSON.parse(JSON.stringify(cancelledSteps.map(s => [s.key, s.status]))),
    [
      ['submitted', 'finish'],
      ['cancelled', 'finish'],
    ]
  );

  const succeededSteps = rechargePresentation.buildUserRefundProgress(
    mkOrder({
      credit_state: 'CANCELLED',
      refund_state: 'SUCCEEDED',
      user_refund_ticket: {
        id: '91005',
        state: 'SUCCEEDED',
        reason: '申请退款',
        revision: '3',
        created_at: '2026-12-02T08:00:00Z',
        reviewed_at: '2026-12-02T09:00:00Z',
        refunded_at: '2026-12-02T09:01:00Z',
      },
    })
  );
  assert.deepEqual(
    JSON.parse(JSON.stringify(succeededSteps.map(s => [s.key, s.status]))),
    [
      ['submitted', 'finish'],
      ['reviewing', 'finish'],
      ['processing', 'finish'],
      ['succeeded', 'finish'],
    ]
  );

  // 6.1 已支付 CREDIT_PAUSE 退款完成（无 refund_state 时以 PAID + CANCELLED 兜底）仍正常展示 4 步进度
  const paidPausedRefundSteps = rechargePresentation.buildUserRefundProgress(
    mkOrder({
      payment_state: 'PAID',
      credit_state: 'CANCELLED',
      refund_state: undefined,
    })
  );
  assert.deepEqual(
    JSON.parse(JSON.stringify(paidPausedRefundSteps.map(s => [s.key, s.status]))),
    [
      ['submitted', 'finish'],
      ['reviewing', 'finish'],
      ['processing', 'finish'],
      ['succeeded', 'finish'],
    ]
  );

  for (const step of [...pendingSteps, ...rejectedSteps, ...cancelledSteps, ...succeededSteps]) {
    assert.equal(typeof resolveLocaleKey(zhLocale, step.labelKey), 'string');
    assert.equal(typeof resolveLocaleKey(enLocale, step.labelKey), 'string');
  }
});

test('payment.ts applyMyRefund 透传 Idempotency-Key 且 cancelMyRefund 路径与载荷符合契约', async () => {
  const posts = [];
  const paymentApi = evaluate(read('src/api/commerce/payment.ts'), {
    '@/axios': {
      default: {
        get: async () => ({ data: { data: null } }),
        post: async (url, body, cfg) => {
          posts.push({ url, body, cfg });
          return { data: { data: body } };
        },
      },
    },
  });

  await paymentApi.applyMyRefund({
    recharge_id: '3001',
    request_id: 'user-refund-req-0001',
    reason: '买错了套餐',
  });
  await paymentApi.cancelMyRefund({ id: '91001', revision: '1' });

  assert.equal(posts.length, 2);
  assert.equal(posts[0].url, '/blade-commerce/me/recharge/refund');
  assert.deepEqual(JSON.parse(JSON.stringify(posts[0].body)), {
    recharge_id: '3001',
    request_id: 'user-refund-req-0001',
    reason: '买错了套餐',
  });
  assert.deepEqual(JSON.parse(JSON.stringify(posts[0].cfg)), {
    meta: { silentError: true },
    headers: { 'Idempotency-Key': 'user-refund-req-0001' },
  });

  assert.equal(posts[1].url, '/blade-commerce/me/recharge/refund/cancel');
  assert.deepEqual(JSON.parse(JSON.stringify(posts[1].body)), {
    id: '91001',
    revision: '1',
  });
  assert.deepEqual(JSON.parse(JSON.stringify(posts[1].cfg)), { meta: { silentError: true } });
});

test('recharge-dialog 支持买家退款申请 sessionStorage 幂等保护、撤销确认、并发冲突刷新与视图脱敏', async () => {
  const storage = createMemoryStorage();
  const timers = createFakeTimers();
  const emitted = [];
  const applyCalls = [];
  const cancelCalls = [];
  let confirmResult = true;
  let applyMode = 'timeout';
  let cancelMode = 'success';

  let currentOrder = {
    id: '55001',
    package_name: '百元档',
    amount_fen: '10000',
    currency: 'CNY',
    points: '10000',
    bonus_points: '0',
    pricing_mode: 'PACKAGE',
    method: 'ALIPAY',
    payment_state: 'PAID',
    credit_state: 'CREDITED',
    created_at: '2026-12-03T10:00:00Z',
    expires_at: '2026-12-03T10:15:00Z',
    paid_at: '2026-12-03T10:01:00Z',
    user_refundable: true,
  };

  const props = vue.reactive({
    modelValue: true,
    initialId: '55001',
    frozen: false,
    availablePoints: '10000',
  });

  const flushMicrotasks = async () => {
    for (let i = 0; i < 6; i++) await Promise.resolve();
  };

  const { state, unmount } = setupComponent(
    'components/recharge-dialog.vue',
    {
      'element-plus': {
        ElMessage: { warning() {}, success() {}, error() {} },
        ElMessageBox: {
          confirm: async () => {
            if (!confirmResult) throw new Error('cancel');
            return 'confirm';
          },
        },
      },
      '@/api/commerce/payment': {
        getRechargeOptions: async () => ({ enabled: true, methods: ['ALIPAY'], packages: [] }),
        checkoutRecharge: async () => ({}),
        getMyRecharge: async () => ({ order: currentOrder }),
        getMyRecharges: async () => ({ records: [currentOrder], total: '1' }),
        applyMyRefund: async payload => {
          applyCalls.push(payload);
          if (applyMode === 'timeout') throw new Error('network timeout');
          if (applyMode === 'deterministic') throw new BladeBusinessError(48230, '已超过 30 天可申请退款期限');
          currentOrder = {
            ...currentOrder,
            refund_state: 'PENDING_REVIEW',
            user_refundable: false,
            user_refund_disabled_reason: 'ACTIVE_REFUND_EXISTS',
            user_refund_ticket: {
              id: '99001',
              state: 'PENDING_REVIEW',
              reason: payload.reason,
              revision: '1',
              created_at: '2026-12-03T11:00:00Z',
            },
          };
          return currentOrder.user_refund_ticket;
        },
        cancelMyRefund: async payload => {
          cancelCalls.push(payload);
          if (cancelMode === 'conflict') {
            currentOrder = {
              ...currentOrder,
              refund_state: 'REJECTED',
              user_refundable: false,
              user_refund_disabled_reason: 'REJECTED_LIMIT_REACHED',
              user_refund_ticket: {
                id: '99001',
                state: 'REJECTED',
                reason: '误充值',
                review_note: '已消费卡密不支持退款',
                revision: '2',
                created_at: '2026-12-03T11:00:00Z',
                reviewed_at: '2026-12-03T11:05:00Z',
              },
            };
            throw new BladeBusinessError(48232, '该退款申请已被处理');
          }
          currentOrder = {
            ...currentOrder,
            refund_state: 'CANCELLED',
            user_refundable: true,
            user_refund_ticket: {
              id: '99001',
              state: 'CANCELLED',
              reason: '误充值',
              revision: '2',
              created_at: '2026-12-03T11:00:00Z',
              cancelled_at: '2026-12-03T11:02:00Z',
            },
          };
          return currentOrder.user_refund_ticket;
        },
      },
    },
    {
      sessionStorage: storage.api,
      window: { setInterval: timers.setInterval, clearInterval: timers.clearInterval, location: { assign() {} } },
      document: { hidden: false },
      navigator: { userAgent: 'Mozilla/5.0' },
      crypto: { randomUUID: () => 'buyer-refund-uuid-0001' },
    },
    props,
    (event, ...args) => emitted.push({ event, args })
  );

  await vue.nextTick();
  await flushMicrotasks();

  assert.equal(state.started.value.order.id, '55001');
  assert.equal(state.isCredited.value, true);

  // 1. 打开退款弹窗并提交 -> 断网超时保留 sessionStorage + request_id
  state.openRefundDialog(state.started.value.order);
  assert.equal(state.refundDialogOpen.value, true);
  state.refundDraft.value.reason = '  误充值想退款  ';
  await state.submitUserRefund();
  await flushMicrotasks();

  assert.equal(applyCalls.length, 1);
  assert.equal(applyCalls[0].request_id, 'buyer-refund-uuid-0001');
  assert.equal(applyCalls[0].reason, '误充值想退款');
  assert.equal(storage.store.size, 1);
  assert.equal(state.refundDraft.value.request_id, 'buyer-refund-uuid-0001');
  assert.match(state.refundError.value, /暂未确认|重复/);

  // 2. 重新打开弹窗自动恢复未确认的 request_id，原样重试成功 -> 清理 sessionStorage 并触发 refundUpdated
  state.refundDialogOpen.value = false;
  state.openRefundDialog(state.started.value.order);
  assert.equal(state.refundDraft.value.request_id, 'buyer-refund-uuid-0001');
  assert.equal(state.refundDraft.value.reason, '误充值想退款');

  applyMode = 'success';
  await state.submitUserRefund();
  await flushMicrotasks();

  assert.equal(applyCalls.length, 2);
  assert.equal(applyCalls[1].request_id, 'buyer-refund-uuid-0001');
  assert.equal(storage.store.size, 0);
  assert.equal(state.refundDialogOpen.value, false);
  assert.ok(emitted.some(item => item.event === 'refundUpdated'));
  assert.equal(state.started.value.order.refund_state, 'PENDING_REVIEW');
  assert.equal(state.canCancelRefund.value, true);
  assert.equal(state.isCredited.value, false);

  // 3. 取消确认弹窗点取消 -> 不发撤销请求
  confirmResult = false;
  await state.cancelRefund(state.started.value.order);
  assert.equal(cancelCalls.length, 0);

  // 4. 确认撤销 -> 调用 cancelMyRefund 并刷新订单与触发 refundUpdated
  confirmResult = true;
  const refundUpdatedCountBeforeCancel = emitted.filter(item => item.event === 'refundUpdated').length;
  await state.cancelRefund(state.started.value.order);
  await flushMicrotasks();
  assert.equal(cancelCalls.length, 1);
  assert.deepEqual(JSON.parse(JSON.stringify(cancelCalls[0])), { id: '99001', revision: '1' });
  assert.equal(
    emitted.filter(item => item.event === 'refundUpdated').length,
    refundUpdatedCountBeforeCancel + 1
  );
  assert.equal(state.started.value.order.refund_state, 'CANCELLED');
  assert.equal(state.canCancelRefund.value, false);

  // 5. 确定性业务错误（如 48230 超 30 天）自动清理 sessionStorage 防止锁死
  applyMode = 'deterministic';
  state.openRefundDialog(state.started.value.order);
  state.refundDraft.value.reason = '再次申请';
  await state.submitUserRefund();
  await flushMicrotasks();
  assert.equal(storage.store.size, 0);
  assert.equal(state.refundDraft.value.request_id, '');
  assert.match(state.refundError.value, /30 天/);

  // 6. 并发冲突（48232）撤销时自动刷新为最新 REJECTED 状态与不可退提示
  currentOrder = {
    ...currentOrder,
    refund_state: 'PENDING_REVIEW',
    user_refundable: false,
    user_refund_ticket: {
      id: '99001',
      state: 'PENDING_REVIEW',
      reason: '误充值',
      revision: '1',
      created_at: '2026-12-03T11:00:00Z',
    },
  };
  await state.refreshDetail(false);
  cancelMode = 'conflict';
  await state.cancelRefund(state.started.value.order);
  await flushMicrotasks();
  assert.equal(state.started.value.order.refund_state, 'REJECTED');
  assert.equal(state.detailDisabledReasonKey.value, 'commerce.recharge.userDisabledReason.REJECTED_LIMIT_REACHED');

  // 7. 模板契约校验：严禁裸 el-dialog/el-drawer、禁止三层嵌套弹窗、退款抽屉强制 <detail-drawer size="sm">、严禁暴露商户/通道/缺口字段
  const dialogTemplate = read('src/views/commerce/components/recharge-dialog.vue');
  const cashierTemplate = read('src/views/commerce/components/recharge-cashier-panel.vue');
  const historyTemplate = read('src/views/commerce/components/recharge-history-panel.vue');
  const refundDrawerTemplate = read('src/views/commerce/components/recharge-refund-drawer.vue');
  const offerPickerTemplate = read('src/views/commerce/components/recharge-offer-picker.vue');
  const methodPickerTemplate = read('src/views/commerce/components/recharge-method-picker.vue');
  const promoPanelTemplate = read('src/views/commerce/components/recharge-promo-panel.vue');
  const allBuyerTemplates = [
    dialogTemplate,
    cashierTemplate,
    historyTemplate,
    refundDrawerTemplate,
    offerPickerTemplate,
    methodPickerTemplate,
    promoPanelTemplate,
  ].join('\n');
  assert.equal(/<el-dialog\b|<el-drawer\b/i.test(allBuyerTemplates), false);
  assert.equal((dialogTemplate.match(/<app-dialog\b/gi) ?? []).length, 1);
  assert.match(dialogTemplate, /<app-dialog[\s\S]*:dirty="dialogDirty"/);
  assert.match(refundDrawerTemplate, /<detail-drawer[\s\S]*size="sm"/);
  for (const key of [
    'commerce.recharge.userRefund.applyButton',
    'commerce.recharge.userRefund.cancelButton',
    'commerce.recharge.userRefund.dialogTitle',
    'commerce.recharge.userRefund.neutralNotice',
    'commerce.recharge.userRefund.progressTitle',
    'commerce.recharge.userRefund.reviewNoteLabel',
  ]) {
    assert.ok(allBuyerTemplates.includes(`t('${key}')`), `买家充值组件应引用 ${key}`);
  }
  for (const forbidden of [
    'merchant_id',
    'merchant_order_no',
    'merchant_refund_no',
    'channel_trade_no',
    'channel_refund_no',
    'shortfall_points',
  ]) {
    assert.equal(allBuyerTemplates.includes(forbidden), false, `买家组件绝不可包含敏感字段 ${forbidden}`);
  }

  props.modelValue = false;
  await vue.nextTick();
  unmount();
});

test('my-assets 响应 ?recharge_id=<id> 深链自动打开订单详情并在关闭时清理查询参数', async () => {
  const replaceCalls = [];
  const route = vue.reactive({ query: { recharge_id: '889900' } });
  const { state } = setupComponent('my-assets.vue', {
    'vue-router': {
      useRouter: () => ({
        push() {},
        replace: payload => {
          replaceCalls.push(payload.query);
          route.query = { ...payload.query };
        },
      }),
      useRoute: () => route,
    },
    '@/store/user': { useUserStore: () => ({ permission: { 'commerce:me:recharge': true } }) },
    '@/api/commerce/payment': {
      getMyRecharges: async () => ({ records: [], total: '0', current: 1, size: 10 }),
      cancelMyRecharge: async () => ({}),
      applyMyRefund: async () => ({}),
      cancelMyRefund: async () => ({}),
    },
    '@/api/commerce/selfService': {
      getMyAsset: async () => ({ id: '1', available: '500', status: 1 }),
      getMyEntries: async () => ({ records: [], total: 0 }),
    },
  });

  assert.equal(state.activeRechargeId.value, '889900');
  assert.equal(state.rechargeOpen.value, true);

  state.rechargeOpen.value = false;
  await vue.nextTick();
  assert.equal(state.activeRechargeId.value, undefined);
  assert.equal(Object.hasOwn(replaceCalls.at(-1), 'recharge_id'), false);

  // 非法 recharge_id 不会误打开弹窗
  route.query = { recharge_id: 'invalid-id' };
  await vue.nextTick();
  assert.equal(state.rechargeOpen.value, false);
  assert.equal(state.activeRechargeId.value, undefined);

  // my-assets 模板监听 refund-updated 同步刷新余额与流水
  const assetsTemplate = read('src/views/commerce/my-assets.vue');
  assert.match(assetsTemplate, /@refund-updated="reload"/);
});

// ---------- 9. 易支付 V1 退款解禁、MANUAL_CONFIRM 人工核实与 EPAY_V2 回归测试 (REQ-2026-043) ----------

test('REQ-2026-043: MANUAL_CONFIRM 运营态 warning、买家端脱敏及 resolveManualRefund API 契约', async () => {
  assert.equal(rechargePresentation.refundStateTagType('MANUAL_CONFIRM'), 'warning');
  assert.equal(
    rechargePresentation.refundStateLabelKey('MANUAL_CONFIRM'),
    'commerce.recharge.status.refund-MANUAL_CONFIRM'
  );
  assert.equal(
    resolveLocaleKey(zhLocale, 'commerce.recharge.status.refund-MANUAL_CONFIRM'),
    '待人工核实'
  );
  assert.equal(
    typeof resolveLocaleKey(enLocale, 'commerce.recharge.status.refund-MANUAL_CONFIRM'),
    'string'
  );

  const manualOrder = {
    id: '2026043',
    package_name: '基础档',
    amount_fen: '1000',
    currency: 'CNY',
    points: '1000',
    method: 'ALIPAY',
    payment_state: 'PAID',
    credit_state: 'CREDITED',
    refund_state: 'MANUAL_CONFIRM',
    created_at: '2026-12-05T08:00:00Z',
    expires_at: '2026-12-05T08:15:00Z',
    bonus_points: '0',
    pricing_mode: 'PACKAGE',
    user_refundable: false,
    user_refund_ticket: {
      id: '92001',
      state: 'MANUAL_CONFIRM',
      reason: '充值错误',
      revision: '2',
      created_at: '2026-12-05T08:05:00Z',
      reviewed_at: '2026-12-05T08:06:00Z',
    },
  };
  assert.equal(rechargePresentation.rechargeStatus(manualOrder), 'refund-MANUAL_CONFIRM');
  assert.equal(rechargePresentation.buyerRechargeStatus(manualOrder), 'refund-PENDING');
  assert.equal(rechargePresentation.canCancelUserRefundTicket(manualOrder), false);
  assert.equal(rechargePresentation.isUserRechargeCreditedView(manualOrder), false);
  const steps = rechargePresentation.buildUserRefundProgress(manualOrder);
  assert.deepEqual(
    JSON.parse(JSON.stringify(steps.map(s => [s.key, s.status, s.labelKey]))),
    [
      ['submitted', 'finish', 'commerce.recharge.userRefund.stepSubmitted'],
      ['reviewing', 'finish', 'commerce.recharge.userRefund.stepReviewing'],
      ['processing', 'process', 'commerce.recharge.userRefund.stepApprovedProcessing'],
      ['succeeded', 'wait', 'commerce.recharge.userRefund.stepSucceeded'],
    ]
  );

  // resolveManualRefund 请求路径与载荷契约
  const posts = [];
  const paymentApi = evaluate(read('src/api/commerce/payment.ts'), {
    '@/axios': {
      default: {
        get: async () => ({ data: { data: null } }),
        post: async (url, body, cfg) => {
          posts.push({ url, body, cfg });
          return { data: { data: { id: body.id, state: 'SUCCEEDED' } } };
        },
      },
    },
  });
  await paymentApi.resolveManualRefund({
    id: '92001',
    revision: '2',
    outcome: 'CONFIRMED_SUCCEEDED',
    note: '已在易支付商户后台核实原路退回',
    channel_refund_no: 'EP-REF-001',
  });
  assert.equal(posts.length, 1);
  assert.equal(posts[0].url, '/blade-commerce/payment/refund/manual-resolve');
  assert.deepEqual(JSON.parse(JSON.stringify(posts[0].body)), {
    id: '92001',
    revision: '2',
    outcome: 'CONFIRMED_SUCCEEDED',
    note: '已在易支付商户后台核实原路退回',
    channel_refund_no: 'EP-REF-001',
  });
  assert.deepEqual(JSON.parse(JSON.stringify(posts[0].cfg)), { meta: { silentError: true } });
});

test('REQ-2026-043: 商户抽屉与行内启停解禁 EPAY 退款开关、支持 EPAY_V2 与路由绑定及订单页角标同步', async () => {
  // 1. payment-merchant-drawer 支持 EPAY V1 开关保存与 EPAY_V2 RSA 表单
  const savedPayloads = [];
  const drawerProps = vue.reactive({
    modelValue: true,
    merchant: {
      id: '10',
      channel: 'EPAY',
      merchant_ref: '1001',
      app_ref: 'hash',
      gateway_url: 'https://pay.example.com',
      notify_url: '',
      name: 'V1 商户',
      enabled: true,
      revision: '2',
      credential_configured: true,
      credential_version: '1',
      wap_enabled: false,
      identity_locked: false,
      allow_refund: true,
      allow_user_refund: true,
    },
    initialChannel: 'ALIPAY',
    notifyOrigin: 'https://api.example.com',
    encryptionReady: true,
    reloadRequired: false,
  });
  const { state: drawer } = setupComponent(
    'components/payment-merchant-drawer.vue',
    {
      '../adminSupport': { versionConflict: () => false },
      '@/api/commerce/payment': {
        savePaymentMerchant: async payload => {
          savedPayloads.push(payload);
          return { ...payload, id: payload.id || '99', revision: '3' };
        },
      },
    },
    {},
    drawerProps
  );
  assert.equal(drawer.draft.value.allow_refund, true);
  assert.equal(drawer.draft.value.allow_user_refund, true);
  drawer.formRef.value = { validate: async () => true, clearValidate() {} };
  await drawer.handleSubmit();
  assert.equal(savedPayloads[0].allow_refund, true);
  assert.equal(savedPayloads[0].allow_user_refund, true);

  drawerProps.merchant = null;
  drawerProps.initialChannel = 'EPAY_V2';
  await vue.nextTick();
  assert.equal(drawer.draft.value.channel, 'EPAY_V2');
  assert.equal(drawer.draft.value.allow_refund, false);
  assert.deepEqual(Array.from(drawer.credentialFields.value), ['private_key', 'public_key']);

  // 2. payment-configuration 行内启停透传 EPAY allow_refund / allow_user_refund
  const togglePayloads = [];
  const { state: cfg } = setupComponent(
    'components/payment-configuration.vue',
    {
      '../adminSupport': { versionConflict: () => false },
      '@/store/user': { useUserStore: () => ({ permission: { 'commerce:payment:settings:edit': true } }) },
      '@/api/commerce/payment': {
        getPaymentSettings: async () => ({
          enabled: true,
          revision: '1',
          merchants: [],
          bindings: [],
          packages: [],
          addresses: { notify_origin: '', return_url: '', revision: '0' },
          encryption_ready: true,
          readiness_issues: [],
          custom_policy: { enabled: false },
        }),
        savePaymentMerchant: async payload => {
          togglePayloads.push(payload);
          return payload;
        },
        savePaymentSettings: async payload => payload,
        deletePaymentMerchant: async payload => payload,
        testPaymentMerchant: async payload => payload,
      },
    },
    {}
  );
  await cfg.load();
  const epayMerchant = {
    id: '10',
    channel: 'EPAY',
    merchant_ref: '1001',
    app_ref: 'hash',
    gateway_url: 'https://pay.example.com',
    notify_url: '',
    name: 'V1 商户',
    enabled: true,
    revision: '3',
    credential_configured: true,
    credential_version: '1',
    wap_enabled: false,
    identity_locked: false,
    allow_refund: true,
    allow_user_refund: true,
  };
  cfg.settings.value.merchants = [epayMerchant];
  await cfg.handleToggleMerchantEnabled(epayMerchant, false);
  assert.equal(togglePayloads[0].allow_refund, true);
  assert.equal(togglePayloads[0].allow_user_refund, true);

  // 3. orders.vue 预取并同步 manual_confirm_count 角标（且携带 silentError=true 静默标志）
  const reviewPrefetchCalls = [];
  const { state: orders } = setupComponent('orders.vue', {
    './adminSupport': { useCommerceAction: () => vue.ref(true) },
    '@/store/user': {
      useUserStore: () => ({
        permission: {
          'commerce:payment:recharge:view': true,
          'commerce:payment:refund': true,
        },
      }),
    },
    '@/api/commerce/payment': {
      listRefundReviews: async (...args) => {
        reviewPrefetchCalls.push(args);
        return {
          records: [],
          total: '0',
          current: 1,
          size: 1,
          pending_count: 1,
          manual_confirm_count: 3,
        };
      },
    },
  });
  await orders.loadPendingReviewCount();
  assert.equal(orders.pendingReviewCount.value, 1);
  assert.equal(orders.manualConfirmCount.value, 3);
  assert.equal(reviewPrefetchCalls[0][3], true);
  const ordersTemplate = read('src/views/commerce/orders.vue');
  assert.match(ordersTemplate, /@update:manual-confirm-count/);
});

test('Ticket 06: 商城头部直达充值入口、dialogDirty 护栏、HTTP 剪贴板兜底与预览复用', async () => {
  // 1. shop.vue 积分胶囊包含直达充值入口
  const shopTemplate = read('src/views/commerce/shop.vue');
  assert.match(
    shopTemplate,
    /class="balance-pill__actions"[\s\S]*v-if="canRecharge"[\s\S]*@click="openRecharge"[\s\S]*commerce\.recharge\.pay/
  );

  // 2. HTTP/HTTPS 剪贴板统一复用 @/utils/clipboard
  const detailDrawerSrc = read('src/views/commerce/components/order-detail-drawer.vue');
  const dialogSrc = read('src/views/commerce/components/recharge-dialog.vue');
  const previewSrc = read('src/views/commerce/components/payment-buyer-preview.vue');
  const selfServiceSrc = read('src/views/commerce/selfServicePresentation.ts');
  assert.match(detailDrawerSrc, /from '@\/utils\/clipboard'/);
  assert.match(dialogSrc, /from '@\/utils\/clipboard'/);
  assert.equal(selfServiceSrc.includes('navigator.clipboard'), false);
  assert.match(previewSrc, /RechargeOfferPicker/);
  assert.match(previewSrc, /RechargeMethodPicker/);

  // 3. recharge-dialog dialogDirty 关闭护栏行为校验
  const storage = createMemoryStorage();
  const timers = createFakeTimers();
  let orderState = 'PENDING';
  let creditState = 'UNPAID';
  const props = vue.reactive({
    modelValue: false,
    initialId: undefined,
    frozen: false,
    availablePoints: '0',
  });
  const { state, unmount } = setupComponent(
    'components/recharge-dialog.vue',
    {
      '@/api/commerce/payment': {
        getRechargeOptions: async () => ({
          enabled: true,
          promo_enabled: true,
          methods: ['WECHAT'],
          packages: [
            {
              id: '101',
              name: '入门档',
              amount_fen: '1000',
              points: '1000',
              sort: 1,
              enabled: true,
              revision: '1',
              badge: '',
            },
          ],
          custom_policy: {
            enabled: true,
            points_per_yuan: '100',
            min_amount_fen: '100',
            max_amount_fen: '50000',
            integer_yuan_only: true,
            apply_tier_bonus: false,
            quick_amounts_fen: ['1000'],
            revision: '1',
          },
        }),
        checkoutRecharge: async () => ({
          order: {
            id: '777001',
            package_name: '入门档',
            amount_fen: '1000',
            currency: 'CNY',
            points: '1000',
            bonus_points: '0',
            method: 'WECHAT',
            pricing_mode: 'PACKAGE',
            payment_state: orderState,
            credit_state: creditState,
            created_at: new Date().toISOString(),
            expires_at: new Date(Date.now() + 600_000).toISOString(),
          },
          instruction: { kind: 'QR', value: 'weixin://wxpay/bizpayurl?pr=dirty01' },
        }),
        getMyRecharge: async () => ({
          order: {
            id: '777001',
            package_name: '入门档',
            amount_fen: '1000',
            currency: 'CNY',
            points: '1000',
            bonus_points: '0',
            method: 'WECHAT',
            pricing_mode: 'PACKAGE',
            payment_state: orderState,
            credit_state: creditState,
            created_at: new Date().toISOString(),
            expires_at: new Date(Date.now() + 600_000).toISOString(),
          },
        }),
        getMyRecharges: async () => ({ records: [], total: '0' }),
      },
    },
    {
      sessionStorage: storage.api,
      window: {
        setInterval: timers.setInterval,
        clearInterval: timers.clearInterval,
        setTimeout: timers.setTimeout,
        clearTimeout: timers.clearTimeout,
        location: { assign() {} },
      },
      document: { hidden: false },
      navigator: { userAgent: 'Mozilla/5.0' },
      crypto: { randomUUID: () => 'dirty-guard-req-0001' },
    },
    props,
    (event, val) => {
      if (event === 'update:modelValue') props.modelValue = val;
    }
  );

  const flushMicrotasks = async () => {
    for (let i = 0; i < 6; i++) await Promise.resolve();
  };

  props.modelValue = true;
  await vue.nextTick();
  await flushMicrotasks();

  // 初始浏览档位未输入：不应触发脏关闭拦截
  assert.equal(state.dialogDirty.value, false);

  // 切到自定义金额并输入内容：触发脏保护
  state.selectOffer('CUSTOM');
  state.customYuanInput.value = '88';
  assert.equal(state.dialogDirty.value, true);

  // 切回套餐档位但输入优惠码：仍受脏保护
  state.selectOffer('101');
  state.promoInput.value = 'SAVE10';
  assert.equal(state.dialogDirty.value, true);

  // 清空优惠码恢复干净态，提交后进入待支付收银台：开启离开提醒
  state.promoInput.value = '';
  assert.equal(state.dialogDirty.value, false);
  state.confirm();
  await flushMicrotasks();
  assert.equal(state.dialogDirty.value, true);

  // 切到历史记录 tab 不阻塞关闭；切回且订单已到账后解除保护
  state.switchTab('history');
  assert.equal(state.dialogDirty.value, false);
  state.switchTab('checkout');
  orderState = 'PAID';
  creditState = 'CREDITED';
  await state.refreshDetail(false);
  assert.equal(state.dialogDirty.value, false);

  props.modelValue = false;
  await vue.nextTick();
  unmount();
});

test('recharge-offer-picker 仅自定义金额时直出输入框且防御性同步选中态，共存时保留方案切换并移除冗余角标', async () => {
  const customPolicy = {
    enabled: true,
    points_per_yuan: '1',
    min_amount_fen: '100',
    max_amount_fen: '500000',
    integer_yuan_only: true,
    apply_tier_bonus: true,
    quick_amounts_fen: ['2000', '5000', '10000'],
    revision: '2',
  };
  const baseQuote = {
    valid: false,
    errorKey: 'commerce.recharge.customAmountRequired',
    amountFen: '',
    basePoints: '0',
    bonusPoints: '0',
    bonusPercent: 0,
    matchedPackageName: '',
    totalPoints: '0',
  };
  const pkg = {
    id: '101',
    name: '测试充值',
    amount_fen: '100',
    points: '1',
    sort: 0,
    enabled: true,
    revision: '2',
    badge: '',
  };

  // 1. 仅自定义金额模式（packages 为空、customPolicy.enabled 为 true）
  const emitted = [];
  const props = vue.reactive({
    packages: [],
    packageBonuses: {},
    customPolicy,
    selectedKey: '',
    customSelectionKey: 'CUSTOM',
    customYuan: '',
    customQuote: baseQuote,
    customRangeLabel: '单笔范围 ¥1.00 – ¥5000.00',
    customInputPlaceholder: '输入金额，范围 ¥1.00 – ¥5000.00',
    customBonusHeadline: '',
    baseRateText: '基础汇率 ¥1 = 1 积分',
    quickAmounts: ['2000', '5000'],
    columns: 2,
    compactMobile: false,
    inputSize: 'default',
    emptyText: '',
  });
  const { state, unmount } = setupComponent(
    'components/recharge-offer-picker.vue',
    {},
    {},
    props,
    (event, ...args) => {
      emitted.push([event, ...args]);
    }
  );

  assert.equal(state.isCustomOnly.value, true);
  assert.equal(state.showOfferGrid.value, false);
  assert.equal(state.isCustomSelected.value, true);
  assert.equal(state.showCustomPanel.value, true);
  assert.equal(state.showCustomPanelHeader.value, true);

  // 即使父组件 selectedKey 暂为空，输入金额或点击快捷胶囊也会自动先 emit selectOffer('CUSTOM')
  state.handleCustomYuanUpdate('50');
  state.handleApplyQuickAmount('2000');
  assert.deepEqual(emitted, [
    ['selectOffer', 'CUSTOM'],
    ['update:customYuan', '50'],
    ['selectOffer', 'CUSTOM'],
    ['applyQuickAmount', '2000'],
  ]);

  // 2. 固定档位 + 自定义金额共存模式
  props.packages = [pkg];
  props.selectedKey = '101';
  await vue.nextTick();
  assert.equal(state.isCustomOnly.value, false);
  assert.equal(state.showOfferGrid.value, true);
  assert.equal(state.showCustomPanel.value, false);

  props.selectedKey = 'CUSTOM';
  await vue.nextTick();
  assert.equal(state.isCustomOnly.value, false);
  assert.equal(state.showOfferGrid.value, true);
  assert.equal(state.showCustomPanel.value, true);

  // 3. 仅固定档位模式
  props.customPolicy = { ...customPolicy, enabled: false };
  props.selectedKey = '101';
  await vue.nextTick();
  assert.equal(state.isCustomOnly.value, false);
  assert.equal(state.showOfferGrid.value, true);
  assert.equal(state.showCustomPanel.value, false);

  unmount();

  // 4. 模板断言：隐藏空余卡片网格、仅自定义时标题直出 customInputLabel、移除冗余 customBadge 与 show-custom-badge
  const offerPickerSrc = read('src/views/commerce/components/recharge-offer-picker.vue');
  const buyerPreviewSrc = read('src/views/commerce/components/payment-buyer-preview.vue');
  assert.match(offerPickerSrc, /v-if="showOfferGrid"/);
  assert.match(
    offerPickerSrc,
    /v-if="isCustomOnly"[\s\S]*t\('commerce\.recharge\.customInputLabel'\)/
  );
  assert.equal(offerPickerSrc.includes('commerce.recharge.customBadge'), false);
  assert.equal(offerPickerSrc.includes('showCustomBadge'), false);
  assert.equal(buyerPreviewSrc.includes('show-custom-badge'), false);
});

test('my-assets 余额明细拆列与移动端统一，运营端收款/退款/订单表数据列无冗余跳转按钮', () => {
  const myAssetsSrc = read('src/views/commerce/my-assets.vue');
  const reasonColStart = myAssetsSrc.indexOf("t('commerce.myAssets.reason')");
  const createdAtColStart = myAssetsSrc.indexOf("t('commerce.myAssets.createdAt')");
  const reasonCol = myAssetsSrc.slice(reasonColStart, createdAtColStart);
  assert.ok(reasonCol.includes('entryDisplayReason(row)'));
  assert.equal(reasonCol.includes('<el-button'), false);

  const actionsColStart = myAssetsSrc.indexOf("t('common.actions')");
  const mobileListStart = myAssetsSrc.indexOf('class="ledger-mobile-list"');
  const actionsCol = myAssetsSrc.slice(actionsColStart, mobileListStart);
  assert.ok(actionsCol.includes('fixed="right"'));
  assert.ok(actionsCol.includes('class="ledger-action-empty">—</span>'));

  const mobileSection = myAssetsSrc.slice(
    mobileListStart,
    myAssetsSrc.indexOf('</template>', mobileListStart)
  );
  assert.ok(mobileSection.includes('class="ledger-mobile-card__reason">{{ entryDisplayReason(row) }}</p>'));
  assert.equal(mobileSection.includes('v-if="row.source_type === \'RECHARGE\'"'), false);

  const rechargeOrdersSrc = read('src/views/commerce/components/recharge-orders.vue');
  const rechargeNameStart = rechargeOrdersSrc.indexOf("t('commerce.payment.name')");
  const rechargePriceStart = rechargeOrdersSrc.indexOf("t('commerce.payment.price')");
  const rechargeNameCol = rechargeOrdersSrc.slice(rechargeNameStart, rechargePriceStart);
  assert.ok(rechargeNameCol.includes('row.order.direct_order_id'));
  assert.equal(rechargeNameCol.includes('<el-button'), false);
  assert.ok(rechargeOrdersSrc.includes("key: 'view-direct-order'"));

  const refundReviewSrc = read('src/views/commerce/components/refund-review-list.vue');
  const merchantOrderStart = refundReviewSrc.indexOf("t('commerce.recharge.merchantOrderNo')");
  const refundStatusStart = refundReviewSrc.indexOf("t('common.status')");
  const merchantOrderCol = refundReviewSrc.slice(merchantOrderStart, refundStatusStart);
  assert.ok(merchantOrderCol.includes("emit('view-recharge', row.recharge.order.id)"));
  assert.ok(merchantOrderCol.includes('row.recharge.order.direct_order_id'));
  assert.equal(merchantOrderCol.includes('viewDirectOrder'), false);
  assert.ok(refundReviewSrc.includes("key: 'view-direct-order'"));
  assert.ok(refundReviewSrc.includes("key: 'view-recharge'"));

  const ordersListSrc = read('src/views/commerce/components/orders-list.vue');
  const paidColStart = ordersListSrc.indexOf("t('commerce.orders.paidPoints')");
  const fulfillmentColStart = ordersListSrc.indexOf("t('commerce.orders.fulfillmentStatus')");
  const paidCol = ordersListSrc.slice(paidColStart, fulfillmentColStart);
  assert.ok(paidCol.includes('class="saber-mono payment-cell__recharge-id">{{ row.recharge_id }}</span>'));
  assert.equal(paidCol.includes('<el-button'), false);
  assert.ok(ordersListSrc.includes("key: 'view-recharge'"));
});
