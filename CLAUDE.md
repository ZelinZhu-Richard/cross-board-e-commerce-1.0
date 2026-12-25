# Zelo

Bilingual (English, 简体中文) marketplace for bags, hats, shirts and shoes: retail, wholesale and custom made. The buyer-supplier chat is the product; everything else supports it.

## Layout
- `packages/shared` contracts (zod schemas, response types, endpoint list in comments), money, language detection, figure checking, glossary. Build it (`pnpm --filter @zelo/shared build`) after a change: both apps import `dist`.
- `apps/api` NestJS 12, ESM (`.js` import suffixes), Prisma 7, Socket.IO, BullMQ. One folder per area.
- `apps/web` Next.js 16 App Router, next-intl, Tailwind 4. Pages in `src/app/[locale]`, components in `src/components/<area>`.

## Rules
- **Contracts first.** Requests and responses match `packages/shared/src/contracts`. Validate with `@ZBody(schema)` / `@ZQuery(schema)`. Throw `AppError(code)`; never invent a code outside `ERROR_CODES`.
- **Access.** Anything in a conversation goes through `AccessService.require`. Outsiders get 404, not 403. Never trust an org or user id from the client.
- **Money** is integer minor units plus a currency. Totals are computed by the server (`quoteTotals`, `tierPrice`, `splitByPercent`), never accepted from a client.
- **AI** is only reached through `AiService` / `TranslationService` (limits, daily budget, usage log). AI output is a draft: no price, approval, order or publication happens without a person's click. AI pictures are always labelled.
- **Translations** sit beside the original and never replace it. A figure mismatch is shown, not hidden.
- **State changes** that race (accept, pay, stock, stage) use a transaction with a conditional update or row lock, and repeat safely.
- **Simulated means labelled.** Payments are `SIMULATED` everywhere they appear. Demo companies carry the demo badge.
- Post chat cards with `ChatService.post` / `postSystem` after the transaction commits; call `ChatService.changed` when a card's record changes.

## Interface
- Tokens live in `apps/web/src/app/globals.css`; the default Tailwind palette is removed. Navy acts, white rests, **brass only ever marks a cross-checked figure** (`.fig`).
- Use `components/ui/*`, `Link`/`useRouter` from `@/i18n/routing`, `api` from `@/lib/api`, `serverGet` in server components.
- Every visible word comes from `messages/{en,zh}/<area>.json` with the same keys in both. Chinese is written by a trade professional, not translated word by word. Sentence case, plain verbs, no all-caps labels, no eyebrow labels, no decorative arrows or middle dots, no gradient, no em dashes in copy.
- The brand name comes from `BRAND`, never typed into copy.
- Works at 375 px, by keyboard, and with reduced motion. Touch targets are at least 40 px.

## Checks
- `pnpm typecheck`, `pnpm test`. API tests need `docker compose up -d`; each test file makes its own database (`test/harness.ts`), so files run in parallel.
- Never read, print or commit `.env`.
