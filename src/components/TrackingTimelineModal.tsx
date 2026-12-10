import React, { useState } from 'react';
import { ExternalLink, RefreshCw, Truck, X } from 'lucide-react';
import type { CarrierCode, SupplierOrderDTO, TrackingStatus } from '../../shared/types.js';
import {
  CARRIER_LIST,
  detectCarrierCode,
  TRACKING_STATUS_META,
} from '../../shared/carriers.js';
import { formatDateTime } from '../utils/format.js';

interface Props {
  order: SupplierOrderDTO;
  syncing: boolean;
  onClose: () => void;
  onSync: (orderId: string) => Promise<void>;
  onUpdateTracking: (
    orderId: string,
    payload: {
      trackingNumber: string | null;
      carrierCode: CarrierCode | null;
      trackingStatus?: TrackingStatus;
    }
  ) => Promise<void>;
}

export const TrackingTimelineModal: React.FC<Props> = ({
  order,
  syncing,
  onClose,
  onSync,
  onUpdateTracking,
}) => {
  const [trackingNumber, setTrackingNumber] = useState(order.trackingNumber ?? '');
  const [carrierCode, setCarrierCode] = useState<string>(order.carrierCode ?? '');
  const [status, setStatus] = useState<TrackingStatus>(order.trackingStatus);
  const [saving, setSaving] = useState(false);

  const handleTrackingChange = (val: string) => {
    setTrackingNumber(val);
    const detected = detectCarrierCode(val);
    if (detected) {
      setCarrierCode(detected);
    }
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      await onUpdateTracking(order.id, {
        trackingNumber: trackingNumber.trim() || null,
        carrierCode: (carrierCode || null) as CarrierCode | null,
        trackingStatus: status,
      });
    } finally {
      setSaving(false);
    }
  };

  const statusMeta = TRACKING_STATUS_META[order.trackingStatus] || TRACKING_STATUS_META.PENDING;

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal-panel modal-panel--sm" onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <Truck size={18} color="#008060" />
            <div>
              <h2>Suivi colis — {order.orderNumber}</h2>
              <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>{order.supplierName}</div>
            </div>
          </div>
          <button type="button" className="btn btn-ghost btn-icon" onClick={onClose}>
            <X size={18} />
          </button>
        </div>

        <div className="modal-body">
          <form onSubmit={handleSave} className="form-section" style={{ margin: 0 }}>
            <div className="form-section-title">
              <span>Transporteur & Numéro de suivi</span>
              <span className={`status-pill status-pill--${statusMeta.tone}`}>
                {statusMeta.label}
              </span>
            </div>

            <div className="form-grid-3" style={{ gridTemplateColumns: '1.3fr 1fr' }}>
              <div className="field">
                <label>Numéro de suivi</label>
                <input
                  className="input mono"
                  value={trackingNumber}
                  onChange={(e) => handleTrackingChange(e.target.value)}
                  placeholder="Ex: 05168942107832, XY123456789FR..."
                />
              </div>

              <div className="field">
                <label>Transporteur (détection auto)</label>
                <select
                  className="select"
                  value={carrierCode}
                  onChange={(e) => setCarrierCode(e.target.value)}
                >
                  <option value="">Auto-détecter</option>
                  {CARRIER_LIST.map((c) => (
                    <option key={c.code} value={c.code}>
                      {c.name}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div
              style={{
                marginTop: 12,
                display: 'flex',
                alignItems: 'flex-end',
                justifyContent: 'space-between',
                gap: 10,
                flexWrap: 'wrap',
              }}
            >
              <div className="field" style={{ flex: 1, minWidth: 160 }}>
                <label>Statut manuel (si besoin)</label>
                <select
                  className="select"
                  value={status}
                  onChange={(e) => setStatus(e.target.value as TrackingStatus)}
                >
                  {(Object.keys(TRACKING_STATUS_META) as TrackingStatus[]).map((k) => (
                    <option key={k} value={k}>
                      {TRACKING_STATUS_META[k].label}
                    </option>
                  ))}
                </select>
              </div>

              <div style={{ display: 'flex', gap: 8 }}>
                <button type="submit" className="btn btn-primary" disabled={saving}>
                  {saving ? 'Enregistrement...' : 'Enregistrer'}
                </button>
                {order.trackingNumber && (
                  <button
                    type="button"
                    className="btn"
                    disabled={syncing}
                    onClick={() => onSync(order.id)}
                  >
                    <RefreshCw size={14} className={syncing ? 'spin' : ''} />
                    Actualiser
                  </button>
                )}
              </div>
            </div>

            {order.trackingUrl && (
              <div style={{ marginTop: 10 }}>
                <a
                  href={order.trackingUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="tracking-link"
                >
                  Ouvrir le suivi officiel sur {order.carrierName || 'le site transporteur'}
                  <ExternalLink size={12} />
                </a>
              </div>
            )}
          </form>

          <div>
            <div
              style={{
                fontSize: 12,
                fontWeight: 700,
                textTransform: 'uppercase',
                color: 'var(--text-secondary)',
                marginBottom: 12,
                display: 'flex',
                justifyContent: 'space-between',
              }}
            >
              <span>Historique d’acheminement</span>
              {order.trackingLastUpdate && (
                <span style={{ fontWeight: 500, textTransform: 'none' }}>
                  MàJ : {formatDateTime(order.trackingLastUpdate)}
                </span>
              )}
            </div>

            {order.trackingEvents.length === 0 ? (
              <div
                style={{
                  padding: 18,
                  background: 'var(--bg-subtle)',
                  borderRadius: 8,
                  color: 'var(--text-muted)',
                  textAlign: 'center',
                }}
              >
                Aucun événement récupéré pour le moment. Saisissez un numéro de suivi puis cliquez
                sur <strong>Actualiser</strong>.
              </div>
            ) : (
              <div className="timeline">
                {order.trackingEvents.map((ev, idx) => (
                  <div className="timeline-item" key={`${ev.date}-${idx}`}>
                    <span className="timeline-dot" />
                    <div style={{ fontWeight: 600, color: 'var(--text-primary)' }}>
                      {ev.description}
                    </div>
                    <div style={{ fontSize: 11.5, color: 'var(--text-muted)', marginTop: 2 }}>
                      {formatDateTime(ev.date)}
                      {ev.location ? ` · ${ev.location}` : ''}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
