import type { AppSetting, ThemeMode } from '@/types/setting';

export const DEFAULT_PRIMARY_COLOR = '#1677ff';
const BRAND_MARK_PATH = 'M24 0 30 18 48 24 30 30 24 48 18 30 0 24 18 18Z';

export const primaryColorOptions = [
  { labelKey: 'layout.colorDawnBlue', value: '#1677ff' },
  { labelKey: 'layout.colorTechBlue', value: '#1890ff' },
  { labelKey: 'layout.colorDustRed', value: '#f5222d' },
  { labelKey: 'layout.colorVolcano', value: '#fa541c' },
  { labelKey: 'layout.colorSunset', value: '#faad14' },
  { labelKey: 'layout.colorCyan', value: '#13c2c2' },
  { labelKey: 'layout.colorPolarGreen', value: '#52c41a' },
  { labelKey: 'layout.colorGeekBlue', value: '#2f54eb' },
  { labelKey: 'layout.colorPurple', value: '#722ed1' },
] as const;

const normalizeHex = (color: string) => {
  return /^#[0-9a-f]{6}$/i.test(color) ? color.toLowerCase() : DEFAULT_PRIMARY_COLOR;
};

const mixColor = (source: string, target: string, ratio: number) => {
  const sourceValue = Number.parseInt(source.slice(1), 16);
  const targetValue = Number.parseInt(target.slice(1), 16);
  const channels = [16, 8, 0].map(shift => {
    const sourceChannel = (sourceValue >> shift) & 0xff;
    const targetChannel = (targetValue >> shift) & 0xff;
    return Math.round(sourceChannel + (targetChannel - sourceChannel) * ratio);
  });

  return `#${channels.map(channel => channel.toString(16).padStart(2, '0')).join('')}`;
};

const toRgb = (color: string) => {
  const value = Number.parseInt(color.slice(1), 16);
  return [16, 8, 0].map(shift => (value >> shift) & 0xff).join(', ');
};

const relativeLuminance = (color: string) => {
  const value = Number.parseInt(color.slice(1), 16);
  const [r, g, b] = [16, 8, 0].map(shift => {
    const channel = ((value >> shift) & 0xff) / 255;
    return channel <= 0.03928 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};

const resolvePrimaryTextColor = (primaryColor: string) => {
  // 明亮主色（如日暮黄、明青、极光绿）配浅底白字对比度不足 3:1，切换深色前景色保证可读性
  return relativeLuminance(primaryColor) > 0.36 ? 'var(--saber-ink-on-bright)' : '#ffffff';
};

export const normalizePrimaryColor = (color: string | undefined) => {
  return normalizeHex(color || DEFAULT_PRIMARY_COLOR);
};

const updateFavicon = (primaryColor: string) => {
  if (typeof document === 'undefined') return;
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

export const applyTheme = (setting: Pick<AppSetting, 'theme' | 'colorPrimary'>) => {
  const root = document.documentElement;
  const body = document.body;
  const primaryColor = normalizePrimaryColor(setting.colorPrimary);
  const isDark = resolveThemeMode(setting.theme) === 'dark';

  root.classList.toggle('dark', isDark);
  Array.from(body.classList)
    .filter(className => className.startsWith('theme-') && className !== 'theme-dark')
    .forEach(className => body.classList.remove(className));
  body.classList.toggle('theme-dark', isDark);

  const paletteTarget = isDark ? '#161b22' : '#ffffff';
  const authHoverStrong = isDark
    ? mixColor(primaryColor, '#ffffff', 0.14)
    : mixColor(primaryColor, '#000000', 0.12);
  root.style.setProperty('--el-color-primary', primaryColor);
  root.style.setProperty('--el-color-primary-rgb', toRgb(primaryColor));
  root.style.setProperty('--el-color-primary-light-3', mixColor(primaryColor, paletteTarget, 0.3));
  root.style.setProperty('--el-color-primary-light-5', mixColor(primaryColor, paletteTarget, 0.5));
  root.style.setProperty('--el-color-primary-light-7', mixColor(primaryColor, paletteTarget, 0.7));
  root.style.setProperty('--el-color-primary-light-8', mixColor(primaryColor, paletteTarget, 0.8));
  root.style.setProperty('--el-color-primary-light-9', mixColor(primaryColor, paletteTarget, 0.9));
  root.style.setProperty('--el-color-primary-dark-2', mixColor(primaryColor, '#000000', 0.2));
  root.style.setProperty('--saber-accent-soft', mixColor(primaryColor, paletteTarget, 0.9));
  root.style.setProperty('--saber-accent-hover', mixColor(primaryColor, paletteTarget, 0.94));
  root.style.setProperty('--saber-accent-hover-strong', authHoverStrong);
  root.style.setProperty('--saber-focus-ring-color', mixColor(primaryColor, paletteTarget, 0.55));
  root.style.setProperty('--saber-text-on-primary', resolvePrimaryTextColor(primaryColor));
  updateFavicon(primaryColor);
};
