import type { CarrierCode, TrackingStatus } from './types.js';

export interface CarrierDefinition {
  code: CarrierCode;
  name: string;
  shortLabel: string;
  seventeenTrackCode?: number;
  trackingMoreSlug?: string;
  buildTrackingUrl: (trackingNumber: string) => string | null;
}

export const CARRIERS: Record<CarrierCode, CarrierDefinition> = {
  dpd: {
    code: 'dpd',
    name: 'DPD France',
    shortLabel: 'DPD',
    seventeenTrackCode: 100010,
    trackingMoreSlug: 'dpd-fr',
    buildTrackingUrl: (n) => `https://trace.dpd.fr/fr/trace/${encodeURIComponent(n)}`,
  },
  'colis-prive': {
    code: 'colis-prive',
    name: 'Colis Privé',
    shortLabel: 'Colis Privé',
    seventeenTrackCode: 100024,
    trackingMoreSlug: 'colis-prive',
    buildTrackingUrl: (n) =>
      `https://www.colisprive.com/moncolis/pages/detailColis.aspx?numColis=${encodeURIComponent(n)}`,
  },
  chronopost: {
    code: 'chronopost',
    name: 'Chronopost',
    shortLabel: 'Chronopost',
    seventeenTrackCode: 100002,
    trackingMoreSlug: 'chronopost',
    buildTrackingUrl: (n) =>
      `https://www.chronopost.fr/tracking-no-cms/suivi-page?listeNumerosLT=${encodeURIComponent(n)}`,
  },
  colissimo: {
    code: 'colissimo',
    name: 'Colissimo / La Poste',
    shortLabel: 'Colissimo',
    seventeenTrackCode: 6051,
    trackingMoreSlug: 'colissimo',
    buildTrackingUrl: (n) =>
      `https://www.laposte.fr/outils/suivre-vos-envois?code=${encodeURIComponent(n)}`,
  },
  'mondial-relay': {
    code: 'mondial-relay',
    name: 'Mondial Relay',
    shortLabel: 'Mondial Relay',
    seventeenTrackCode: 100037,
    trackingMoreSlug: 'mondialrelay',
    buildTrackingUrl: (n) =>
      `https://www.mondialrelay.fr/suivi-de-colis/?NumeroExpedition=${encodeURIComponent(n)}`,
  },
  ups: {
    code: 'ups',
    name: 'UPS',
    shortLabel: 'UPS',
    seventeenTrackCode: 100002,
    trackingMoreSlug: 'ups',
    buildTrackingUrl: (n) =>
      `https://www.ups.com/track?loc=fr_FR&tracknum=${encodeURIComponent(n)}`,
  },
  dhl: {
    code: 'dhl',
    name: 'DHL Express / Parcel',
    shortLabel: 'DHL',
    seventeenTrackCode: 100001,
    trackingMoreSlug: 'dhl',
    buildTrackingUrl: (n) =>
      `https://www.dhl.com/fr-fr/home/suivi.html?tracking-id=${encodeURIComponent(n)}`,
  },
  gls: {
    code: 'gls',
    name: 'GLS France',
    shortLabel: 'GLS',
    seventeenTrackCode: 100005,
    trackingMoreSlug: 'gls-france',
    buildTrackingUrl: (n) =>
      `https://gls-group.com/FR/fr/suivi-colis?match=${encodeURIComponent(n)}`,
  },
  fedex: {
    code: 'fedex',
    name: 'FedEx',
    shortLabel: 'FedEx',
    seventeenTrackCode: 100003,
    trackingMoreSlug: 'fedex',
    buildTrackingUrl: (n) =>
      `https://www.fedex.com/fedextrack/?trknbr=${encodeURIComponent(n)}&locale=fr_FR`,
  },
  other: {
    code: 'other',
    name: 'Autre transporteur',
    shortLabel: 'Autre',
    buildTrackingUrl: (n) => `https://t.17track.net/fr#nums=${encodeURIComponent(n)}`,
  },
};

export const CARRIER_LIST: CarrierDefinition[] = Object.values(CARRIERS);

/**
 * Détecte automatiquement le transporteur français / européen le plus probable
 * à partir du format du numéro de suivi.
 */
export function detectCarrierCode(rawTrackingNumber: string | null | undefined): CarrierCode | null {
  if (!rawTrackingNumber) return null;
  const cleaned = rawTrackingNumber.trim().toUpperCase().replace(/[\s-]/g, '');
  if (!cleaned) return null;

  // UPS : commence par 1Z (18 caractères)
  if (/^1Z[0-9A-Z]{16}$/.test(cleaned)) return 'ups';

  // Chronopost : 2 lettres (XY, EE, EX, DR, XR, CH, FW, JD) + 9 chiffres + 2 lettres (souvent FR)
  if (/^(XY|EE|EX|DR|XR|CH|FW|EZ|EU|CP)[0-9]{9}[A-Z]{2}$/.test(cleaned)) return 'chronopost';

  // Colissimo / La Poste : 6A, 6C, 6G, 6L, 6M, 6Q, 8G, 8N, 8R, 8V, 9L, 9V + 11 chiffres, ou CB/CC/EY...FR
  if (/^(6[ACGLMQ]|8[GNRV]|9[LV]|7[A-Z])[0-9]{11}$/.test(cleaned)) return 'colissimo';
  if (/^(CB|CC|EY|LA|LE|RK)[0-9]{9}FR$/.test(cleaned)) return 'colissimo';

  // Colis Privé : 12 chiffres commençant par 100/700/900 ou 15-17 caractères commençant par P00/Q00/CP
  if (/^(P00|Q00|CP)[0-9A-Z]{10,16}$/.test(cleaned)) return 'colis-prive';
  if (/^(100|700|900)[0-9]{9,14}$/.test(cleaned)) return 'colis-prive';

  // DPD France : 14 chiffres (souvent 0516..., 0998..., 250..., 1550...)
  if (/^[0-9]{14}$/.test(cleaned)) return 'dpd';

  // DHL : 10 chiffres ou JD01 / JJD
  if (/^(JD01|JJD)[0-9]{10,18}$/.test(cleaned)) return 'dhl';
  if (/^[0-9]{10}$/.test(cleaned)) return 'dhl';

  // Mondial Relay : 8 chiffres
  if (/^[0-9]{8}$/.test(cleaned)) return 'mondial-relay';

  // GLS : 11 ou 12 caractères numériques / Z...
  if (/^Z[0-9A-Z]{7,11}$/.test(cleaned) || /^[0-9]{11}$/.test(cleaned)) return 'gls';

  // FedEx : 12 ou 15 chiffres
  if (/^[0-9]{12}$/.test(cleaned) || /^[0-9]{15}$/.test(cleaned)) return 'fedex';

  return 'other';
}

export function getCarrierInfo(
  carrierCode: CarrierCode | string | null | undefined,
  trackingNumber?: string | null
): {
  code: CarrierCode | null;
  name: string | null;
  trackingUrl: string | null;
} {
  const resolvedCode =
    (carrierCode && carrierCode in CARRIERS ? (carrierCode as CarrierCode) : null) ??
    detectCarrierCode(trackingNumber);

  if (!resolvedCode) {
    return { code: null, name: null, trackingUrl: null };
  }

  const def = CARRIERS[resolvedCode];
  const cleanTracking = trackingNumber?.trim() || null;

  return {
    code: def.code,
    name: def.name,
    trackingUrl: cleanTracking ? def.buildTrackingUrl(cleanTracking) : null,
  };
}

export const TRACKING_STATUS_META: Record<
  TrackingStatus,
  { label: string; tone: 'neutral' | 'info' | 'warning' | 'success' | 'critical' }
> = {
  PENDING: { label: 'En attente', tone: 'neutral' },
  INFO_RECEIVED: { label: 'Étiquette créée', tone: 'info' },
  IN_TRANSIT: { label: 'En transit', tone: 'info' },
  OUT_FOR_DELIVERY: { label: 'En livraison', tone: 'warning' },
  DELIVERED: { label: 'Livré', tone: 'success' },
  EXCEPTION: { label: 'Incident / Retard', tone: 'critical' },
};
