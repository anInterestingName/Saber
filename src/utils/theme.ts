import type { AppSetting, ThemeMode } from '@/types/setting';

export interface PrimaryColorPreset {
  labelKey: string;
  fill: string;
  text: string;
  darkFill: string;
  darkText: string;
}

export interface PrimaryColorOption {
  labelKey: string;
  value: string;
  darkValue: string;
  text: string;
  darkText: string;
}

export interface OklchColor {
  l: number;
  c: number;
  h: number;
}

export interface ThemePalette {
  mode: 'light' | 'dark';
  primary: string;
  fill: string;
  text: string;
  darkText: string;
  onPrimary: string;
  rgb: string;
  light3: string;
  light5: string;
  light7: string;
  light8: string;
  light9: string;
  dark2: string;
  accentSoft: string;
  accentSoftDark: string;
  accentHover: string;
  accentHoverStrong: string;
  accentBorder: string;
  focusRingColor: string;
}

export interface ApplyThemeOptions {
  transition?: boolean;
}

export interface SemanticColorSnapshot {
  primary: string;
  accentText: string;
  onPrimary: string;
  canvas: string;
  surface: string;
  border: string;
  textPrimary: string;
  textSecondary: string;
  textTertiary: string;
  success: string;
  warning: string;
  danger: string;
  info: string;
}

export type ThemeAppliedListener = (version: number) => void;

interface ViewTransitionDocument {
  startViewTransition?: (callback: () => void) => unknown;
}

export const DEFAULT_PRIMARY_COLOR = '#2563eb';

const BRAND_MARK_PATH = 'M24 0 30 18 48 24 30 30 24 48 18 30 0 24 18 18Z';
const LIGHT_SURFACE_COLOR = '#ffffff';
const LIGHT_CANVAS_COLOR = '#f7f8fa';
const DARK_INK_COLOR = '#1f2329';
const DARK_SURFACE_COLOR = '#161b22';
const DARK_CANVAS_COLOR = '#0d1014';
const DARK_SIDEBAR_COLOR = '#12151a';
const BLACK_COLOR = '#000000';
const WHITE_COLOR = '#ffffff';
const GRAPHITE_DARK_FALLBACK = '#f4f4f5';
const HEX_COLOR_RE = /^#[0-9a-f]{6}$/i;
const WCAG_AA_TEXT_RATIO = 4.5;
const NEUTRAL_CHROMA_THRESHOLD = 0.02;

export const PRIMARY_COLOR_PRESETS: readonly PrimaryColorPreset[] = [
  {
    labelKey: 'layout.colorOceanBlue',
    fill: '#2563eb',
    text: '#1d4ed8',
    darkFill: '#3b82f6',
    darkText: '#60a5fa',
  },
  {
    labelKey: 'layout.colorIndigo',
    fill: '#4f46e5',
    text: '#4338ca',
    darkFill: '#6366f1',
    darkText: '#818cf8',
  },
  {
    labelKey: 'layout.colorGraphite',
    fill: '#18181b',
    text: '#18181b',
    darkFill: '#f4f4f5',
    darkText: '#f4f4f5',
  },
  {
    labelKey: 'layout.colorViolet',
    fill: '#7c3aed',
    text: '#6d28d9',
    darkFill: '#8b5cf6',
    darkText: '#a78bfa',
  },
  {
    labelKey: 'layout.colorTeal',
    fill: '#0d9488',
    text: '#0f766e',
    darkFill: '#14b8a6',
    darkText: '#2dd4bf',
  },
  {
    labelKey: 'layout.colorEmerald',
    fill: '#059669',
    text: '#047857',
    darkFill: '#10b981',
    darkText: '#34d399',
  },
  {
    labelKey: 'layout.colorRose',
    fill: '#e11d48',
    text: '#be123c',
    darkFill: '#f43f5e',
    darkText: '#fb7185',
  },
] as const;

export const primaryColorOptions: readonly PrimaryColorOption[] = PRIMARY_COLOR_PRESETS.map(
  preset => ({
    labelKey: preset.labelKey,
    value: preset.fill,
    darkValue: preset.darkFill,
    text: preset.text,
    darkText: preset.darkText,
  })
);

export const LEGACY_PRIMARY_COLOR_MAP: Record<string, string> = {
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

const CHART_COLOR_TOKENS = [
  '--saber-chart-1',
  '--saber-chart-2',
  '--saber-chart-3',
  '--saber-chart-4',
  '--saber-chart-5',
  '--saber-chart-6',
  '--saber-chart-7',
  '--saber-chart-8',
] as const;

const LIGHT_CHART_PALETTE_FALLBACK: readonly string[] = [
  '#2563eb',
  '#059669',
  '#d97706',
  '#7c3aed',
  '#e11d48',
  '#0d9488',
  '#ea580c',
  '#4f46e5',
];

const DARK_CHART_PALETTE_FALLBACK: readonly string[] = [
  '#60a5fa',
  '#34d399',
  '#fbbf24',
  '#a78bfa',
  '#fb7185',
  '#2dd4bf',
  '#fb923c',
  '#818cf8',
];

const LIGHT_SEMANTIC_COLORS_FALLBACK: Readonly<SemanticColorSnapshot> = {
  primary: DEFAULT_PRIMARY_COLOR,
  accentText: '#1d4ed8',
  onPrimary: WHITE_COLOR,
  canvas: LIGHT_CANVAS_COLOR,
  surface: LIGHT_SURFACE_COLOR,
  border: '#e7ebf0',
  textPrimary: DARK_INK_COLOR,
  textSecondary: '#5f6875',
  textTertiary: '#6b7280',
  success: '#047857',
  warning: '#b45309',
  danger: '#b91c1c',
  info: '#0369a1',
};

const DARK_SEMANTIC_COLORS_FALLBACK: Readonly<SemanticColorSnapshot> = {
  primary: '#3b82f6',
  accentText: '#60a5fa',
  onPrimary: WHITE_COLOR,
  canvas: DARK_CANVAS_COLOR,
  surface: DARK_SURFACE_COLOR,
  border: '#262e3a',
  textPrimary: 'rgba(255, 255, 255, 0.92)',
  textSecondary: 'rgba(255, 255, 255, 0.72)',
  textTertiary: 'rgba(255, 255, 255, 0.52)',
  success: '#34d399',
  warning: '#fbbf24',
  danger: '#f87171',
  info: '#38bdf8',
};

let themeVersion = 0;
const themeAppliedListeners = new Set<ThemeAppliedListener>();

const normalizeHex = (color: string) => {
  const trimmed = color.trim().toLowerCase();
  return HEX_COLOR_RE.test(trimmed) ? trimmed : DEFAULT_PRIMARY_COLOR;
};

export const normalizePrimaryColor = (color: string | undefined): string => {
  if (!color) return DEFAULT_PRIMARY_COLOR;
  const trimmed = color.trim().toLowerCase();
  if (!HEX_COLOR_RE.test(trimmed)) return DEFAULT_PRIMARY_COLOR;
  return LEGACY_PRIMARY_COLOR_MAP[trimmed] ?? trimmed;
};

const srgbToLinear = (channel: number) => {
  return channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4;
};

const linearToSrgb = (channel: number) => {
  const clamped = Math.min(1, Math.max(0, channel));
  return clamped <= 0.0031308 ? 12.92 * clamped : 1.055 * clamped ** (1 / 2.4) - 0.055;
};

const hexToRgbChannels = (color: string): [number, number, number] => {
  const normalized = normalizeHex(color);
  const value = Number.parseInt(normalized.slice(1), 16);
  return [((value >> 16) & 0xff) / 255, ((value >> 8) & 0xff) / 255, (value & 0xff) / 255];
};

const rgbToHex = (r: number, g: number, b: number) => {
  const channels = [r, g, b].map(channel =>
    Math.min(255, Math.max(0, Math.round(linearToSrgb(channel) * 255)))
  );
  return `#${channels.map(channel => channel.toString(16).padStart(2, '0')).join('')}`;
};

const toRgb = (color: string) => {
  const value = Number.parseInt(normalizeHex(color).slice(1), 16);
  return [16, 8, 0].map(shift => (value >> shift) & 0xff).join(', ');
};

export const relativeLuminance = (color: string): number => {
  const [r, g, b] = hexToRgbChannels(color).map(srgbToLinear);
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};

export const getContrastRatio = (foreground: string, background: string): number => {
  const l1 = relativeLuminance(foreground);
  const l2 = relativeLuminance(background);
  const lighter = Math.max(l1, l2);
  const darker = Math.min(l1, l2);
  return (lighter + 0.05) / (darker + 0.05);
};

interface OklabColor {
  l: number;
  a: number;
  b: number;
}

const hexToOklab = (color: string): OklabColor => {
  const [r, g, b] = hexToRgbChannels(color).map(srgbToLinear);
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  return {
    l: 0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s,
    a: 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s,
    b: 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s,
  };
};

export const hexToOklch = (color: string): OklchColor => {
  const { l, a, b } = hexToOklab(color);
  const rawC = Math.hypot(a, b);
  if (rawC < 1e-5) {
    return { l, c: 0, h: 0 };
  }
  const h = ((Math.atan2(b, a) * 180) / Math.PI + 360) % 360;
  return { l, c: rawC, h };
};

const oklchToLinearSrgb = (l: number, c: number, h: number): [number, number, number] => {
  const rad = (h * Math.PI) / 180;
  const a = c * Math.cos(rad);
  const b = c * Math.sin(rad);
  const l_ = l + 0.3963377774 * a + 0.2158037573 * b;
  const m_ = l - 0.1055613458 * a - 0.0638541728 * b;
  const s_ = l - 0.0894841775 * a - 1.291485548 * b;
  const l3 = l_ * l_ * l_;
  const m3 = m_ * m_ * m_;
  const s3 = s_ * s_ * s_;
  return [
    4.0767416621 * l3 - 3.3077115913 * m3 + 0.2309699292 * s3,
    -1.2684380046 * l3 + 2.6097574011 * m3 - 0.3413193965 * s3,
    -0.0041960863 * l3 - 0.7034186147 * m3 + 1.707614701 * s3,
  ];
};

const isInSrgbGamut = ([r, g, b]: [number, number, number]) => {
  const eps = 1e-6;
  return r >= -eps && r <= 1 + eps && g >= -eps && g <= 1 + eps && b >= -eps && b <= 1 + eps;
};

export const oklchToHex = ({ l, c, h }: OklchColor): string => {
  const clampedL = Math.min(1, Math.max(0, l));
  if (clampedL <= 0) return BLACK_COLOR;
  if (clampedL >= 1) return WHITE_COLOR;
  const targetC = Math.max(0, c);
  const normalizedH = ((h % 360) + 360) % 360;

  let low = 0;
  let high = targetC;
  if (isInSrgbGamut(oklchToLinearSrgb(clampedL, high, normalizedH))) {
    low = high;
  } else {
    // 超出 sRGB 色域时在固定 L/H 下二分收缩 Chroma，避免通道直接 clamp 造成偏色
    for (let i = 0; i < 24; i += 1) {
      const mid = (low + high) / 2;
      if (isInSrgbGamut(oklchToLinearSrgb(clampedL, mid, normalizedH))) {
        low = mid;
      } else {
        high = mid;
      }
    }
  }

  const [r, g, b] = oklchToLinearSrgb(clampedL, low, normalizedH);
  return rgbToHex(r, g, b);
};

export const mixOklch = (source: string, target: string, ratio: number): string => {
  const t = Math.min(1, Math.max(0, ratio));
  if (t <= 0) return normalizeHex(source);
  if (t >= 1) return normalizeHex(target);

  const srcLab = hexToOklab(source);
  const tgtLab = hexToOklab(target);
  const srcC = Math.hypot(srcLab.a, srcLab.b);
  const tgtC = Math.hypot(tgtLab.a, tgtLab.b);

  // 任一侧为纯中性或微弱冷灰表面时切至 OKLab 线性混合，防止暖色混向暗表面时发生色相漂移
  if (srcC < NEUTRAL_CHROMA_THRESHOLD || tgtC < NEUTRAL_CHROMA_THRESHOLD) {
    const l = srcLab.l + (tgtLab.l - srcLab.l) * t;
    const a = srcLab.a + (tgtLab.a - srcLab.a) * t;
    const b = srcLab.b + (tgtLab.b - srcLab.b) * t;
    const c = Math.hypot(a, b);
    const h = c < 1e-5 ? 0 : ((Math.atan2(b, a) * 180) / Math.PI + 360) % 360;
    return oklchToHex({ l, c, h });
  }

  const srcH = ((Math.atan2(srcLab.b, srcLab.a) * 180) / Math.PI + 360) % 360;
  const tgtH = ((Math.atan2(tgtLab.b, tgtLab.a) * 180) / Math.PI + 360) % 360;
  const deltaH = ((tgtH - srcH + 540) % 360) - 180;

  return oklchToHex({
    l: srcLab.l + (tgtLab.l - srcLab.l) * t,
    c: srcC + (tgtC - srcC) * t,
    h: (srcH + deltaH * t + 360) % 360,
  });
};

const resolveOnPrimaryColor = (fillColor: string): string => {
  return getContrastRatio(WHITE_COLOR, fillColor) >= getContrastRatio(DARK_INK_COLOR, fillColor)
    ? WHITE_COLOR
    : DARK_INK_COLOR;
};

const resolveReadableLightText = (fillColor: string, lightSoft: string): string => {
  const passes = (candidate: string) =>
    getContrastRatio(candidate, LIGHT_SURFACE_COLOR) >= WCAG_AA_TEXT_RATIO &&
    getContrastRatio(candidate, LIGHT_CANVAS_COLOR) >= WCAG_AA_TEXT_RATIO &&
    getContrastRatio(candidate, lightSoft) >= WCAG_AA_TEXT_RATIO;

  if (passes(fillColor)) return fillColor;

  const base = hexToOklch(fillColor);
  let low = 0.08;
  let high = base.l;
  let best = DARK_INK_COLOR;

  for (let i = 0; i < 20; i += 1) {
    const mid = (low + high) / 2;
    const candidate = oklchToHex({ l: mid, c: base.c, h: base.h });
    if (passes(candidate)) {
      best = candidate;
      low = mid;
    } else {
      high = mid;
    }
  }

  return passes(best) ? best : DARK_INK_COLOR;
};

const resolveReadableDarkText = (fillColor: string, darkSoft: string): string => {
  const passes = (candidate: string) =>
    getContrastRatio(candidate, DARK_SURFACE_COLOR) >= WCAG_AA_TEXT_RATIO &&
    getContrastRatio(candidate, DARK_CANVAS_COLOR) >= WCAG_AA_TEXT_RATIO &&
    getContrastRatio(candidate, DARK_SIDEBAR_COLOR) >= WCAG_AA_TEXT_RATIO &&
    getContrastRatio(candidate, darkSoft) >= WCAG_AA_TEXT_RATIO;

  if (passes(fillColor)) return fillColor;

  const base = hexToOklch(fillColor);
  let low = base.l;
  let high = 0.97;
  let best = GRAPHITE_DARK_FALLBACK;

  for (let i = 0; i < 20; i += 1) {
    const mid = (low + high) / 2;
    const candidate = oklchToHex({ l: mid, c: base.c, h: base.h });
    if (passes(candidate)) {
      best = candidate;
      high = mid;
    } else {
      low = mid;
    }
  }

  return passes(best) ? best : GRAPHITE_DARK_FALLBACK;
};

const findPresetByColor = (color: string): PrimaryColorPreset | undefined => {
  const normalized = normalizePrimaryColor(color);
  return PRIMARY_COLOR_PRESETS.find(
    preset => preset.fill === normalized || preset.darkFill === normalized
  );
};

export const resolvePresetPreviewColor = (
  presetOrColor:
    | string
    | Pick<PrimaryColorPreset, 'fill' | 'darkFill'>
    | Pick<PrimaryColorOption, 'value' | 'darkValue'>,
  modeOrIsDark: ThemeMode | boolean = false
): string => {
  const isDark =
    typeof modeOrIsDark === 'boolean' ? modeOrIsDark : resolveThemeMode(modeOrIsDark) === 'dark';

  if (typeof presetOrColor === 'string') {
    const preset = findPresetByColor(presetOrColor);
    if (preset) return isDark ? preset.darkFill : preset.fill;
    return normalizePrimaryColor(presetOrColor);
  }

  if ('fill' in presetOrColor) {
    return isDark ? presetOrColor.darkFill : presetOrColor.fill;
  }

  return isDark ? presetOrColor.darkValue : presetOrColor.value;
};

export const resolveThemePalette = (
  colorPrimary: string | undefined,
  theme: ThemeMode | undefined = 'light'
): ThemePalette => {
  const mode = resolveThemeMode(theme);
  const isDark = mode === 'dark';
  const primary = normalizePrimaryColor(colorPrimary);
  const preset = findPresetByColor(primary);

  const lightFill = preset ? preset.fill : primary;
  const darkFill = preset ? preset.darkFill : primary;
  const lightSoft = mixOklch(lightFill, LIGHT_SURFACE_COLOR, 0.9);
  const darkSoft = mixOklch(darkFill, DARK_SURFACE_COLOR, 0.88);

  const lightText = preset ? preset.text : resolveReadableLightText(lightFill, lightSoft);
  const darkText = preset ? preset.darkText : resolveReadableDarkText(darkFill, darkSoft);

  if (isDark) {
    const fillOklch = hexToOklch(darkFill);
    const isUltraBright = fillOklch.l > 0.85;
    // 暗黑模式下 Hover 适度提亮（极亮 Graphite 反向微降），保证清晰的交互反馈
    const light3 = oklchToHex({
      l: isUltraBright ? fillOklch.l - 0.08 : Math.min(0.92, fillOklch.l + 0.06),
      c: fillOklch.c,
      h: fillOklch.h,
    });
    const dark2 = oklchToHex({
      l: isUltraBright ? fillOklch.l - 0.14 : Math.max(0.15, fillOklch.l - 0.05),
      c: fillOklch.c,
      h: fillOklch.h,
    });

    return {
      mode,
      primary,
      fill: darkFill,
      text: darkText,
      darkText,
      onPrimary: resolveOnPrimaryColor(darkFill),
      rgb: toRgb(darkFill),
      light3,
      light5: mixOklch(darkFill, DARK_SURFACE_COLOR, 0.5),
      light7: mixOklch(darkFill, DARK_SURFACE_COLOR, 0.7),
      light8: mixOklch(darkFill, DARK_SURFACE_COLOR, 0.8),
      light9: darkSoft,
      dark2,
      accentSoft: darkSoft,
      accentSoftDark: darkSoft,
      accentHover: mixOklch(darkFill, DARK_SURFACE_COLOR, 0.92),
      accentHoverStrong: light3,
      accentBorder: mixOklch(darkFill, DARK_SURFACE_COLOR, 0.65),
      focusRingColor: mixOklch(darkFill, DARK_SURFACE_COLOR, 0.45),
    };
  }

  const fillOklch = hexToOklch(lightFill);
  // 极暗主色（如 Graphite）按下时适度提亮以提供可见交互反馈
  const dark2 = oklchToHex({
    l: fillOklch.l < 0.3 ? Math.min(0.95, fillOklch.l + 0.08) : Math.max(0.08, fillOklch.l - 0.07),
    c: fillOklch.c,
    h: fillOklch.h,
  });

  return {
    mode,
    primary,
    fill: lightFill,
    text: lightText,
    darkText,
    onPrimary: resolveOnPrimaryColor(lightFill),
    rgb: toRgb(lightFill),
    light3: mixOklch(lightFill, LIGHT_SURFACE_COLOR, 0.3),
    light5: mixOklch(lightFill, LIGHT_SURFACE_COLOR, 0.5),
    light7: mixOklch(lightFill, LIGHT_SURFACE_COLOR, 0.7),
    light8: mixOklch(lightFill, LIGHT_SURFACE_COLOR, 0.8),
    light9: lightSoft,
    dark2,
    accentSoft: lightSoft,
    accentSoftDark: darkSoft,
    accentHover: mixOklch(lightFill, LIGHT_SURFACE_COLOR, 0.94),
    accentHoverStrong: dark2,
    accentBorder: mixOklch(lightFill, LIGHT_SURFACE_COLOR, 0.72),
    focusRingColor: mixOklch(lightFill, LIGHT_SURFACE_COLOR, 0.55),
  };
};

const updateFavicon = (primaryColor: string) => {
  if (typeof document === 'undefined' || typeof document.querySelector !== 'function') return;
  const link = document.querySelector<HTMLLinkElement>('link[rel="icon"]');
  if (!link) return;
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 48 48"><path fill="${primaryColor}" d="${BRAND_MARK_PATH}"/></svg>`;
  link.type = 'image/svg+xml';
  link.href = `data:image/svg+xml,${encodeURIComponent(svg)}`;
};

export const resolveThemeMode = (theme: ThemeMode | undefined): 'light' | 'dark' => {
  if (theme === 'dark') return 'dark';
  if (theme === 'system') {
    if (typeof window !== 'undefined' && typeof window.matchMedia === 'function') {
      return window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
    }
    return 'light';
  }
  return 'light';
};

export const watchSystemTheme = (onChange: () => void): (() => void) => {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
    return () => {};
  }
  const media = window.matchMedia('(prefers-color-scheme: dark)');
  const listener = () => onChange();
  if (typeof media.addEventListener === 'function') {
    media.addEventListener('change', listener);
    return () => media.removeEventListener('change', listener);
  }
  media.addListener?.(listener);
  return () => media.removeListener?.(listener);
};

const getDomThemeMode = (): 'light' | 'dark' | undefined => {
  if (typeof document === 'undefined' || !document.documentElement) return undefined;
  const classList = document.documentElement.classList;
  if (classList && typeof classList.contains === 'function') {
    return classList.contains('dark') ? 'dark' : 'light';
  }
  return undefined;
};

const resolveRuntimeColorContext = (
  theme?: ThemeMode
): { mode: 'light' | 'dark'; shouldReadDom: boolean } => {
  const hasDom = typeof document !== 'undefined' && Boolean(document.documentElement);
  const domMode = getDomThemeMode();
  const mode = theme !== undefined ? resolveThemeMode(theme) : domMode ?? 'light';
  const shouldReadDom =
    hasDom && (theme === undefined || domMode === undefined || mode === domMode);
  return { mode, shouldReadDom };
};

export const readCssColor = (tokenName: string, fallback: string): string => {
  const normalizedToken = typeof tokenName === 'string' ? tokenName.trim() : '';
  if (!normalizedToken) return fallback;
  if (typeof document === 'undefined' || !document.documentElement) return fallback;

  const root = document.documentElement;
  try {
    const computedStyle =
      typeof window !== 'undefined' && typeof window.getComputedStyle === 'function'
        ? window.getComputedStyle(root)
        : typeof getComputedStyle === 'function'
        ? getComputedStyle(root)
        : undefined;
    const computedValue = computedStyle?.getPropertyValue?.(normalizedToken)?.trim();
    if (computedValue) return computedValue;

    const inlineValue = root.style?.getPropertyValue?.(normalizedToken)?.trim();
    if (inlineValue) return inlineValue;
  } catch {
    return fallback;
  }

  return fallback;
};

export const getChartPalette = (theme?: ThemeMode): readonly string[] => {
  const { mode, shouldReadDom } = resolveRuntimeColorContext(theme);
  const fallback = mode === 'dark' ? DARK_CHART_PALETTE_FALLBACK : LIGHT_CHART_PALETTE_FALLBACK;
  if (!shouldReadDom) return [...fallback];
  return CHART_COLOR_TOKENS.map((token, index) => readCssColor(token, fallback[index]));
};

export const getSemanticColors = (theme?: ThemeMode): SemanticColorSnapshot => {
  const { mode, shouldReadDom } = resolveRuntimeColorContext(theme);
  const fallback = mode === 'dark' ? DARK_SEMANTIC_COLORS_FALLBACK : LIGHT_SEMANTIC_COLORS_FALLBACK;
  if (!shouldReadDom) return { ...fallback };
  return {
    primary: readCssColor('--el-color-primary', fallback.primary),
    accentText: readCssColor('--saber-accent-text', fallback.accentText),
    onPrimary: readCssColor('--saber-text-on-primary', fallback.onPrimary),
    canvas: readCssColor('--saber-canvas', fallback.canvas),
    surface: readCssColor('--saber-surface', fallback.surface),
    border: readCssColor('--saber-border', fallback.border),
    textPrimary: readCssColor('--saber-text-primary', fallback.textPrimary),
    textSecondary: readCssColor('--saber-text-secondary', fallback.textSecondary),
    textTertiary: readCssColor('--saber-text-tertiary', fallback.textTertiary),
    success: readCssColor('--saber-status-success-text', fallback.success),
    warning: readCssColor('--saber-status-warning-text', fallback.warning),
    danger: readCssColor('--saber-status-danger-text', fallback.danger),
    info: readCssColor('--saber-status-info-text', fallback.info),
  };
};

export const getThemeVersion = (): number => themeVersion;

export const onThemeApplied = (listener: ThemeAppliedListener): (() => void) => {
  themeAppliedListeners.add(listener);
  return () => {
    themeAppliedListeners.delete(listener);
  };
};

const notifyThemeApplied = () => {
  themeVersion += 1;
  const currentVersion = themeVersion;
  for (const listener of Array.from(themeAppliedListeners)) {
    if (themeAppliedListeners.has(listener)) {
      listener(currentVersion);
    }
  }
};

let lastAppliedThemeRoot: HTMLElement | undefined;
let lastAppliedThemeFingerprint = '';

export const applyTheme = (
  setting: Pick<AppSetting, 'theme' | 'colorPrimary'> &
    Partial<Pick<AppSetting, 'sidebarTheme' | 'layout'>>,
  options?: ApplyThemeOptions
) => {
  if (typeof document === 'undefined' || !document.documentElement) return;

  const root = document.documentElement;
  const body = document.body;
  const palette = resolveThemePalette(setting.colorPrimary, setting.theme);
  const isDark = palette.mode === 'dark';
  const sidebarTone =
    !isDark && setting.sidebarTheme === 'dark' && setting.layout !== 'top' ? 'dark' : 'default';
  const fingerprint = `${palette.mode}|${palette.fill}|${sidebarTone}`;
  const hasPrePaintVars =
    typeof root.style?.getPropertyValue === 'function' &&
    (Boolean(root.style.getPropertyValue('--saber-canvas')) ||
      Boolean(root.style.getPropertyValue('--saber-text-primary')));

  if (
    !hasPrePaintVars &&
    lastAppliedThemeRoot === root &&
    lastAppliedThemeFingerprint === fingerprint
  ) {
    return;
  }

  const commit = () => {
    root.classList.toggle('dark', isDark);
    if (body) {
      Array.from(body.classList)
        .filter(className => className.startsWith('theme-') && className !== 'theme-dark')
        .forEach(className => body.classList.remove(className));
      body.classList.toggle('theme-dark', isDark);
    }

    if (root.dataset) {
      if (sidebarTone === 'dark') {
        root.dataset.sidebarTone = 'dark';
      } else {
        delete root.dataset.sidebarTone;
      }
    }

    root.style.setProperty('--el-color-primary', palette.fill);
    root.style.setProperty('--el-color-primary-rgb', palette.rgb);
    root.style.setProperty('--el-color-primary-light-3', palette.light3);
    root.style.setProperty('--el-color-primary-light-5', palette.light5);
    root.style.setProperty('--el-color-primary-light-7', palette.light7);
    root.style.setProperty('--el-color-primary-light-8', palette.light8);
    root.style.setProperty('--el-color-primary-light-9', palette.light9);
    root.style.setProperty('--el-color-primary-dark-2', palette.dark2);
    root.style.setProperty('--saber-accent', palette.fill);
    root.style.setProperty('--saber-accent-text', palette.text);
    root.style.setProperty('--saber-accent-text-dark', palette.darkText);
    root.style.setProperty('--saber-accent-soft', palette.accentSoft);
    root.style.setProperty('--saber-accent-soft-dark', palette.accentSoftDark);
    root.style.setProperty('--saber-accent-hover', palette.accentHover);
    root.style.setProperty('--saber-accent-hover-strong', palette.accentHoverStrong);
    root.style.setProperty('--saber-accent-border', palette.accentBorder);
    root.style.setProperty('--saber-focus-ring-color', palette.focusRingColor);
    root.style.setProperty('--saber-text-on-primary', palette.onPrimary);
    // 清理首屏 Pre-Paint 脚本写入的临时内联变量，交还给样式表 :root / html.dark 实时响应切换
    root.style.removeProperty?.('--saber-canvas');
    root.style.removeProperty?.('--saber-text-primary');
    lastAppliedThemeRoot = root;
    lastAppliedThemeFingerprint = fingerprint;
    updateFavicon(palette.fill);
    notifyThemeApplied();
  };

  const viewTransitionDoc = document as Document & ViewTransitionDocument;
  const prefersReducedMotion =
    typeof window !== 'undefined' &&
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  if (
    options?.transition === true &&
    typeof viewTransitionDoc.startViewTransition === 'function' &&
    !prefersReducedMotion
  ) {
    viewTransitionDoc.startViewTransition(() => commit());
    return;
  }

  commit();
};
