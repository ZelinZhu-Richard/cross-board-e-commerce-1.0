# Zelo

A marketplace for bags, hats, shirts and shoes, where buyers and suppliers agree deals in one chat, each in their own language. English and Simplified Chinese. Retail, wholesale and custom made.

**This is a first version. Payments are simulated and no money moves.** The demo companies, products and reviews are made up, and marked as demo.

## What it does

- **Chat.** Messages are delivered at once and translated right after. Every number, price, size and date is compared between the original and the translation: a match is marked, a mismatch is shown as a warning and never hidden. Messages written offline are kept in the browser and sent once, in order, when the site is open and connected again, also after the tab was closed. A file that was still uploading then has to be attached again. Signing out deletes unsent messages.
- **Deal beside the chat.** Shared details sheet, quotes and counteroffers, design versions both sides approve, and the order that comes out of them. An order uses exactly the details its price was offered on.
- **Automatic pictures.** When a product is described in the chat, AI draws it, and draws a new version when the description changes. Both sides see it, always labelled as a concept. Turn it off with `AI_AUTO_PICTURES=false`.
- **Assistant.** Fills in the sheet from the conversation, drafts replies and quotes, summarises, and draws concept pictures on request. It only drafts: a person sends, prices and approves.
- **Marketplace.** Search in both languages, product pages, storefronts, comparison, quote requests to several suppliers, cart and checkout, orders with a production timeline.
- **Selling and administration.** Listings with bilingual drafting, stock, storefront, supplier verification, reports, AI spend, audit log.

## Run it locally

You need Node 22, pnpm and Docker.

```bash
pnpm install
```
```bash
cp .env.example .env
```
```bash
docker compose up -d --wait
```
```bash
pnpm --filter @zelo/shared build
```
```bash
pnpm --filter @zelo/api db:deploy
```
```bash
pnpm --filter @zelo/api db:seed
```

Then start each of these in its own terminal, and open http://localhost:3000:

```bash
pnpm --filter @zelo/api dev
```
```bash
pnpm --filter @zelo/web dev
```

Put an OpenAI key in `.env` for translation and the assistant. Without one those features say they are unavailable and the rest works. `DEMO_LOGIN=true` adds one-click sign-in as the demo buyer and supplier. Every setting is explained in [.env.example](.env.example).

`db:deploy` also generates the database client and adds the product categories, so run it again after every update. `db:seed` adds the demo companies; leave it out for an empty site.

## Checks

| Command | What it covers |
| --- | --- |
| `pnpm typecheck` | Everything, including the browser tests |
| `pnpm test` | Number checking, permissions, races, duplicate and lost messages, money, demo data, text in both languages |
| `pnpm test:e2e` | Two browsers, one English and one Chinese, against a running site |

The first two need `docker compose up -d`. Before the first browser test, run `pnpm exec playwright install chromium`. `E2E_REAL_AI=true` also judges real translations and costs a few cents.

## How it is built

| Folder | Contents |
| --- | --- |
| `packages/shared` | Request and response contracts, money, language detection, number checking, trade glossary |
| `apps/api` | NestJS, PostgreSQL through Prisma, Redis, Socket.IO, background jobs |
| `apps/web` | Next.js, one page tree for both languages |
| `e2e` | Browser tests |

In development the API describes itself at http://localhost:4000/api/docs. Production does not serve that page. The rules the code follows are in [CLAUDE.md](CLAUDE.md). To put it on the internet, see [docs/deploy.md](docs/deploy.md).

**To change the name,** set `NEXT_PUBLIC_BRAND_NAME` and build again.

## Not in this version

- Real payments, payouts, subscriptions and advertising. The plans page describes plans, but none can be bought.
- Email: no address confirmation, no password reset, no email notifications.
- Two-step sign-in.
- Invoices to download, and a requirement document to download. The details sheet and the order can only be read on the site.
- Uploading products from a CSV or Excel file. They are entered one at a time.
- AI pictures for listings: studio, lifestyle and banner pictures. Listing help writes text only.
- Promotions and discounts, product collections, and factory videos on a storefront.
- Handling of disputes about an order.
- Comments on a design. They are written in the chat.
- Search by meaning, and search with a picture. Search goes by words, with a list of words that mean the same in both languages.
- Virus scanning of uploads, and file storage outside the server's own disk.
- Purchase approvals inside a company, and fraud scoring.

Photos come from [Unsplash](https://unsplash.com/license).
