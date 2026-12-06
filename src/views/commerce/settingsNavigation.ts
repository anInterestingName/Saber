import type { StockDisplayMode } from '@/api/commerce/selfService';

export type CommerceSettingsSection =
  | 'general-sales'
  | 'general-policy'
  | 'general-stock'
  | 'payment-providers'
  | 'payment-routing'
  | 'payment-pricing'
  | 'payment-webhooks';

export type CommerceSettingsGroupId = 'general' | 'payment';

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
  paymentTab?: PaymentTabKey;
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

const PAYMENT_ITEMS: readonly CommerceSettingsNavItem[] = [
  {
    section: 'payment-providers',
    group: 'payment',
    labelKey: 'commerce.settings.sections.paymentProviders.label',
    shortDescKey: 'commerce.settings.sections.paymentProviders.shortDesc',
    iconName: 'credit-card',
    paymentTab: 'providers',
  },
  {
    section: 'payment-routing',
    group: 'payment',
    labelKey: 'commerce.settings.sections.paymentRouting.label',
    shortDescKey: 'commerce.settings.sections.paymentRouting.shortDesc',
    iconName: 'sort',
    paymentTab: 'routing',
  },
  {
    section: 'payment-pricing',
    group: 'payment',
    labelKey: 'commerce.settings.sections.paymentPricing.label',
    shortDescKey: 'commerce.settings.sections.paymentPricing.shortDesc',
    iconName: 'coin',
    paymentTab: 'pricing',
  },
  {
    section: 'payment-webhooks',
    group: 'payment',
    labelKey: 'commerce.settings.sections.paymentWebhooks.label',
    shortDescKey: 'commerce.settings.sections.paymentWebhooks.shortDesc',
    iconName: 'lock',
    paymentTab: 'webhooks',
  },
];

const SECTION_TO_PAYMENT_TAB: Record<CommerceSettingsSection, PaymentTabKey> = {
  'general-sales': 'providers',
  'general-policy': 'providers',
  'general-stock': 'providers',
  'payment-providers': 'providers',
  'payment-routing': 'routing',
  'payment-pricing': 'pricing',
  'payment-webhooks': 'webhooks',
};

const PAYMENT_TAB_TO_SECTION: Record<PaymentTabKey, CommerceSettingsSection> = {
  providers: 'payment-providers',
  routing: 'payment-routing',
  pricing: 'payment-pricing',
  webhooks: 'payment-webhooks',
};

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

  if (permissions.canViewPayment) {
    groups.push({
      id: 'payment',
      titleKey: 'commerce.settings.rail.groups.payment.title',
      scopeNoteKey: 'commerce.settings.rail.groups.payment.scopeNote',
      sensitive: true,
      canEdit: permissions.canEditPayment,
      items: PAYMENT_ITEMS.map(item => ({ ...item })),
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
  if (permissions.canViewPayment) return 'payment-providers';
  return null;
};

export const getSectionGroup = (
  section: CommerceSettingsSection | null
): CommerceSettingsGroupId | null => {
  if (!section) return null;
  if (
    section === 'general-sales' ||
    section === 'general-policy' ||
    section === 'general-stock'
  ) {
    return 'general';
  }
  return 'payment';
};

export const sectionToPaymentTab = (section: CommerceSettingsSection | null): PaymentTabKey =>
  section ? SECTION_TO_PAYMENT_TAB[section] : 'providers';

export const paymentTabToSection = (tab: PaymentTabKey): CommerceSettingsSection =>
  PAYMENT_TAB_TO_SECTION[tab];
