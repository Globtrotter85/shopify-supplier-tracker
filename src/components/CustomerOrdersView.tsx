import React, { useMemo } from 'react';
import { AlertTriangle, CheckCircle2, Clock, PackageCheck, Truck } from 'lucide-react';
import type { SupplierOrderDTO, SupplierOrderItemDTO } from '../../shared/types.js';
import { TRACKING_STATUS_META } from '../../shared/carriers.js';

interface Props {
  orders: SupplierOrderDTO[];
  currency: string;
  onToggleItemReceived: (itemId: string, received: boolean) => Promise<void>;
  onOpenTracking: (order: SupplierOrderDTO) => void;
}

interface CustomerGroup {
  orderName: string;
  customerName: string;
  entries: Array<{
    key: string;
    supplierOrder: SupplierOrderDTO;
    item: SupplierOrderItemDTO;
    allocatedQty: number;
  }>;
  activeCount: number;
  receivedCount: number;
  cancelledCount: number;
  readyToShip: boolean;
}

export const CustomerOrdersView: React.FC<Props> = ({
  orders,
  onToggleItemReceived,
  onOpenTracking,
}) => {
  const groups = useMemo<CustomerGroup[]>(() => {
    const map = new Map<string, CustomerGroup>();

    for (const order of orders) {
      for (const item of order.items) {
        for (const alloc of item.allocations) {
          const key = alloc.shopifyOrderName;
          if (!map.has(key)) {
            map.set(key, {
              orderName: alloc.shopifyOrderName,
              customerName: alloc.customerName || 'Client',
              entries: [],
              activeCount: 0,
              receivedCount: 0,
              cancelledCount: 0,
              readyToShip: false,
            });
          }
          const g = map.get(key)!;
          g.entries.push({
            key: `${item.id}-${alloc.id}`,
            supplierOrder: order,
            item,
            allocatedQty: alloc.quantity,
          });
          if (item.cancelled) {
            g.cancelledCount += 1;
          } else {
            g.activeCount += 1;
            if (item.received || item.receivedQuantity >= alloc.quantity) g.receivedCount += 1;
          }
        }
      }
    }

    const list = Array.from(map.values()).map((g) => ({
      ...g,
      readyToShip: g.activeCount > 0 && g.receivedCount === g.activeCount && g.cancelledCount === 0,
    }));

    return list.sort((a, b) => Number(b.readyToShip) - Number(a.readyToShip));
  }, [orders]);

  if (groups.length === 0) {
    return (
      <div className="workbook-panel">
        <div className="empty-state">
          <PackageCheck size={28} style={{ marginBottom: 6, opacity: 0.45 }} />
          <div style={{ fontWeight: 600, color: 'var(--text-primary)' }}>
            Aucune commande client liée
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="customer-cards-grid">
      {groups.map((group) => (
        <div className="customer-card" key={group.orderName}>
          <div className="customer-card-header">
            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <span className="mono" style={{ fontSize: 15, fontWeight: 700 }}>
                {group.orderName}
              </span>
              <span style={{ color: 'var(--text-secondary)', fontWeight: 500 }}>
                {group.customerName}
              </span>
            </div>

            {group.readyToShip ? (
              <span className="status-pill status-pill--success">
                <CheckCircle2 size={13} />
                Prête
              </span>
            ) : group.cancelledCount > 0 ? (
              <span className="status-pill status-pill--critical">
                <AlertTriangle size={13} />
                Annulé
              </span>
            ) : (
              <span className="status-pill status-pill--warning">
                <Clock size={13} />
                {group.receivedCount}/{group.activeCount}
              </span>
            )}
          </div>

          <div className="customer-card-body">
            {group.entries.map(({ key, supplierOrder, item, allocatedQty }) => {
              const trackMeta =
                TRACKING_STATUS_META[supplierOrder.trackingStatus] ||
                TRACKING_STATUS_META.PENDING;
              return (
                <div
                  key={key}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: 10,
                    padding: '9px 11px',
                    borderRadius: 9,
                    border: '1px solid var(--border-subtle)',
                    background: item.cancelled
                      ? '#fafafa'
                      : item.received
                      ? '#f0fdf7'
                      : item.partiallyReceived
                      ? '#fffbeb'
                      : 'var(--bg-surface)',
                  }}
                >
                  <label
                    style={{
                      display: 'flex',
                      alignItems: 'flex-start',
                      gap: 9,
                      cursor: item.cancelled ? 'default' : 'pointer',
                      flex: 1,
                    }}
                  >
                    <input
                      type="checkbox"
                      className={`excel-checkbox ${
                        item.partiallyReceived ? 'excel-checkbox--partial' : ''
                      }`}
                      style={{ marginTop: 2 }}
                      checked={item.received}
                      disabled={item.cancelled}
                      onChange={(e) => onToggleItemReceived(item.id, e.target.checked)}
                    />
                    <div>
                      <div
                        style={{
                          fontWeight: 600,
                          textDecoration: item.cancelled ? 'line-through' : 'none',
                        }}
                      >
                        <span className="mono" style={{ color: '#057a55' }}>
                          {allocatedQty}×
                        </span>{' '}
                        {item.productTitle}
                      </div>
                      <div style={{ fontSize: 11.5, color: 'var(--text-muted)', marginTop: 2 }}>
                        <span className="sku-tag mono">{item.sku}</span> · {supplierOrder.orderNumber}
                        {item.partiallyReceived && (
                          <span style={{ color: '#b45309', fontWeight: 600 }}>
                            {' '}
                            · Reçu {item.receivedQuantity}/{item.quantity}
                          </span>
                        )}
                      </div>
                    </div>
                  </label>

                  <button
                    type="button"
                    className={`status-pill status-pill--${trackMeta.tone}`}
                    onClick={() => onOpenTracking(supplierOrder)}
                  >
                    <Truck size={11} />
                    {trackMeta.label}
                  </button>
                </div>
              );
            })}
          </div>
        </div>
      ))}
    </div>
  );
};
