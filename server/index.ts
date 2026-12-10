import 'dotenv/config';
import express from 'express';
import cors from 'cors';
import path from 'node:path';
import fs from 'node:fs';
import { z } from 'zod';
import { prisma } from './db.js';
import { computeOrderEconomics } from '../shared/economics.js';
import { detectCarrierCode, getCarrierInfo } from '../shared/carriers.js';
import type {
  AppSettingsDTO,
  ShippingAllocationMode,
  TrackingProvider,
} from '../shared/types.js';
import {
  DEMO_SHOP,
  getShopifyApi,
  isDemoMode,
  searchCatalogProducts,
  searchCustomerOrders,
} from './services/shopify.js';
import { syncParcelTracking } from './services/tracking.js';
import {
  generateSupplierOrdersCsv,
  generateSupplierOrdersWorkbook,
} from './services/exportExcel.js';

const app = express();
const PORT = Number(process.env.PORT || 3001);

app.use(cors());
app.use(express.json({ limit: '2mb' }));

const ORDER_INCLUDE = {
  items: {
    orderBy: { createdAt: 'asc' as const },
    include: {
      allocations: { orderBy: { createdAt: 'asc' as const } },
    },
  },
};

function resolveShop(req: express.Request): string {
  if (isDemoMode()) return DEMO_SHOP;
  const fromHeader = req.header('x-shopify-shop-domain');
  const fromQuery = typeof req.query.shop === 'string' ? req.query.shop : undefined;
  return fromHeader || fromQuery || DEMO_SHOP;
}

async function getOrCreateSettings(shop: string) {
  let settings = await prisma.appSettings.findUnique({ where: { shop } });
  if (!settings) {
    settings = await prisma.appSettings.create({
      data: {
        shop,
        currency: 'EUR',
        defaultShippingMode: 'QUANTITY',
        trackingProvider: process.env.TRACKING_PROVIDER || 'NONE',
        trackingApiKey: process.env.TRACKING_API_KEY || null,
      },
    });
  }
  return settings;
}

function maskApiKey(key: string | null): string | null {
  if (!key || key.length < 6) return key ? '••••••' : null;
  return `${key.slice(0, 4)}••••••••${key.slice(-4)}`;
}

// ==========================================
// 1. Routes Shopify OAuth & Webhooks
// ==========================================
app.get('/api/auth', async (req, res) => {
  const shopify = getShopifyApi();
  if (!shopify) {
    res.redirect('/');
    return;
  }
  const shop = typeof req.query.shop === 'string' ? req.query.shop : '';
  if (!shop) {
    res.status(400).json({ error: 'Paramètre shop manquant' });
    return;
  }
  await shopify.auth.begin({
    shop: shopify.utils.sanitizeShop(shop, true)!,
    callbackPath: '/api/auth/callback',
    isOnline: false,
    rawRequest: req,
    rawResponse: res,
  });
});

app.get('/api/auth/callback', async (req, res) => {
  const shopify = getShopifyApi();
  if (!shopify) {
    res.redirect('/');
    return;
  }
  try {
    const callback = await shopify.auth.callback({
      rawRequest: req,
      rawResponse: res,
    });
    const { session } = callback;
    await prisma.session.upsert({
      where: { id: session.id },
      update: {
        shop: session.shop,
        state: session.state,
        isOnline: session.isOnline,
        scope: session.scope,
        expires: session.expires,
        accessToken: session.accessToken || '',
      },
      create: {
        id: session.id,
        shop: session.shop,
        state: session.state,
        isOnline: session.isOnline,
        scope: session.scope,
        expires: session.expires,
        accessToken: session.accessToken || '',
      },
    });
    const host = typeof req.query.host === 'string' ? req.query.host : '';
    res.redirect(`/?shop=${encodeURIComponent(session.shop)}&host=${encodeURIComponent(host)}`);
  } catch (err: any) {
    console.error('Shopify OAuth callback error:', err);
    res.status(500).json({ error: err?.message || 'Erreur OAuth Shopify' });
  }
});

app.post('/api/webhooks', async (req, res) => {
  const topic = req.header('x-shopify-topic');
  const shop = req.header('x-shopify-shop-domain');
  if (topic === 'app/uninstalled' && shop) {
    await prisma.session.deleteMany({ where: { shop } });
  }
  res.status(200).send('OK');
});

// ==========================================
// 2. Santé & Paramètres
// ==========================================
app.get('/api/health', (_req, res) => {
  res.json({ ok: true, demoMode: isDemoMode() });
});

app.get('/api/settings', async (req, res) => {
  try {
    const shop = resolveShop(req);
    const settings = await getOrCreateSettings(shop);
    const dto: AppSettingsDTO = {
      shop,
      demoMode: isDemoMode(),
      currency: settings.currency,
      defaultShippingMode:
        settings.defaultShippingMode === 'VALUE' ? 'VALUE' : 'QUANTITY',
      trackingProvider: (settings.trackingProvider as TrackingProvider) || 'NONE',
      hasTrackingApiKey: Boolean(settings.trackingApiKey),
      trackingApiKeyMasked: maskApiKey(settings.trackingApiKey),
      autoSyncOnLoad: settings.autoSyncOnLoad,
    };
    res.json(dto);
  } catch (err: any) {
    res.status(500).json({ error: err?.message || 'Erreur lecture paramètres' });
  }
});

const settingsSchema = z.object({
  currency: z.string().min(3).max(5).optional(),
  defaultShippingMode: z.enum(['QUANTITY', 'VALUE']).optional(),
  trackingProvider: z.enum(['NONE', 'SEVENTEEN_TRACK', 'TRACKINGMORE']).optional(),
  trackingApiKey: z.string().nullable().optional(),
  autoSyncOnLoad: z.boolean().optional(),
});

app.put('/api/settings', async (req, res) => {
  try {
    const shop = resolveShop(req);
    const parsed = settingsSchema.parse(req.body);
    const existing = await getOrCreateSettings(shop);

    const updated = await prisma.appSettings.update({
      where: { shop },
      data: {
        currency: parsed.currency ?? existing.currency,
        defaultShippingMode: parsed.defaultShippingMode ?? existing.defaultShippingMode,
        trackingProvider: parsed.trackingProvider ?? existing.trackingProvider,
        trackingApiKey:
          parsed.trackingApiKey === undefined
            ? existing.trackingApiKey
            : parsed.trackingApiKey === ''
            ? null
            : parsed.trackingApiKey,
        autoSyncOnLoad: parsed.autoSyncOnLoad ?? existing.autoSyncOnLoad,
      },
    });

    const dto: AppSettingsDTO = {
      shop,
      demoMode: isDemoMode(),
      currency: updated.currency,
      defaultShippingMode:
        updated.defaultShippingMode === 'VALUE' ? 'VALUE' : 'QUANTITY',
      trackingProvider: (updated.trackingProvider as TrackingProvider) || 'NONE',
      hasTrackingApiKey: Boolean(updated.trackingApiKey),
      trackingApiKeyMasked: maskApiKey(updated.trackingApiKey),
      autoSyncOnLoad: updated.autoSyncOnLoad,
    };
    res.json(dto);
  } catch (err: any) {
    res.status(400).json({ error: err?.message || 'Paramètres invalides' });
  }
});

// ==========================================
// 3. Catalogue Produits & Commandes Clients Shopify
// ==========================================
app.get('/api/shopify/products', async (req, res) => {
  try {
    const shop = resolveShop(req);
    const q = typeof req.query.q === 'string' ? req.query.q : '';
    const products = await searchCatalogProducts(shop, q);
    res.json({ products, demoMode: isDemoMode() });
  } catch (err: any) {
    res.status(500).json({ error: err?.message || 'Erreur récupération catalogue Shopify' });
  }
});

app.get('/api/shopify/orders', async (req, res) => {
  try {
    const shop = resolveShop(req);
    const q = typeof req.query.q === 'string' ? req.query.q : '';
    const orders = await searchCustomerOrders(shop, q);
    res.json({ orders, demoMode: isDemoMode() });
  } catch (err: any) {
    res.status(500).json({ error: err?.message || 'Erreur récupération commandes Shopify' });
  }
});

// ==========================================
// 4. CRUD Commandes Fournisseurs & Lignes Produits
// ==========================================
const allocationSchema = z.object({
  id: z.string().optional(),
  shopifyOrderId: z.string().nullable().optional(),
  shopifyOrderName: z.string().min(1, 'N° commande client requis'),
  customerName: z.string().nullable().optional(),
  quantity: z.coerce.number().int().min(1, 'Quantité attribuée >= 1'),
});

const orderItemSchema = z
  .object({
    id: z.string().optional(),
    shopifyProductId: z.string().nullable().optional(),
    shopifyVariantId: z.string().nullable().optional(),
    productTitle: z.string().min(1, 'Le nom du produit est requis'),
    variantTitle: z.string().nullable().optional(),
    sku: z.string().min(1, 'La référence SKU est requise'),
    productImageUrl: z.string().nullable().optional(),
    quantity: z.coerce.number().int().min(1, 'Quantité >= 1'),
    unitPurchasePrice: z.coerce.number().min(0, 'Tarif achat >= 0'),
    shopifySellingPrice: z.coerce.number().min(0).nullable().optional(),
    allocations: z.array(allocationSchema).optional().default([]),
    received: z.boolean().optional(),
    receivedQuantity: z.coerce.number().int().min(0).optional(),
    cancelled: z.boolean().optional(),
    cancellationReason: z.string().nullable().optional(),
  })
  .refine(
    (item) => {
      const totalAllocated = item.allocations.reduce((sum, a) => sum + a.quantity, 0);
      return totalAllocated <= item.quantity;
    },
    {
      message:
        'La somme des quantités attribuées aux commandes clients dépasse la quantité commandée du produit.',
    }
  );

const createOrderSchema = z.object({
  orderNumber: z.string().min(1, 'Le numéro de commande fournisseur est requis'),
  supplierName: z.string().min(1, 'Le nom du fournisseur est requis'),
  orderDate: z.string().optional(),
  expectedDeliveryDate: z.string().nullable().optional(),
  shippingCost: z.coerce.number().min(0).default(0),
  isFreeShipping: z.boolean().default(false),
  shippingAllocation: z.enum(['QUANTITY', 'VALUE']).default('QUANTITY'),
  carrierCode: z.string().nullable().optional(),
  trackingNumber: z.string().nullable().optional(),
  invoiceReceived: z.boolean().optional().default(false),
  invoicePaid: z.boolean().optional().default(false),
  invoiceNumber: z.string().nullable().optional(),
  notes: z.string().nullable().optional(),
  items: z.array(orderItemSchema).min(1, 'Ajoutez au moins un produit'),
});

app.get('/api/orders', async (req, res) => {
  try {
    const shop = resolveShop(req);
    const rawOrders = await prisma.supplierOrder.findMany({
      where: { shop },
      include: ORDER_INCLUDE,
      orderBy: [{ orderDate: 'desc' }, { createdAt: 'desc' }],
    });
    res.json({ orders: rawOrders.map(computeOrderEconomics) });
  } catch (err: any) {
    res.status(500).json({ error: err?.message || 'Erreur lecture commandes' });
  }
});

app.post('/api/orders', async (req, res) => {
  try {
    const shop = resolveShop(req);
    const parsed = createOrderSchema.parse(req.body);
    const cleanTracking = parsed.trackingNumber?.trim() || null;
    const carrierInfo = getCarrierInfo(parsed.carrierCode, cleanTracking);

    const created = await prisma.supplierOrder.create({
      data: {
        shop,
        orderNumber: parsed.orderNumber.trim(),
        supplierName: parsed.supplierName.trim(),
        orderDate: parsed.orderDate ? new Date(parsed.orderDate) : new Date(),
        expectedDeliveryDate: parsed.expectedDeliveryDate
          ? new Date(parsed.expectedDeliveryDate)
          : null,
        shippingCost: parsed.isFreeShipping ? 0 : parsed.shippingCost,
        isFreeShipping: parsed.isFreeShipping,
        shippingAllocation: parsed.shippingAllocation,
        carrierCode: carrierInfo.code,
        carrierName: carrierInfo.name,
        trackingNumber: cleanTracking,
        trackingStatus: cleanTracking ? 'INFO_RECEIVED' : 'PENDING',
        invoiceReceived: parsed.invoiceReceived,
        invoicePaid: parsed.invoicePaid,
        invoiceNumber: parsed.invoiceNumber?.trim() || null,
        notes: parsed.notes?.trim() || null,
        items: {
          create: parsed.items.map((item) => ({
            shopifyProductId: item.shopifyProductId || null,
            shopifyVariantId: item.shopifyVariantId || null,
            productTitle: item.productTitle.trim(),
            variantTitle: item.variantTitle?.trim() || null,
            sku: item.sku.trim(),
            productImageUrl: item.productImageUrl || null,
            quantity: item.quantity,
            unitPurchasePrice: item.unitPurchasePrice,
            shopifySellingPrice: item.shopifySellingPrice ?? null,
            received: Boolean(
              item.cancelled
                ? false
                : item.receivedQuantity !== undefined
                ? item.receivedQuantity >= item.quantity
                : item.received
            ),
            receivedQuantity: item.cancelled
              ? 0
              : Math.min(
                  item.quantity,
                  Math.max(
                    0,
                    item.receivedQuantity !== undefined
                      ? item.receivedQuantity
                      : item.received
                      ? item.quantity
                      : 0
                  )
                ),
            receivedAt:
              !item.cancelled && (item.received || (item.receivedQuantity ?? 0) > 0)
                ? new Date()
                : null,
            cancelled: Boolean(item.cancelled),
            cancellationReason: item.cancellationReason?.trim() || null,
            allocations: {
              create: item.allocations.map((a) => ({
                shopifyOrderId: a.shopifyOrderId || null,
                shopifyOrderName: a.shopifyOrderName.trim(),
                customerName: a.customerName?.trim() || null,
                quantity: a.quantity,
              })),
            },
          })),
        },
      },
      include: ORDER_INCLUDE,
    });

    res.status(201).json({ order: computeOrderEconomics(created) });
  } catch (err: any) {
    res.status(400).json({ error: err?.message || 'Erreur création commande' });
  }
});

app.put('/api/orders/:id', async (req, res) => {
  try {
    const shop = resolveShop(req);
    const { id } = req.params;
    const parsed = createOrderSchema.parse(req.body);
    const existing = await prisma.supplierOrder.findFirst({ where: { id, shop } });
    if (!existing) {
      res.status(404).json({ error: 'Commande introuvable' });
      return;
    }

    const cleanTracking = parsed.trackingNumber?.trim() || null;
    const carrierInfo = getCarrierInfo(parsed.carrierCode, cleanTracking);

    const updated = await prisma.$transaction(async (tx) => {
      await tx.supplierOrderItem.deleteMany({ where: { supplierOrderId: id } });
      return tx.supplierOrder.update({
        where: { id },
        data: {
          orderNumber: parsed.orderNumber.trim(),
          supplierName: parsed.supplierName.trim(),
          orderDate: parsed.orderDate ? new Date(parsed.orderDate) : existing.orderDate,
          expectedDeliveryDate: parsed.expectedDeliveryDate
            ? new Date(parsed.expectedDeliveryDate)
            : null,
          shippingCost: parsed.isFreeShipping ? 0 : parsed.shippingCost,
          isFreeShipping: parsed.isFreeShipping,
          shippingAllocation: parsed.shippingAllocation,
          carrierCode: carrierInfo.code,
          carrierName: carrierInfo.name,
          trackingNumber: cleanTracking,
          invoiceReceived: parsed.invoiceReceived,
          invoicePaid: parsed.invoicePaid,
          invoiceNumber: parsed.invoiceNumber?.trim() || null,
          notes: parsed.notes?.trim() || null,
          items: {
            create: parsed.items.map((item) => ({
              shopifyProductId: item.shopifyProductId || null,
              shopifyVariantId: item.shopifyVariantId || null,
              productTitle: item.productTitle.trim(),
              variantTitle: item.variantTitle?.trim() || null,
              sku: item.sku.trim(),
              productImageUrl: item.productImageUrl || null,
              quantity: item.quantity,
              unitPurchasePrice: item.unitPurchasePrice,
              shopifySellingPrice: item.shopifySellingPrice ?? null,
              received: Boolean(
                item.cancelled
                  ? false
                  : item.receivedQuantity !== undefined
                  ? item.receivedQuantity >= item.quantity
                  : item.received
              ),
              receivedQuantity: item.cancelled
                ? 0
                : Math.min(
                    item.quantity,
                    Math.max(
                      0,
                      item.receivedQuantity !== undefined
                        ? item.receivedQuantity
                        : item.received
                        ? item.quantity
                        : 0
                    )
                  ),
              receivedAt:
                !item.cancelled && (item.received || (item.receivedQuantity ?? 0) > 0)
                  ? new Date()
                  : null,
              cancelled: Boolean(item.cancelled),
              cancellationReason: item.cancellationReason?.trim() || null,
              allocations: {
                create: item.allocations.map((a) => ({
                  shopifyOrderId: a.shopifyOrderId || null,
                  shopifyOrderName: a.shopifyOrderName.trim(),
                  customerName: a.customerName?.trim() || null,
                  quantity: a.quantity,
                })),
              },
            })),
          },
        },
        include: ORDER_INCLUDE,
      });
    });

    res.json({ order: computeOrderEconomics(updated) });
  } catch (err: any) {
    res.status(400).json({ error: err?.message || 'Erreur mise à jour commande' });
  }
});

const patchOrderSchema = z.object({
  invoiceReceived: z.boolean().optional(),
  invoicePaid: z.boolean().optional(),
  invoiceNumber: z.string().nullable().optional(),
  trackingNumber: z.string().nullable().optional(),
  carrierCode: z.string().nullable().optional(),
  trackingStatus: z
    .enum(['PENDING', 'INFO_RECEIVED', 'IN_TRANSIT', 'OUT_FOR_DELIVERY', 'DELIVERED', 'EXCEPTION'])
    .optional(),
  shippingCost: z.coerce.number().min(0).optional(),
  isFreeShipping: z.boolean().optional(),
  shippingAllocation: z.enum(['QUANTITY', 'VALUE']).optional(),
  notes: z.string().nullable().optional(),
});

app.patch('/api/orders/:id', async (req, res) => {
  try {
    const shop = resolveShop(req);
    const { id } = req.params;
    const existing = await prisma.supplierOrder.findFirst({ where: { id, shop } });
    if (!existing) {
      res.status(404).json({ error: 'Commande introuvable' });
      return;
    }

    const parsed = patchOrderSchema.parse(req.body);
    const nextTracking =
      parsed.trackingNumber !== undefined
        ? parsed.trackingNumber?.trim() || null
        : existing.trackingNumber;

    const requestedCarrier =
      parsed.carrierCode !== undefined
        ? parsed.carrierCode
        : parsed.trackingNumber !== undefined
        ? detectCarrierCode(nextTracking)
        : existing.carrierCode;

    const carrierInfo = getCarrierInfo(requestedCarrier, nextTracking);

    const updated = await prisma.supplierOrder.update({
      where: { id },
      data: {
        ...(parsed.invoiceReceived !== undefined ? { invoiceReceived: parsed.invoiceReceived } : {}),
        ...(parsed.invoicePaid !== undefined ? { invoicePaid: parsed.invoicePaid } : {}),
        ...(parsed.invoiceNumber !== undefined ? { invoiceNumber: parsed.invoiceNumber } : {}),
        ...(parsed.notes !== undefined ? { notes: parsed.notes } : {}),
        ...(parsed.shippingCost !== undefined ? { shippingCost: parsed.shippingCost } : {}),
        ...(parsed.isFreeShipping !== undefined
          ? {
              isFreeShipping: parsed.isFreeShipping,
              ...(parsed.isFreeShipping ? { shippingCost: 0 } : {}),
            }
          : {}),
        ...(parsed.shippingAllocation !== undefined
          ? { shippingAllocation: parsed.shippingAllocation as ShippingAllocationMode }
          : {}),
        ...(parsed.trackingNumber !== undefined || parsed.carrierCode !== undefined
          ? {
              trackingNumber: nextTracking,
              carrierCode: carrierInfo.code,
              carrierName: carrierInfo.name,
              ...(nextTracking && existing.trackingStatus === 'PENDING'
                ? { trackingStatus: 'INFO_RECEIVED' }
                : {}),
            }
          : {}),
        ...(parsed.trackingStatus !== undefined ? { trackingStatus: parsed.trackingStatus } : {}),
      },
      include: ORDER_INCLUDE,
    });

    res.json({ order: computeOrderEconomics(updated) });
  } catch (err: any) {
    res.status(400).json({ error: err?.message || 'Erreur modification rapide commande' });
  }
});

app.patch('/api/orders/:id/receive-all', async (req, res) => {
  try {
    const shop = resolveShop(req);
    const { id } = req.params;
    const received = Boolean(req.body?.received);

    const existing = await prisma.supplierOrder.findFirst({
      where: { id, shop },
      include: { items: true },
    });
    if (!existing) {
      res.status(404).json({ error: 'Commande introuvable' });
      return;
    }

    await prisma.$transaction(
      existing.items
        .filter((item) => !item.cancelled)
        .map((item) =>
          prisma.supplierOrderItem.update({
            where: { id: item.id },
            data: {
              received,
              receivedQuantity: received ? item.quantity : 0,
              receivedAt: received ? new Date() : null,
            },
          })
        )
    );

    const refreshed = await prisma.supplierOrder.findUniqueOrThrow({
      where: { id },
      include: ORDER_INCLUDE,
    });

    res.json({ order: computeOrderEconomics(refreshed) });
  } catch (err: any) {
    res.status(400).json({ error: err?.message || 'Erreur mise à jour réception' });
  }
});

const patchItemSchema = z.object({
  received: z.boolean().optional(),
  receivedQuantity: z.coerce.number().int().min(0).optional(),
  cancelled: z.boolean().optional(),
  cancellationReason: z.string().nullable().optional(),
  quantity: z.coerce.number().int().min(1).optional(),
  unitPurchasePrice: z.coerce.number().min(0).optional(),
  allocations: z.array(allocationSchema).optional(),
});

app.patch('/api/items/:id', async (req, res) => {
  try {
    const shop = resolveShop(req);
    const { id } = req.params;
    const parsed = patchItemSchema.parse(req.body);

    const existingItem = await prisma.supplierOrderItem.findUnique({
      where: { id },
      include: { supplierOrder: true, allocations: true },
    });
    if (!existingItem || existingItem.supplierOrder.shop !== shop) {
      res.status(404).json({ error: 'Ligne produit introuvable' });
      return;
    }

    const nextQty = parsed.quantity ?? existingItem.quantity;
    if (parsed.allocations) {
      const allocSum = parsed.allocations.reduce((s, a) => s + a.quantity, 0);
      if (allocSum > nextQty) {
        res.status(400).json({
          error: `Total attribué (${allocSum}) supérieur à la quantité commandée (${nextQty}).`,
        });
        return;
      }
    }

    const nextCancelled =
      parsed.cancelled !== undefined ? parsed.cancelled : existingItem.cancelled;

    let nextReceivedQty = existingItem.receivedQuantity;
    if (nextCancelled) {
      nextReceivedQty = 0;
    } else if (parsed.receivedQuantity !== undefined) {
      nextReceivedQty = Math.max(0, Math.min(nextQty, parsed.receivedQuantity));
    } else if (parsed.received !== undefined) {
      nextReceivedQty = parsed.received ? nextQty : 0;
    } else {
      nextReceivedQty = Math.min(nextQty, existingItem.receivedQuantity);
    }

    const nextReceived = !nextCancelled && nextQty > 0 && nextReceivedQty >= nextQty;

    await prisma.$transaction(async (tx) => {
      if (parsed.allocations !== undefined) {
        await tx.supplierOrderItemAllocation.deleteMany({ where: { itemId: id } });
      }
      await tx.supplierOrderItem.update({
        where: { id },
        data: {
          ...(parsed.quantity !== undefined ? { quantity: parsed.quantity } : {}),
          ...(parsed.unitPurchasePrice !== undefined
            ? { unitPurchasePrice: parsed.unitPurchasePrice }
            : {}),
          cancelled: nextCancelled,
          cancellationReason: nextCancelled
            ? parsed.cancellationReason ?? existingItem.cancellationReason ?? 'Annulé fournisseur'
            : null,
          received: nextReceived,
          receivedQuantity: nextReceivedQty,
          receivedAt: nextReceivedQty > 0 ? existingItem.receivedAt ?? new Date() : null,
          ...(parsed.allocations !== undefined
            ? {
                allocations: {
                  create: parsed.allocations.map((a) => ({
                    shopifyOrderId: a.shopifyOrderId || null,
                    shopifyOrderName: a.shopifyOrderName.trim(),
                    customerName: a.customerName?.trim() || null,
                    quantity: a.quantity,
                  })),
                },
              }
            : {}),
        },
      });
    });

    const refreshedOrder = await prisma.supplierOrder.findUniqueOrThrow({
      where: { id: existingItem.supplierOrderId },
      include: ORDER_INCLUDE,
    });

    res.json({ order: computeOrderEconomics(refreshedOrder) });
  } catch (err: any) {
    res.status(400).json({ error: err?.message || 'Erreur mise à jour produit' });
  }
});

app.delete('/api/orders/:id', async (req, res) => {
  try {
    const shop = resolveShop(req);
    const { id } = req.params;
    const existing = await prisma.supplierOrder.findFirst({ where: { id, shop } });
    if (!existing) {
      res.status(404).json({ error: 'Commande introuvable' });
      return;
    }
    await prisma.supplierOrder.delete({ where: { id } });
    res.json({ deleted: true, id });
  } catch (err: any) {
    res.status(500).json({ error: err?.message || 'Erreur suppression commande' });
  }
});

// ==========================================
// 5. Synchronisation Suivi Transporteurs
// ==========================================
app.post('/api/orders/:id/sync-tracking', async (req, res) => {
  try {
    const shop = resolveShop(req);
    const { id } = req.params;
    const order = await prisma.supplierOrder.findFirst({
      where: { id, shop },
      include: ORDER_INCLUDE,
    });

    if (!order) {
      res.status(404).json({ error: 'Commande introuvable' });
      return;
    }
    if (!order.trackingNumber) {
      res.status(400).json({ error: 'Aucun numéro de suivi renseigné sur cette commande' });
      return;
    }

    const settings = await getOrCreateSettings(shop);
    const sync = await syncParcelTracking({
      trackingNumber: order.trackingNumber,
      carrierCode: order.carrierCode,
      provider: (settings.trackingProvider as TrackingProvider) || 'NONE',
      apiKey: settings.trackingApiKey,
    });

    const updated = await prisma.supplierOrder.update({
      where: { id },
      data: {
        carrierCode: sync.carrierCode,
        carrierName: sync.carrierName,
        trackingStatus: sync.trackingStatus,
        trackingLastEvent: sync.lastEvent,
        trackingLastLocation: sync.lastLocation,
        trackingLastUpdate: sync.lastUpdate,
        trackingEventsJson: JSON.stringify(sync.events),
      },
      include: ORDER_INCLUDE,
    });

    res.json({ order: computeOrderEconomics(updated), source: sync.source });
  } catch (err: any) {
    res.status(502).json({ error: err?.message || 'Erreur synchronisation transporteur' });
  }
});

app.post('/api/orders/sync-all-tracking', async (req, res) => {
  try {
    const shop = resolveShop(req);
    const settings = await getOrCreateSettings(shop);
    const ordersToSync = await prisma.supplierOrder.findMany({
      where: {
        shop,
        trackingNumber: { not: null },
        NOT: { trackingStatus: 'DELIVERED' },
      },
    });

    let syncedCount = 0;
    const errors: string[] = [];

    for (const order of ordersToSync) {
      if (!order.trackingNumber) continue;
      try {
        const sync = await syncParcelTracking({
          trackingNumber: order.trackingNumber,
          carrierCode: order.carrierCode,
          provider: (settings.trackingProvider as TrackingProvider) || 'NONE',
          apiKey: settings.trackingApiKey,
        });
        await prisma.supplierOrder.update({
          where: { id: order.id },
          data: {
            carrierCode: sync.carrierCode,
            carrierName: sync.carrierName,
            trackingStatus: sync.trackingStatus,
            trackingLastEvent: sync.lastEvent,
            trackingLastLocation: sync.lastLocation,
            trackingLastUpdate: sync.lastUpdate,
            trackingEventsJson: JSON.stringify(sync.events),
          },
        });
        syncedCount += 1;
      } catch (e: any) {
        errors.push(`${order.orderNumber}: ${e?.message || 'échec'}`);
      }
    }

    const allOrders = await prisma.supplierOrder.findMany({
      where: { shop },
      include: ORDER_INCLUDE,
      orderBy: [{ orderDate: 'desc' }, { createdAt: 'desc' }],
    });

    res.json({
      syncedCount,
      errors,
      orders: allOrders.map(computeOrderEconomics),
    });
  } catch (err: any) {
    res.status(500).json({ error: err?.message || 'Erreur synchronisation globale' });
  }
});

// ==========================================
// 6. Export Excel (.xlsx) & CSV
// ==========================================
app.get('/api/export/xlsx', async (req, res) => {
  try {
    const shop = resolveShop(req);
    const settings = await getOrCreateSettings(shop);
    const rawOrders = await prisma.supplierOrder.findMany({
      where: { shop },
      include: ORDER_INCLUDE,
      orderBy: [{ orderDate: 'desc' }, { createdAt: 'desc' }],
    });
    const orders = rawOrders.map(computeOrderEconomics);
    const buffer = await generateSupplierOrdersWorkbook(orders, settings.currency);

    const dateTag = new Date().toISOString().slice(0, 10);
    res.setHeader(
      'Content-Type',
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
    );
    res.setHeader(
      'Content-Disposition',
      `attachment; filename="suivi-commandes-fournisseurs-${dateTag}.xlsx"`
    );
    res.send(buffer);
  } catch (err: any) {
    res.status(500).json({ error: err?.message || 'Erreur export Excel' });
  }
});

app.get('/api/export/csv', async (req, res) => {
  try {
    const shop = resolveShop(req);
    const rawOrders = await prisma.supplierOrder.findMany({
      where: { shop },
      include: ORDER_INCLUDE,
      orderBy: [{ orderDate: 'desc' }, { createdAt: 'desc' }],
    });
    const orders = rawOrders.map(computeOrderEconomics);
    const csv = generateSupplierOrdersCsv(orders);

    const dateTag = new Date().toISOString().slice(0, 10);
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader(
      'Content-Disposition',
      `attachment; filename="suivi-commandes-fournisseurs-${dateTag}.csv"`
    );
    res.send(csv);
  } catch (err: any) {
    res.status(500).json({ error: err?.message || 'Erreur export CSV' });
  }
});

// ==========================================
// 7. Sécurité iframe Shopify Admin + Frontend build en production
// ==========================================
app.use((req, res, next) => {
  const shopParam = typeof req.query.shop === 'string' ? req.query.shop : '';
  const safeShop = /^[a-zA-Z0-9][a-zA-Z0-9-]*\.myshopify\.com$/.test(shopParam)
    ? `https://${shopParam}`
    : '';
  res.setHeader(
    'Content-Security-Policy',
    `frame-ancestors ${safeShop ? `${safeShop} ` : ''}https://admin.shopify.com;`
  );
  next();
});

const clientDistPath = path.resolve(process.cwd(), 'dist/client');
if (fs.existsSync(clientDistPath)) {
  app.use(express.static(clientDistPath, { index: false }));

  app.get('*', async (req, res) => {
    const shop = typeof req.query.shop === 'string' ? req.query.shop : '';
    if (!isDemoMode() && shop) {
      const session = await prisma.session.findFirst({ where: { shop } });
      if (!session) {
        res.redirect(`/api/auth?shop=${encodeURIComponent(shop)}`);
        return;
      }
    }
    res.sendFile(path.join(clientDistPath, 'index.html'));
  });
}

app.listen(PORT, '0.0.0.0', () => {
  console.log(
    `[SupplierTracker API] Démarré sur http://localhost:${PORT} (${
      isDemoMode() ? 'MODE DÉMO LOCAL' : 'MODE SHOPIFY ADMIN'
    })`
  );
});
