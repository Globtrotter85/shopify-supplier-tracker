import React, { useState } from 'react';
import { Plus, Sparkles, Trash2, Users, X } from 'lucide-react';
import type {
  CustomerOrderAllocationInput,
  CustomerOrderOption,
  SupplierOrderDTO,
  SupplierOrderItemDTO,
} from '../../shared/types.js';
import { formatCurrency } from '../utils/format.js';

interface Props {
  order: SupplierOrderDTO;
  item: SupplierOrderItemDTO;
  customerOrders: CustomerOrderOption[];
  currency: string;
  onClose: () => void;
  onSave: (itemId: string, allocations: CustomerOrderAllocationInput[]) => Promise<void>;
}

interface DraftAlloc {
  localId: string;
  shopifyOrderId: string | null;
  shopifyOrderName: string;
  customerName: string;
  quantity: number;
}

export const AllocationEditorModal: React.FC<Props> = ({
  order,
  item,
  customerOrders,
  currency,
  onClose,
  onSave,
}) => {
  const [rows, setRows] = useState<DraftAlloc[]>(() =>
    item.allocations.map((a) => ({
      localId: a.id,
      shopifyOrderId: a.shopifyOrderId,
      shopifyOrderName: a.shopifyOrderName,
      customerName: a.customerName ?? '',
      quantity: a.quantity,
    }))
  );
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const allocatedTotal = rows.reduce((s, r) => s + (Number(r.quantity) || 0), 0);
  const remainingForStock = item.quantity - allocatedTotal;
  const overAllocated = remainingForStock < 0;

  const matchingOrders = customerOrders.filter((co) => co.lineItemSkus.includes(item.sku));

  const addAllocation = (preset?: CustomerOrderOption) => {
    const defaultQty = Math.max(1, Math.min(1, remainingForStock > 0 ? remainingForStock : 1));
    setRows((prev) => [
      ...prev,
      {
        localId: Math.random().toString(36).slice(2, 9),
        shopifyOrderId: preset?.shopifyOrderId ?? null,
        shopifyOrderName: preset?.orderName ?? '',
        customerName: preset?.customerName ?? '',
        quantity: defaultQty,
      },
    ]);
  };

  const handlePickOrder = (localId: string, shopifyOrderId: string) => {
    const found = customerOrders.find((c) => c.shopifyOrderId === shopifyOrderId);
    setRows((prev) =>
      prev.map((r) =>
        r.localId === localId
          ? {
              ...r,
              shopifyOrderId: found?.shopifyOrderId ?? null,
              shopifyOrderName: found?.orderName ?? r.shopifyOrderName,
              customerName: found?.customerName ?? r.customerName,
            }
          : r
      )
    );
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (overAllocated) {
      setError(
        `Vous avez attribué ${allocatedTotal} unités alors que seulement ${item.quantity} ont été commandées.`
      );
      return;
    }

    const clean: CustomerOrderAllocationInput[] = rows
      .filter((r) => r.shopifyOrderName.trim())
      .map((r) => ({
        shopifyOrderId: r.shopifyOrderId,
        shopifyOrderName: r.shopifyOrderName.trim(),
        customerName: r.customerName.trim() || null,
        quantity: Math.max(1, Number(r.quantity) || 1),
      }));

    setSaving(true);
    try {
      await onSave(item.id, clean);
      onClose();
    } catch (err: any) {
      setError(err?.message || 'Erreur lors de la sauvegarde');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal-panel modal-panel--sm" onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <Users size={18} color="#057a55" />
            <div>
              <h2>Attribuer aux commandes clients</h2>
              <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>
                <span className="mono">{item.sku}</span> · {item.productTitle} (
                <strong>{item.quantity} unité{item.quantity > 1 ? 's' : ''}</strong> sur{' '}
                {order.orderNumber})
              </div>
            </div>
          </div>
          <button type="button" className="btn btn-ghost btn-icon" onClick={onClose}>
            <X size={18} />
          </button>
        </div>

        <form onSubmit={handleSubmit} style={{ display: 'flex', flexDirection: 'column', flex: 1 }}>
          <div className="modal-body">
            {error && (
              <div
                style={{
                  padding: '10px 12px',
                  borderRadius: 8,
                  background: 'var(--status-critical-bg)',
                  color: 'var(--status-critical-text)',
                  fontWeight: 600,
                  fontSize: 12.5,
                }}
              >
                {error}
              </div>
            )}

            {/* Suggestions intelligentes par SKU */}
            {matchingOrders.length > 0 && (
              <div
                style={{
                  padding: '10px 12px',
                  borderRadius: 9,
                  background: 'var(--brand-soft)',
                  border: '1px solid var(--brand-border)',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: 7,
                }}
              >
                <div
                  style={{
                    fontSize: 11.5,
                    fontWeight: 700,
                    color: '#065f46',
                    display: 'flex',
                    alignItems: 'center',
                    gap: 5,
                  }}
                >
                  <Sparkles size={13} />
                  Commandes clients Shopify contenant la réf. {item.sku} :
                </div>
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                  {matchingOrders.map((mo) => (
                    <button
                      key={mo.shopifyOrderId}
                      type="button"
                      className="btn btn-sm"
                      disabled={remainingForStock <= 0}
                      onClick={() => addAllocation(mo)}
                    >
                      <Plus size={12} />
                      {mo.orderName} · {mo.customerName}
                    </button>
                  ))}
                </div>
              </div>
            )}

            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: 8,
              }}
            >
              <div style={{ fontSize: 12.5, fontWeight: 600 }}>
                Répartition :{' '}
                <span
                  className="mono"
                  style={{ color: overAllocated ? '#b91c1c' : '#057a55' }}
                >
                  {allocatedTotal} / {item.quantity} attribuée{allocatedTotal > 1 ? 's' : ''}
                </span>
                {!overAllocated && (
                  <span style={{ color: 'var(--text-muted)', fontWeight: 500 }}>
                    {' '}
                    · {remainingForStock} en stock boutique
                  </span>
                )}
              </div>

              <button
                type="button"
                className="btn btn-soft btn-sm"
                onClick={() => addAllocation()}
              >
                <Plus size={13} />
                Ajouter un client
              </button>
            </div>

            {rows.length === 0 ? (
              <div
                style={{
                  padding: 20,
                  borderRadius: 10,
                  border: '1px dashed var(--border-strong)',
                  textAlign: 'center',
                  color: 'var(--text-muted)',
                  fontSize: 12.5,
                }}
              >
                Toutes les unités ({item.quantity}) iront en <strong>Stock boutique</strong>.
                Cliquez sur <strong>+ Ajouter un client</strong> pour réserver 1 ou plusieurs unités
                pour des commandes clients.
              </div>
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                {rows.map((row) => (
                  <div
                    key={row.localId}
                    style={{
                      display: 'grid',
                      gridTemplateColumns: '1.5fr 84px auto',
                      gap: 8,
                      alignItems: 'center',
                      padding: 10,
                      borderRadius: 9,
                      border: '1px solid var(--border-subtle)',
                      background: '#fbfcfd',
                    }}
                  >
                    <select
                      className="select"
                      value={row.shopifyOrderId || ''}
                      onChange={(e) => handlePickOrder(row.localId, e.target.value)}
                    >
                      <option value="">— Choisir commande Shopify —</option>
                      {customerOrders.map((co) => {
                        const isMatch = co.lineItemSkus.includes(item.sku);
                        return (
                          <option key={co.shopifyOrderId} value={co.shopifyOrderId}>
                            {isMatch ? '★ ' : ''}
                            {co.orderName} — {co.customerName} (
                            {formatCurrency(co.totalPrice, currency)})
                          </option>
                        );
                      })}
                    </select>

                    <input
                      type="number"
                      min={1}
                      max={item.quantity}
                      className="input mono"
                      value={row.quantity}
                      onChange={(e) =>
                        setRows((prev) =>
                          prev.map((r) =>
                            r.localId === row.localId
                              ? { ...r, quantity: Math.max(1, parseInt(e.target.value, 10) || 1) }
                              : r
                          )
                        )
                      }
                      title="Quantité attribuée à cette commande client"
                    />

                    <button
                      type="button"
                      className="btn btn-danger-ghost btn-icon"
                      onClick={() => setRows((prev) => prev.filter((r) => r.localId !== row.localId))}
                    >
                      <Trash2 size={15} />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="modal-footer">
            <span style={{ fontSize: 12, color: 'var(--text-muted)' }}>
              Les unités non attribuées restent en stock.
            </span>
            <div style={{ display: 'flex', gap: 8 }}>
              <button type="button" className="btn" onClick={onClose}>
                Annuler
              </button>
              <button
                type="submit"
                className="btn btn-primary"
                disabled={saving || overAllocated}
              >
                {saving ? 'Enregistrement...' : 'Enregistrer la répartition'}
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
};
