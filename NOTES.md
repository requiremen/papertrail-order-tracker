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

- **Dates are `YYYY-MM-DD` strings end to end** (JSON, domain, DB). Prisma's
  `DateTime` is a UTC instant, and the machine runs at +05:30, so a date stored
  as midnight could read back as the previous or next day. Strings avoid that and
  still compare correctly with `<`. Arithmetic uses `Date.UTC` day numbers only.
  Tests pass under `TZ=Asia/Kolkata`, `America/Los_Angeles` and `Pacific/Kiritimati`.
- **Day counting**: "Day 1 is the first working day after receivedOn" means the
  received day never counts, even if it is a working day. An order received on
  Saturday or Sunday has Monday as day 1. Public holidays are ignored, so
  25 Dec and 1 Jan count as working days (this makes PT-1001 due 2027-01-07).
- **At risk** = not late, not delivered, and 0, 1 or 2 *working* days until due.
  From a Friday, the next Tuesday is +2 working days, so it is at risk.
- **Held orders and the SLA**: the clock keeps running during a hold. The brief's
  definition of late has no exception for holds, the customer is still waiting,
  and hiding late orders behind "on hold" is the problem the ops team has today.
  So the list shows an "On hold" badge *next to* the SLA badge (Late / At risk /
  On track), and the late filter includes held orders. (The customer page and
  Today's 10 treat holds differently; see below.)
- **MOVE carries the target stage** (`{ type: "MOVE", toStage: "ISSUED" }`), not
  a bare "advance". The server checks it is exactly the next stage. This makes
  "skip" and "step back" real, rejectable requests, and a double click (or two
  staff clicking at once) fails the second time instead of skipping a stage.
- **Conditional update** inside the transaction (`updateMany where stage =
  <stage we read>`). SQLite serialises writes anyway, but this keeps the rule
  correct if we moved to Postgres, where two transactions can read the same row.
- **Resume sets `stageSince` to today**: the order re-enters its old stage today.
  The original stageSince is not stored, and restoring it would make "days in
  stage" misleading.
- **Editing a hold reason** is its own action (`SET_HOLD_REASON`), allowed only
  while on hold, and it does not restart the hold (stageSince unchanged).
- **PT-1009 (on hold, no reason)**: imported as-is and flagged "Hold reason
  missing". "Require a reason on next edit" is implemented as: Resume is rejected
  (server and UI) until someone records the reason with "Add hold reason". The
  UI offers that button instead of an enabled Resume. Moving is already blocked
  by the hold.
- **History rows**: one row per changed field (`stage`, `holdReason`) with
  from/to values, the action name, actor and timestamp. `heldFrom` is not logged
  separately because it always equals the "from" of the stage change into
  ON_HOLD. Append-only is enforced by the code: only `create` is ever called,
  and no route updates or deletes history. The seed script is the one exception
  (it resets demo data).
- **History timestamps use the real clock** (DB default `now()`), not TODAY.
  They record when a change really happened; TODAY is a business-date setting.
  So in the demo, history says Dec 2026 while TODAY is 11 Jan 2027. Business
  dates written by actions (`stageSince`) do use TODAY.
- **HTTP codes**: 400 = malformed input (Zod), 404 = unknown order, 422 = a
  business rule rejected the change, 409 = someone else changed it first.
- **Zod checks shape, the domain checks rules.** For example, the API accepts an
  empty `reason` string and lets the domain reject it, so the "reason required"
  rule exists in exactly one place.
- **Enum-like columns are `String`** in Prisma because SQLite has no enum type;
  values are validated by Zod on the way in and parsed on the way out
  (`toDomainOrder`) so bad data fails loudly.
- **Reference as primary key** (`reference String @id`). It is the business key
  used everywhere; a separate numeric id would add a concept for no benefit here.
- **Duplicates** (PT-1007 / PT-1008): same normalised email + same service + same
  received date. Computed when listing, not stored, so new duplicates are caught
  too. Both orders stay; the ops list shows "Possible duplicate of …". The
  customer might genuinely have ordered twice, and deleting an order is not a
  decision code should make. Next step would be a "not a duplicate" dismissal.
- **Seed validation**: problems are "errors" (row skipped: invalid shape,
  repeated reference, on hold with no heldFrom) or "warnings" (imported with a fix
  or flag: email normalised, missing hold reason, neededBy before due date,
  possible duplicate). The seed prints a table and never crashes on bad rows.
- **neededBy** is kept separate from the SLA due date and both are shown. When
  neededBy is before the due date the list flags it.
- **Ops list sort**: open orders by due date (most overdue first), delivered last.
- **Customer email** is stored lowercased and trimmed, and lookups normalise the
  input the same way. Lowercasing the local part is technically not RFC-correct
  but matches how every real provider behaves.
- **`.env` is committed** with only `DATABASE_URL` (no secrets) so setup needs
  no copying of example files.
- Kept `package.json#prisma.seed` even though Prisma 6.19 warns it is deprecated.
  The replacement, `prisma.config.ts`, stops Prisma from loading `.env`
  automatically, which would add a dotenv step. Worth revisiting with Prisma 7.
- **Customer status page (`/track`, `POST /api/track`)**:
  - Uses `POST` so email addresses stay out of URLs, browser history and access logs.
  - Unknown reference and wrong email return the identical generic error string
    (`CUSTOMER_LOOKUP_ERROR`, HTTP 404) and format checks (like `PT-\d+`) are skipped
    so callers cannot enumerate valid references.
  - Projects orders onto `CustomerOrderView`, which omits customer name, email,
    internal `holdReason`, staff names, history, `neededBy`, duplicate flags and SLA
    jargon. Held orders show a generic "waiting on something from you or an authority"
    message plus `SUPPORT_EMAIL`.
  - When an open order is past its original due date, customers see an updated
    estimate (`today + 2 working days`) rather than a date in the past.
  - In-memory fixed-window IP rate limiter (10 lookups / 60s) with explicit `nowMs`
    parameter so unit tests don't need fake timers.
- **Today's 10 (`/today`, `GET /api/today`)**:
  - All weights live in `src/domain/priorityWeights.ts` as plain constants.
  - Additive score: SLA urgency (overdue base + per-day, or due-soon ramp within
    5 working days) + `neededBy` pressure (past or within 5 working days) + stage
    quick-win bonus (`ISSUED` +18, `SUBMITTED` +8, `DOCS_CHECKED` +4, `RECEIVED` 0).
  - Delivered orders are excluded. Fresh holds (< 5 working days) are skipped so
    morning slots aren't spent chasing waits that just started; stale holds (>= 5
    working days) resurface with 0 stage bonus so they get unblocked first.
  - Each pick includes a deterministic one-line reason built from the active signals,
    and ties break on earlier SLA due date then reference.

## Unsure about

- Whether holds should pause the SLA clock. I chose "no" (see above); if the ops
  lead says holds caused by the customer should pause it, `slaStatus` is the one
  function to change.
- `npm audit` flags advisories for Next 14 and Zod 3. I chose these well-known
  majors over the newest ones (Next 16, Zod 4) for stability while learning.
  For a hosted version I would upgrade first.

## Mistakes and corrections

- First version mapped every rule violation to 409. An empty hold reason is not
  a "conflict", so rule violations are now 422 and 409 is reserved for
  concurrent edits.
- Invalid JSON produced the unhelpful error "Required"; `readJson` now returns
  null so Zod says "Expected object, received null".
- The import validator originally used `findIndex` with optional chaining to find
  each duplicate's row number. Replaced with a simple reference → row map.
