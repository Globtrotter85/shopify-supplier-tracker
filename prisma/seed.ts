import 'dotenv/config';
import { prisma } from '../server/db.js';
import { DEMO_SHOP } from '../server/services/shopify.js';

async function seed() {
  await prisma.supplierOrder.deleteMany({ where: { shop: DEMO_SHOP } });

  await prisma.appSettings.upsert({
    where: { shop: DEMO_SHOP },
    update: {},
    create: {
      shop: DEMO_SHOP,
      currency: 'EUR',
      defaultShippingMode: 'QUANTITY',
      trackingProvider: 'NONE',
    },
  });

  const now = Date.now();
  const daysAgo = (d: number) => new Date(now - d * 86400 * 1000);
  const daysFromNow = (d: number) => new Date(now + d * 86400 * 1000);

  // 1. Commande DPD multi-produits : réf 66037 (x2) répartie entre DEUX clients différents (#1042 + #1051) !
  await prisma.supplierOrder.create({
    data: {
      shop: DEMO_SHOP,
      orderNumber: 'PO-2026-041',
      supplierName: 'Atelier Nordique SARL',
      orderDate: daysAgo(5),
      expectedDeliveryDate: daysFromNow(0),
      shippingCost: 18.0,
      isFreeShipping: false,
      shippingAllocation: 'QUANTITY',
      carrierCode: 'dpd',
      carrierName: 'DPD France',
      trackingNumber: '05168942107832',
      trackingStatus: 'OUT_FOR_DELIVERY',
      trackingLastEvent: 'En cours de livraison par le chauffeur DPD',
      trackingLastLocation: 'Agence DPD Lyon-Est (69)',
      trackingLastUpdate: daysAgo(0),
      trackingEventsJson: JSON.stringify([
        {
          date: new Date(now - 2 * 3600 * 1000).toISOString(),
          location: 'Agence DPD Lyon-Est (69)',
          description: 'Colis en cours de livraison par le chauffeur DPD',
          status: 'OUT_FOR_DELIVERY',
        },
        {
          date: new Date(now - 18 * 3600 * 1000).toISOString(),
          location: 'Hub DPD Corbas',
          description: 'Arrivé au centre de distribution régional',
          status: 'IN_TRANSIT',
        },
        {
          date: new Date(now - 46 * 3600 * 1000).toISOString(),
          location: 'Hub DPD Beaune',
          description: 'Colis pris en charge dans le réseau DPD',
          status: 'IN_TRANSIT',
        },
      ]),
      invoiceReceived: true,
      invoicePaid: true,
      invoiceNumber: 'FAC-AN-8841',
      notes: 'Réf 66037 commandée en x2 : 1 pour #1042 (Camille) et 1 pour #1051 (Thomas).',
      items: {
        create: [
          {
            shopifyProductId: 'gid://shopify/Product/8901001',
            shopifyVariantId: 'gid://shopify/ProductVariant/441001',
            productTitle: 'Lampe de table Nordique en Chêne',
            variantTitle: 'Chêne Naturel / 35cm',
            sku: '66037',
            quantity: 10,
            unitPurchasePrice: 36.5,
            shopifySellingPrice: 89.9,
            received: false,
            receivedQuantity: 5,
            receivedAt: daysAgo(1),
            allocations: {
              create: [
                {
                  shopifyOrderId: 'gid://shopify/Order/5501042',
                  shopifyOrderName: '#1042',
                  customerName: 'Camille Laurent',
                  quantity: 1,
                },
                {
                  shopifyOrderId: 'gid://shopify/Order/5501051',
                  shopifyOrderName: '#1051',
                  customerName: 'Thomas Garnier',
                  quantity: 1,
                },
              ],
            },
          },
          {
            shopifyProductId: 'gid://shopify/Product/8901003',
            shopifyVariantId: 'gid://shopify/ProductVariant/441004',
            productTitle: 'Plaid Lin Lavé Artisanal',
            variantTitle: 'Terracotta / 140x200',
            sku: 'PLD-LIN-TR140',
            quantity: 4,
            unitPurchasePrice: 28.0,
            shopifySellingPrice: 79.0,
            received: false,
            receivedQuantity: 0,
            allocations: {
              create: [
                {
                  shopifyOrderId: 'gid://shopify/Order/5501042',
                  shopifyOrderName: '#1042',
                  customerName: 'Camille Laurent',
                  quantity: 1,
                },
                {
                  shopifyOrderId: 'gid://shopify/Order/5501054',
                  shopifyOrderName: '#1054',
                  customerName: 'Élodie Moreau',
                  quantity: 1,
                },
              ],
            },
          },
        ],
      },
    },
  });

  // 2. Commande Chronopost livrée, 3 produits, port AU PRORATA DE LA VALEUR, 1 produit annulé
  await prisma.supplierOrder.create({
    data: {
      shop: DEMO_SHOP,
      orderNumber: 'PO-2026-042',
      supplierName: 'Maison Verre & Laiton',
      orderDate: daysAgo(8),
      expectedDeliveryDate: daysAgo(2),
      shippingCost: 24.0,
      isFreeShipping: false,
      shippingAllocation: 'VALUE',
      carrierCode: 'chronopost',
      carrierName: 'Chronopost',
      trackingNumber: 'XY482910345FR',
      trackingStatus: 'DELIVERED',
      trackingLastEvent: 'Livré — signé à l’accueil entrepôt',
      trackingLastLocation: 'Lyon 3e (69)',
      trackingLastUpdate: daysAgo(2),
      trackingEventsJson: JSON.stringify([
        {
          date: daysAgo(2).toISOString(),
          location: 'Lyon 3e (69)',
          description: 'Livré — signé à l’accueil entrepôt',
          status: 'DELIVERED',
        },
        {
          date: daysAgo(3).toISOString(),
          location: 'Hub Chronopost Chilly-Mazarin',
          description: 'En cours d’acheminement',
          status: 'IN_TRANSIT',
        },
      ]),
      invoiceReceived: true,
      invoicePaid: false,
      invoiceNumber: 'MVL-2026-309',
      notes: 'Avoir attendu suite rupture sur la carafe verre soufflé.',
      items: {
        create: [
          {
            shopifyProductId: 'gid://shopify/Product/8901006',
            shopifyVariantId: 'gid://shopify/ProductVariant/441008',
            productTitle: 'Miroir Organique Laiton Brossé',
            variantTitle: '60x80cm',
            sku: 'MIR-ORG-LT60',
            quantity: 2,
            unitPurchasePrice: 62.0,
            shopifySellingPrice: 149.0,
            received: true,
            receivedQuantity: 2,
            receivedAt: daysAgo(2),
            allocations: {
              create: [
                {
                  shopifyOrderId: 'gid://shopify/Order/5501045',
                  shopifyOrderName: '#1045',
                  customerName: 'Julien Mercier',
                  quantity: 1,
                },
              ],
            },
          },
          {
            shopifyProductId: 'gid://shopify/Product/8901002',
            shopifyVariantId: 'gid://shopify/ProductVariant/441003',
            productTitle: 'Vase Céramique Mat Minimaliste',
            variantTitle: 'Sable / 24cm',
            sku: 'VAS-CER-SB24',
            quantity: 5,
            unitPurchasePrice: 14.5,
            shopifySellingPrice: 44.0,
            received: true,
            receivedQuantity: 5,
            receivedAt: daysAgo(2),
            allocations: {
              create: [
                {
                  shopifyOrderId: 'gid://shopify/Order/5501048',
                  shopifyOrderName: '#1048',
                  customerName: 'Sophie Benali',
                  quantity: 2,
                },
              ],
            },
          },
          {
            shopifyProductId: 'gid://shopify/Product/8901005',
            shopifyVariantId: 'gid://shopify/ProductVariant/441007',
            productTitle: 'Carafe Verre Soufflé + 4 Verres',
            variantTitle: 'Transparent / 1.2L',
            sku: 'CRF-VRS-120',
            quantity: 2,
            unitPurchasePrice: 24.0,
            shopifySellingPrice: 64.0,
            received: false,
            receivedQuantity: 0,
            cancelled: true,
            cancellationReason: 'Rupture fournisseur',
            allocations: {
              create: [
                {
                  shopifyOrderId: 'gid://shopify/Order/5501045',
                  shopifyOrderName: '#1045',
                  customerName: 'Julien Mercier',
                  quantity: 1,
                },
              ],
            },
          },
        ],
      },
    },
  });

  // 3. Commande Colis Privé en retard, port GRATUIT, facture non reçue
  await prisma.supplierOrder.create({
    data: {
      shop: DEMO_SHOP,
      orderNumber: 'PO-2026-043',
      supplierName: 'Textiles du Sud',
      orderDate: daysAgo(4),
      expectedDeliveryDate: daysFromNow(1),
      shippingCost: 0,
      isFreeShipping: true,
      shippingAllocation: 'QUANTITY',
      carrierCode: 'colis-prive',
      carrierName: 'Colis Privé',
      trackingNumber: 'P009845123678',
      trackingStatus: 'EXCEPTION',
      trackingLastEvent: 'Retard opérationnel au hub Colis Privé — reprogrammé demain',
      trackingLastLocation: 'Hub Saran (45)',
      trackingLastUpdate: daysAgo(0),
      trackingEventsJson: JSON.stringify([
        {
          date: new Date(now - 5 * 3600 * 1000).toISOString(),
          location: 'Hub Saran (45)',
          description: 'Retard opérationnel au hub Colis Privé — reprogrammé demain',
          status: 'EXCEPTION',
        },
        {
          date: daysAgo(2).toISOString(),
          location: 'Plateforme Marseille',
          description: 'Colis pris en charge par Colis Privé',
          status: 'IN_TRANSIT',
        },
      ]),
      invoiceReceived: false,
      invoicePaid: false,
      notes: 'Franco de port atteint (> 250 €). Relancer la facture par mail.',
      items: {
        create: [
          {
            shopifyProductId: 'gid://shopify/Product/8901007',
            shopifyVariantId: 'gid://shopify/ProductVariant/441009',
            productTitle: 'Tapis Jute Tressée Main',
            variantTitle: '160x230cm / Naturel',
            sku: 'TPS-JUT-160',
            quantity: 2,
            unitPurchasePrice: 78.0,
            shopifySellingPrice: 189.0,
            received: false,
            receivedQuantity: 0,
            allocations: {
              create: [
                {
                  shopifyOrderId: 'gid://shopify/Order/5501051',
                  shopifyOrderName: '#1051',
                  customerName: 'Thomas Garnier',
                  quantity: 1,
                },
              ],
            },
          },
          {
            shopifyProductId: 'gid://shopify/Product/8901008',
            shopifyVariantId: 'gid://shopify/ProductVariant/441010',
            productTitle: 'Coussin Velours Côtelé',
            variantTitle: 'Vert Sauge / 45x45',
            sku: 'CSN-VEL-SG45',
            quantity: 8,
            unitPurchasePrice: 12.2,
            shopifySellingPrice: 36.0,
            received: false,
            receivedQuantity: 0,
            allocations: {
              create: [
                {
                  shopifyOrderId: 'gid://shopify/Order/5501048',
                  shopifyOrderName: '#1048',
                  customerName: 'Sophie Benali',
                  quantity: 2,
                },
                {
                  shopifyOrderId: 'gid://shopify/Order/5501054',
                  shopifyOrderName: '#1054',
                  customerName: 'Élodie Moreau',
                  quantity: 2,
                },
              ],
            },
          },
        ],
      },
    },
  });

  // 4. Commande Colissimo en transit
  await prisma.supplierOrder.create({
    data: {
      shop: DEMO_SHOP,
      orderNumber: 'PO-2026-044',
      supplierName: 'Cirerie Provençale',
      orderDate: daysAgo(2),
      expectedDeliveryDate: daysFromNow(2),
      shippingCost: 11.5,
      isFreeShipping: false,
      shippingAllocation: 'QUANTITY',
      carrierCode: 'colissimo',
      carrierName: 'Colissimo / La Poste',
      trackingNumber: '6A21489301245',
      trackingStatus: 'IN_TRANSIT',
      trackingLastEvent: 'Votre colis est en transit sur nos plateformes logistiques',
      trackingLastLocation: 'Plateforme PACA (13)',
      trackingLastUpdate: daysAgo(1),
      trackingEventsJson: JSON.stringify([
        {
          date: daysAgo(1).toISOString(),
          location: 'Plateforme PACA (13)',
          description: 'Votre colis est en transit sur nos plateformes logistiques',
          status: 'IN_TRANSIT',
        },
        {
          date: daysAgo(2).toISOString(),
          location: 'Aix-en-Provence',
          description: 'Colis déposé par l’expéditeur',
          status: 'INFO_RECEIVED',
        },
      ]),
      invoiceReceived: true,
      invoicePaid: false,
      invoiceNumber: 'CP-2026-112',
      items: {
        create: [
          {
            shopifyProductId: 'gid://shopify/Product/8901004',
            shopifyVariantId: 'gid://shopify/ProductVariant/441006',
            productTitle: 'Bougie Parfumée Cèdre & Figue',
            variantTitle: '220g / Verre Ambré',
            sku: 'BGE-CDF-220',
            quantity: 12,
            unitPurchasePrice: 9.8,
            shopifySellingPrice: 29.5,
            received: false,
            receivedQuantity: 0,
            allocations: {
              create: [
                {
                  shopifyOrderId: 'gid://shopify/Order/5501048',
                  shopifyOrderName: '#1048',
                  customerName: 'Sophie Benali',
                  quantity: 3,
                },
              ],
            },
          },
          {
            shopifyProductId: 'gid://shopify/Product/8901001',
            shopifyVariantId: 'gid://shopify/ProductVariant/441002',
            productTitle: 'Lampe de table Nordique en Chêne',
            variantTitle: 'Noyer Foncé / 35cm',
            sku: '66038',
            quantity: 3,
            unitPurchasePrice: 38.0,
            shopifySellingPrice: 94.9,
            received: false,
            receivedQuantity: 0,
            allocations: {
              create: [],
            },
          },
        ],
      },
    },
  });

  console.log('[seed] 4 commandes fournisseurs multi-produits et multi-clients créées.');
}

seed()
  .catch((e) => {
    console.error('[seed] Erreur:', e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
