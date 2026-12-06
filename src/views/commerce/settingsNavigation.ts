import type { StockDisplayMode } from '@/api/commerce/selfService';

export type CommerceSettingsSection = 'general-sales' | 'general-policy' | 'general-stock';

export type CommerceSettingsGroupId = 'general';

export type PaymentTabKey = 'providers' | 'routing' | 'pricing' | 'webhooks';

export interface CommerceSettingsPermissions {
  canViewGeneral: boolean;
  canEditGeneral: boolean;
  canViewPayment: boolean;
  canEditPayment: boolean;
}

export type CommerceSettingsIconName =
  | 'shield-check'
  | 'document'
  | 'box'
  | 'credit-card'
  | 'sort'
  | 'coin'
  | 'lock';

export interface CommerceSettingsNavItem {
  section: CommerceSettingsSection;
  group: CommerceSettingsGroupId;
  labelKey: string;
  shortDescKey: string;
  iconName: CommerceSettingsIconName;
}

export interface CommerceSettingsNavGroup {
  id: CommerceSettingsGroupId;
  titleKey: string;
  scopeNoteKey: string;
  sensitive: boolean;
  canEdit: boolean;
  items: CommerceSettingsNavItem[];
}

export type CommerceSettingsBadgeTone = 'success' | 'warning' | 'muted' | 'primary';

export interface CommerceSettingsSectionBadge {
  text: string;
  tone: CommerceSettingsBadgeTone;
}

export interface CommerceSettingsHealthSnapshot {
  canViewGeneral: boolean;
  canViewPayment: boolean;
  salesLoaded: boolean;
  salesEnabledCount: number;
  salesTotalCount: number;
  policyLoaded: boolean;
  policyCustomized: boolean;
  policyVersion: string;
  stockLoaded: boolean;
  stockDisplayMode: StockDisplayMode;
  lowStockThreshold: number;
  paymentLoaded: boolean;
  checkoutEnabled: boolean;
  merchantCount: number;
  boundMethodCount: number;
  totalMethodCount: number;
  activePackageCount: number;
  customRechargeEnabled: boolean;
  wizardDoneCount: number;
  wizardTotalCount: number;
  encryptionReady: boolean;
}

const GENERAL_ITEMS: readonly CommerceSettingsNavItem[] = [
  {
    section: 'general-sales',
    group: 'general',
    labelKey: 'commerce.settings.sections.generalSales.label',
    shortDescKey: 'commerce.settings.sections.generalSales.shortDesc',
    iconName: 'shield-check',
  },
  {
    section: 'general-policy',
    group: 'general',
    labelKey: 'commerce.settings.sections.generalPolicy.label',
    shortDescKey: 'commerce.settings.sections.generalPolicy.shortDesc',
    iconName: 'document',
  },
  {
    section: 'general-stock',
    group: 'general',
    labelKey: 'commerce.settings.sections.generalStock.label',
    shortDescKey: 'commerce.settings.sections.generalStock.shortDesc',
    iconName: 'box',
  },
];

const PAYMENT_SECTION_TO_TAB: Record<string, PaymentTabKey> = {
  'payment-providers': 'providers',
  'payment-routing': 'routing',
  'payment-pricing': 'pricing',
  'payment-webhooks': 'webhooks',
};

export const isLegacyPaymentSection = (section: unknown): section is string =>
  typeof section === 'string' && section.startsWith('payment-');

export const paymentSectionToTab = (section: unknown): PaymentTabKey =>
  typeof section === 'string' ? (PAYMENT_SECTION_TO_TAB[section] ?? 'providers') : 'providers';

export const resolveAccessibleGroups = (
  permissions: CommerceSettingsPermissions
): CommerceSettingsNavGroup[] => {
  const groups: CommerceSettingsNavGroup[] = [];

  if (permissions.canViewGeneral) {
    groups.push({
      id: 'general',
      titleKey: 'commerce.settings.rail.groups.general.title',
      scopeNoteKey: 'commerce.settings.rail.groups.general.scopeNote',
      sensitive: false,
      canEdit: permissions.canEditGeneral,
      items: GENERAL_ITEMS.map(item => ({ ...item })),
    });
  }

  return groups;
};

export const isSectionAccessible = (
  section: unknown,
  permissions: CommerceSettingsPermissions
): section is CommerceSettingsSection => {
  if (typeof section !== 'string') return false;
  return resolveAccessibleGroups(permissions).some(group =>
    group.items.some(item => item.section === section)
  );
};

export const resolveSection = (
  requested: unknown,
  permissions: CommerceSettingsPermissions
): CommerceSettingsSection | null => {
  const candidate = Array.isArray(requested) ? requested[0] : requested;
  if (isSectionAccessible(candidate, permissions)) {
    return candidate;
  }
  if (permissions.canViewGeneral) return 'general-sales';
  return null;
};

export const getSectionGroup = (
  section: CommerceSettingsSection | null
): CommerceSettingsGroupId | null => (section ? 'general' : null);
