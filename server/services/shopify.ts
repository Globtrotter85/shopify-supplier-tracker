import '@shopify/shopify-api/adapters/node';
import { shopifyApi, ApiVersion } from '@shopify/shopify-api';
import type { CatalogVariant, CustomerOrderOption } from '../../shared/types.js';
import { prisma } from '../db.js';

export const DEMO_SHOP = 'ma-boutique-demo.myshopify.com';
const SHOPIFY_API_VERSION = '2026-01';

export function isDemoMode(): boolean {
  const explicitlyDemo = process.env.DEMO_MODE === 'true';
  const hasCredentials = Boolean(process.env.SHOPIFY_API_KEY && process.env.SHOPIFY_API_SECRET);
  return explicitlyDemo || !hasCredentials;
}

let cachedShopify: ReturnType<typeof shopifyApi> | null = null;

export function getShopifyApi() {
  if (isDemoMode()) return null;
  if (cachedShopify) return cachedShopify;

  const hostUrl = process.env.SHOPIFY_APP_URL || 'http://localhost:5173';
  const hostName = hostUrl.replace(/^https?:\/\//, '').replace(/\/$/, '');

  cachedShopify = shopifyApi({
    apiKey: process.env.SHOPIFY_API_KEY!,
    apiSecretKey: process.env.SHOPIFY_API_SECRET!,
    scopes: (process.env.SCOPES || 'read_products,read_orders').split(','),
    hostName,
    hostScheme: hostUrl.startsWith('https') ? 'https' : 'http',
    apiVersion: ApiVersion.October25,
    isEmbeddedApp: true,
  });

  return cachedShopify;
}

/**
 * Cache mémoire des access tokens expirables (24h) obtenus via Client Credentials Grant
 * (requis par Shopify à partir du 1er décembre 2026 pour toute nouvelle app custom).
 */
interface CachedToken {
  accessToken: string;
  scope: string;
  expiresAtMs: number;
}

const tokenCache = new Map<string, CachedToken>();

async function fetchClientCredentialsToken(shop: string): Promise<CachedToken> {
  const clientId = process.env.SHOPIFY_API_KEY?.trim();
  const clientSecret = process.env.SHOPIFY_API_SECRET?.trim();
  if (!clientId || !clientSecret) {
    throw new Error('SHOPIFY_API_KEY ou SHOPIFY_API_SECRET manquant');
  }

  const body = new URLSearchParams({
    grant_type: 'client_credentials',
    client_id: clientId,
    client_secret: clientSecret,
  });

  const res = await fetch(`https://${shop}/admin/oauth/access_token`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: body.toString(),
  });

  if (!res.ok) {
    const text = await res.text();
    throw new Error(
      `Impossible d'obtenir un token Shopify (HTTP ${res.status}) pour ${shop}: ${text.slice(0, 220)}`
    );
  }

  const data = (await res.json()) as {
    access_token: string;
    scope?: string;
    expires_in?: number;
  };

  if (!data.access_token) {
    throw new Error('Réponse Shopify sans access_token');
  }

  const expiresInSec = typeof data.expires_in === 'number' ? data.expires_in : 86000;
  const cached: CachedToken = {
    accessToken: data.access_token,
    scope: data.scope || '',
    // Renouvellement préventif 5 min avant expiration
    expiresAtMs: Date.now() + Math.max(60, expiresInSec - 300) * 1000,
  };

  tokenCache.set(shop, cached);
  return cached;
}

/**
 * Retourne un access token Admin API valide et expirable (24h) pour la boutique.
 * Utilise le Client Credentials Grant officiel Shopify 2026 (auto-renouvelé).
 */
export async function getValidAccessToken(shop: string): Promise<string> {
  const cached = tokenCache.get(shop);
  if (cached && cached.expiresAtMs > Date.now()) {
    return cached.accessToken;
  }

  try {
    const fresh = await fetchClientCredentialsToken(shop);
    return fresh.accessToken;
  } catch (clientCredErr: any) {
    // Fallback éventuel vers une session stockée en base si elle existe et est valide
    const row = await prisma.session.findFirst({
      where: { shop },
      orderBy: { expires: 'desc' },
    });
    if (row?.accessToken) {
      return row.accessToken;
    }
    throw clientCredErr;
  }
}

async function shopifyGraphql<T = any>(
  shop: string,
  query: string,
  variables?: Record<string, unknown>,
  allowRetryOn401 = true
): Promise<T> {
  const accessToken = await getValidAccessToken(shop);
  const url = `https://${shop}/admin/api/${SHOPIFY_API_VERSION}/graphql.json`;

  const res = await fetch(url, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'X-Shopify-Access-Token': accessToken,
    },
    body: JSON.stringify({ query, variables }),
  });

  if ((res.status === 401 || res.status === 403) && allowRetryOn401) {
    // Purge le cache et retente une fois avec un token frais client_credentials
    tokenCache.delete(shop);
    const refreshed = await fetchClientCredentialsToken(shop);
    const retryRes = await fetch(url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Shopify-Access-Token': refreshed.accessToken,
      },
      body: JSON.stringify({ query, variables }),
    });
    if (!retryRes.ok) {
      const txt = await retryRes.text();
      throw new Error(`Shopify GraphQL HTTP ${retryRes.status}: ${txt.slice(0, 220)}`);
    }
    const retryJson = (await retryRes.json()) as { data?: T; errors?: any[] };
    if (retryJson.errors?.length) {
      throw new Error(retryJson.errors.map((e) => e.message).join(' ; '));
    }
    return retryJson.data as T;
  }

  if (!res.ok) {
    const txt = await res.text();
    throw new Error(`Shopify GraphQL HTTP ${res.status}: ${txt.slice(0, 220)}`);
  }

  const json = (await res.json()) as { data?: T; errors?: any[] };
  if (json.errors?.length) {
    throw new Error(json.errors.map((e) => e.message).join(' ; '));
  }
  return json.data as T;
}

export const DEMO_CATALOG: CatalogVariant[] = [
  {
    shopifyProductId: 'gid://shopify/Product/8901001',
    shopifyVariantId: 'gid://shopify/ProductVariant/441001',
    productTitle: 'Lampe de table Nordique en Chêne',
    variantTitle: 'Chêne Naturel / 35cm',
    sku: '66037',
    sellingPrice: 89.9,
    inventoryQuantity: 6,
    imageUrl: null,
  },
  {
    shopifyProductId: 'gid://shopify/Product/8901001',
    shopifyVariantId: 'gid://shopify/ProductVariant/441002',
    productTitle: 'Lampe de table Nordique en Chêne',
    variantTitle: 'Noyer Foncé / 35cm',
    sku: '66038',
    sellingPrice: 94.9,
    inventoryQuantity: 2,
    imageUrl: null,
  },
  {
    shopifyProductId: 'gid://shopify/Product/8901002',
    shopifyVariantId: 'gid://shopify/ProductVariant/441003',
    productTitle: 'Vase Céramique Mat Minimaliste',
    variantTitle: 'Sable / 24cm',
    sku: 'VAS-CER-SB24',
    sellingPrice: 44.0,
    inventoryQuantity: 14,
    imageUrl: null,
  },
  {
    shopifyProductId: 'gid://shopify/Product/8901003',
    shopifyVariantId: 'gid://shopify/ProductVariant/441004',
    productTitle: 'Plaid Lin Lavé Artisanal',
    variantTitle: 'Terracotta / 140x200',
    sku: 'PLD-LIN-TR140',
    sellingPrice: 79.0,
    inventoryQuantity: 4,
    imageUrl: null,
  },
  {
    shopifyProductId: 'gid://shopify/Product/8901004',
    shopifyVariantId: 'gid://shopify/ProductVariant/441006',
    productTitle: 'Bougie Parfumée Cèdre & Figue',
    variantTitle: '220g / Verre Ambré',
    sku: 'BGE-CDF-220',
    sellingPrice: 29.5,
    inventoryQuantity: 22,
    imageUrl: null,
  },
  {
    shopifyProductId: 'gid://shopify/Product/8901006',
    shopifyVariantId: 'gid://shopify/ProductVariant/441008',
    productTitle: 'Miroir Organique Laiton Brossé',
    variantTitle: '60x80cm',
    sku: 'MIR-ORG-LT60',
    sellingPrice: 149.0,
    inventoryQuantity: 1,
    imageUrl: null,
  },
];

export const DEMO_CUSTOMER_ORDERS: CustomerOrderOption[] = [
  {
    shopifyOrderId: 'gid://shopify/Order/5501042',
    orderName: '#1042',
    customerName: 'Camille Laurent',
    createdAt: '2026-12-03T10:15:00.000Z',
    financialStatus: 'PAID',
    fulfillmentStatus: 'UNFULFILLED',
    totalPrice: 168.9,
    lineItemSkus: ['66037', 'PLD-LIN-TR140'],
  },
  {
    shopifyOrderId: 'gid://shopify/Order/5501051',
    orderName: '#1051',
    customerName: 'Thomas Garnier',
    createdAt: '2026-12-08T16:40:00.000Z',
    financialStatus: 'PAID',
    fulfillmentStatus: 'UNFULFILLED',
    totalPrice: 278.9,
    lineItemSkus: ['66037'],
  },
];

/**
 * Recherche en temps réel dans le catalogue produits Shopify (par SKU, titre ou variante).
 */
export async function searchCatalogProducts(
  shop: string,
  query: string
): Promise<CatalogVariant[]> {
  const q = query.trim();

  if (isDemoMode()) {
    if (!q) return DEMO_CATALOG;
    const ql = q.toLowerCase();
    return DEMO_CATALOG.filter(
      (item) =>
        item.productTitle.toLowerCase().includes(ql) ||
        item.sku.toLowerCase().includes(ql) ||
        (item.variantTitle ?? '').toLowerCase().includes(ql)
    );
  }

  // Recherche flexible Shopify : SKU partiel ou titre produit
  const escaped = q.replace(/["'\\]/g, '').trim();
  const shopifyQuery = escaped
    ? `sku:*${escaped}* OR title:*${escaped}* OR ${escaped}`
    : undefined;

  const graphqlQuery = `
    query SearchCatalogVariants($query: String) {
      productVariants(first: 50, query: $query) {
        edges {
          node {
            id
            sku
            title
            price
            inventoryQuantity
            image { url }
            product {
              id
              title
              featuredImage { url }
            }
          }
        }
      }
    }
  `;

  const data = await shopifyGraphql<any>(shop, graphqlQuery, { query: shopifyQuery });
  const edges = data?.productVariants?.edges ?? [];

  return edges.map(({ node }: any) => ({
    shopifyProductId: node.product.id,
    shopifyVariantId: node.id,
    productTitle: node.product.title,
    variantTitle: node.title === 'Default Title' ? null : node.title,
    sku: node.sku || 'SANS-SKU',
    sellingPrice: parseFloat(node.price || '0'),
    inventoryQuantity: node.inventoryQuantity ?? 0,
    imageUrl: node.image?.url || node.product.featuredImage?.url || null,
  }));
}

/**
 * Recherche des commandes clients Shopify (avec fallback automatique si l'accès aux
 * données client protégées `customer.displayName` n'est pas encore activé).
 */
export async function searchCustomerOrders(
  shop: string,
  query: string
): Promise<CustomerOrderOption[]> {
  const q = query.trim();

  if (isDemoMode()) {
    if (!q) return DEMO_CUSTOMER_ORDERS;
    const ql = q.toLowerCase();
    return DEMO_CUSTOMER_ORDERS.filter(
      (order) =>
        order.orderName.toLowerCase().includes(ql) ||
        order.customerName.toLowerCase().includes(ql) ||
        order.lineItemSkus.some((sku) => sku.toLowerCase().includes(ql))
    );
  }

  const queryWithCustomer = `
    query SearchCustomerOrders($query: String) {
      orders(first: 40, sortKey: CREATED_AT, reverse: true, query: $query) {
        edges {
          node {
            id
            name
            createdAt
            displayFinancialStatus
            displayFulfillmentStatus
            totalPriceSet { shopMoney { amount } }
            customer { displayName }
            lineItems(first: 25) {
              edges { node { sku } }
            }
          }
        }
      }
    }
  `;

  const queryWithoutCustomer = `
    query SearchCustomerOrdersBasic($query: String) {
      orders(first: 40, sortKey: CREATED_AT, reverse: true, query: $query) {
        edges {
          node {
            id
            name
            createdAt
            displayFinancialStatus
            displayFulfillmentStatus
            totalPriceSet { shopMoney { amount } }
            lineItems(first: 25) {
              edges { node { sku } }
            }
          }
        }
      }
    }
  `;

  let data: any;
  try {
    data = await shopifyGraphql<any>(shop, queryWithCustomer, { query: q || undefined });
  } catch (err: any) {
    // Si Shopify bloque le champ protégé `customer` (Protected Customer Data), on retente sans
    const msg = String(err?.message || '').toLowerCase();
    if (msg.includes('protected') || msg.includes('customer') || msg.includes('access')) {
      data = await shopifyGraphql<any>(shop, queryWithoutCustomer, { query: q || undefined });
    } else {
      throw err;
    }
  }

  const edges = data?.orders?.edges ?? [];
  return edges.map(({ node }: any) => ({
    shopifyOrderId: node.id,
    orderName: node.name,
    customerName: node.customer?.displayName || 'Client',
    createdAt: node.createdAt,
    financialStatus: node.displayFinancialStatus || 'PENDING',
    fulfillmentStatus: node.displayFulfillmentStatus || 'UNFULFILLED',
    totalPrice: parseFloat(node.totalPriceSet?.shopMoney?.amount || '0'),
    lineItemSkus: (node.lineItems?.edges ?? [])
      .map((e: any) => e.node.sku)
      .filter(Boolean),
  }));
}
