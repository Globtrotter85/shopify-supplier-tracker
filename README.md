# Suivi Commandes Fournisseurs — Application Shopify

Application Shopify intégrée (Shopify Admin + mode démo local testable immédiatement) conçue pour centraliser vos commandes fournisseurs dans une vue claire **type classeur Excel**.

## Fonctionnalités incluses

- **Saisie de commandes fournisseurs** : numéro de commande, fournisseur, dates, notes, sélection des produits directement depuis votre **catalogue Shopify** (SKU, variante, prix de vente) ou saisie libre.
- **Calcul automatique des frais de port & marges** :
  - Option **Expédition gratuite (0 €)** ou saisie du montant des frais de port.
  - Répartition au choix par commande : **Par quantité** (`port ÷ nb d'unités actives`) ou **Au prorata de la valeur d'achat**.
  - Calcul en temps réel du **coût de revient unitaire** (`achat + port`) et de la **marge Shopify** (€ et %).
- **Liaison avec les commandes clients Shopify** :
  - Reliez chaque ligne produit à une commande client Shopify (avec détection automatique des commandes clients contenant le même SKU).
  - Onglet dédié **Commandes Clients** indiquant immédiatement les commandes **Prêtes à expédier** lorsque tous leurs produits fournisseurs sont reçus.
- **Vue Classeur Excel interactive** :
  - Bascule en 1 clic entre **Classeur Excel (à plat par produit)** et **Vue groupée par commande**.
  - Cases à cocher instantanées : **Produit reçu** (par produit + case globale *Tous reçus*), **Facture reçue**, **Facture payée**.
  - Gestion des **produits annulés** (ligne barrée, exclue automatiquement des totaux et recalcul automatique du port sur les articles restants).
  - Filtres rapides (`Non reçues`, `En transit`, `Fact. non reçue`, `Fact. impayée`, `Avec annulés`, `Complètes`), recherche globale et **Export Excel (.xlsx)** / **CSV**.
- **Suivi colis multi-transporteurs** :
  - Détection automatique du transporteur (**DPD**, **Colis Privé**, **Chronopost**, **Colissimo**, **Mondial Relay**, **UPS**, **DHL**, **GLS**, **FedEx**) + liens directs vers la page officielle du transporteur.
  - Intégration API **17TRACK v2.2** et **TrackingMore v4** configurable dans l'onglet *Paramètres & API* (avec simulateur réaliste intégré en mode démo).

---

## Démarrage rapide en local (Mode Démo)

```bash
npm install
npm run db:setup
npm run dev
```

- Interface web : `http://localhost:5173`
- API Express + Prisma SQLite : `http://localhost:3001`

---

## Connecter à votre boutique Shopify (Shopify Partners)

1. Installez la CLI Shopify :
   ```bash
   npm install -g @shopify/cli
   ```
2. Créez une application dans votre tableau de bord [Shopify Partners](https://partners.shopify.com/) (scopes : `read_products,read_orders`).
3. Copiez `.env.example` vers `.env` et renseignez :
   ```env
   DEMO_MODE=false
   SHOPIFY_API_KEY="votre_client_id"
   SHOPIFY_API_SECRET="votre_client_secret"
   SHOPIFY_APP_URL="https://votre-url-app"
   ```
4. Lancez :
   ```bash
   shopify app config link
   shopify app dev
   ```

## Tests & Build

```bash
npm test
npm run build
```
