import type {
  AppSettingsDTO,
  CatalogVariant,
  CreateSupplierOrderPayload,
  CustomerOrderOption,
  SupplierOrderDTO,
} from '../../shared/types.js';

function getCurrentShop(): string | null {
  const params = new URLSearchParams(window.location.search);
  const fromUrl = params.get('shop');
  if (fromUrl) {
    try {
      sessionStorage.setItem('shopify_shop', fromUrl);
    } catch {
      // ignore storage restrictions in embedded iframes
    }
    return fromUrl;
  }
  try {
    return sessionStorage.getItem('shopify_shop');
  } catch {
    return null;
  }
}

function getShopQuery(): string {
  const shop = getCurrentShop();
  return shop ? `shop=${encodeURIComponent(shop)}` : '';
}

function buildUrl(path: string, extraParams?: Record<string, string>): string {
  const [basePath, existingQuery] = path.split('?');
  const search = new URLSearchParams(existingQuery || '');
  const shop = getCurrentShop();
  if (shop && !search.has('shop')) search.set('shop', shop);
  if (extraParams) {
    for (const [k, v] of Object.entries(extraParams)) {
      if (v) search.set(k, v);
    }
  }
  const qs = search.toString();
  return qs ? `${basePath}?${qs}` : basePath;
}

async function request<T>(
  path: string,
  init?: RequestInit,
  extraParams?: Record<string, string>
): Promise<T> {
  const res = await fetch(buildUrl(path, extraParams), {
    headers: {
      'Content-Type': 'application/json',
      ...(init?.headers || {}),
    },
    ...init,
  });

  if (!res.ok) {
    let message = `Erreur HTTP ${res.status}`;
    try {
      const errJson = await res.json();
      if (errJson?.error) message = errJson.error;
    } catch {
      // ignore
    }
    throw new Error(message);
  }
  return res.json() as Promise<T>;
}

export const api = {
  getOrders: () => request<{ orders: SupplierOrderDTO[] }>('/api/orders'),

  createOrder: (payload: CreateSupplierOrderPayload) =>
    request<{ order: SupplierOrderDTO }>('/api/orders', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  updateOrder: (id: string, payload: CreateSupplierOrderPayload) =>
    request<{ order: SupplierOrderDTO }>(`/api/orders/${id}`, {
      method: 'PUT',
      body: JSON.stringify(payload),
    }),

  patchOrder: (id: string, patch: Record<string, unknown>) =>
    request<{ order: SupplierOrderDTO }>(`/api/orders/${id}`, {
      method: 'PATCH',
      body: JSON.stringify(patch),
    }),

  toggleReceiveAll: (id: string, received: boolean) =>
    request<{ order: SupplierOrderDTO }>(`/api/orders/${id}/receive-all`, {
      method: 'PATCH',
      body: JSON.stringify({ received }),
    }),

  patchItem: (itemId: string, patch: Record<string, unknown>) =>
    request<{ order: SupplierOrderDTO }>(`/api/items/${itemId}`, {
      method: 'PATCH',
      body: JSON.stringify(patch),
    }),

  deleteOrder: (id: string) =>
    request<{ deleted: boolean; id: string }>(`/api/orders/${id}`, {
      method: 'DELETE',
    }),

  syncTracking: (orderId: string) =>
    request<{ order: SupplierOrderDTO; source: string }>(`/api/orders/${orderId}/sync-tracking`, {
      method: 'POST',
    }),

  syncAllTracking: () =>
    request<{ syncedCount: number; errors: string[]; orders: SupplierOrderDTO[] }>(
      '/api/orders/sync-all-tracking',
      { method: 'POST' }
    ),

  searchProducts: (q = '') =>
    request<{ products: CatalogVariant[]; demoMode: boolean }>(
      '/api/shopify/products',
      undefined,
      q ? { q } : undefined
    ),

  searchCustomerOrders: (q = '') =>
    request<{ orders: CustomerOrderOption[]; demoMode: boolean }>(
      '/api/shopify/orders',
      undefined,
      q ? { q } : undefined
    ),

  getSettings: () => request<AppSettingsDTO>('/api/settings'),

  updateSettings: (payload: {
    currency?: string;
    defaultShippingMode?: 'QUANTITY' | 'VALUE';
    trackingProvider?: 'NONE' | 'SEVENTEEN_TRACK' | 'TRACKINGMORE';
    trackingApiKey?: string | null;
    autoSyncOnLoad?: boolean;
  }) =>
    request<AppSettingsDTO>('/api/settings', {
      method: 'PUT',
      body: JSON.stringify(payload),
    }),

  getExportUrl: (format: 'xlsx' | 'csv') => {
    const qs = getShopQuery();
    return `/api/export/${format}${qs ? `?${qs}` : ''}`;
  },
};
