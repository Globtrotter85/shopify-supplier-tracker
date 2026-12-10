import type {
  CustomerOrderAllocationDTO,
  ShippingAllocationMode,
  SupplierOrderDTO,
  SupplierOrderItemDTO,
  TrackingEvent,
  TrackingStatus,
} from './types.js';
import { getCarrierInfo } from './carriers.js';

export interface RawAllocationInput {
  id: string;
  shopifyOrderId: string | null;
  shopifyOrderName: string;
  customerName: string | null;
  quantity: number;
}

export interface RawItemInput {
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
  allocations?: RawAllocationInput[];
  received: boolean;
  receivedQuantity: number;
  receivedAt: Date | string | null;
  cancelled: boolean;
  cancellationReason: string | null;
}

export interface RawOrderInput {
  id: string;
  shop: string;
  orderNumber: string;
  supplierName: string;
  orderDate: Date | string;
  expectedDeliveryDate: Date | string | null;
  shippingCost: number;
  isFreeShipping: boolean;
  shippingAllocation: string;
  carrierCode: string | null;
  carrierName: string | null;
  trackingNumber: string | null;
  trackingStatus: string;
  trackingLastEvent: string | null;
  trackingLastLocation: string | null;
  trackingLastUpdate: Date | string | null;
  trackingEventsJson: string | null;
  invoiceReceived: boolean;
  invoicePaid: boolean;
  invoiceNumber: string | null;
  notes: string | null;
  items: RawItemInput[];
  createdAt: Date | string;
  updatedAt: Date | string;
}

export function round2(value: number): number {
  return Math.round((value + Number.EPSILON) * 100) / 100;
}

function toIsoString(val: Date | string | null | undefined): string | null {
  if (!val) return null;
  if (val instanceof Date) return val.toISOString();
  return val;
}

/**
 * Calcule la répartition des frais de port, le coût de revient unitaire,
 * la marge brute Shopify, le reliquat stock et l'avancement de réception partielle/totale.
 */
export function computeOrderEconomics(order: RawOrderInput): SupplierOrderDTO {
  const mode: ShippingAllocationMode =
    order.shippingAllocation === 'VALUE' ? 'VALUE' : 'QUANTITY';

  const effectiveShippingCost = order.isFreeShipping ? 0 : Math.max(0, order.shippingCost || 0);
  const activeItems = order.items.filter((item) => !item.cancelled);
  const totalActiveQuantity = activeItems.reduce((sum, item) => sum + Math.max(0, item.quantity), 0);
  const totalActivePurchase = activeItems.reduce(
    (sum, item) => sum + Math.max(0, item.quantity) * Math.max(0, item.unitPurchasePrice),
    0
  );

  const enrichedItems: SupplierOrderItemDTO[] = order.items.map((item) => {
    const allocations: CustomerOrderAllocationDTO[] = (item.allocations ?? []).map((a) => ({
      id: a.id,
      shopifyOrderId: a.shopifyOrderId,
      shopifyOrderName: a.shopifyOrderName,
      customerName: a.customerName,
      quantity: Math.max(1, a.quantity),
    }));

    const allocatedQuantity = allocations.reduce((sum, a) => sum + a.quantity, 0);
    const unallocatedStockQuantity = Math.max(0, item.quantity - allocatedQuantity);

    const safeQty = Math.max(0, item.quantity);
    const clampedReceivedQty = item.cancelled
      ? 0
      : Math.max(
          0,
          Math.min(
            safeQty,
            item.receivedQuantity > 0 ? item.receivedQuantity : item.received ? safeQty : 0
          )
        );
    const isFullyReceived = !item.cancelled && safeQty > 0 && clampedReceivedQty >= safeQty;
    const isPartiallyReceived =
      !item.cancelled && clampedReceivedQty > 0 && clampedReceivedQty < safeQty;

    if (item.cancelled || safeQty <= 0) {
      return {
        ...item,
        allocations,
        allocatedQuantity,
        unallocatedStockQuantity,
        received: false,
        receivedQuantity: 0,
        partiallyReceived: false,
        receivedAt: toIsoString(item.receivedAt),
        allocatedShippingPerUnit: 0,
        allocatedShippingTotal: 0,
        totalUnitCost: 0,
        lineTotalCost: 0,
        unitMargin: null,
        marginPercent: null,
      };
    }

    let allocatedShippingTotal = 0;
    if (effectiveShippingCost > 0) {
      if (mode === 'VALUE' && totalActivePurchase > 0) {
        const linePurchase = safeQty * item.unitPurchasePrice;
        allocatedShippingTotal = effectiveShippingCost * (linePurchase / totalActivePurchase);
      } else if (totalActiveQuantity > 0) {
        allocatedShippingTotal = effectiveShippingCost * (safeQty / totalActiveQuantity);
      }
    }

    const allocatedShippingPerUnit = safeQty > 0 ? allocatedShippingTotal / safeQty : 0;
    const totalUnitCost = item.unitPurchasePrice + allocatedShippingPerUnit;
    const lineTotalCost = totalUnitCost * safeQty;

    let unitMargin: number | null = null;
    let marginPercent: number | null = null;
    if (item.shopifySellingPrice != null && item.shopifySellingPrice > 0) {
      unitMargin = round2(item.shopifySellingPrice - totalUnitCost);
      marginPercent = round2((unitMargin / item.shopifySellingPrice) * 100);
    }

    return {
      ...item,
      allocations,
      allocatedQuantity,
      unallocatedStockQuantity,
      received: isFullyReceived,
      receivedQuantity: clampedReceivedQty,
      partiallyReceived: isPartiallyReceived,
      receivedAt: toIsoString(item.receivedAt),
      allocatedShippingPerUnit: round2(allocatedShippingPerUnit),
      allocatedShippingTotal: round2(allocatedShippingTotal),
      totalUnitCost: round2(totalUnitCost),
      lineTotalCost: round2(lineTotalCost),
      unitMargin,
      marginPercent,
    };
  });

  const activeEnriched = enrichedItems.filter((i) => !i.cancelled);
  const receivedItemCount = activeEnriched.filter((i) => i.received).length;
  const receivedUnitCount = activeEnriched.reduce((sum, i) => sum + i.receivedQuantity, 0);
  const activeItemCount = activeEnriched.length;
  const cancelledItemCount = enrichedItems.length - activeItemCount;
  const allReceived = totalActiveQuantity > 0 && receivedUnitCount >= totalActiveQuantity;
  const partiallyReceived = receivedUnitCount > 0 && receivedUnitCount < totalActiveQuantity;

  const totalPurchaseAmount = round2(totalActivePurchase);
  const totalLandedCost = round2(
    totalActivePurchase + (activeItemCount > 0 ? effectiveShippingCost : 0)
  );

  let estimatedRevenue = 0;
  let revenueCostBase = 0;
  for (const item of enrichedItems) {
    if (!item.cancelled && item.shopifySellingPrice != null && item.shopifySellingPrice > 0) {
      estimatedRevenue += item.shopifySellingPrice * item.quantity;
      revenueCostBase += item.lineTotalCost;
    }
  }
  estimatedRevenue = round2(estimatedRevenue);
  const estimatedMargin = round2(estimatedRevenue - revenueCostBase);
  const averageMarginPercent =
    estimatedRevenue > 0 ? round2((estimatedMargin / estimatedRevenue) * 100) : null;

  let trackingEvents: TrackingEvent[] = [];
  if (order.trackingEventsJson) {
    try {
      const parsed = JSON.parse(order.trackingEventsJson);
      if (Array.isArray(parsed)) {
        trackingEvents = parsed;
      }
    } catch {
      trackingEvents = [];
    }
  }

  const carrierInfo = getCarrierInfo(order.carrierCode, order.trackingNumber);

  return {
    id: order.id,
    shop: order.shop,
    orderNumber: order.orderNumber,
    supplierName: order.supplierName,
    orderDate: toIsoString(order.orderDate) ?? new Date().toISOString(),
    expectedDeliveryDate: toIsoString(order.expectedDeliveryDate),
    shippingCost: round2(order.shippingCost || 0),
    isFreeShipping: order.isFreeShipping,
    shippingAllocation: mode,
    carrierCode: carrierInfo.code,
    carrierName: order.carrierName || carrierInfo.name,
    trackingNumber: order.trackingNumber,
    trackingUrl: carrierInfo.trackingUrl,
    trackingStatus: (order.trackingStatus as TrackingStatus) || 'PENDING',
    trackingLastEvent: order.trackingLastEvent,
    trackingLastLocation: order.trackingLastLocation,
    trackingLastUpdate: toIsoString(order.trackingLastUpdate),
    trackingEvents,
    invoiceReceived: order.invoiceReceived,
    invoicePaid: order.invoicePaid,
    invoiceNumber: order.invoiceNumber,
    notes: order.notes,
    items: enrichedItems,
    summary: {
      activeItemCount,
      cancelledItemCount,
      totalActiveQuantity,
      receivedUnitCount,
      receivedItemCount,
      allReceived,
      partiallyReceived,
      totalPurchaseAmount,
      effectiveShippingCost: round2(effectiveShippingCost),
      totalLandedCost,
      estimatedRevenue,
      estimatedMargin,
      averageMarginPercent,
    },
    createdAt: toIsoString(order.createdAt) ?? new Date().toISOString(),
    updatedAt: toIsoString(order.updatedAt) ?? new Date().toISOString(),
  };
}
