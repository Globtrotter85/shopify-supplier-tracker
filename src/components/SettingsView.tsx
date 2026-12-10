import React, { useEffect, useState } from 'react';
import { CheckCircle2, KeyRound, Save, ShieldCheck, Store, Truck } from 'lucide-react';
import type {
  AppSettingsDTO,
  ShippingAllocationMode,
  TrackingProvider,
} from '../../shared/types.js';

interface Props {
  settings: AppSettingsDTO | null;
  onSave: (payload: {
    currency: string;
    defaultShippingMode: ShippingAllocationMode;
    trackingProvider: TrackingProvider;
    trackingApiKey?: string | null;
    autoSyncOnLoad: boolean;
  }) => Promise<void>;
}

export const SettingsView: React.FC<Props> = ({ settings, onSave }) => {
  const [currency, setCurrency] = useState(settings?.currency || 'EUR');
  const [defaultShippingMode, setDefaultShippingMode] = useState<ShippingAllocationMode>(
    settings?.defaultShippingMode || 'QUANTITY'
  );
  const [trackingProvider, setTrackingProvider] = useState<TrackingProvider>(
    settings?.trackingProvider || 'NONE'
  );
  const [trackingApiKey, setTrackingApiKey] = useState('');
  const [clearKey, setClearKey] = useState(false);
  const [autoSyncOnLoad, setAutoSyncOnLoad] = useState(settings?.autoSyncOnLoad || false);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!settings) return;
    setCurrency(settings.currency);
    setDefaultShippingMode(settings.defaultShippingMode);
    setTrackingProvider(settings.trackingProvider);
    setAutoSyncOnLoad(settings.autoSyncOnLoad);
  }, [settings]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      await onSave({
        currency,
        defaultShippingMode,
        trackingProvider,
        ...(clearKey
          ? { trackingApiKey: '' }
          : trackingApiKey.trim()
          ? { trackingApiKey: trackingApiKey.trim() }
          : {}),
        autoSyncOnLoad,
      });
      setTrackingApiKey('');
      setClearKey(false);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="settings-grid">
      <form className="card-box" onSubmit={handleSubmit}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 16 }}>
          <Truck size={18} color="#008060" />
          <div>
            <h2 style={{ margin: 0, fontSize: 15, fontWeight: 700 }}>
              Suivi colis multi-transporteurs & Préférences
            </h2>
            <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>
              Connectez 17TRACK ou TrackingMore pour récupérer en temps réel les statuts DPD, Colis
              Privé, Chronopost, Colissimo, Mondial Relay, UPS, DHL…
            </div>
          </div>
        </div>

        <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
          <div className="field">
            <label>Fournisseur d’API de suivi transporteur</label>
            <select
              className="select"
              value={trackingProvider}
              onChange={(e) => setTrackingProvider(e.target.value as TrackingProvider)}
            >
              <option value="NONE">
                Mode Simulation + Liens directs transporteurs (gratuit, sans clé API)
              </option>
              <option value="SEVENTEEN_TRACK">17TRACK API v2.2 (DPD, Colis Privé, Chronopost…)</option>
              <option value="TRACKINGMORE">TrackingMore API v4 (multi-transporteurs FR & EU)</option>
            </select>
          </div>

          {trackingProvider !== 'NONE' && (
            <div className="field">
              <label style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                <KeyRound size={13} />
                Clé API {trackingProvider === 'SEVENTEEN_TRACK' ? '17TRACK (17token)' : 'TrackingMore'}
              </label>
              <input
                type="password"
                className="input mono"
                value={trackingApiKey}
                onChange={(e) => {
                  setTrackingApiKey(e.target.value);
                  setClearKey(false);
                }}
                placeholder={
                  settings?.hasTrackingApiKey
                    ? `Clé enregistrée : ${settings.trackingApiKeyMasked} (laisser vide pour conserver)`
                    : 'Collez votre clé API ici'
                }
              />
              {settings?.hasTrackingApiKey && (
                <label
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: 6,
                    fontSize: 12,
                    fontWeight: 500,
                    marginTop: 4,
                    cursor: 'pointer',
                  }}
                >
                  <input
                    type="checkbox"
                    checked={clearKey}
                    onChange={(e) => setClearKey(e.target.checked)}
                  />
                  Supprimer la clé enregistrée
                </label>
              )}
            </div>
          )}

          <div className="form-grid-3" style={{ gridTemplateColumns: '1fr 1fr' }}>
            <div className="field">
              <label>Répartition des frais de port par défaut</label>
              <select
                className="select"
                value={defaultShippingMode}
                onChange={(e) => setDefaultShippingMode(e.target.value as ShippingAllocationMode)}
              >
                <option value="QUANTITY">Par quantité (frais ÷ nb total d’unités)</option>
                <option value="VALUE">Au prorata de la valeur d’achat</option>
              </select>
            </div>

            <div className="field">
              <label>Devise d’affichage</label>
              <select
                className="select"
                value={currency}
                onChange={(e) => setCurrency(e.target.value)}
              >
                <option value="EUR">EUR (€)</option>
                <option value="CHF">CHF</option>
                <option value="USD">USD ($)</option>
                <option value="CAD">CAD ($)</option>
              </select>
            </div>
          </div>

          <label
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: 8,
              cursor: 'pointer',
              fontSize: 13,
            }}
          >
            <input
              type="checkbox"
              className="excel-checkbox"
              checked={autoSyncOnLoad}
              onChange={(e) => setAutoSyncOnLoad(e.target.checked)}
            />
            Synchroniser automatiquement les colis en transit à l’ouverture de l’application
          </label>

          <div style={{ paddingTop: 6 }}>
            <button type="submit" className="btn btn-primary" disabled={saving}>
              <Save size={14} />
              {saving ? 'Enregistrement...' : 'Enregistrer les paramètres'}
            </button>
          </div>
        </div>
      </form>

      <div className="card-box" style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
          <Store size={18} color="#008060" />
          <div>
            <h2 style={{ margin: 0, fontSize: 15, fontWeight: 700 }}>
              Connexion Shopify Admin
            </h2>
            <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>
              Boutique active : <span className="mono">{settings?.shop || '—'}</span>
            </div>
          </div>
        </div>

        <div
          style={{
            padding: 12,
            borderRadius: 8,
            background: settings?.demoMode ? 'var(--status-warning-bg)' : 'var(--status-success-bg)',
            color: settings?.demoMode ? 'var(--status-warning-text)' : 'var(--status-success-text)',
            fontSize: 12.5,
          }}
        >
          <div style={{ fontWeight: 700, display: 'flex', alignItems: 'center', gap: 6 }}>
            {settings?.demoMode ? <ShieldCheck size={15} /> : <CheckCircle2 size={15} />}
            {settings?.demoMode
              ? 'Mode Démo Local actif (Catalogue & Commandes simulés)'
              : 'Connecté à votre boutique Shopify via GraphQL Admin API'}
          </div>
          <div style={{ marginTop: 4 }}>
            {settings?.demoMode
              ? 'Toutes vos commandes fournisseurs sont enregistrées en vraie base SQLite locale. Pour connecter votre vrai catalogue Shopify :'
              : 'Les produits, SKU, prix de vente et commandes clients sont lus directement depuis votre boutique Shopify.'}
          </div>
        </div>

        <div style={{ fontSize: 12.5, color: 'var(--text-secondary)', lineHeight: 1.55 }}>
          <div style={{ fontWeight: 700, color: 'var(--text-primary)', marginBottom: 6 }}>
            Déployer / connecter sur votre Shopify Partners :
          </div>
          <ol style={{ margin: 0, paddingLeft: 18, display: 'flex', flexDirection: 'column', gap: 5 }}>
            <li>
              Installez la CLI Shopify : <code className="mono">npm i -g @shopify/cli</code>
            </li>
            <li>
              Renseignez <code className="mono">SHOPIFY_API_KEY</code> et{' '}
              <code className="mono">SHOPIFY_API_SECRET</code> dans <code className="mono">.env</code>{' '}
              et passez <code className="mono">DEMO_MODE=false</code>.
            </li>
            <li>
              Exécutez <code className="mono">shopify app dev</code> pour installer l’application
              directement dans votre admin Shopify (scopes{' '}
              <code className="mono">read_products,read_orders</code>).
            </li>
          </ol>
        </div>
      </div>
    </div>
  );
};
