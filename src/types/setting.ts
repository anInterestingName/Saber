export type LayoutMode = 'side' | 'top' | 'mix';
export type ThemeMode = 'light' | 'dark' | 'system';
export type ContentWidthMode = 'fluid' | 'fixed';
export type SidebarThemeMode = 'auto' | 'dark';

export interface AppSetting {
  theme: ThemeMode;
  colorPrimary: string;
  sidebarTheme?: SidebarThemeMode;
  layout: LayoutMode;
  contentWidth: ContentWidthMode;
  sidebar: 'vertical' | 'horizontal';
  tag: boolean;
  debug: boolean;
  collapse: boolean;
  search: boolean;
  lock: boolean;
  fullscreen: boolean;
  menu: boolean;
}
