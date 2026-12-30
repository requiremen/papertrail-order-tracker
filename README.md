# PaperTrail Order Tracker

A small order-tracking app for PaperTrail's operations team and customers, built for the Globeia engineering internship take-home task.

## Run and test (3 commands)

Requires **Node.js 18.18+** (Node 20 is pinned in `.nvmrc`).

```bash
npm install
npm run setup
npm run dev
```

Open http://localhost:3000:

- `/` — **Ops orders**: order list with SLA status badges, stage/status filters, advance/hold/resume actions, data-quality flags, and a per-order history drawer. Enter your name at the top (stored in `localStorage`) to record changes.
- `/today` — **Today's 10**: transparent top-10 worklist with a one-line reason and score breakdown per order, plus skipped fresh holds.
- `/track` — **Customer status**: plain-language status lookup by reference and email.

Other useful commands:

```bash
npm test                                    # run Vitest unit tests
npm run typecheck                           # run tsc --noEmit
npm run build && npm start                  # production build and server
TODAY=2027-01-15 npm run dev                # override the default date (2027-01-11)
```

`TODAY` defaults to Monday `2027-01-11` in exactly one file: [`src/config.ts`](src/config.ts). Re-running `npm run setup` (or `npm run db:seed`) resets the demo SQLite database from [`data/orders.json`](data/orders.json).

## Project structure

- `src/config.ts` — single source of truth for `TODAY` and `SUPPORT_EMAIL`.
- `src/domain/` — pure TypeScript business rules with no Next.js or Prisma imports (calendar dates, working days, SLA status, stage transitions, email normalisation, duplicate detection, Zod seed validation, customer projection, and Part 2 ranking weights/scoring).
- `prisma/` — SQLite schema, committed migration, and validating seed script.
- `src/server/` — Prisma client singleton, transactional order service, HTTP error mapping, and rate limiter.
- `src/app/` — Next.js App Router pages (`/`, `/today`, `/track`) and thin API routes (`/api/orders`, `/api/orders/[reference]/actions`, `/api/orders/[reference]/history`, `/api/today`, `/api/track`).
- `tests/` — Vitest tests for every domain rule and the rate limiter.

## Decisions on unclear rules and dirty data

- **Calendar dates without timezone bugs:** `receivedOn`, `stageSince` and `neededBy` are stored as `YYYY-MM-DD` strings in SQLite, not `DateTime`. Arithmetic converts to UTC day numbers via `Date.UTC`. Tests pass identically under `TZ=Asia/Kolkata`, `America/Los_Angeles` and `Pacific/Kiritimati`.
- **Working days & SLA:** Monday–Friday only (public holidays ignored per brief). Day 1 is the first working day after `receivedOn`, so weekend receipts start counting on Monday. Targets: `POLICE_CERT` 10, `APOSTILLE` 7, `FINGERPRINT` 3. **At risk** means due today or within the next 2 working days.
- **Held orders and SLA:** the SLA clock keeps running during a hold. On the Ops list, an `On hold` badge sits next to `Late` / `At risk` / `On track` so delayed holds never hide behind a hold status.
- **Server-enforced transitions & history:** `MOVE` requires the explicit target stage (`toStage`), rejecting skips, step-backs, and accidental double-clicks with HTTP `422`. Order updates and append-only `OrderHistory` rows are written in one Prisma `$transaction`, guarded by a conditional `updateMany` check (returning `409` if someone else edited the order first). HTTP `400` is reserved for malformed input and `404` for missing orders.
- **Seed data traps** (validated with Zod in `src/domain/importOrders.ts`; problems are reported as errors/warnings instead of crashing):
  - `PT-1003` — email has mixed case and a trailing space (`"Mei.Tanaka@Example.com "`). Normalised on import and on every lookup, compared case-insensitively.
  - `PT-1007` & `PT-1008` — same email, service, and received date. Both are kept and flagged `Possible duplicate of …` on the Ops list because a customer may genuinely have placed two orders.
  - `PT-1009` — `ON_HOLD` with `holdReason: null`. Imported, flagged `Hold reason missing`, and blocked from resuming until staff record the reason via `SET_HOLD_REASON`.
  - `PT-1007`, `PT-1008`, `PT-1011` — `neededBy` is earlier than the SLA due date. Both dates are kept and shown separately, flagged `Before SLA due date`, and factored into Today's 10.
  - `PT-1005` — `DELIVERED` orders are never late or at risk.
- **Customer status page (`/track`):** uses `POST /api/track` so emails stay out of URLs and logs. Returns plain-language progress and an estimated completion date (`today + 2 working days` when an open order is past its original target so customers never see a past date). Never exposes internal hold reasons, customer name/email, staff names, history, duplicate flags, or SLA jargon. Wrong reference and wrong email return the identical generic error (`404`), and lookups are rate-limited to 10 requests/minute per IP (`429`).

## Part 2: Today's 10

Each open order (excluding `DELIVERED`) gets a transparent additive score from constants in `src/domain/priorityWeights.ts`, and `/today` shows the top 10 with a one-line reason and score breakdown:

- **SLA urgency:** overdue orders start at `40 + 15 × working days overdue`; orders due within 5 working days ramp up `(6 − days until due) × 8`.
- **`neededBy` pressure:** past `neededBy` adds `30 + 10 × working days past`; within 5 working days adds `(6 − days until) × 5`.
- **Stage quick-win bonus:** `ISSUED` +18, `SUBMITTED` +8, `DOCS_CHECKED` +4, `RECEIVED` +0, finishing near-complete orders first.
- **Holds:** fresh holds (< 5 working days) are skipped so morning slots aren't wasted; stale holds (5+ working days) resurface with 0 stage bonus to chase them.

**Where it picks badly:** a `SUBMITTED` order waiting on a government authority can rank high even when ops has nothing to do at 9 am, while a duplicate pair (`PT-1007`/`PT-1008`) takes two of ten slots.

**What I'd ask the ops lead:** which stages are actually actionable in-house, how often customers miss `neededBy` versus SLA, and whether customer-caused holds should pause the SLA clock.

## New tool: Prisma

Prisma (v6 with SQLite) was chosen as the new tool for this task. Key details in this repo:

- Schema in [`prisma/schema.prisma`](prisma/schema.prisma), migration committed under `prisma/migrations/`, and seed script in [`prisma/seed.ts`](prisma/seed.ts).
- Calendar dates and enum-like fields are stored as `String` (SQLite has no native enum type, and `DateTime` shifts calendar dates across timezones); values are validated at the boundary with Zod.
- Non-obvious patterns commented inline: `globalThis` singleton in `src/server/db.ts`, interactive `$transaction` with conditional `updateMany` in `src/server/orders.ts`, and batch `$transaction([...])` in `prisma/seed.ts`.

- **How I learned it:** _[TODO: personalise honestly — e.g. which docs/guides you read and how you tested migrations locally]_
- **One thing that confused me:** _[TODO: personalise honestly — e.g. Prisma 6 vs 7 config warning, `update` vs `updateMany` for conditional writes, or `DateTime` vs `YYYY-MM-DD` strings]_

## How AI was used

- **What AI did:** _[TODO: fill in honestly before submitting — e.g. scaffolded structure, implemented domain/API/UI/tests, drafted README]_
- **What I checked:** _[TODO: fill in honestly — e.g. verified working-day math by hand, ran tests across timezones, clicked through every UI flow and API error case]_
- **One thing it got wrong or I changed:** _[TODO: fill in honestly — e.g. see `NOTES.md` "Mistakes and corrections", such as changing rule violations from HTTP 409 to 422 and fixing invalid JSON error handling]_

## What is unfinished, what comes next, and time spent

**Known gaps / next steps:**

- No authentication or roles (typed name in `localStorage` only, as allowed by the brief).
- In-memory rate limiter resets on restart and only works for a single process (would move to Redis in production).
- Filtering/sorting on the ops list happens in memory after computing derived SLA statuses (fine for hundreds of orders; at scale, persist `dueDate` and index/filter in SQL).
- No UI action yet to dismiss a flagged duplicate pair as "not a duplicate", or to filter by service/customer search.
- Held orders keep counting against the SLA; adding a hold-type field (customer vs authority vs internal) would let the ops team distinguish pauses cleanly.
- `package.json#prisma.seed` triggers a Prisma 6.19 deprecation warning pointing to Prisma 7's `prisma.config.ts`; kept here so `.env` loads zero-config without an extra `dotenv` dependency.
- `npm audit` reports advisories for older major versions (Next 14 / Zod 3) chosen for stability while learning; upgrade before deploying publicly.

**Time spent:** _[TODO: e.g. ~5.5 hours total]_
