export type ShippingAllocationMode = 'QUANTITY' | 'VALUE';

export type TrackingProvider = 'NONE' | 'SEVENTEEN_TRACK' | 'TRACKINGMORE';

export type TrackingStatus =
  | 'PENDING'
  | 'INFO_RECEIVED'
  | 'IN_TRANSIT'
  | 'OUT_FOR_DELIVERY'
  | 'DELIVERED'
  | 'EXCEPTION';

export type CarrierCode =
  | 'dpd'
  | 'colis-prive'
  | 'chronopost'
  | 'colissimo'
  | 'mondial-relay'
  | 'ups'
  | 'dhl'
  | 'gls'
  | 'fedex'
  | 'other';

export interface TrackingEvent {
  date: string;
  location: string;
  description: string;
  status?: TrackingStatus;
}

export interface CustomerOrderAllocationDTO {
  id: string;
  shopifyOrderId: string | null;
  shopifyOrderName: string;
  customerName: string | null;
  quantity: number;
}

export interface CustomerOrderAllocationInput {
  id?: string;
  shopifyOrderId?: string | null;
  shopifyOrderName: string;
  customerName?: string | null;
  quantity: number;
}

export interface SupplierOrderItemDTO {
  id: string;
  supplierOrderId: string;
  shopifyProductId: string | null;
  shopifyVariantId: string | null;
  productTitle: string;
  variantTitle: string | null;
  sku: string;
  productImageUrl: string | null;
  quantity: number;
  unitPurchasePrice: number;
  shopifySellingPrice: number | null;
  allocations: CustomerOrderAllocationDTO[];
  allocatedQuantity: number;
  unallocatedStockQuantity: number;
  received: boolean;
  receivedQuantity: number;
  partiallyReceived: boolean;
  receivedAt: string | null;
  cancelled: boolean;
  cancellationReason: string | null;
  allocatedShippingPerUnit: number;
  allocatedShippingTotal: number;
  totalUnitCost: number;
  lineTotalCost: number;
  unitMargin: number | null;
  marginPercent: number | null;
}

export interface SupplierOrderDTO {
  id: string;
  shop: string;
  orderNumber: string;
  supplierName: string;
  orderDate: string;
  expectedDeliveryDate: string | null;
  shippingCost: number;
  isFreeShipping: boolean;
  shippingAllocation: ShippingAllocationMode;
  carrierCode: CarrierCode | null;
  carrierName: string | null;
  trackingNumber: string | null;
  trackingUrl: string | null;
  trackingStatus: TrackingStatus;
  trackingLastEvent: string | null;
  trackingLastLocation: string | null;
  trackingLastUpdate: string | null;
  trackingEvents: TrackingEvent[];
  invoiceReceived: boolean;
  invoicePaid: boolean;
  invoiceNumber: string | null;
  notes: string | null;
  items: SupplierOrderItemDTO[];
  summary: {
    activeItemCount: number;
    cancelledItemCount: number;
    totalActiveQuantity: number;
    receivedUnitCount: number;
    receivedItemCount: number;
    allReceived: boolean;
    partiallyReceived: boolean;
    totalPurchaseAmount: number;
    effectiveShippingCost: number;
    totalLandedCost: number;
    estimatedRevenue: number;
    estimatedMargin: number;
    averageMarginPercent: number | null;
  };
  createdAt: string;
  updatedAt: string;
}

export interface CatalogVariant {
  shopifyProductId: string;
  shopifyVariantId: string;
  productTitle: string;
  variantTitle: string | null;
  sku: string;
  sellingPrice: number;
  inventoryQuantity: number;
  imageUrl: string | null;
}

export interface CustomerOrderOption {
  shopifyOrderId: string;
  orderName: string;
  customerName: string;
  createdAt: string;
  financialStatus: string;
  fulfillmentStatus: string;
  totalPrice: number;
  lineItemSkus: string[];
}

export interface AppSettingsDTO {
  shop: string;
  demoMode: boolean;
  currency: string;
  defaultShippingMode: ShippingAllocationMode;
  trackingProvider: TrackingProvider;
  hasTrackingApiKey: boolean;
  trackingApiKeyMasked: string | null;
  autoSyncOnLoad: boolean;
}

export interface CreateSupplierOrderPayload {
  orderNumber: string;
  supplierName: string;
  orderDate?: string;
  expectedDeliveryDate?: string | null;
  shippingCost: number;
  isFreeShipping: boolean;
  shippingAllocation: ShippingAllocationMode;
  carrierCode?: CarrierCode | null;
  trackingNumber?: string | null;
  invoiceReceived?: boolean;
  invoicePaid?: boolean;
  invoiceNumber?: string | null;
  notes?: string | null;
  items: Array<{
    id?: string;
    shopifyProductId?: string | null;
    shopifyVariantId?: string | null;
    productTitle: string;
    variantTitle?: string | null;
    sku: string;
    productImageUrl?: string | null;
    quantity: number;
    unitPurchasePrice: number;
    shopifySellingPrice?: number | null;
    allocations: CustomerOrderAllocationInput[];
    received?: boolean;
    receivedQuantity?: number;
    cancelled?: boolean;
    cancellationReason?: string | null;
  }>;
}
