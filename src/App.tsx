import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Columns3,
  Download,
  RefreshCw,
  Search,
  Settings,
} from 'lucide-react';
import type {
  AppSettingsDTO,
  CarrierCode,
  CatalogVariant,
  CreateSupplierOrderPayload,
  CustomerOrderAllocationInput,
  CustomerOrderOption,
  SupplierOrderDTO,
  SupplierOrderItemDTO,
  TrackingStatus,
} from '../shared/types.js';
import { api } from './api/client.js';
import {
  DEFAULT_VISIBLE_COLUMNS,
  OrderSpreadsheetTable,
  type VisibleColumns,
} from './components/OrderSpreadsheetTable.js';
import { OrderFormModal } from './components/OrderFormModal.js';
import { TrackingTimelineModal } from './components/TrackingTimelineModal.js';
import { AllocationEditorModal } from './components/AllocationEditorModal.js';
import { CustomerOrdersView } from './components/CustomerOrdersView.js';
import { SettingsView } from './components/SettingsView.js';

type ActiveSection = 'orders' | 'customers' | 'settings';
type QuickFilter = 'ALL' | 'PENDING_RECEIPT' | 'PARTIAL' | 'INVOICE_UNPAID' | 'ALERTS';

const COLS_STORAGE_KEY = 'supplier-tracker-visible-cols-v1';

export const App: React.FC = () => {
  const [section, setSection] = useState<ActiveSection>('orders');
  const [orders, setOrders] = useState<SupplierOrderDTO[]>([]);
  const [catalog, setCatalog] = useState<CatalogVariant[]>([]);
  const [customerOrders, setCustomerOrders] = useState<CustomerOrderOption[]>([]);
  const [settings, setSettings] = useState<AppSettingsDTO | null>(null);

  const [visibleColumns, setVisibleColumns] = useState<VisibleColumns>(() => {
    try {
      const saved = localStorage.getItem(COLS_STORAGE_KEY);
      if (saved) return { ...DEFAULT_VISIBLE_COLUMNS, ...JSON.parse(saved) };
    } catch {
      // ignore
    }
    return DEFAULT_VISIBLE_COLUMNS;
  });
  const [showColMenu, setShowColMenu] = useState(false);
  const colMenuRef = useRef<HTMLDivElement>(null);

  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState<QuickFilter>('ALL');

  const [showOrderModal, setShowOrderModal] = useState(false);
  const [editingOrder, setEditingOrder] = useState<SupplierOrderDTO | null>(null);
  const [trackingModalOrderId, setTrackingModalOrderId] = useState<string | null>(null);
  const [allocModalTarget, setAllocModalTarget] = useState<{
    orderId: string;
    itemId: string;
  } | null>(null);

  const [syncingOrderId, setSyncingOrderId] = useState<string | null>(null);
  const [syncingAll, setSyncingAll] = useState(false);
  const [toast, setToast] = useState<{ message: string; isError?: boolean } | null>(null);

  useEffect(() => {
    const onDocClick = (e: MouseEvent) => {
      if (colMenuRef.current && !colMenuRef.current.contains(e.target as Node)) {
        setShowColMenu(false);
      }
    };
    document.addEventListener('mousedown', onDocClick);
    return () => document.removeEventListener('mousedown', onDocClick);
  }, []);

  const updateColumns = (patch: Partial<VisibleColumns>) => {
    setVisibleColumns((prev) => {
      const next = { ...prev, ...patch };
      try {
        localStorage.setItem(COLS_STORAGE_KEY, JSON.stringify(next));
      } catch {
        // ignore
      }
      return next;
    });
  };

  const showToast = useCallback((message: string, isError = false) => {
    setToast({ message, isError });
    window.setTimeout(() => {
      setToast((curr) => (curr?.message === message ? null : curr));
    }, 2800);
  }, []);

  const loadAll = useCallback(async () => {
    setLoading(true);
    try {
      const [ordersRes, settingsRes, productsRes, customerOrdersRes] = await Promise.allSettled([
        api.getOrders(),
        api.getSettings(),
        api.searchProducts(),
        api.searchCustomerOrders(),
      ]);

      if (ordersRes.status === 'fulfilled') setOrders(ordersRes.value.orders);
      if (settingsRes.status === 'fulfilled') setSettings(settingsRes.value);
      if (productsRes.status === 'fulfilled') setCatalog(productsRes.value.products);
      if (customerOrdersRes.status === 'fulfilled') {
        setCustomerOrders(customerOrdersRes.value.orders);
      }

      const firstErr = [ordersRes, productsRes, customerOrdersRes].find(
        (r): r is PromiseRejectedResult => r.status === 'rejected'
      );
      if (firstErr) {
        showToast(firstErr.reason?.message || 'Erreur synchronisation Shopify', true);
      }
    } finally {
      setLoading(false);
    }
  }, [showToast]);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  const replaceOrder = useCallback((updated: SupplierOrderDTO) => {
    setOrders((prev) => prev.map((o) => (o.id === updated.id ? updated : o)));
  }, []);

  const currency = settings?.currency || 'EUR';

  const filteredOrders = useMemo(() => {
    const q = search.trim().toLowerCase();
    return orders.filter((order) => {
      if (filter === 'PENDING_RECEIPT' && order.summary.allReceived) return false;
      if (filter === 'PARTIAL' && !order.summary.partiallyReceived) return false;
      if (filter === 'INVOICE_UNPAID' && order.invoicePaid) return false;
      if (filter === 'ALERTS' && order.trackingStatus !== 'EXCEPTION') return false;
      if (!q) return true;

      const haystack = [
        order.orderNumber,
        order.supplierName,
        order.trackingNumber || '',
        order.carrierName || '',
        ...order.items.flatMap((it) => [
          it.sku,
          it.productTitle,
          ...it.allocations.flatMap((a) => [a.shopifyOrderName, a.customerName || '']),
        ]),
      ]
        .join(' ')
        .toLowerCase();
      return haystack.includes(q);
    });
  }, [orders, search, filter]);

  const stats = useMemo(() => {
    let pendingUnits = 0;
    let partialOrders = 0;
    let unpaidInvoices = 0;
    let alerts = 0;
    const linkedOrders = new Set<string>();

    for (const o of orders) {
      pendingUnits += o.summary.totalActiveQuantity - o.summary.receivedUnitCount;
      if (o.summary.partiallyReceived) partialOrders += 1;
      if (!o.invoicePaid) unpaidInvoices += 1;
      if (o.trackingStatus === 'EXCEPTION') alerts += 1;
      for (const it of o.items) {
        for (const a of it.allocations) linkedOrders.add(a.shopifyOrderName);
      }
    }

    return {
      pendingUnits,
      partialOrders,
      unpaidInvoices,
      alerts,
      linkedCustomerCount: linkedOrders.size,
    };
  }, [orders]);

  const trackingModalOrder = useMemo(
    () => orders.find((o) => o.id === trackingModalOrderId) || null,
    [orders, trackingModalOrderId]
  );

  const allocModalResolved = useMemo(() => {
    if (!allocModalTarget) return null;
    const order = orders.find((o) => o.id === allocModalTarget.orderId);
    const item = order?.items.find((i) => i.id === allocModalTarget.itemId);
    if (!order || !item) return null;
    return { order, item };
  }, [orders, allocModalTarget]);

  const handleSaveOrder = async (payload: CreateSupplierOrderPayload, existingId?: string) => {
    if (existingId) {
      const { order } = await api.updateOrder(existingId, payload);
      replaceOrder(order);
      showToast(`${order.orderNumber} enregistrée`);
    } else {
      const { order } = await api.createOrder(payload);
      setOrders((prev) => [order, ...prev]);
      showToast(`${order.orderNumber} créée`);
    }
    setShowOrderModal(false);
    setEditingOrder(null);
  };

  const handlePatchOrder = async (orderId: string, patch: Record<string, unknown>) => {
    try {
      const { order } = await api.patchOrder(orderId, patch);
      replaceOrder(order);
    } catch (err: any) {
      showToast(err?.message || 'Erreur', true);
    }
  };

  const handleToggleReceiveAll = async (orderId: string, received: boolean) => {
    try {
      const { order } = await api.toggleReceiveAll(orderId, received);
      replaceOrder(order);
    } catch (err: any) {
      showToast(err?.message || 'Erreur', true);
    }
  };

  const handlePatchItem = async (itemId: string, patch: Record<string, unknown>) => {
    try {
      const { order } = await api.patchItem(itemId, patch);
      replaceOrder(order);
    } catch (err: any) {
      showToast(err?.message || 'Erreur', true);
    }
  };

  const handleSaveAllocations = async (
    itemId: string,
    allocations: CustomerOrderAllocationInput[]
  ) => {
    const { order } = await api.patchItem(itemId, { allocations });
    replaceOrder(order);
    showToast('Clients enregistrés');
  };

  const handleDeleteOrder = async (order: SupplierOrderDTO) => {
    if (!window.confirm(`Supprimer ${order.orderNumber} ?`)) return;
    try {
      await api.deleteOrder(order.id);
      setOrders((prev) => prev.filter((o) => o.id !== order.id));
      showToast(`${order.orderNumber} supprimée`);
    } catch (err: any) {
      showToast(err?.message || 'Erreur', true);
    }
  };

  const handleSyncTracking = async (orderId: string) => {
    setSyncingOrderId(orderId);
    try {
      const { order } = await api.syncTracking(orderId);
      replaceOrder(order);
      showToast(`Suivi ${order.orderNumber} actualisé`);
    } catch (err: any) {
      showToast(err?.message || 'Erreur suivi', true);
    } finally {
      setSyncingOrderId(null);
    }
  };

  const handleSyncAll = async () => {
    setSyncingAll(true);
    try {
      const res = await api.syncAllTracking();
      setOrders(res.orders);
      showToast(`${res.syncedCount} colis actualisé(s)`);
    } catch (err: any) {
      showToast(err?.message || 'Erreur sync', true);
    } finally {
      setSyncingAll(false);
    }
  };

  const handleUpdateTrackingFromModal = async (
    orderId: string,
    payload: {
      trackingNumber: string | null;
      carrierCode: CarrierCode | null;
      trackingStatus?: TrackingStatus;
    }
  ) => {
    const { order } = await api.patchOrder(orderId, payload);
    replaceOrder(order);
    showToast('Suivi enregistré');
  };

  const handleSaveSettings = async (payload: {
    currency: string;
    defaultShippingMode: 'QUANTITY' | 'VALUE';
    trackingProvider: 'NONE' | 'SEVENTEEN_TRACK' | 'TRACKINGMORE';
    trackingApiKey?: string | null;
    autoSyncOnLoad: boolean;
  }) => {
    const updated = await api.updateSettings(payload);
    setSettings(updated);
    showToast('Paramètres enregistrés');
  };

  const allFinancialVisible =
    visibleColumns.pa && visibleColumns.port && visibleColumns.pr && visibleColumns.margin;

  return (
    <div className="app-shell">
      <main className="app-main">
        {/* En-tête natif Shopify Admin (Titre + Actions) */}
        <header className="p-page-header">
          <div className="p-page-title-row">
            <h1 className="p-page-title">Commandes fournisseurs</h1>
          </div>

          <div className="p-page-actions">
            <a className="btn" href={api.getExportUrl('xlsx')} download>
              <Download size={14} />
              Exporter
            </a>
            <button type="button" className="btn" onClick={handleSyncAll} disabled={syncingAll}>
              <RefreshCw size={14} className={syncingAll ? 'spin' : ''} />
              Actualiser suivis
            </button>
            <button
              type="button"
              className="btn btn-icon"
              onClick={() => setSection(section === 'settings' ? 'orders' : 'settings')}
              title="Paramètres API"
            >
              <Settings size={15} />
            </button>
            <button
              type="button"
              className="btn btn-primary"
              onClick={() => {
                setEditingOrder(null);
                setShowOrderModal(true);
              }}
            >
              Créer une commande
            </button>
          </div>
        </header>

        {section === 'settings' ? (
          <>
            <div>
              <button type="button" className="btn btn-sm" onClick={() => setSection('orders')}>
                ← Retour aux commandes
              </button>
            </div>
            <SettingsView settings={settings} onSave={handleSaveSettings} />
          </>
        ) : (
          <>
            {/* Barre analytique unique divisée (identique à Shopify Admin → Commandes) */}
            <section className="p-metrics-card" aria-label="Aperçu">
              <button
                type="button"
                className={`p-metric-cell ${
                  section === 'orders' && filter === 'ALL' ? 'p-metric-cell--active' : ''
                }`}
                onClick={() => {
                  setSection('orders');
                  setFilter('ALL');
                }}
              >
                <span className="p-metric-label">Commandes</span>
                <span className="p-metric-value">{orders.length}</span>
              </button>

              <button
                type="button"
                className={`p-metric-cell ${
                  section === 'orders' && filter === 'PENDING_RECEIPT'
                    ? 'p-metric-cell--active'
                    : ''
                }`}
                onClick={() => {
                  setSection('orders');
                  setFilter(filter === 'PENDING_RECEIPT' ? 'ALL' : 'PENDING_RECEIPT');
                }}
              >
                <span className="p-metric-label">Unités à recevoir</span>
                <span className="p-metric-value">{stats.pendingUnits}</span>
              </button>

              <button
                type="button"
                className={`p-metric-cell ${
                  section === 'orders' && filter === 'PARTIAL' ? 'p-metric-cell--active' : ''
                }`}
                onClick={() => {
                  setSection('orders');
                  setFilter(filter === 'PARTIAL' ? 'ALL' : 'PARTIAL');
                }}
              >
                <span className="p-metric-label">Réceptions partielles</span>
                <span className="p-metric-value">{stats.partialOrders}</span>
              </button>

              <button
                type="button"
                className={`p-metric-cell ${
                  section === 'orders' && filter === 'INVOICE_UNPAID' ? 'p-metric-cell--active' : ''
                }`}
                onClick={() => {
                  setSection('orders');
                  setFilter(filter === 'INVOICE_UNPAID' ? 'ALL' : 'INVOICE_UNPAID');
                }}
              >
                <span className="p-metric-label">Factures impayées</span>
                <span className="p-metric-value">{stats.unpaidInvoices}</span>
              </button>
            </section>

            {/* Carte IndexTable Polaris avec IndexFilters intégrés */}
            <section className="p-card">
              <div className="p-index-filters">
                <div className="p-tabs" role="tablist">
                  {(
                    [
                      ['ALL', 'Toutes'],
                      ['PENDING_RECEIPT', 'À recevoir'],
                      ['PARTIAL', 'Partiels'],
                      ['INVOICE_UNPAID', 'Impayées'],
                      ...(stats.alerts > 0 ? [['ALERTS', `Retards (${stats.alerts})`]] : []),
                    ] as Array<[QuickFilter, string]>
                  ).map(([key, label]) => (
                    <button
                      key={key}
                      type="button"
                      className={`p-tab ${
                        section === 'orders' && filter === key ? 'p-tab--active' : ''
                      }`}
                      onClick={() => {
                        setSection('orders');
                        setFilter(key);
                      }}
                    >
                      {label}
                    </button>
                  ))}

                  <button
                    type="button"
                    className={`p-tab ${section === 'customers' ? 'p-tab--active' : ''}`}
                    onClick={() => setSection('customers')}
                  >
                    Par client <span className="p-tab-count">{stats.linkedCustomerCount}</span>
                  </button>
                </div>

                {section === 'orders' && (
                  <div className="p-index-right">
                    <div className="search-box">
                      <Search size={14} />
                      <input
                        className="search-input"
                        value={search}
                        onChange={(e) => setSearch(e.target.value)}
                        placeholder="Rechercher..."
                      />
                    </div>

                    <div className="col-picker-wrap" ref={colMenuRef}>
                      <button
                        type="button"
                        className="btn btn-sm"
                        onClick={() => setShowColMenu((v) => !v)}
                      >
                        <Columns3 size={14} />
                        Colonnes
                      </button>

                      {showColMenu && (
                        <div className="col-picker-menu">
                          <div className="col-picker-section">Suivi</div>
                          <label className="col-picker-item">
                            <input
                              type="checkbox"
                              className="excel-checkbox"
                              checked={visibleColumns.clients}
                              onChange={(e) => updateColumns({ clients: e.target.checked })}
                            />
                            Clients
                          </label>
                          <label className="col-picker-item">
                            <input
                              type="checkbox"
                              className="excel-checkbox"
                              checked={visibleColumns.tracking}
                              onChange={(e) => updateColumns({ tracking: e.target.checked })}
                            />
                            Suivi colis
                          </label>
                          <label className="col-picker-item">
                            <input
                              type="checkbox"
                              className="excel-checkbox"
                              checked={visibleColumns.invoice}
                              onChange={(e) => updateColumns({ invoice: e.target.checked })}
                            />
                            Facture
                          </label>

                          <div
                            className="col-picker-section"
                            style={{
                              marginTop: 4,
                              paddingTop: 6,
                              borderTop: '1px solid var(--p-border-subdued)',
                              display: 'flex',
                              justifyContent: 'space-between',
                            }}
                          >
                            <span>PA / PR / Marge</span>
                            <button
                              type="button"
                              className="btn btn-plain"
                              style={{ padding: 0, fontSize: 11.5 }}
                              onClick={() =>
                                updateColumns({
                                  pa: !allFinancialVisible,
                                  port: !allFinancialVisible,
                                  pr: !allFinancialVisible,
                                  margin: !allFinancialVisible,
                                })
                              }
                            >
                              {allFinancialVisible ? 'Masquer' : 'Tout'}
                            </button>
                          </div>

                          <label className="col-picker-item">
                            <input
                              type="checkbox"
                              className="excel-checkbox"
                              checked={visibleColumns.pa}
                              onChange={(e) => updateColumns({ pa: e.target.checked })}
                            />
                            PA (Prix d’achat)
                          </label>
                          <label className="col-picker-item">
                            <input
                              type="checkbox"
                              className="excel-checkbox"
                              checked={visibleColumns.port}
                              onChange={(e) => updateColumns({ port: e.target.checked })}
                            />
                            Port / unité
                          </label>
                          <label className="col-picker-item">
                            <input
                              type="checkbox"
                              className="excel-checkbox"
                              checked={visibleColumns.pr}
                              onChange={(e) => updateColumns({ pr: e.target.checked })}
                            />
                            PR (Prix de revient)
                          </label>
                          <label className="col-picker-item">
                            <input
                              type="checkbox"
                              className="excel-checkbox"
                              checked={visibleColumns.margin}
                              onChange={(e) => updateColumns({ margin: e.target.checked })}
                            />
                            Marge Shopify
                          </label>
                        </div>
                      )}
                    </div>
                  </div>
                )}
              </div>

              {section === 'orders' ? (
                loading ? (
                  <div className="empty-state">Chargement...</div>
                ) : (
                  <OrderSpreadsheetTable
                    orders={filteredOrders}
                    viewMode="flat"
                    visibleColumns={visibleColumns}
                    currency={currency}
                    syncingOrderId={syncingOrderId}
                    onEditOrder={(order) => {
                      setEditingOrder(order);
                      setShowOrderModal(true);
                    }}
                    onDeleteOrder={handleDeleteOrder}
                    onOpenTracking={(order) => setTrackingModalOrderId(order.id)}
                    onOpenAllocations={(order, item: SupplierOrderItemDTO) =>
                      setAllocModalTarget({ orderId: order.id, itemId: item.id })
                    }
                    onSyncTracking={handleSyncTracking}
                    onPatchOrder={handlePatchOrder}
                    onToggleReceiveAll={handleToggleReceiveAll}
                    onPatchItem={handlePatchItem}
                  />
                )
              ) : (
                <div style={{ padding: 16 }}>
                  <CustomerOrdersView
                    orders={orders}
                    currency={currency}
                    onToggleItemReceived={async (itemId, received) => {
                      await handlePatchItem(itemId, { received });
                    }}
                    onOpenTracking={(order) => setTrackingModalOrderId(order.id)}
                  />
                </div>
              )}
            </section>
          </>
        )}
      </main>

      {showOrderModal && (
        <OrderFormModal
          editingOrder={editingOrder}
          catalog={catalog}
          customerOrders={customerOrders}
          defaultShippingMode={settings?.defaultShippingMode || 'QUANTITY'}
          currency={currency}
          onClose={() => {
            setShowOrderModal(false);
            setEditingOrder(null);
          }}
          onSubmit={handleSaveOrder}
        />
      )}

      {trackingModalOrder && (
        <TrackingTimelineModal
          order={trackingModalOrder}
          syncing={syncingOrderId === trackingModalOrder.id}
          onClose={() => setTrackingModalOrderId(null)}
          onSync={handleSyncTracking}
          onUpdateTracking={handleUpdateTrackingFromModal}
        />
      )}

      {allocModalResolved && (
        <AllocationEditorModal
          order={allocModalResolved.order}
          item={allocModalResolved.item}
          customerOrders={customerOrders}
          currency={currency}
          onClose={() => setAllocModalTarget(null)}
          onSave={handleSaveAllocations}
        />
      )}

      {toast && (
        <div className={`toast ${toast.isError ? 'toast--error' : ''}`}>{toast.message}</div>
      )}
    </div>
  );
};
