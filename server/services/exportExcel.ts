import ExcelJS from 'exceljs';
import type { SupplierOrderDTO, SupplierOrderItemDTO } from '../../shared/types.js';
import { TRACKING_STATUS_META } from '../../shared/carriers.js';

function formatDateFr(iso: string | null): string {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleDateString('fr-FR');
}

function formatAllocationsText(item: SupplierOrderItemDTO): string {
  if (!item.allocations || item.allocations.length === 0) {
    return `Stock (×${item.quantity})`;
  }
  const parts = item.allocations.map(
    (a) =>
      `${a.shopifyOrderName}${a.customerName ? ` ${a.customerName}` : ''} (×${a.quantity})`
  );
  if (item.unallocatedStockQuantity > 0) {
    parts.push(`Stock (×${item.unallocatedStockQuantity})`);
  }
  return parts.join(', ');
}

export async function generateSupplierOrdersWorkbook(
  orders: SupplierOrderDTO[],
  currency = 'EUR'
): Promise<Buffer> {
  const workbook = new ExcelJS.Workbook();
  workbook.creator = 'Shopify Suivi Commandes Fournisseurs';
  workbook.created = new Date();

  const currencyFmt = currency === 'EUR' ? '#,##0.00 "€"' : `#,##0.00 "${currency}"`;

  const sheet = workbook.addWorksheet('Suivi Produits (Classeur)', {
    views: [{ state: 'frozen', ySplit: 1, xSplit: 2 }],
  });

  sheet.columns = [
    { header: 'N° Cmd Fournisseur', key: 'orderNumber', width: 18 },
    { header: 'Fournisseur', key: 'supplierName', width: 20 },
    { header: 'Date Cmd', key: 'orderDate', width: 12 },
    { header: 'SKU / Référence', key: 'sku', width: 16 },
    { header: 'Produit', key: 'product', width: 32 },
    { header: 'Qté', key: 'quantity', width: 8 },
    { header: 'Affectations Cmd Clients', key: 'customerOrders', width: 34 },
    { header: 'Achat unit.', key: 'unitPurchase', width: 13 },
    { header: 'Port / unité', key: 'shippingPerUnit', width: 13 },
    { header: 'Coût revient unit.', key: 'totalUnitCost', width: 16 },
    { header: 'Total ligne', key: 'lineTotalCost', width: 14 },
    { header: 'Prix Shopify', key: 'sellingPrice', width: 13 },
    { header: 'Marge unit.', key: 'unitMargin', width: 13 },
    { header: 'Marge %', key: 'marginPercent', width: 11 },
    { header: 'Transporteur', key: 'carrier', width: 15 },
    { header: 'N° Suivi', key: 'trackingNumber', width: 20 },
    { header: 'Statut Colis', key: 'trackingStatus', width: 16 },
    { header: 'Dernier événement', key: 'lastEvent', width: 34 },
    { header: 'Produit Reçu', key: 'received', width: 13 },
    { header: 'Annulé', key: 'cancelled', width: 11 },
    { header: 'Facture Reçue', key: 'invoiceReceived', width: 14 },
    { header: 'Facture Payée', key: 'invoicePaid', width: 14 },
    { header: 'Mode Port', key: 'allocationMode', width: 14 },
  ];

  const headerRow = sheet.getRow(1);
  headerRow.font = { bold: true, color: { argb: 'FFFFFFFF' }, size: 10 };
  headerRow.fill = {
    type: 'pattern',
    pattern: 'solid',
    fgColor: { argb: 'FF046C4E' },
  };
  headerRow.alignment = { vertical: 'middle', horizontal: 'center', wrapText: true };
  headerRow.height = 28;

  for (const order of orders) {
    const statusLabel = TRACKING_STATUS_META[order.trackingStatus]?.label || order.trackingStatus;
    for (const item of order.items) {
      const row = sheet.addRow({
        orderNumber: order.orderNumber,
        supplierName: order.supplierName,
        orderDate: formatDateFr(order.orderDate),
        sku: item.sku,
        product: item.variantTitle
          ? `${item.productTitle} — ${item.variantTitle}`
          : item.productTitle,
        quantity: item.quantity,
        customerOrders: formatAllocationsText(item),
        unitPurchase: item.unitPurchasePrice,
        shippingPerUnit: item.allocatedShippingPerUnit,
        totalUnitCost: item.totalUnitCost,
        lineTotalCost: item.lineTotalCost,
        sellingPrice: item.shopifySellingPrice ?? null,
        unitMargin: item.unitMargin ?? null,
        marginPercent: item.marginPercent != null ? item.marginPercent / 100 : null,
        carrier: order.carrierName || '',
        trackingNumber: order.trackingNumber || '',
        trackingStatus: statusLabel,
        lastEvent: order.trackingLastEvent || '',
        received: item.cancelled
          ? '—'
          : item.received
          ? `OUI (${item.receivedQuantity}/${item.quantity})`
          : item.receivedQuantity > 0
          ? `PARTIEL (${item.receivedQuantity}/${item.quantity})`
          : `NON (0/${item.quantity})`,
        cancelled: item.cancelled ? 'ANNULÉ' : '',
        invoiceReceived: order.invoiceReceived ? 'OUI' : 'NON',
        invoicePaid: order.invoicePaid ? 'OUI' : 'NON',
        allocationMode: order.isFreeShipping
          ? 'Gratuit'
          : order.shippingAllocation === 'VALUE'
          ? 'Prorata valeur'
          : 'Par quantité',
      });

      [
        'unitPurchase',
        'shippingPerUnit',
        'totalUnitCost',
        'lineTotalCost',
        'sellingPrice',
        'unitMargin',
      ].forEach((key) => {
        row.getCell(key).numFmt = currencyFmt;
      });
      row.getCell('marginPercent').numFmt = '0.0%';

      if (item.cancelled) {
        row.font = { strike: true, color: { argb: 'FF8C9196' } };
        row.fill = {
          type: 'pattern',
          pattern: 'solid',
          fgColor: { argb: 'FFF9F9FB' },
        };
      } else if (item.received) {
        row.getCell('received').fill = {
          type: 'pattern',
          pattern: 'solid',
          fgColor: { argb: 'FFE3F5EC' },
        };
        row.getCell('received').font = { bold: true, color: { argb: 'FF0F5132' } };
      }
    }
  }

  sheet.autoFilter = {
    from: { row: 1, column: 1 },
    to: { row: Math.max(1, sheet.rowCount), column: sheet.columnCount },
  };

  const summarySheet = workbook.addWorksheet('Récap Commandes', {
    views: [{ state: 'frozen', ySplit: 1 }],
  });

  summarySheet.columns = [
    { header: 'N° Commande', key: 'orderNumber', width: 18 },
    { header: 'Fournisseur', key: 'supplierName', width: 22 },
    { header: 'Date', key: 'orderDate', width: 12 },
    { header: 'Articles actifs', key: 'activeQty', width: 14 },
    { header: 'Reçus', key: 'receivedProgress', width: 14 },
    { header: 'Total Achats', key: 'purchase', width: 15 },
    { header: 'Frais de port', key: 'shipping', width: 14 },
    { header: 'Coût Total', key: 'landed', width: 15 },
    { header: 'Marge estimée', key: 'margin', width: 15 },
    { header: 'Transporteur', key: 'carrier', width: 16 },
    { header: 'N° Suivi', key: 'trackingNumber', width: 20 },
    { header: 'Statut', key: 'status', width: 16 },
    { header: 'Facture Reçue', key: 'invRec', width: 14 },
    { header: 'Facture Payée', key: 'invPaid', width: 14 },
  ];

  const sumHeader = summarySheet.getRow(1);
  sumHeader.font = { bold: true, color: { argb: 'FFFFFFFF' }, size: 10 };
  sumHeader.fill = {
    type: 'pattern',
    pattern: 'solid',
    fgColor: { argb: 'FF046C4E' },
  };
  sumHeader.height = 26;

  for (const order of orders) {
    const r = summarySheet.addRow({
      orderNumber: order.orderNumber,
      supplierName: order.supplierName,
      orderDate: formatDateFr(order.orderDate),
      activeQty: order.summary.totalActiveQuantity,
      receivedProgress: `${order.summary.receivedItemCount}/${order.summary.activeItemCount}`,
      purchase: order.summary.totalPurchaseAmount,
      shipping: order.summary.effectiveShippingCost,
      landed: order.summary.totalLandedCost,
      margin: order.summary.estimatedMargin,
      carrier: order.carrierName || '',
      trackingNumber: order.trackingNumber || '',
      status: TRACKING_STATUS_META[order.trackingStatus]?.label || order.trackingStatus,
      invRec: order.invoiceReceived ? 'OUI' : 'NON',
      invPaid: order.invoicePaid ? 'OUI' : 'NON',
    });

    ['purchase', 'shipping', 'landed', 'margin'].forEach((k) => {
      r.getCell(k).numFmt = currencyFmt;
    });
  }

  const arrayBuffer = await workbook.xlsx.writeBuffer();
  return Buffer.from(arrayBuffer);
}

export function generateSupplierOrdersCsv(orders: SupplierOrderDTO[]): string {
  const escapeCsv = (val: unknown) => {
    const str = val == null ? '' : String(val);
    if (str.includes(';') || str.includes('"') || str.includes('\n')) {
      return `"${str.replace(/"/g, '""')}"`;
    }
    return str;
  };

  const headers = [
    'N° Cmd Fournisseur',
    'Fournisseur',
    'Date',
    'SKU',
    'Produit',
    'Qté',
    'Affectations Cmd Clients',
    'Achat unitaire',
    'Port par unité',
    'Coût revient unitaire',
    'Total ligne',
    'Prix Shopify',
    'Marge unitaire',
    'Marge %',
    'Transporteur',
    'N° Suivi',
    'Statut colis',
    'Produit reçu',
    'Annulé',
    'Facture reçue',
    'Facture payée',
  ];

  const rows: string[] = [headers.map(escapeCsv).join(';')];

  for (const order of orders) {
    const statusLabel = TRACKING_STATUS_META[order.trackingStatus]?.label || order.trackingStatus;
    for (const item of order.items) {
      rows.push(
        [
          order.orderNumber,
          order.supplierName,
          formatDateFr(order.orderDate),
          item.sku,
          item.variantTitle ? `${item.productTitle} — ${item.variantTitle}` : item.productTitle,
          item.quantity,
          formatAllocationsText(item),
          item.unitPurchasePrice.toFixed(2).replace('.', ','),
          item.allocatedShippingPerUnit.toFixed(2).replace('.', ','),
          item.totalUnitCost.toFixed(2).replace('.', ','),
          item.lineTotalCost.toFixed(2).replace('.', ','),
          item.shopifySellingPrice != null
            ? item.shopifySellingPrice.toFixed(2).replace('.', ',')
            : '',
          item.unitMargin != null ? item.unitMargin.toFixed(2).replace('.', ',') : '',
          item.marginPercent != null ? `${item.marginPercent.toFixed(1).replace('.', ',')}%` : '',
          order.carrierName || '',
          order.trackingNumber || '',
          statusLabel,
          item.cancelled ? 'Annulé' : item.received ? 'OUI' : 'NON',
          item.cancelled ? 'OUI' : 'NON',
          order.invoiceReceived ? 'OUI' : 'NON',
          order.invoicePaid ? 'OUI' : 'NON',
        ]
          .map(escapeCsv)
          .join(';')
      );
    }
  }

  return `\uFEFF${rows.join('\n')}`;
}
