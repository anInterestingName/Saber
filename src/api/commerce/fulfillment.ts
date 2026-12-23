import { commercePage, commerceRead } from './admin';

export interface EntitlementDisplayItem {
  label: string;
  value: string;
}

export interface EntitlementVersion {
  version_id: string;
  title: string;
  display_items: EntitlementDisplayItem[];
  max_quantity: number;
  node_names?: string[];
}

export interface FulfillmentProvider {
  code: string;
  name: string;
  sales_enabled: boolean;
}

export type FulfillmentStatus =
  | 'DISPATCH_PENDING'
  | 'PROCESSING'
  | 'UNCERTAIN'
  | 'DELIVERED'
  | 'NOT_DELIVERED';

export const getFulfillmentProviders = () =>
  commerceRead<FulfillmentProvider[]>('/product/fulfillment/providers');

export const getFulfillmentVersions = (provider_code: string, current: number, size: number) =>
  commercePage<EntitlementVersion>('/product/fulfillment/versions', current, size, { provider_code });
