import request from '@/axios';
import { runtimeSettingsAPI } from '@/api/runtimeSettings';
import type { ShelfDisplayMode, ShopPolicy, StockDisplayMode } from './selfService';

export type { ShelfDisplayMode, ShopPolicy, StockDisplayMode };

export interface SaveShopPolicyInput {
  default_exchange_notice: string;
  lock_version: string;
}

export interface SaveShopStockDisplayPolicyInput {
  stock_display_mode: StockDisplayMode;
  low_stock_threshold: number;
  lock_version: string;
}

export interface SaveShopShelfDisplayPolicyInput {
  shelf_display_mode: ShelfDisplayMode;
  lock_version: string;
}

export const commerceSettings = runtimeSettingsAPI('/blade-commerce/settings');

export const getShopPolicy = async () => {
  const response = await request.get<{ data: ShopPolicy }>('/blade-commerce/settings/policy', {
    meta: { silentError: true },
  });
  return response.data.data;
};

export const saveShopPolicy = async (data: SaveShopPolicyInput) => {
  const response = await request.post<{ data: ShopPolicy }>('/blade-commerce/settings/policy', data, {
    meta: { silentError: true },
  });
  return response.data.data;
};

export const saveShopStockDisplayPolicy = async (data: SaveShopStockDisplayPolicyInput) => {
  const response = await request.post<{ data: ShopPolicy }>(
    '/blade-commerce/settings/stock-display',
    data,
    {
      meta: { silentError: true },
    }
  );
  return response.data.data;
};

export const saveShopShelfDisplayPolicy = async (data: SaveShopShelfDisplayPolicyInput) => {
  const response = await request.post<{ data: ShopPolicy }>(
    '/blade-commerce/settings/shelf-display',
    data,
    {
      meta: { silentError: true },
    }
  );
  return response.data.data;
};
