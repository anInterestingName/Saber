import type { Component } from 'vue';

export type StatusTone = 'success' | 'warning' | 'danger' | 'info' | 'neutral' | 'primary';

export interface StatusTabItem {
  name: string;
  label: string;
  count?: number | string;
  tone?: StatusTone;
  dot?: boolean;
  highlight?: boolean;
  disabled?: boolean;
}

export interface MetricStripItem {
  key: string;
  label: string;
  value: number | string;
  hint?: string;
  trend?: string;
  trendTone?: StatusTone;
  tone?: StatusTone;
  disabled?: boolean;
}

export interface SettingsRailBadge {
  text: string;
  tone?: StatusTone;
}

export interface SettingsRailItem {
  key: string;
  label: string;
  description?: string;
  icon?: Component;
  dirty?: boolean;
  dirtyCount?: number;
  badge?: SettingsRailBadge;
  disabled?: boolean;
}

export interface SettingsRailGroup {
  id: string;
  title: string;
  description?: string;
  tag?: string;
  tagTooltip?: string;
  items: SettingsRailItem[];
}
