import { CARRIERS, detectCarrierCode, getCarrierInfo } from '../../shared/carriers.js';
import type {
  CarrierCode,
  TrackingEvent,
  TrackingProvider,
  TrackingStatus,
} from '../../shared/types.js';

export interface TrackingSyncResult {
  carrierCode: CarrierCode;
  carrierName: string;
  trackingStatus: TrackingStatus;
  lastEvent: string;
  lastLocation: string;
  lastUpdate: Date;
  events: TrackingEvent[];
  source: '17TRACK' | 'TRACKINGMORE' | 'SIMULATION';
}

function map17TrackStatus(code: number | string | undefined): TrackingStatus {
  const num = Number(code);
  switch (num) {
    case 0:
      return 'PENDING';
    case 10:
      return 'IN_TRANSIT';
    case 20:
      return 'EXCEPTION';
    case 30:
      return 'OUT_FOR_DELIVERY';
    case 35:
      return 'EXCEPTION';
    case 40:
      return 'DELIVERED';
    case 50:
      return 'EXCEPTION';
    default:
      return 'INFO_RECEIVED';
  }
}

function mapTrackingMoreStatus(status: string | undefined): TrackingStatus {
  switch ((status || '').toLowerCase()) {
    case 'delivered':
      return 'DELIVERED';
    case 'transit':
    case 'pickup':
      return 'IN_TRANSIT';
    case 'outfordelivery':
    case 'out_for_delivery':
      return 'OUT_FOR_DELIVERY';
    case 'undelivered':
    case 'exception':
    case 'expired':
      return 'EXCEPTION';
    case 'inforeceived':
    case 'info_received':
      return 'INFO_RECEIVED';
    default:
      return 'PENDING';
  }
}

/**
 * Interroge l'API 17TRACK v2.2 (enregistrement + récupération des événements).
 */
async function fetchFrom17Track(
  trackingNumber: string,
  carrierCode: CarrierCode,
  apiKey: string
): Promise<TrackingSyncResult> {
  const carrierDef = CARRIERS[carrierCode];
  const payloadItem: Record<string, unknown> = { number: trackingNumber };
  if (carrierDef?.seventeenTrackCode) {
    payloadItem.carrier = carrierDef.seventeenTrackCode;
  }

  // Enregistrement idempotent du numéro de suivi
  await fetch('https://api.17track.net/track/v2.2/register', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      '17token': apiKey,
    },
    body: JSON.stringify([payloadItem]),
  });

  // Lecture des événements
  const res = await fetch('https://api.17track.net/track/v2.2/gettrackinfo', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      '17token': apiKey,
    },
    body: JSON.stringify([payloadItem]),
  });

  if (!res.ok) {
    throw new Error(`Erreur API 17TRACK (HTTP ${res.status})`);
  }

  const data = (await res.json()) as any;
  const accepted = data?.data?.accepted?.[0];
  const trackInfo = accepted?.track_info;

  if (!trackInfo) {
    return {
      carrierCode,
      carrierName: carrierDef.name,
      trackingStatus: 'INFO_RECEIVED',
      lastEvent: 'Numéro enregistré sur 17TRACK — en attente des données transporteur',
      lastLocation: 'France',
      lastUpdate: new Date(),
      events: [
        {
          date: new Date().toISOString(),
          location: '17TRACK',
          description: 'Numéro enregistré — synchronisation initiale en cours',
          status: 'INFO_RECEIVED',
        },
      ],
      source: '17TRACK',
    };
  }

  const latestStatus = map17TrackStatus(trackInfo.latest_status?.status);
  const rawProviders = trackInfo.tracking?.providers ?? [];
  const rawEvents = rawProviders[0]?.events ?? [];

  const events: TrackingEvent[] = rawEvents.map((ev: any) => ({
    date: ev.time_iso || ev.time_utc || new Date().toISOString(),
    location: ev.location || ev.address?.city || '',
    description: ev.description || ev.stage || 'Mise à jour transporteur',
  }));

  const newest = events[0];
  return {
    carrierCode,
    carrierName: carrierDef.name,
    trackingStatus: latestStatus,
    lastEvent:
      trackInfo.latest_event?.description ||
      newest?.description ||
      'Suivi synchronisé via 17TRACK',
    lastLocation: trackInfo.latest_event?.location || newest?.location || '',
    lastUpdate: newest?.date ? new Date(newest.date) : new Date(),
    events,
    source: '17TRACK',
  };
}

/**
 * Interroge l'API TrackingMore v4 (création + lecture des événements).
 */
async function fetchFromTrackingMore(
  trackingNumber: string,
  carrierCode: CarrierCode,
  apiKey: string
): Promise<TrackingSyncResult> {
  const carrierDef = CARRIERS[carrierCode];
  const courierCode = carrierDef?.trackingMoreSlug;

  // Création idempotente
  await fetch('https://api.trackingmore.com/v4/trackings/create', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'Tracking-Api-Key': apiKey,
    },
    body: JSON.stringify({
      tracking_number: trackingNumber,
      ...(courierCode ? { courier_code: courierCode } : {}),
    }),
  });

  const params = new URLSearchParams({ tracking_numbers: trackingNumber });
  if (courierCode) params.set('courier_code', courierCode);

  const res = await fetch(`https://api.trackingmore.com/v4/trackings/get?${params.toString()}`, {
    method: 'GET',
    headers: {
      'Content-Type': 'application/json',
      'Tracking-Api-Key': apiKey,
    },
  });

  if (!res.ok) {
    throw new Error(`Erreur API TrackingMore (HTTP ${res.status})`);
  }

  const json = (await res.json()) as any;
  const item = Array.isArray(json?.data) ? json.data[0] : json?.data;

  if (!item) {
    return {
      carrierCode,
      carrierName: carrierDef.name,
      trackingStatus: 'INFO_RECEIVED',
      lastEvent: 'Suivi créé sur TrackingMore — en attente de remontée transporteur',
      lastLocation: '',
      lastUpdate: new Date(),
      events: [],
      source: 'TRACKINGMORE',
    };
  }

  const checkpoints = item.origin_info?.trackinfo ?? [];
  const events: TrackingEvent[] = checkpoints.map((cp: any) => ({
    date: cp.checkpoint_date || new Date().toISOString(),
    location: cp.location || cp.city || '',
    description: cp.tracking_detail || cp.checkpoint_delivery_status || 'Événement colis',
  }));

  const newest = events[0];
  return {
    carrierCode,
    carrierName: carrierDef.name,
    trackingStatus: mapTrackingMoreStatus(item.delivery_status),
    lastEvent: item.latest_event || newest?.description || 'Suivi synchronisé via TrackingMore',
    lastLocation: newest?.location || '',
    lastUpdate: newest?.date ? new Date(newest.date) : new Date(),
    events,
    source: 'TRACKINGMORE',
  };
}

/**
 * Simulateur réaliste de suivi colis (utilisé en mode démo ou tant qu'aucune clé API
 * 17TRACK / TrackingMore n'est configurée).
 */
function simulateCarrierTracking(
  trackingNumber: string,
  carrierCode: CarrierCode
): TrackingSyncResult {
  const carrierDef = CARRIERS[carrierCode];
  // Hash déterministe basé sur le numéro de suivi pour un rendu cohérent
  let hash = 0;
  for (let i = 0; i < trackingNumber.length; i++) {
    hash = (hash * 31 + trackingNumber.charCodeAt(i)) >>> 0;
  }

  const now = Date.now();
  const h = (hoursAgo: number) => new Date(now - hoursAgo * 3600 * 1000).toISOString();

  const scenarios: Array<{
    status: TrackingStatus;
    location: string;
    events: TrackingEvent[];
  }> = [
    {
      status: 'OUT_FOR_DELIVERY',
      location: 'Agence Lyon-Est (69)',
      events: [
        {
          date: h(2),
          location: 'Agence Lyon-Est (69)',
          description: `Colis en cours de livraison par le chauffeur ${carrierDef.shortLabel}`,
          status: 'OUT_FOR_DELIVERY',
        },
        {
          date: h(14),
          location: 'Hub Rhône-Alpes Corbas',
          description: 'Colis arrivé sur le site de distribution locale',
          status: 'IN_TRANSIT',
        },
        {
          date: h(38),
          location: 'Centre de tri national',
          description: `Pris en charge dans le réseau ${carrierDef.name}`,
          status: 'IN_TRANSIT',
        },
        {
          date: h(52),
          location: 'Entrepôt expéditeur',
          description: 'Étiquette transporteur créée par le fournisseur',
          status: 'INFO_RECEIVED',
        },
      ],
    },
    {
      status: 'IN_TRANSIT',
      location: 'Hub Chilly-Mazarin (91)',
      events: [
        {
          date: h(5),
          location: 'Hub Chilly-Mazarin (91)',
          description: `Colis en transit — acheminement vers l'agence de destination (${carrierDef.shortLabel})`,
          status: 'IN_TRANSIT',
        },
        {
          date: h(26),
          location: 'Plateforme Lille Lesquin (59)',
          description: 'Colis trié et scanné au départ',
          status: 'IN_TRANSIT',
        },
        {
          date: h(40),
          location: 'Entrepôt fournisseur',
          description: 'Colis remis au transporteur',
          status: 'INFO_RECEIVED',
        },
      ],
    },
    {
      status: 'DELIVERED',
      location: 'Entrepôt Boutique (Réception)',
      events: [
        {
          date: h(6),
          location: 'Entrepôt Boutique (Réception)',
          description: `Livré et remis contre signature (${carrierDef.shortLabel})`,
          status: 'DELIVERED',
        },
        {
          date: h(12),
          location: 'Agence locale',
          description: 'Colis en cours de livraison',
          status: 'OUT_FOR_DELIVERY',
        },
        {
          date: h(34),
          location: 'Hub National',
          description: 'Colis en cours d’acheminement',
          status: 'IN_TRANSIT',
        },
      ],
    },
    {
      status: 'EXCEPTION',
      location: 'Hub Colis Saran (45)',
      events: [
        {
          date: h(4),
          location: 'Hub Colis Saran (45)',
          description: `Retard opérationnel annoncé par ${carrierDef.shortLabel} — nouvelle présentation sous 24h`,
          status: 'EXCEPTION',
        },
        {
          date: h(28),
          location: 'Hub Colis Saran (45)',
          description: 'Colis arrivé au centre de tri régional',
          status: 'IN_TRANSIT',
        },
        {
          date: h(48),
          location: 'Entrepôt fournisseur',
          description: 'Colis pris en charge par le transporteur',
          status: 'INFO_RECEIVED',
        },
      ],
    },
  ];

  const picked = scenarios[hash % scenarios.length];
  return {
    carrierCode,
    carrierName: carrierDef.name,
    trackingStatus: picked.status,
    lastEvent: picked.events[0].description,
    lastLocation: picked.location,
    lastUpdate: new Date(picked.events[0].date),
    events: picked.events,
    source: 'SIMULATION',
  };
}

export async function syncParcelTracking(options: {
  trackingNumber: string;
  carrierCode?: string | null;
  provider: TrackingProvider;
  apiKey?: string | null;
}): Promise<TrackingSyncResult> {
  const cleaned = options.trackingNumber.trim();
  const carrierInfo = getCarrierInfo(options.carrierCode, cleaned);
  const resolvedCode: CarrierCode = carrierInfo.code ?? detectCarrierCode(cleaned) ?? 'other';

  const effectiveKey = options.apiKey?.trim() || process.env.TRACKING_API_KEY?.trim() || '';
  const effectiveProvider: TrackingProvider =
    options.provider !== 'NONE'
      ? options.provider
      : ((process.env.TRACKING_PROVIDER as TrackingProvider) || 'NONE');

  if (effectiveKey && effectiveProvider === 'SEVENTEEN_TRACK') {
    return fetchFrom17Track(cleaned, resolvedCode, effectiveKey);
  }

  if (effectiveKey && effectiveProvider === 'TRACKINGMORE') {
    return fetchFromTrackingMore(cleaned, resolvedCode, effectiveKey);
  }

  return simulateCarrierTracking(cleaned, resolvedCode);
}
