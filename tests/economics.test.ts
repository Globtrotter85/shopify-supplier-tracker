import { describe, expect, it } from 'vitest';
import { computeOrderEconomics, type RawOrderInput } from '../shared/economics.js';
import { detectCarrierCode, getCarrierInfo } from '../shared/carriers.js';

function makeBaseOrder(overrides?: Partial<RawOrderInput>): RawOrderInput {
  return {
    id: 'ord-1',
    shop: 'demo.myshopify.com',
    orderNumber: 'PO-2026-100',
    supplierName: 'Fournisseur Test',
    orderDate: '2026-12-01T00:00:00.000Z',
    expectedDeliveryDate: null,
    shippingCost: 20,
    isFreeShipping: false,
    shippingAllocation: 'QUANTITY',
    carrierCode: null,
    carrierName: null,
    trackingNumber: '05168942107832',
    trackingStatus: 'IN_TRANSIT',
    trackingLastEvent: null,
    trackingLastLocation: null,
    trackingLastUpdate: null,
    trackingEventsJson: null,
    invoiceReceived: false,
    invoicePaid: false,
    invoiceNumber: null,
    notes: null,
    createdAt: '2026-12-01T00:00:00.000Z',
    updatedAt: '2026-12-01T00:00:00.000Z',
    items: [
      {
        id: 'item-1',
        supplierOrderId: 'ord-1',
        shopifyProductId: null,
        shopifyVariantId: null,
        productTitle: 'Produit A',
        variantTitle: null,
        sku: '66037',
        productImageUrl: null,
        quantity: 2,
        unitPurchasePrice: 10,
        shopifySellingPrice: 40,
        allocations: [
          {
            id: 'al-1',
            shopifyOrderId: 'gid://shopify/Order/1',
            shopifyOrderName: '#1042',
            customerName: 'Camille',
            quantity: 1,
          },
          {
            id: 'al-2',
            shopifyOrderId: 'gid://shopify/Order/2',
            shopifyOrderName: '#1051',
            customerName: 'Thomas',
            quantity: 1,
          },
        ],
        received: true,
        receivedQuantity: 2,
        receivedAt: '2026-12-02T00:00:00.000Z',
        cancelled: false,
        cancellationReason: null,
      },
      {
        id: 'item-2',
        supplierOrderId: 'ord-1',
        shopifyProductId: null,
        shopifyVariantId: null,
        productTitle: 'Produit B',
        variantTitle: null,
        sku: 'SKU-B',
        productImageUrl: null,
        quantity: 3,
        unitPurchasePrice: 40,
        shopifySellingPrice: 100,
        allocations: [
          {
            id: 'al-3',
            shopifyOrderId: 'gid://shopify/Order/3',
            shopifyOrderName: '#1048',
            customerName: 'Sophie',
            quantity: 1,
          },
        ],
        received: false,
        receivedQuantity: 0,
        receivedAt: null,
        cancelled: false,
        cancellationReason: null,
      },
    ],
    ...overrides,
  };
}

describe('computeOrderEconomics', () => {
  it('tracks partial reception (e.g. 5 received out of 10 ordered)', () => {
    const base = makeBaseOrder();
    base.items[0].quantity = 10;
    base.items[0].received = false;
    base.items[0].receivedQuantity = 5;
    const result = computeOrderEconomics(base);

    expect(result.items[0].receivedQuantity).toBe(5);
    expect(result.items[0].partiallyReceived).toBe(true);
    expect(result.items[0].received).toBe(false);
    expect(result.summary.receivedUnitCount).toBe(5);
    expect(result.summary.totalActiveQuantity).toBe(13);
    expect(result.summary.partiallyReceived).toBe(true);
    expect(result.summary.allReceived).toBe(false);
  });

  it('computes multi-client allocations and unallocated stock accurately', () => {
    const result = computeOrderEconomics(makeBaseOrder());
    // SKU 66037: qty 2, 1 pour #1042 + 1 pour #1051 => 0 stock
    expect(result.items[0].allocations).toHaveLength(2);
    expect(result.items[0].allocatedQuantity).toBe(2);
    expect(result.items[0].unallocatedStockQuantity).toBe(0);

    // SKU-B: qty 3, 1 pour #1048 => 2 en stock
    expect(result.items[1].allocatedQuantity).toBe(1);
    expect(result.items[1].unallocatedStockQuantity).toBe(2);
  });

  it('allocates shipping cost evenly per unit in QUANTITY mode', () => {
    const result = computeOrderEconomics(
      makeBaseOrder({ shippingCost: 25, shippingAllocation: 'QUANTITY' })
    );
    // 5 unités au total => 5 € / unité
    expect(result.items[0].allocatedShippingPerUnit).toBe(5);
    expect(result.items[0].totalUnitCost).toBe(15);
    expect(result.items[0].unitMargin).toBe(25);
    expect(result.items[0].marginPercent).toBe(62.5);

    expect(result.items[1].allocatedShippingPerUnit).toBe(5);
    expect(result.items[1].totalUnitCost).toBe(45);
    expect(result.summary.totalLandedCost).toBe(165); // (2*10 + 3*40) + 25
  });

  it('allocates shipping cost proportionally by purchase value in VALUE mode', () => {
    const base = makeBaseOrder({ shippingCost: 20, shippingAllocation: 'VALUE' });
    base.items[1].quantity = 2; // 2*10=20, 2*40=80 => total=100
    const result = computeOrderEconomics(base);

    expect(result.items[0].allocatedShippingTotal).toBe(4);
    expect(result.items[0].allocatedShippingPerUnit).toBe(2);
    expect(result.items[0].totalUnitCost).toBe(12);

    expect(result.items[1].allocatedShippingTotal).toBe(16);
    expect(result.items[1].allocatedShippingPerUnit).toBe(8);
    expect(result.items[1].totalUnitCost).toBe(48);
  });

  it('zeroes shipping cost when isFreeShipping is true', () => {
    const result = computeOrderEconomics(makeBaseOrder({ shippingCost: 25, isFreeShipping: true }));
    expect(result.summary.effectiveShippingCost).toBe(0);
    expect(result.items[0].allocatedShippingPerUnit).toBe(0);
    expect(result.items[0].totalUnitCost).toBe(10);
  });

  it('excludes cancelled items from shipping allocation, totals, and allReceived check', () => {
    const base = makeBaseOrder({ shippingCost: 20, shippingAllocation: 'QUANTITY' });
    base.items[1].cancelled = true;
    const result = computeOrderEconomics(base);

    expect(result.items[0].allocatedShippingPerUnit).toBe(10);
    expect(result.items[0].totalUnitCost).toBe(20);
    expect(result.items[1].allocatedShippingPerUnit).toBe(0);
    expect(result.items[1].lineTotalCost).toBe(0);

    expect(result.summary.activeItemCount).toBe(1);
    expect(result.summary.cancelledItemCount).toBe(1);
    expect(result.summary.allReceived).toBe(true);
    expect(result.summary.totalLandedCost).toBe(40);
  });
});

describe('carrier auto-detection & URLs', () => {
  it('detects DPD, Chronopost, Colis Privé, Colissimo, Mondial Relay, and UPS', () => {
    expect(detectCarrierCode('05168942107832')).toBe('dpd');
    expect(detectCarrierCode('XY482910345FR')).toBe('chronopost');
    expect(detectCarrierCode('P009845123678')).toBe('colis-prive');
    expect(detectCarrierCode('6A21489301245')).toBe('colissimo');
    expect(detectCarrierCode('12345678')).toBe('mondial-relay');
    expect(detectCarrierCode('1Z999AA10123456784')).toBe('ups');
  });

  it('builds valid direct carrier tracking URLs', () => {
    const info = getCarrierInfo(null, 'XY482910345FR');
    expect(info.code).toBe('chronopost');
    expect(info.trackingUrl).toContain('chronopost.fr');
  });
});
