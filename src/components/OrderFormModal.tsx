import React, { useEffect, useMemo, useState } from 'react';
import { ArrowLeft, Plus, Search, Sparkles, Trash2, Users } from 'lucide-react';
import type {
  CarrierCode,
  CatalogVariant,
  CreateSupplierOrderPayload,
  CustomerOrderOption,
  ShippingAllocationMode,
  SupplierOrderDTO,
} from '../../shared/types.js';
import { CARRIER_LIST, detectCarrierCode } from '../../shared/carriers.js';
import { round2 } from '../../shared/economics.js';
import { formatCurrency } from '../utils/format.js';
import { api } from '../api/client.js';

interface Props {
  editingOrder: SupplierOrderDTO | null;
  catalog: CatalogVariant[];
  customerOrders: CustomerOrderOption[];
  defaultShippingMode: ShippingAllocationMode;
  currency: string;
  onClose: () => void;
  onSubmit: (payload: CreateSupplierOrderPayload, existingId?: string) => Promise<void>;
}

interface DraftAllocation {
  localId: string;
  shopifyOrderId: string | null;
  shopifyOrderName: string;
  customerName: string;
  quantity: number;
}

interface DraftItem {
  localId: string;
  shopifyProductId: string | null;
  shopifyVariantId: string | null;
  productTitle: string;
  variantTitle: string | null;
  sku: string;
  quantity: number;
  receivedQuantity: number;
  unitPurchasePrice: number;
  shopifySellingPrice: number | null;
  allocations: DraftAllocation[];
  cancelled: boolean;
  cancellationReason: string;
}

function makeEmptyItem(): DraftItem {
  return {
    localId: Math.random().toString(36).slice(2, 10),
    shopifyProductId: null,
    shopifyVariantId: null,
    productTitle: '',
    variantTitle: null,
    sku: '',
    quantity: 1,
    receivedQuantity: 0,
    unitPurchasePrice: 0,
    shopifySellingPrice: null,
    allocations: [],
    cancelled: false,
    cancellationReason: '',
  };
}

/**
 * Composant de recherche en direct dans le catalogue Shopify (par SKU, titre ou variante).
 */
const ShopifyCatalogPicker: React.FC<{
  initialCatalog: CatalogVariant[];
  currency: string;
  selectedLabel: string;
  onSelect: (variant: CatalogVariant) => void;
}> = ({ initialCatalog, currency, selectedLabel, onSelect }) => {
  const [query, setQuery] = useState('');
  const [open, setOpen] = useState(false);
  const [results, setResults] = useState<CatalogVariant[]>(initialCatalog);
  const [searching, setSearching] = useState(false);
  const [searchError, setSearchError] = useState<string | null>(null);

  useEffect(() => {
    if (!query.trim()) {
      setResults(initialCatalog);
      setSearchError(null);
      return;
    }

    let cancelled = false;
    const timer = window.setTimeout(async () => {
      setSearching(true);
      setSearchError(null);
      try {
        const res = await api.searchProducts(query.trim());
        if (!cancelled) setResults(res.products);
      } catch (err: any) {
        if (!cancelled) setSearchError(err?.message || 'Erreur recherche Shopify');
      } finally {
        if (!cancelled) setSearching(false);
      }
    }, 250);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [query, initialCatalog]);

  return (
    <div style={{ position: 'relative' }}>
      <div style={{ position: 'relative' }}>
        <Search
          size={14}
          style={{
            position: 'absolute',
            left: 10,
            top: '50%',
            transform: 'translateY(-50%)',
            color: 'var(--p-text-subdued)',
            pointerEvents: 'none',
          }}
        />
        <input
          className="input"
          style={{ paddingLeft: 32 }}
          value={query}
          onFocus={() => setOpen(true)}
          onBlur={() => window.setTimeout(() => setOpen(false), 180)}
          onChange={(e) => {
            setQuery(e.target.value);
            setOpen(true);
          }}
          placeholder={
            selectedLabel || 'Rechercher dans mon catalogue Shopify (SKU ex: 66037, nom...)'
          }
        />
      </div>

      {open && (
        <div
          style={{
            position: 'absolute',
            left: 0,
            right: 0,
            top: 'calc(100% + 4px)',
            zIndex: 50,
            background: '#ffffff',
            border: '1px solid var(--p-border-strong)',
            borderRadius: 10,
            boxShadow: 'var(--p-shadow-popover)',
            maxHeight: 240,
            overflowY: 'auto',
          }}
        >
          {searching ? (
            <div style={{ padding: '10px 12px', fontSize: 12, color: 'var(--p-text-secondary)' }}>
              Recherche dans Shopify...
            </div>
          ) : searchError ? (
            <div
              style={{
                padding: '10px 12px',
                fontSize: 12,
                color: 'var(--p-badge-critical-text)',
              }}
            >
              {searchError}
            </div>
          ) : results.length === 0 ? (
            <div style={{ padding: '10px 12px', fontSize: 12, color: 'var(--p-text-secondary)' }}>
              Aucun produit trouvé pour « {query} »
            </div>
          ) : (
            results.map((v) => (
              <button
                key={v.shopifyVariantId}
                type="button"
                onMouseDown={(e) => {
                  e.preventDefault();
                  onSelect(v);
                  setQuery('');
                  setOpen(false);
                }}
                style={{
                  width: '100%',
                  textAlign: 'left',
                  padding: '8px 12px',
                  border: 'none',
                  borderBottom: '1px solid var(--p-border-subdued)',
                  background: '#ffffff',
                  cursor: 'pointer',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: 10,
                  fontFamily: 'inherit',
                }}
              >
                <div style={{ minWidth: 0 }}>
                  <div
                    style={{
                      fontWeight: 600,
                      fontSize: 12.5,
                      color: 'var(--p-text)',
                      overflow: 'hidden',
                      textOverflow: 'ellipsis',
                      whiteSpace: 'nowrap',
                    }}
                  >
                    {v.productTitle}
                  </div>
                  <div style={{ fontSize: 11.5, color: 'var(--p-text-secondary)' }}>
                    <span className="mono">{v.sku}</span>
                    {v.variantTitle ? ` · ${v.variantTitle}` : ''} · Stock : {v.inventoryQuantity}
                  </div>
                </div>
                <span className="mono" style={{ fontWeight: 600, fontSize: 12, flexShrink: 0 }}>
                  {formatCurrency(v.sellingPrice, currency)}
                </span>
              </button>
            ))
          )}
        </div>
      )}
    </div>
  );
};

export const OrderFormModal: React.FC<Props> = ({
  editingOrder,
  catalog,
  customerOrders,
  defaultShippingMode,
  currency,
  onClose,
  onSubmit,
}) => {
  const [orderNumber, setOrderNumber] = useState(
    editingOrder?.orderNumber ??
      `PO-${new Date().getFullYear()}-${String(Math.floor(100 + Math.random() * 899))}`
  );
  const [supplierName, setSupplierName] = useState(editingOrder?.supplierName ?? '');
  const [orderDate, setOrderDate] = useState(
    editingOrder?.orderDate
      ? editingOrder.orderDate.slice(0, 10)
      : new Date().toISOString().slice(0, 10)
  );
  const [expectedDeliveryDate, setExpectedDeliveryDate] = useState(
    editingOrder?.expectedDeliveryDate ? editingOrder.expectedDeliveryDate.slice(0, 10) : ''
  );
  const [isFreeShipping, setIsFreeShipping] = useState(editingOrder?.isFreeShipping ?? false);
  const [shippingCost, setShippingCost] = useState<string>(
    editingOrder ? String(editingOrder.shippingCost) : '15'
  );
  const [shippingAllocation, setShippingAllocation] = useState<ShippingAllocationMode>(
    editingOrder?.shippingAllocation ?? defaultShippingMode
  );
  const [trackingNumber, setTrackingNumber] = useState(editingOrder?.trackingNumber ?? '');
  const [carrierCode, setCarrierCode] = useState<string>(editingOrder?.carrierCode ?? '');
  const [invoiceNumber, setInvoiceNumber] = useState(editingOrder?.invoiceNumber ?? '');
  const [invoiceReceived, setInvoiceReceived] = useState(editingOrder?.invoiceReceived ?? false);
  const [invoicePaid, setInvoicePaid] = useState(editingOrder?.invoicePaid ?? false);
  const [notes, setNotes] = useState(editingOrder?.notes ?? '');

  const [items, setItems] = useState<DraftItem[]>(() => {
    if (editingOrder && editingOrder.items.length > 0) {
      return editingOrder.items.map((it) => ({
        localId: it.id,
        shopifyProductId: it.shopifyProductId,
        shopifyVariantId: it.shopifyVariantId,
        productTitle: it.productTitle,
        variantTitle: it.variantTitle,
        sku: it.sku,
        quantity: it.quantity,
        receivedQuantity: it.receivedQuantity,
        unitPurchasePrice: it.unitPurchasePrice,
        shopifySellingPrice: it.shopifySellingPrice,
        allocations: it.allocations.map((a) => ({
          localId: a.id,
          shopifyOrderId: a.shopifyOrderId,
          shopifyOrderName: a.shopifyOrderName,
          customerName: a.customerName ?? '',
          quantity: a.quantity,
        })),
        cancelled: it.cancelled,
        cancellationReason: it.cancellationReason ?? '',
      }));
    }
    return [makeEmptyItem()];
  });

  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const detectedCarrier = useMemo(() => detectCarrierCode(trackingNumber), [trackingNumber]);

  const liveCalc = useMemo(() => {
    const effShipping = isFreeShipping ? 0 : Math.max(0, parseFloat(shippingCost) || 0);
    const active = items.filter((i) => !i.cancelled && i.quantity > 0);
    const totalQty = active.reduce((s, i) => s + i.quantity, 0);
    const totalPurchase = active.reduce((s, i) => s + i.quantity * (i.unitPurchasePrice || 0), 0);

    const perItem = items.map((it) => {
      const allocSum = it.allocations.reduce((s, a) => s + (Number(a.quantity) || 0), 0);
      const remainingStock = it.quantity - allocSum;
      if (it.cancelled || it.quantity <= 0) {
        return {
          shipPerUnit: 0,
          totalUnit: 0,
          marginPct: null as number | null,
          allocSum,
          remainingStock,
        };
      }
      let shipTotal = 0;
      if (effShipping > 0) {
        if (shippingAllocation === 'VALUE' && totalPurchase > 0) {
          shipTotal = effShipping * ((it.quantity * it.unitPurchasePrice) / totalPurchase);
        } else if (totalQty > 0) {
          shipTotal = effShipping * (it.quantity / totalQty);
        }
      }
      const shipPerUnit = round2(shipTotal / it.quantity);
      const totalUnit = round2(it.unitPurchasePrice + shipPerUnit);
      const marginPct =
        it.shopifySellingPrice && it.shopifySellingPrice > 0
          ? round2(((it.shopifySellingPrice - totalUnit) / it.shopifySellingPrice) * 100)
          : null;
      return { shipPerUnit, totalUnit, marginPct, allocSum, remainingStock };
    });

    return {
      totalQty,
      totalPurchase: round2(totalPurchase),
      effShipping: round2(effShipping),
      totalLanded: round2(totalPurchase + (active.length > 0 ? effShipping : 0)),
      perItem,
    };
  }, [items, isFreeShipping, shippingCost, shippingAllocation]);

  const updateItem = (localId: string, patch: Partial<DraftItem>) => {
    setItems((prev) => prev.map((it) => (it.localId === localId ? { ...it, ...patch } : it)));
  };

  const handleSelectCatalogVariant = (localId: string, variant: CatalogVariant) => {
    updateItem(localId, {
      shopifyProductId: variant.shopifyProductId,
      shopifyVariantId: variant.shopifyVariantId,
      productTitle: variant.productTitle,
      variantTitle: variant.variantTitle,
      sku: variant.sku,
      shopifySellingPrice: variant.sellingPrice,
    });
  };

  const addAllocationRow = (itemLocalId: string, preset?: CustomerOrderOption) => {
    setItems((prev) =>
      prev.map((it) => {
        if (it.localId !== itemLocalId) return it;
        return {
          ...it,
          allocations: [
            ...it.allocations,
            {
              localId: Math.random().toString(36).slice(2, 9),
              shopifyOrderId: preset?.shopifyOrderId ?? null,
              shopifyOrderName: preset?.orderName ?? '',
              customerName: preset?.customerName ?? '',
              quantity: 1,
            },
          ],
        };
      })
    );
  };

  const updateAllocationRow = (
    itemLocalId: string,
    allocLocalId: string,
    patch: Partial<DraftAllocation>
  ) => {
    setItems((prev) =>
      prev.map((it) =>
        it.localId === itemLocalId
          ? {
              ...it,
              allocations: it.allocations.map((a) =>
                a.localId === allocLocalId ? { ...a, ...patch } : a
              ),
            }
          : it
      )
    );
  };

  const removeAllocationRow = (itemLocalId: string, allocLocalId: string) => {
    setItems((prev) =>
      prev.map((it) =>
        it.localId === itemLocalId
          ? { ...it, allocations: it.allocations.filter((a) => a.localId !== allocLocalId) }
          : it
      )
    );
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    if (!orderNumber.trim() || !supplierName.trim()) {
      setError('Numéro de commande et fournisseur requis.');
      return;
    }

    const validItems = items.filter((i) => i.productTitle.trim() && i.sku.trim());
    if (validItems.length === 0) {
      setError('Ajoutez au moins un produit.');
      return;
    }

    for (const it of validItems) {
      const allocSum = it.allocations
        .filter((a) => a.shopifyOrderName.trim())
        .reduce((s, a) => s + (Number(a.quantity) || 0), 0);
      if (allocSum > it.quantity) {
        setError(`${it.sku} : quantité attribuée (${allocSum}) > commandée (${it.quantity}).`);
        return;
      }
    }

    const payload: CreateSupplierOrderPayload = {
      orderNumber: orderNumber.trim(),
      supplierName: supplierName.trim(),
      orderDate,
      expectedDeliveryDate: expectedDeliveryDate || null,
      shippingCost: isFreeShipping ? 0 : Math.max(0, parseFloat(shippingCost) || 0),
      isFreeShipping,
      shippingAllocation,
      carrierCode: ((carrierCode || detectedCarrier) || null) as CarrierCode | null,
      trackingNumber: trackingNumber.trim() || null,
      invoiceReceived,
      invoicePaid,
      invoiceNumber: invoiceNumber.trim() || null,
      notes: notes.trim() || null,
      items: validItems.map((it) => ({
        shopifyProductId: it.shopifyProductId,
        shopifyVariantId: it.shopifyVariantId,
        productTitle: it.productTitle.trim(),
        variantTitle: it.variantTitle,
        sku: it.sku.trim(),
        quantity: Math.max(1, Number(it.quantity) || 1),
        receivedQuantity: Math.min(it.quantity, Math.max(0, Number(it.receivedQuantity) || 0)),
        unitPurchasePrice: Math.max(0, Number(it.unitPurchasePrice) || 0),
        shopifySellingPrice:
          it.shopifySellingPrice != null && !Number.isNaN(Number(it.shopifySellingPrice))
            ? Number(it.shopifySellingPrice)
            : null,
        allocations: it.allocations
          .filter((a) => a.shopifyOrderName.trim())
          .map((a) => ({
            shopifyOrderId: a.shopifyOrderId,
            shopifyOrderName: a.shopifyOrderName.trim(),
            customerName: a.customerName.trim() || null,
            quantity: Math.max(1, Number(a.quantity) || 1),
          })),
        cancelled: it.cancelled,
        cancellationReason: it.cancelled ? it.cancellationReason.trim() || 'Annulé' : null,
      })),
    };

    setSaving(true);
    try {
      await onSubmit(payload, editingOrder?.id);
    } catch (err: any) {
      setError(err?.message || 'Erreur lors de la sauvegarde');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="p-editor-overlay">
      <form onSubmit={handleSubmit} style={{ display: 'flex', flexDirection: 'column', flex: 1 }}>
        <div className="p-editor-topbar">
          <div className="p-editor-topbar-inner">
            <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
              <button type="button" className="btn btn-icon" onClick={onClose} title="Retour">
                <ArrowLeft size={16} />
              </button>
              <h2 className="p-page-title" style={{ fontSize: 18 }}>
                {editingOrder ? editingOrder.orderNumber : 'Créer une commande fournisseur'}
              </h2>
            </div>

            <div style={{ display: 'flex', gap: 8 }}>
              <button type="button" className="btn" onClick={onClose}>
                Annuler
              </button>
              <button type="submit" className="btn btn-primary" disabled={saving}>
                {saving ? 'Enregistrement...' : 'Enregistrer'}
              </button>
            </div>
          </div>
        </div>

        <div className="p-editor-body">
          <div className="p-editor-col">
            {error && (
              <div
                style={{
                  padding: '10px 14px',
                  borderRadius: 10,
                  background: 'var(--p-badge-critical-bg)',
                  color: 'var(--p-badge-critical-text)',
                  fontWeight: 600,
                }}
              >
                {error}
              </div>
            )}

            <div className="p-section-card">
              <h3 className="p-section-heading">Fournisseur & référence</h3>
              <div className="form-grid-2">
                <div className="field">
                  <label>Fournisseur</label>
                  <input
                    className="input"
                    required
                    value={supplierName}
                    onChange={(e) => setSupplierName(e.target.value)}
                    placeholder="Nom du fournisseur"
                  />
                </div>
                <div className="field">
                  <label>N° commande fournisseur</label>
                  <input
                    className="input mono"
                    required
                    value={orderNumber}
                    onChange={(e) => setOrderNumber(e.target.value)}
                  />
                </div>
                <div className="field">
                  <label>Date de commande</label>
                  <input
                    type="date"
                    className="input"
                    value={orderDate}
                    onChange={(e) => setOrderDate(e.target.value)}
                  />
                </div>
                <div className="field">
                  <label>Livraison estimée</label>
                  <input
                    type="date"
                    className="input"
                    value={expectedDeliveryDate}
                    onChange={(e) => setExpectedDeliveryDate(e.target.value)}
                  />
                </div>
              </div>
            </div>

            <div className="p-section-card">
              <div className="p-section-heading">
                <span>Produits ({items.length})</span>
                <button
                  type="button"
                  className="btn btn-sm"
                  onClick={() => setItems((prev) => [...prev, makeEmptyItem()])}
                >
                  <Plus size={13} />
                  Ajouter un produit
                </button>
              </div>

              {items.map((item, idx) => {
                const calc = liveCalc.perItem[idx];
                const overAlloc = calc.remainingStock < 0;
                const matches = customerOrders.filter(
                  (co) => item.sku && co.lineItemSkus.includes(item.sku)
                );

                return (
                  <div className="item-editor-card" key={item.localId}>
                    <div
                      style={{
                        display: 'grid',
                        gridTemplateColumns: '1fr auto',
                        gap: 8,
                        alignItems: 'end',
                      }}
                    >
                      <div className="field">
                        <label>Catalogue Shopify (recherche en direct par SKU ou nom)</label>
                        <ShopifyCatalogPicker
                          initialCatalog={catalog}
                          currency={currency}
                          selectedLabel={
                            item.sku && item.productTitle
                              ? `[${item.sku}] ${item.productTitle}`
                              : ''
                          }
                          onSelect={(v) => handleSelectCatalogVariant(item.localId, v)}
                        />
                      </div>

                      <button
                        type="button"
                        className="btn btn-danger-ghost btn-icon"
                        disabled={items.length <= 1}
                        onClick={() =>
                          setItems((prev) => prev.filter((x) => x.localId !== item.localId))
                        }
                        title="Supprimer"
                      >
                        <Trash2 size={15} />
                      </button>
                    </div>

                    <div className="form-grid-3" style={{ gridTemplateColumns: '0.85fr 1.3fr 0.6fr 0.75fr' }}>
                      <div className="field">
                        <label>Réf / SKU</label>
                        <input
                          className="input mono"
                          required
                          value={item.sku}
                          onChange={(e) => updateItem(item.localId, { sku: e.target.value })}
                          placeholder="66037"
                        />
                      </div>
                      <div className="field">
                        <label>Nom du produit</label>
                        <input
                          className="input"
                          required
                          value={item.productTitle}
                          onChange={(e) =>
                            updateItem(item.localId, { productTitle: e.target.value })
                          }
                        />
                      </div>
                      <div className="field">
                        <label>Qté</label>
                        <input
                          type="number"
                          min="1"
                          className="input mono"
                          value={item.quantity}
                          onChange={(e) =>
                            updateItem(item.localId, {
                              quantity: Math.max(1, parseInt(e.target.value, 10) || 1),
                            })
                          }
                        />
                      </div>
                      <div className="field">
                        <label>PA / u ({currency})</label>
                        <input
                          type="number"
                          step="0.01"
                          min="0"
                          className="input mono"
                          value={item.unitPurchasePrice}
                          onChange={(e) =>
                            updateItem(item.localId, {
                              unitPurchasePrice: parseFloat(e.target.value) || 0,
                            })
                          }
                        />
                      </div>
                    </div>

                    <div className="alloc-subpanel">
                      <div
                        style={{
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'space-between',
                          gap: 8,
                        }}
                      >
                        <span
                          style={{
                            fontSize: 12,
                            fontWeight: 600,
                            display: 'inline-flex',
                            alignItems: 'center',
                            gap: 6,
                          }}
                        >
                          <Users size={13} />
                          Commandes clients ({calc.allocSum}/{item.quantity}
                          {!overAlloc && calc.remainingStock > 0
                            ? ` · ${calc.remainingStock} stock`
                            : ''}
                          )
                        </span>
                        <button
                          type="button"
                          className="btn btn-plain"
                          onClick={() => addAllocationRow(item.localId)}
                        >
                          + Attribuer un client
                        </button>
                      </div>

                      {matches.length > 0 && calc.remainingStock > 0 && (
                        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                          {matches.map((mo) => (
                            <button
                              key={mo.shopifyOrderId}
                              type="button"
                              className="customer-pill"
                              onClick={() => addAllocationRow(item.localId, mo)}
                            >
                              <Sparkles size={11} />+ {mo.orderName} (
                              {mo.customerName.split(' ')[0]})
                            </button>
                          ))}
                        </div>
                      )}

                      {item.allocations.map((alloc) => (
                        <div className="alloc-row" key={alloc.localId}>
                          <select
                            className="select"
                            value={alloc.shopifyOrderId || ''}
                            onChange={(e) => {
                              const found = customerOrders.find(
                                (co) => co.shopifyOrderId === e.target.value
                              );
                              if (found) {
                                updateAllocationRow(item.localId, alloc.localId, {
                                  shopifyOrderId: found.shopifyOrderId,
                                  shopifyOrderName: found.orderName,
                                  customerName: found.customerName,
                                });
                              }
                            }}
                          >
                            <option value="">Choisir commande client...</option>
                            {customerOrders.map((co) => (
                              <option key={co.shopifyOrderId} value={co.shopifyOrderId}>
                                {co.orderName} — {co.customerName}
                              </option>
                            ))}
                          </select>

                          <input
                            type="number"
                            min={1}
                            max={item.quantity}
                            className="input mono"
                            value={alloc.quantity}
                            onChange={(e) =>
                              updateAllocationRow(item.localId, alloc.localId, {
                                quantity: Math.max(1, parseInt(e.target.value, 10) || 1),
                              })
                            }
                          />

                          <button
                            type="button"
                            className="btn btn-danger-ghost btn-icon"
                            onClick={() => removeAllocationRow(item.localId, alloc.localId)}
                          >
                            <Trash2 size={14} />
                          </button>
                        </div>
                      ))}
                    </div>

                    <div
                      style={{
                        display: 'flex',
                        justifyContent: 'space-between',
                        fontSize: 12,
                        color: 'var(--p-text-secondary)',
                      }}
                    >
                      <span>
                        PR/u :{' '}
                        <strong className="mono">{formatCurrency(calc.totalUnit, currency)}</strong>{' '}
                        (port {formatCurrency(calc.shipPerUnit, currency)})
                      </span>
                      {calc.marginPct != null && (
                        <span className="margin-positive mono">
                          Marge {calc.marginPct.toFixed(0)}%
                        </span>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          <div className="p-editor-col">
            <div className="p-section-card">
              <h3 className="p-section-heading">Expédition & suivi</h3>

              <div className="field">
                <label>Frais de port ({currency})</label>
                <input
                  type="number"
                  step="0.01"
                  min="0"
                  className="input mono"
                  disabled={isFreeShipping}
                  value={isFreeShipping ? '0' : shippingCost}
                  onChange={(e) => setShippingCost(e.target.value)}
                />
                <label
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: 6,
                    marginTop: 4,
                    cursor: 'pointer',
                  }}
                >
                  <input
                    type="checkbox"
                    className="excel-checkbox"
                    checked={isFreeShipping}
                    onChange={(e) => setIsFreeShipping(e.target.checked)}
                  />
                  Livraison gratuite
                </label>
              </div>

              {!isFreeShipping && (
                <div className="field">
                  <label>Répartition du port</label>
                  <select
                    className="select"
                    value={shippingAllocation}
                    onChange={(e) =>
                      setShippingAllocation(e.target.value as ShippingAllocationMode)
                    }
                  >
                    <option value="QUANTITY">Par quantité</option>
                    <option value="VALUE">Au prorata de la valeur</option>
                  </select>
                </div>
              )}

              <div className="field">
                <label>Numéro de suivi</label>
                <input
                  className="input mono"
                  value={trackingNumber}
                  onChange={(e) => setTrackingNumber(e.target.value)}
                  placeholder="DPD, Chronopost, Colis Privé..."
                />
              </div>

              <div className="field">
                <label>Transporteur</label>
                <select
                  className="select"
                  value={carrierCode}
                  onChange={(e) => setCarrierCode(e.target.value)}
                >
                  <option value="">
                    Auto
                    {detectedCarrier
                      ? ` (${CARRIER_LIST.find((c) => c.code === detectedCarrier)?.shortLabel})`
                      : ''}
                  </option>
                  {CARRIER_LIST.map((c) => (
                    <option key={c.code} value={c.code}>
                      {c.name}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="p-section-card">
              <h3 className="p-section-heading">Facture & notes</h3>
              <div className="field">
                <label>N° Facture</label>
                <input
                  className="input mono"
                  value={invoiceNumber}
                  onChange={(e) => setInvoiceNumber(e.target.value)}
                  placeholder="FAC-..."
                />
              </div>
              <div style={{ display: 'flex', gap: 12 }}>
                <label className="excel-check-wrap" style={{ cursor: 'pointer' }}>
                  <input
                    type="checkbox"
                    className="excel-checkbox"
                    checked={invoiceReceived}
                    onChange={(e) => setInvoiceReceived(e.target.checked)}
                  />
                  Reçue
                </label>
                <label className="excel-check-wrap" style={{ cursor: 'pointer' }}>
                  <input
                    type="checkbox"
                    className="excel-checkbox"
                    checked={invoicePaid}
                    onChange={(e) => setInvoicePaid(e.target.checked)}
                  />
                  Payée
                </label>
              </div>
              <textarea
                className="textarea"
                rows={2}
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="Notes..."
              />
            </div>

            <div className="p-section-card">
              <h3 className="p-section-heading">Résumé</h3>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 6, fontSize: 13 }}>
                <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                  <span style={{ color: 'var(--p-text-secondary)' }}>Unités</span>
                  <span className="mono">{liveCalc.totalQty}</span>
                </div>
                <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                  <span style={{ color: 'var(--p-text-secondary)' }}>Sous-total achats</span>
                  <span className="mono">{formatCurrency(liveCalc.totalPurchase, currency)}</span>
                </div>
                <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                  <span style={{ color: 'var(--p-text-secondary)' }}>Expédition</span>
                  <span className="mono">{formatCurrency(liveCalc.effShipping, currency)}</span>
                </div>
                <div
                  style={{
                    display: 'flex',
                    justifyContent: 'space-between',
                    paddingTop: 8,
                    borderTop: '1px solid var(--p-border-subdued)',
                    fontWeight: 700,
                  }}
                >
                  <span>Total</span>
                  <span className="mono">{formatCurrency(liveCalc.totalLanded, currency)}</span>
                </div>
              </div>
            </div>
          </div>
        </div>
      </form>
    </div>
  );
};
