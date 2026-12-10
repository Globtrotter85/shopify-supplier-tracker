import React from 'react';
import {
  Ban,
  Check,
  Edit3,
  ExternalLink,
  Plus,
  RefreshCw,
  RotateCcw,
  Trash2,
  Truck,
} from 'lucide-react';
import type {
  ShippingAllocationMode,
  SupplierOrderDTO,
  SupplierOrderItemDTO,
} from '../../shared/types.js';
import { TRACKING_STATUS_META } from '../../shared/carriers.js';
import { formatCurrency, formatShortDate, getMarginClass } from '../utils/format.js';

export interface VisibleColumns {
  clients: boolean;
  pa: boolean;
  port: boolean;
  pr: boolean;
  margin: boolean;
  tracking: boolean;
  invoice: boolean;
}

export const DEFAULT_VISIBLE_COLUMNS: VisibleColumns = {
  clients: true,
  pa: false,
  port: false,
  pr: false,
  margin: false,
  tracking: true,
  invoice: true,
};

interface Props {
  orders: SupplierOrderDTO[];
  viewMode: 'flat' | 'grouped';
  visibleColumns: VisibleColumns;
  currency: string;
  syncingOrderId: string | null;
  onEditOrder: (order: SupplierOrderDTO) => void;
  onDeleteOrder: (order: SupplierOrderDTO) => void;
  onOpenTracking: (order: SupplierOrderDTO) => void;
  onOpenAllocations: (order: SupplierOrderDTO, item: SupplierOrderItemDTO) => void;
  onSyncTracking: (orderId: string) => void;
  onPatchOrder: (orderId: string, patch: Record<string, unknown>) => void;
  onToggleReceiveAll: (orderId: string, received: boolean) => void;
  onPatchItem: (itemId: string, patch: Record<string, unknown>) => void;
}

export const OrderSpreadsheetTable: React.FC<Props> = ({
  orders,
  viewMode,
  visibleColumns: cols,
  currency,
  syncingOrderId,
  onEditOrder,
  onDeleteOrder,
  onOpenTracking,
  onOpenAllocations,
  onSyncTracking,
  onPatchOrder,
  onToggleReceiveAll,
  onPatchItem,
}) => {
  if (orders.length === 0) {
    return (
      <div className="empty-state">
        <div style={{ fontWeight: 600, color: 'var(--text-primary)', fontSize: 14 }}>
          Aucune commande
        </div>
      </div>
    );
  }

  const hasFinancialCols = cols.pa || cols.port || cols.pr || cols.margin;

  const totals = orders.reduce(
    (acc, o) => {
      acc.qty += o.summary.totalActiveQuantity;
      acc.received += o.summary.receivedUnitCount;
      acc.purchase += o.summary.totalPurchaseAmount;
      acc.shipping += o.summary.effectiveShippingCost;
      acc.landed += o.summary.totalLandedCost;
      acc.revenue += o.summary.estimatedRevenue;
      acc.margin += o.summary.estimatedMargin;
      return acc;
    },
    { qty: 0, received: 0, purchase: 0, shipping: 0, landed: 0, revenue: 0, margin: 0 }
  );
  const globalMarginPct = totals.revenue > 0 ? (totals.margin / totals.revenue) * 100 : null;

  const renderAllocationsCell = (order: SupplierOrderDTO, item: SupplierOrderItemDTO) => (
    <div className="alloc-stack">
      <div className="alloc-chip-row">
        {item.allocations.map((alloc) => (
          <button
            key={alloc.id}
            type="button"
            className="customer-pill"
            onClick={() => onOpenAllocations(order, item)}
            title="Modifier l’attribution"
          >
            <strong className="mono">{alloc.shopifyOrderName}</strong>
            {alloc.customerName && (
              <span
                style={{
                  maxWidth: 78,
                  overflow: 'hidden',
                  textOverflow: 'ellipsis',
                  whiteSpace: 'nowrap',
                }}
              >
                {alloc.customerName.split(' ')[0]}
              </span>
            )}
            <span className="customer-pill-qty">×{alloc.quantity}</span>
          </button>
        ))}

        {item.unallocatedStockQuantity > 0 && (
          <button
            type="button"
            className="stock-pill"
            onClick={() => onOpenAllocations(order, item)}
          >
            {item.allocations.length > 0
              ? `+${item.unallocatedStockQuantity} Stock`
              : `Stock`}
          </button>
        )}

        {!item.cancelled && (
          <button
            type="button"
            className="alloc-add-btn"
            onClick={() => onOpenAllocations(order, item)}
            title="Attribuer à un client"
          >
            <Plus size={11} />
          </button>
        )}
      </div>
    </div>
  );

  const renderReceptionCell = (item: SupplierOrderItemDTO) => {
    if (item.cancelled) {
      return <span style={{ color: 'var(--text-muted)' }}>—</span>;
    }

    const isFull = item.received;
    const isPartial = item.partiallyReceived;

    const handleToggleFull = () => {
      onPatchItem(item.id, { receivedQuantity: isFull ? 0 : item.quantity });
    };

    const handleSetQty = (val: number) => {
      const clamped = Math.max(0, Math.min(item.quantity, val));
      onPatchItem(item.id, { receivedQuantity: clamped });
    };

    return (
      <div
        className={`receipt-control ${
          isFull ? 'receipt-control--full' : isPartial ? 'receipt-control--partial' : ''
        }`}
      >
        <input
          type="checkbox"
          className={`excel-checkbox ${isPartial ? 'excel-checkbox--partial' : ''}`}
          checked={isFull}
          onChange={handleToggleFull}
          title={isFull ? 'Tout décocher' : 'Tout marquer reçu'}
        />

        {item.quantity > 1 && (
          <div className="receipt-stepper">
            <button
              type="button"
              className="stepper-btn"
              disabled={item.receivedQuantity <= 0}
              onClick={() => handleSetQty(item.receivedQuantity - 1)}
              aria-label="Retirer 1 reçu"
            >
              −
            </button>
            <input
              type="number"
              min={0}
              max={item.quantity}
              className="receipt-num-input"
              value={item.receivedQuantity}
              onChange={(e) => {
                const parsed = parseInt(e.target.value, 10);
                handleSetQty(Number.isNaN(parsed) ? 0 : parsed);
              }}
              aria-label="Quantité reçue"
            />
            <span className="receipt-denom">/{item.quantity}</span>
            <button
              type="button"
              className="stepper-btn"
              disabled={item.receivedQuantity >= item.quantity}
              onClick={() => handleSetQty(item.receivedQuantity + 1)}
              aria-label="Ajouter 1 reçu"
            >
              +
            </button>
          </div>
        )}
      </div>
    );
  };

  const renderInvoiceCell = (order: SupplierOrderDTO) => (
    <div className="invoice-chips">
      <button
        type="button"
        className={`inv-chip ${order.invoiceReceived ? 'inv-chip--on' : ''}`}
        onClick={() => onPatchOrder(order.id, { invoiceReceived: !order.invoiceReceived })}
        title="Facture reçue"
      >
        {order.invoiceReceived && <Check size={12} />}
        Reçue
      </button>
      <button
        type="button"
        className={`inv-chip ${order.invoicePaid ? 'inv-chip--on' : ''}`}
        onClick={() => onPatchOrder(order.id, { invoicePaid: !order.invoicePaid })}
        title="Facture payée"
      >
        {order.invoicePaid && <Check size={12} />}
        Payée
      </button>
    </div>
  );

  const renderTrackingCell = (order: SupplierOrderDTO) => {
    const statusMeta = TRACKING_STATUS_META[order.trackingStatus] || TRACKING_STATUS_META.PENDING;
    const isSyncing = syncingOrderId === order.id;

    return (
      <div className="tracking-cell">
        <div className="tracking-top">
          {order.carrierName && (
            <span className="carrier-chip">
              <span className={`carrier-dot carrier-dot--${order.carrierCode || 'other'}`} />
              {order.carrierName.split(' ')[0]}
            </span>
          )}
          <button
            type="button"
            className={`status-pill status-pill--${statusMeta.tone}`}
            onClick={() => onOpenTracking(order)}
          >
            <span className="status-dot" />
            {statusMeta.label}
          </button>
          {order.trackingNumber && (
            <button
              type="button"
              className="btn btn-ghost btn-icon"
              style={{ padding: 3 }}
              onClick={() => onSyncTracking(order.id)}
              disabled={isSyncing}
              title="Actualiser"
            >
              <RefreshCw size={12} className={isSyncing ? 'spin' : ''} />
            </button>
          )}
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
          {order.trackingNumber ? (
            order.trackingUrl ? (
              <a
                href={order.trackingUrl}
                target="_blank"
                rel="noreferrer"
                className="tracking-link"
              >
                {order.trackingNumber}
                <ExternalLink size={11} />
              </a>
            ) : (
              <span className="mono" style={{ fontSize: 11.5 }}>
                {order.trackingNumber}
              </span>
            )
          ) : (
            <button
              type="button"
              className="btn btn-ghost btn-sm"
              style={{ padding: '2px 6px', fontSize: 11.5 }}
              onClick={() => onOpenTracking(order)}
            >
              <Truck size={12} />+ Suivi
            </button>
          )}
        </div>
      </div>
    );
  };

  if (viewMode === 'grouped') {
    return (
      <div className="grouped-list">
        {orders.map((order) => (
          <div className="order-group-card" key={order.id}>
            <div className="order-group-header">
              <div className="order-group-meta">
                <div>
                  <div className="order-cell-num">
                    <span className="mono">{order.orderNumber}</span>
                    <span style={{ fontWeight: 500, color: 'var(--text-secondary)' }}>
                      · {order.supplierName}
                    </span>
                  </div>
                  <div className="order-cell-date">{formatShortDate(order.orderDate)}</div>
                </div>
                {cols.tracking && renderTrackingCell(order)}
              </div>

              <div className="order-group-controls">
                {cols.port && !order.isFreeShipping && order.shippingCost > 0 && (
                  <select
                    className="select"
                    style={{ width: 'auto', padding: '5px 9px', fontSize: 12 }}
                    value={order.shippingAllocation}
                    onChange={(e) =>
                      onPatchOrder(order.id, {
                        shippingAllocation: e.target.value as ShippingAllocationMode,
                      })
                    }
                  >
                    <option value="QUANTITY">
                      Port {formatCurrency(order.shippingCost, currency)} · qté
                    </option>
                    <option value="VALUE">
                      Port {formatCurrency(order.shippingCost, currency)} · valeur
                    </option>
                  </select>
                )}

                {cols.invoice && (
                  <div style={{ display: 'flex', gap: 6 }}>
                    <button
                      type="button"
                      className={`inv-chip ${order.invoiceReceived ? 'inv-chip--on' : ''}`}
                      onClick={() =>
                        onPatchOrder(order.id, { invoiceReceived: !order.invoiceReceived })
                      }
                    >
                      {order.invoiceReceived && <Check size={12} />}
                      Fact. reçue
                    </button>
                    <button
                      type="button"
                      className={`inv-chip ${order.invoicePaid ? 'inv-chip--on' : ''}`}
                      onClick={() => onPatchOrder(order.id, { invoicePaid: !order.invoicePaid })}
                    >
                      {order.invoicePaid && <Check size={12} />}
                      Payée
                    </button>
                  </div>
                )}

                <label
                  className={`check-pill ${order.summary.allReceived ? 'check-pill--checked' : ''}`}
                >
                  <input
                    type="checkbox"
                    className={`excel-checkbox ${
                      order.summary.partiallyReceived ? 'excel-checkbox--partial' : ''
                    }`}
                    checked={order.summary.allReceived}
                    disabled={order.summary.activeItemCount === 0}
                    onChange={(e) => onToggleReceiveAll(order.id, e.target.checked)}
                  />
                  {order.summary.receivedUnitCount}/{order.summary.totalActiveQuantity}
                </label>

                <div style={{ display: 'flex', gap: 2 }}>
                  <button
                    type="button"
                    className="btn btn-ghost btn-icon"
                    onClick={() => onEditOrder(order)}
                    title="Modifier"
                  >
                    <Edit3 size={15} />
                  </button>
                  <button
                    type="button"
                    className="btn btn-danger-ghost btn-icon"
                    onClick={() => onDeleteOrder(order)}
                    title="Supprimer"
                  >
                    <Trash2 size={15} />
                  </button>
                </div>
              </div>
            </div>

            <div className="sheet-scroll">
              <table
                className={`sheet-table ${!hasFinancialCols ? 'sheet-table--compact' : ''}`}
                style={{ minWidth: hasFinancialCols ? 1020 : 720 }}
              >
                <thead>
                  <tr>
                    <th>Produit</th>
                    <th className="num">Qté</th>
                    {cols.clients && <th>Clients</th>}
                    {cols.pa && <th className="num">PA / u</th>}
                    {cols.port && <th className="num">Port / u</th>}
                    {cols.pr && <th className="num">PR / u</th>}
                    {cols.margin && <th className="num">Marge</th>}
                    <th className="center">Réception</th>
                    <th className="center" />
                  </tr>
                </thead>
                <tbody>
                  {order.items.map((item) => (
                    <tr key={item.id} className={item.cancelled ? 'row-cancelled' : ''}>
                      <td>
                        <div className="product-title strike-on-cancel">{item.productTitle}</div>
                        <div className="product-meta">
                          <span className="sku-tag mono">{item.sku}</span>
                          {item.cancelled && (
                            <span className="status-pill status-pill--critical">Annulé</span>
                          )}
                        </div>
                      </td>
                      <td className="num mono strike-on-cancel" style={{ fontWeight: 600 }}>
                        {item.quantity}
                      </td>
                      {cols.clients && <td>{renderAllocationsCell(order, item)}</td>}
                      {cols.pa && (
                        <td className="num mono strike-on-cancel">
                          {formatCurrency(item.unitPurchasePrice, currency)}
                        </td>
                      )}
                      {cols.port && (
                        <td className="num mono strike-on-cancel">
                          {item.cancelled
                            ? '—'
                            : formatCurrency(item.allocatedShippingPerUnit, currency)}
                        </td>
                      )}
                      {cols.pr && (
                        <td className="num mono" style={{ fontWeight: 700 }}>
                          {item.cancelled ? '—' : formatCurrency(item.totalUnitCost, currency)}
                        </td>
                      )}
                      {cols.margin && (
                        <td className="num">
                          {item.cancelled ? (
                            '—'
                          ) : (
                            <span className={`mono ${getMarginClass(item.marginPercent)}`}>
                              +{formatCurrency(item.unitMargin, currency)} (
                              {item.marginPercent?.toFixed(0) ?? '—'}%)
                            </span>
                          )}
                        </td>
                      )}
                      <td style={{ textAlign: 'center' }}>{renderReceptionCell(item)}</td>
                      <td style={{ textAlign: 'center' }}>
                        <button
                          type="button"
                          className="btn btn-ghost btn-icon"
                          onClick={() => onPatchItem(item.id, { cancelled: !item.cancelled })}
                          title={item.cancelled ? 'Rétablir' : 'Annuler'}
                        >
                          {item.cancelled ? (
                            <RotateCcw size={14} color="#057a55" />
                          ) : (
                            <Ban size={14} color="#b91c1c" />
                          )}
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        ))}
      </div>
    );
  }

  // === VUE CLASSEUR EXCEL ÉPURÉE ===
  const flatRows: Array<{
    order: SupplierOrderDTO;
    item: SupplierOrderItemDTO;
    orderIdx: number;
    isFirstInOrder: boolean;
    orderRowSpan: number;
  }> = [];

  orders.forEach((order, orderIdx) => {
    order.items.forEach((item, idx) => {
      flatRows.push({
        order,
        item,
        orderIdx,
        isFirstInOrder: idx === 0,
        orderRowSpan: order.items.length,
      });
    });
  });

  return (
    <div className="sheet-scroll">
      <table className={`sheet-table ${!hasFinancialCols ? 'sheet-table--compact' : ''}`}>
        <thead>
          <tr>
            <th>Commande</th>
            <th>Produit</th>
            <th className="num">Qté</th>
            {cols.clients && <th>Clients</th>}
            {cols.pa && <th className="num">PA / u</th>}
            {cols.port && <th className="num">Port / u</th>}
            {cols.pr && <th className="num">PR / u</th>}
            {cols.margin && <th className="num">Marge</th>}
            {cols.tracking && <th>Suivi</th>}
            <th className="center">Réception</th>
            {cols.invoice && <th className="center">Facture</th>}
            <th className="center" />
          </tr>
        </thead>
        <tbody>
          {flatRows.map(({ order, item, orderIdx, isFirstInOrder, orderRowSpan }) => {
            const groupClass = orderIdx % 2 === 1 ? 'order-group-alt' : '';
            const rowClasses = [
              groupClass,
              item.cancelled ? 'row-cancelled' : '',
              isFirstInOrder && orderIdx > 0 ? 'order-boundary' : '',
            ]
              .filter(Boolean)
              .join(' ');

            const anchorTone = order.summary.allReceived
              ? 'order-anchor-cell--done'
              : order.trackingStatus === 'EXCEPTION'
              ? 'order-anchor-cell--alert'
              : order.summary.partiallyReceived
              ? 'order-anchor-cell--transit'
              : '';

            const pct =
              order.summary.totalActiveQuantity > 0
                ? Math.round(
                    (order.summary.receivedUnitCount / order.summary.totalActiveQuantity) * 100
                  )
                : 0;

            return (
              <tr key={item.id} className={rowClasses}>
                {isFirstInOrder && (
                  <td rowSpan={orderRowSpan} className="order-anchor-cell">
                    <div>
                      <button
                        type="button"
                        className="order-link-btn mono"
                        onClick={() => onEditOrder(order)}
                        title="Ouvrir la commande"
                      >
                        {order.orderNumber}
                      </button>
                    </div>
                    <div className="order-cell-supplier">{order.supplierName}</div>

                    <div className="reception-progress">
                      <label
                        className="excel-check-wrap"
                        title="Tout marquer reçu / non reçu"
                        style={{ cursor: 'pointer' }}
                      >
                        <input
                          type="checkbox"
                          className={`excel-checkbox ${
                            order.summary.partiallyReceived ? 'excel-checkbox--partial' : ''
                          }`}
                          checked={order.summary.allReceived}
                          disabled={order.summary.activeItemCount === 0}
                          onChange={(e) => onToggleReceiveAll(order.id, e.target.checked)}
                        />
                        <span
                          className={`progress-mini mono ${
                            order.summary.allReceived ? 'progress-mini--done' : ''
                          }`}
                        >
                          {order.summary.receivedUnitCount}/{order.summary.totalActiveQuantity}
                        </span>
                      </label>
                      <div className="progress-track">
                        <div
                          className="progress-fill"
                          style={{
                            width: `${pct}%`,
                            background: order.summary.allReceived
                              ? '#047b5d'
                              : order.summary.partiallyReceived
                              ? '#b28400'
                              : '#cccccc',
                          }}
                        />
                      </div>
                    </div>

                    {cols.port && !order.isFreeShipping && order.shippingCost > 0 && (
                      <select
                        className="select"
                        style={{ marginTop: 8, padding: '3px 6px', fontSize: 11.5 }}
                        value={order.shippingAllocation}
                        onChange={(e) =>
                          onPatchOrder(order.id, {
                            shippingAllocation: e.target.value as ShippingAllocationMode,
                          })
                        }
                      >
                        <option value="QUANTITY">
                          Port {formatCurrency(order.shippingCost, currency)} · qté
                        </option>
                        <option value="VALUE">
                          Port {formatCurrency(order.shippingCost, currency)} · val.
                        </option>
                      </select>
                    )}
                  </td>
                )}

                <td>
                  <div className="product-title strike-on-cancel" title={item.productTitle}>
                    {item.productTitle}
                  </div>
                  <div className="product-meta">
                    <span className="sku-tag mono">{item.sku}</span>
                    {item.cancelled && (
                      <span className="status-pill status-pill--critical">Annulé</span>
                    )}
                  </div>
                </td>

                <td className="num mono strike-on-cancel" style={{ fontWeight: 700 }}>
                  {item.quantity}
                </td>

                {cols.clients && <td>{renderAllocationsCell(order, item)}</td>}

                {cols.pa && (
                  <td className="num mono strike-on-cancel">
                    {formatCurrency(item.unitPurchasePrice, currency)}
                  </td>
                )}

                {cols.port && (
                  <td className="num mono strike-on-cancel">
                    {item.cancelled
                      ? '—'
                      : formatCurrency(item.allocatedShippingPerUnit, currency)}
                  </td>
                )}

                {cols.pr && (
                  <td className="num mono" style={{ fontWeight: 700 }}>
                    {item.cancelled ? '—' : formatCurrency(item.totalUnitCost, currency)}
                  </td>
                )}

                {cols.margin && (
                  <td className="num">
                    {item.cancelled ? (
                      '—'
                    ) : (
                      <>
                        <div className="mono" style={{ color: 'var(--text-muted)', fontSize: 11.5 }}>
                          {formatCurrency(item.shopifySellingPrice, currency)}
                        </div>
                        {item.unitMargin != null && (
                          <div className={`mono ${getMarginClass(item.marginPercent)}`}>
                            +{formatCurrency(item.unitMargin, currency)} (
                            {item.marginPercent?.toFixed(0)}%)
                          </div>
                        )}
                      </>
                    )}
                  </td>
                )}

                {cols.tracking && isFirstInOrder && (
                  <td rowSpan={orderRowSpan} style={{ verticalAlign: 'top' }}>
                    {renderTrackingCell(order)}
                  </td>
                )}

                <td style={{ textAlign: 'center' }}>{renderReceptionCell(item)}</td>

                {cols.invoice && isFirstInOrder && (
                  <td rowSpan={orderRowSpan} style={{ textAlign: 'center' }}>
                    {renderInvoiceCell(order)}
                  </td>
                )}

                <td style={{ textAlign: 'center', whiteSpace: 'nowrap' }}>
                  <button
                    type="button"
                    className="btn btn-ghost btn-icon"
                    onClick={() => onPatchItem(item.id, { cancelled: !item.cancelled })}
                    title={item.cancelled ? 'Rétablir' : 'Annuler'}
                  >
                    {item.cancelled ? (
                      <RotateCcw size={14} color="#057a55" />
                    ) : (
                      <Ban size={14} color="#b91c1c" />
                    )}
                  </button>
                  {isFirstInOrder && (
                    <>
                      <button
                        type="button"
                        className="btn btn-ghost btn-icon"
                        onClick={() => onEditOrder(order)}
                        title="Modifier"
                      >
                        <Edit3 size={14} />
                      </button>
                      <button
                        type="button"
                        className="btn btn-danger-ghost btn-icon"
                        onClick={() => onDeleteOrder(order)}
                        title="Supprimer"
                      >
                        <Trash2 size={14} />
                      </button>
                    </>
                  )}
                </td>
              </tr>
            );
          })}
        </tbody>

        <tfoot>
          <tr>
            <td colSpan={2}>{orders.length} cmd</td>
            <td className="num mono">{totals.qty}</td>
            {cols.clients && <td />}
            {cols.pa && <td className="num mono">{formatCurrency(totals.purchase, currency)}</td>}
            {cols.port && <td className="num mono">{formatCurrency(totals.shipping, currency)}</td>}
            {cols.pr && <td className="num mono">{formatCurrency(totals.landed, currency)}</td>}
            {cols.margin && (
              <td className={`num mono ${getMarginClass(globalMarginPct)}`}>
                {formatCurrency(totals.margin, currency)}
                {globalMarginPct != null ? ` (${globalMarginPct.toFixed(0)}%)` : ''}
              </td>
            )}
            {cols.tracking && <td />}
            <td className="num mono" style={{ textAlign: 'center' }}>
              {totals.received}/{totals.qty}
            </td>
            {cols.invoice && <td />}
            <td />
          </tr>
        </tfoot>
      </table>
    </div>
  );
};
