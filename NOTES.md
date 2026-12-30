# Working notes

A running log of decisions, doubts and corrections while building the PaperTrail
order tracker. Newest entries are added at the bottom of each section.

## Plan (written before coding)

1. **Scaffold** a single Next.js 14 (App Router) app in TypeScript. One process
   serves both the pages and the API routes, which is simpler than NestJS + React
   for an app this size.
2. **Domain layer** (`src/domain/`) with no Next.js or Prisma imports:
   - `dates.ts` – calendar dates as `YYYY-MM-DD` strings, working-day math.
   - `sla.ts` – service targets, due date, late / at-risk status.
   - `stages.ts` – stage order and every transition rule (move, hold, resume).
   - `email.ts`, `duplicates.ts`, `importOrders.ts` (Zod seed validation).
   - `customerStatus.ts` – what a customer is allowed to see.
   - `priority.ts` + `priorityWeights.ts` – Part 2 scoring.
   Each gets Vitest tests written alongside it.
3. **Prisma + SQLite**: `Order` and `OrderHistory` tables, one migration, a seed
   script that validates `data/orders.json` with Zod and reports problems.
4. **Server layer** (`src/server/`): Prisma client, order service (list, apply
   action + history row in one transaction), customer lookup, rate limiter.
5. **API routes**: thin – parse input with Zod, call the server/domain layer,
   map errors to HTTP codes.
6. **Pages**: ops list (`/`), customer status (`/track`), Today's 10 (`/today`).
7. **Docs**: this file as I go, then README.
8. **Verify**: run tests, type-check, build, run the app and hit every endpoint.

## Environment

- The machine's default Node is 16, which Next 14 and Vitest 3 do not support.
  Added `.nvmrc` (Node 20) and an `engines` field so this fails loudly instead of
  with obscure errors.
- Chose Prisma 6 (not the newest major). Prisma 7 requires driver adapters and a
  separate config file for SQLite; 6 keeps the classic, widely documented setup,
  which matters more for a tool I am learning.

## Decisions

_(logged as they come up)_

## Unsure about

## Mistakes and corrections
