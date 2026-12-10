import '@shopify/shopify-api/adapters/node';
import { shopifyApi, ApiVersion, Session as ShopifySession } from '@shopify/shopify-api';
import type { CatalogVariant, CustomerOrderOption } from '../../shared/types.js';
import { prisma } from '../db.js';

export const DEMO_SHOP = 'ma-boutique-demo.myshopify.com';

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
    apiVersion: ApiVersion.January25,
    isEmbeddedApp: true,
  });

  return cachedShopify;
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
    shopifyProductId: 'gid://shopify/Product/8901003',
    shopifyVariantId: 'gid://shopify/ProductVariant/441005',
    productTitle: 'Plaid Lin Lavé Artisanal',
    variantTitle: 'Écru / 140x200',
    sku: 'PLD-LIN-EC140',
    sellingPrice: 79.0,
    inventoryQuantity: 9,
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
    shopifyProductId: 'gid://shopify/Product/8901005',
    shopifyVariantId: 'gid://shopify/ProductVariant/441007',
    productTitle: 'Carafe Verre Soufflé + 4 Verres',
    variantTitle: 'Transparent / 1.2L',
    sku: 'CRF-VRS-120',
    sellingPrice: 64.0,
    inventoryQuantity: 3,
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
  {
    shopifyProductId: 'gid://shopify/Product/8901007',
    shopifyVariantId: 'gid://shopify/ProductVariant/441009',
    productTitle: 'Tapis Jute Tressée Main',
    variantTitle: '160x230cm / Naturel',
    sku: 'TPS-JUT-160',
    sellingPrice: 189.0,
    inventoryQuantity: 2,
    imageUrl: null,
  },
  {
    shopifyProductId: 'gid://shopify/Product/8901008',
    shopifyVariantId: 'gid://shopify/ProductVariant/441010',
    productTitle: 'Coussin Velours Côtelé',
    variantTitle: 'Vert Sauge / 45x45',
    sku: 'CSN-VEL-SG45',
    sellingPrice: 36.0,
    inventoryQuantity: 11,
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
    shopifyOrderId: 'gid://shopify/Order/5501045',
    orderName: '#1045',
    customerName: 'Julien Mercier',
    createdAt: '2026-12-04T14:22:00.000Z',
    financialStatus: 'PAID',
    fulfillmentStatus: 'UNFULFILLED',
    totalPrice: 213.0,
    lineItemSkus: ['MIR-ORG-LT60', 'CRF-VRS-120'],
  },
  {
    shopifyOrderId: 'gid://shopify/Order/5501048',
    orderName: '#1048',
    customerName: 'Sophie Benali',
    createdAt: '2026-12-06T09:05:00.000Z',
    financialStatus: 'PAID',
    fulfillmentStatus: 'PARTIALLY_FULFILLED',
    totalPrice: 147.0,
    lineItemSkus: ['VAS-CER-SB24', 'BGE-CDF-220', 'CSN-VEL-SG45'],
  },
  {
    shopifyOrderId: 'gid://shopify/Order/5501051',
    orderName: '#1051',
    customerName: 'Thomas Garnier',
    createdAt: '2026-12-08T16:40:00.000Z',
    financialStatus: 'PAID',
    fulfillmentStatus: 'UNFULFILLED',
    totalPrice: 278.9,
    lineItemSkus: ['66037', 'TPS-JUT-160'],
  },
  {
    shopifyOrderId: 'gid://shopify/Order/5501054',
    orderName: '#1054',
    customerName: 'Élodie Moreau',
    createdAt: '2026-12-09T11:30:00.000Z',
    financialStatus: 'PAID',
    fulfillmentStatus: 'UNFULFILLED',
    totalPrice: 115.0,
    lineItemSkus: ['PLD-LIN-TR140', 'CSN-VEL-SG45'],
  },
];

async function getStoredShopifySession(shop: string): Promise<ShopifySession | null> {
  const row = await prisma.session.findFirst({
    where: { shop },
    orderBy: { expires: 'desc' },
  });
  if (!row) return null;

  return new ShopifySession({
    id: row.id,
    shop: row.shop,
    state: row.state,
    isOnline: row.isOnline,
    scope: row.scope ?? undefined,
    expires: row.expires ?? undefined,
    accessToken: row.accessToken,
  });
}

export async function searchCatalogProducts(
  shop: string,
  query: string
): Promise<CatalogVariant[]> {
  const q = query.trim().toLowerCase();

  if (isDemoMode()) {
    if (!q) return DEMO_CATALOG;
    return DEMO_CATALOG.filter(
      (item) =>
        item.productTitle.toLowerCase().includes(q) ||
        item.sku.toLowerCase().includes(q) ||
        (item.variantTitle ?? '').toLowerCase().includes(q)
    );
  }

  const shopify = getShopifyApi();
  const session = await getStoredShopifySession(shop);
  if (!shopify || !session) {
    return DEMO_CATALOG;
  }

  const client = new shopify.clients.Graphql({ session });
  const graphqlQuery = `
    query SearchCatalogVariants($query: String) {
      productVariants(first: 40, query: $query) {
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

  const response = await client.request(graphqlQuery, {
    variables: { query: query.trim() || undefined },
  });

  const edges = (response.data as any)?.productVariants?.edges ?? [];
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

export async function searchCustomerOrders(
  shop: string,
  query: string
): Promise<CustomerOrderOption[]> {
  const q = query.trim().toLowerCase();

  if (isDemoMode()) {
    if (!q) return DEMO_CUSTOMER_ORDERS;
    return DEMO_CUSTOMER_ORDERS.filter(
      (order) =>
        order.orderName.toLowerCase().includes(q) ||
        order.customerName.toLowerCase().includes(q) ||
        order.lineItemSkus.some((sku) => sku.toLowerCase().includes(q))
    );
  }

  const shopify = getShopifyApi();
  const session = await getStoredShopifySession(shop);
  if (!shopify || !session) {
    return DEMO_CUSTOMER_ORDERS;
  }

  const client = new shopify.clients.Graphql({ session });
  const graphqlQuery = `
    query SearchCustomerOrders($query: String) {
      orders(first: 30, sortKey: CREATED_AT, reverse: true, query: $query) {
        edges {
          node {
            id
            name
            createdAt
            displayFinancialStatus
            displayFulfillmentStatus
            totalPriceSet { shopMoney { amount } }
            customer { displayName }
            lineItems(first: 20) {
              edges { node { sku } }
            }
          }
        }
      }
    }
  `;

  const response = await client.request(graphqlQuery, {
    variables: { query: query.trim() || undefined },
  });

  const edges = (response.data as any)?.orders?.edges ?? [];
  return edges.map(({ node }: any) => ({
    shopifyOrderId: node.id,
    orderName: node.name,
    customerName: node.customer?.displayName || 'Client invité',
    createdAt: node.createdAt,
    financialStatus: node.displayFinancialStatus || 'PENDING',
    fulfillmentStatus: node.displayFulfillmentStatus || 'UNFULFILLED',
    totalPrice: parseFloat(node.totalPriceSet?.shopMoney?.amount || '0'),
    lineItemSkus: (node.lineItems?.edges ?? [])
      .map((e: any) => e.node.sku)
      .filter(Boolean),
  }));
}
