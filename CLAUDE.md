# سیستم مدیریت حواله‌ها و واریزی‌های ریالی · نسب کارگو (trade-management) — conventions

Persian, right-to-left books for a trading office that buys from China for its customers: a customer pays
tomans in («واریزی», many bank slips with a tracking code), a «حواله» turns tomans into yuan / dirham at a
rate, and the foreign currency is paid to Chinese sellers («پرداخت ارزی»), optionally against the seller's
invoice («فاکتور»). Several staff users share one book; a role decides what each may see and change, and
everything they do is logged. Built on the architecture of `zekko-accounting` (same stack, same UI kit).

## Stack

- **Runtime / package manager:** Bun (`bun install`, `bun run …`). No npm/pnpm lockfiles.
- **Server:** plain `Bun.serve` routes (`src/server`). No HTTP framework.
  - `src/server/http.ts` — `createRouter()` with `open()` / `authed()` / `guarded(section, level)` route
    helpers, `ApiError`, `parseBody` / `parseQuery` (Zod), `requirePermission`.
  - Route modules live in `src/server/routes/*.ts` and are registered in `routes/index.ts`.
- **Client:** React 19 + React Router (declarative `<Routes>`) + TanStack Query, bundled by Bun's fullstack
  dev server (`import index from '../client/index.html'`). No Vite.
- **Styling:** Tailwind v4 via `bun-plugin-tailwind` (`bunfig.toml`). Tokens in `src/client/styles/tokens.css`,
  exposed through `@theme inline` (`bg-surface`, `text-muted`, `border-line`, `text-h1`, `shadow-m`, …).
  Tailwind's default palette and type scale are removed on purpose — use tokens or arbitrary values.
  Dark mode = `.dark` on `<html>`; never build separate dark components.
- **UI primitives:** Radix (`radix-ui`). Generic components in `src/client/ui`, domain ones in
  `src/client/components`, pages in `src/client/pages`.
- **DB:** SQLite via `bun:sqlite` + Drizzle. Schema `src/server/db/schema.ts`; migrations in `drizzle/`
  (`bun run db:generate`; hand-written ones with `bunx drizzle-kit generate --custom`), applied on boot by
  `openDb()`. The SQL is inlined at build time by the macro `src/server/db/migrations.macro.ts`; restart the
  dev server after generating a migration. DB file: `data/trade.db` (override with `DATABASE_PATH`).
- **Validation:** Zod schemas in `src/shared/schemas.ts`, shared by client and server.
- **Auth:** own session cookies (`tm_session`, httpOnly, SameSite=Lax, 30-day rolling), Argon2id via
  `Bun.password`, in-memory login rate limit, Origin check on unsafe methods. Sign-in is by **username**.
  There is no sign-up and no emailed reset: a manager creates users and sets passwords
  (`/api/users`), the first one comes from `bun run admin:create`.
- **Basic Auth / proxy / deploy:** `BASIC_AUTH_USER` + `BASIC_AUTH_PASSWORD` gate every route (`basic-auth.ts`); `TRUST_PROXY=1` reads the client IP from nginx headers; `DEPLOY.md` covers Ubuntu; the executable runs `./trade create-admin`.
- **Tests:** `bun test` (unit in `tests/unit`, API integration in `tests/api` against a real `Bun.serve` on
  an in-memory DB). No e2e suite yet.
- **Type check / format / lint:** `bun check`, `bun fmt` (110 columns, single quotes, sorted imports),
  `bun run lint` (Biome lint rules only). Run all three before committing.

## Commands

```bash
bun run dev                 # http://localhost:3100 (HMR)
bun check                   # type check
bun fmt                     # format; `bun fmt --check` in CI
bun run lint                # Biome lint rules
bun run test                # unit + API integration
bun run admin:create <username> ["name"]   # a «مدیر سیستم» user (password: ADMIN_PASSWORD or prompt)
bun run seed [--reset]      # the two sample statements + demo users (see scripts/seed.ts); --reset DELETES the DB
bun run build               # single-file executable → dist/trade (build:linux, build:js as in package.json)
```

## One organisation, many users

- There is **no tenant column**: every signed-in user reads the same customers and records. What differs is
  the role. Never add per-user filtering to a query; add a permission check to the route.
- `src/shared/permissions.ts`: sections (`customers, deposits, havalehs, payouts, invoices, suppliers,
exchangers, reports, users, activity, settings`) × levels (`none < view < edit < delete`, each includes the ones
  under it; `SECTION_LEVELS` says which levels a section has). A role stores one level per section.
- **The server is the authority:** every route is `guarded(section, level)` or checks with
  `requirePermission` / `requireSystem`. The client's `useCan()` and `visibleNav()` only hide what would be
  refused. A new route without a guard is a bug; `authed()` is for what every user may do (own profile,
  `/api/lookup`).
- `/api/lookup` and `/api/lookup/invoices` give names for pickers to every signed-in user, so someone who
  may record deposits can pick a customer without the «مشتریان» section.

### Roles (owner decision)

- **«مدیر سیستم»** (`roles.system`, `SYSTEM_ROLE_NAME`) is the technical manager: every permission, no edit
  window, the only one who defines roles (`POST/PATCH/DELETE /api/roles` call `requireSystem`), and
  **hidden from everyone who does not hold it**: its users are left out of `/api/users`, its role out of
  `/api/roles`, both answer as if they did not exist by id (404 / «نقش پیدا نشد»). It cannot be edited or
  removed. `bun run admin:create` makes one.
- **«مدیر»** is the business owner, usually not technical: an _ordinary_ role (starter: everything, users at
  «مشاهده»). The technical manager can narrow it like any other; nothing in code may special-case its name
  except the one-time upgrade in `ensureDefaults` (`OWNER_ROLE_NAME`).
- **«حسابدار»**, **«مشاهده‌گر»**: starter roles, editable.
- A non-system role with «کاربران: ثبت و ویرایش» manages ordinary users only and hands out no more than it
  has (`withinPermissions`): it can give a user only a role within its own permissions (`ROLE_ABOVE_YOU`)
  and cannot change a user who has more (`USER_ABOVE_YOU`). Nobody disables themselves or changes their own
  role; a role in use cannot be deleted; a disabled user's sessions end at once.
- **Edit window** (`roles.editWindowDays`, null = none; set in the role form by «مدیر سیستم»): N days after
  a money record was _recorded_ (`createdAt`, not its own date) the role can only look at it. Edit, delete,
  restore and adding or removing its receipts answer 403 `EDIT_WINDOW_PASSED` (`requireEditWindow` in
  `http.ts`, called in every such route of deposits, havalehs, invoices, payouts and attachments); the
  client mirrors it (`useEditLocked`, read-only forms). Recording new ones is never limited. A new route
  that changes an existing money record must call `requireEditWindow`.

## Activity log

`activity_log` is **append-only** (triggers refuse UPDATE and DELETE). `logActivity(tx, ctx, …)` in
`src/server/activity.ts` is called with the transaction handle of the change it describes, so a change and
its line are saved together. Logged: sign-in, failed sign-in, sign-out, every create / edit / delete /
restore / disable / enable, password changes, receipts attached or removed, statements issued, role and
settings changes. Nothing is removed for anyone, but a reader without «مدیر سیستم» does not see the
technical manager in it (`routes/admin.ts`): their sign-ins and the lines about their own account are left
out, and what they did in the books shows as «مدیر سیستم» without name, id or address. `summary` is one Persian sentence that reads on its own; `changes` are field diffs already
worded for display (`diffFields`, amounts with `logMoney`, dates with `logDate`: Jalali, Latin digits).
A new write route must log; an edit that changes nothing logs nothing.

## Money, dates, digits

- Money is an integer number of **minor units** plus an ISO currency code. Never floats.
- **Toman:** IRR is stored in rials and entered/shown in tomans (÷10, code «IRT» on screen); `formatAmount`,
  `parseAmount`, `formatAmountTyping` do the scaling, never divide by 10 by hand. Typed toman amounts are
  whole tomans (the API rejects odd rials). A havaleh's rate is rials per one unit of the currency (`rateRials`).
- **Balances** (`src/shared/balance.ts`) are never stored; per customer and currency:
  toman = toman deposits − toman value of **closed** havalehs; foreign = closed havalehs + cash received in
  it − payouts. Positive = the customer's credit with us («بستانکار»), negative = they owe («بدهکار»).
  The server sums them in SQL (`customerBalances` in `repo.ts`); the statement builds them from rows.
- **Havaleh:** `status` open (asked for, no effect on balances) or closed (rate and both amounts known);
  `fixedSide` says which amount was typed (`foreign`: yuan fixed, tomans follow; `toman`: the reverse).
  `havalehCounterpart` only _suggests_ the other side: the form lets it be changed (the «استار» sample drops
  the decimals of the yuan), and the stored amounts are what counts.
- **Exchanger («صراف»):** a list like the sellers' (`exchangers` table, own permission section, disabled never
  deleted, `GET/POST/PATCH /api/exchangers`, in `/api/lookup`). A deposit and a havaleh may name one
  (`exchangerId`, optional, filterable, searched); a disabled one takes no new records.
- **Seller / receiver of invoices and payouts is optional** and may be picked (`supplierId`) or typed on the spot
  (`supplierText`); a pick wins and clears the text. `supplierName` in the API is the display name (picked, else
  typed, else null; statements show «—»). A payout's invoice must agree on the seller only when both picked one.
- **Invoice:** paid = sum of live payouts pointing at it; status unpaid / partial / paid is derived. A payout's
  invoice must be live and of the same customer, supplier and currency. An invoice with payouts keeps its
  customer, supplier and currency and cannot be deleted.
- **Currencies:** the organisation's active havaleh currencies (`settings.currencies`, Settings → «ارزهای
  فعال», first = default) are what forms offer; any ISO 4217 code can be activated. A deposit in a foreign
  currency is cash received in it («دریافت نقدی»).
- Dates are ISO `YYYY-MM-DD` strings; timestamps are ISO UTC. Convert to Jalali only for display/input
  (`src/shared/format.ts`). Calendar, digits and theme are per-user settings (`useSettings()`).
- Amounts render with `<Money>` (LTR-isolated, code after the number). A balance is never colour-only:
  colour + arrow + the word.

## Business rules (enforced on the server, each covered by a test)

Customers, suppliers and users are disabled, never deleted. Deposits, havalehs, invoices, payouts and
receipts are **soft-deleted only** (`deleted_at`; triggers refuse DELETE); restore brings them back.
A disabled customer or supplier takes no new records, but existing ones can be edited and statements issued.
Money records are saved as a whole (PATCH takes the full input, same schema as POST). A record keeps the customer it was recorded for (owner decision): an edit that changes it answers 409 `CUSTOMER_FIXED`, and the forms show the customer as a fixed line. Havalehs are numbered
per customer (`seq`). Receipts («رسید»): JPEG/PNG/WebP/PDF up to 10 MB, 20 per record, stored as BLOBs in
SQLite, type sniffed from the bytes, following the permissions of the record's section. Each has an optional note (`attachments.note`, sent with the upload, edited by `PATCH /api/attachments/:id` within the edit window, logged); a record's form shows its receipts first, as a gallery, when it has any.

Profile pictures (`photos` table, `routes/photos.ts`, `<PhotoPicker>`): one per user, customer and supplier, JPEG/PNG/WebP up to 2 MB (the client shrinks it first), replaced in place and really removed. Seen by whoever may see the person (any signed-in user for users), changed by whoever may edit them; everyone changes their own; a hidden technical manager's is 404 to others. Lists carry a `photo` version used in the URL (`photoUrl`), so a new picture is never a cached one. Users, customers and suppliers each have «توضیحات» (`note`).

Comments («یادداشت‌ها», `comments` table, `routes/comments.ts`, `src/shared/comments.ts`): on a deposit, havaleh, invoice or payout, on a customer, or general (`entity_id` 0). Each has a kind (`note`, `customer` point, `task`), and a task has a status (`todo`, `doing`, `done`) that anyone who sees it may change. Anyone who may _see_ the subject may comment, past the edit window and on a locked form too, since a comment changes nothing in the books; general ones are for everyone. Only the author deletes their own (soft delete; trigger refuses DELETE). Logged, counted in the lists (`commentCount`), shown on the customer's page and listed on their own page `/notes` (`GET /api/notes`, paged by `before`; open tasks, pinned, by kind), with the pinned ones and the newest five on the dashboard; each with a link: a record opens on its customer's page via `?open=invoice-12` (`OpenRecord`). A technical manager's are named by the role to others. Each has a ⋯ menu: pin and unpin (anyone who sees it, `pinned_at`), edit its text and delete (its author; an edit sets `edited_at`).

## Statements

- `buildStatement` (`src/shared/statement.ts`) is pure: given a customer's live records and a period it
  returns the period's deposits (with running total), closed havalehs, payouts, opening and closing balances
  per currency, and — when a declared total is given — the difference to reconcile («مغایرت»).
- `tests/unit/statement.test.ts` and `tests/api/statements.test.ts` feed it the two sample statements
  (`scripts/sample-data.ts`) and expect the totals printed on them. Keep those green: they are the spec.
- **Exchanger statement** (`loadExchangerStatement` in `routes/statements.ts`, `ExchangerStatementDocument.tsx`,
  `exchangerStatementPdf`): the live deposits and havalehs of one exchanger in a period, by date and customer,
  with totals (havalehs: closed ones only). Stateless: `GET /api/exchangers/:id/statement` (preview) and
  `/statement/pdf` (logged as an export); needs «صورتحساب و گزارش‌ها» (`reports`), shown on the exchangers page.
- «خلاصهٔ واریزی‌ها به تفکیک روز» (`daily` in the result) is on by default; the statement dialog can switch it
  off per statement (`statements.daily_summary`, preview `?daily=0`).
- **Statement settings** (`src/shared/statement-settings.ts`, `settings.statement`, Settings → «صورتحساب»):
  the style (`formal` «اداری», the default, or `colorful`) is «مدیر سیستم»'s alone; the note under each table
  and the closing note need «تنظیمات سازمان: ثبت و ویرایش» (`PATCH /api/settings/statement`). An empty note
  is left out. The document's colours live in `LOOKS` in `StatementDocument.tsx`, one entry per style.
- Issuing (`POST /api/customers/:id/statements`) stores the period, declared total and note and logs it; the
  PDF (`GET /api/statements/:id/pdf`) is drawn on demand from the current records.
- PDF: React renders `src/client/components/StatementDocument.tsx` to HTML on the server and Takumi
  (WebAssembly, no browser) makes the A4 pages (`src/server/documents/`). Its stylesheet is
  `src/client/styles/document.css`, compiled by a macro that only scans the files listed there: add an
  `@source` for any new component it uses and **restart the dev server** after changing its classes.
  Page breaks: `[break-inside:avoid]`, `[break-before:page]`. The summary must fit page one for a statement
  like the samples; check a render after touching the layout.

## Copy and RTL

- **Brand (owner decision):** the system is «سیستم مدیریت حواله‌ها و واریزی‌های ریالی», built for «نسب کارگو»
  (Nasab Cargo) alone: `APP_NAME`, `BRAND_NAME`, `BRAND_LATIN`, `APP_TAGLINE` in `src/shared/copy.ts`. The logo's
  geometry is in `src/shared/logo.ts`; the app draws it with `<LogoMark>` / `<Logo>` (`src/client/ui/Logo.tsx`,
  currentColor), statements embed `logoMarkDataUri(colour)` as an image, and `src/client/favicon.svg` is made
  from `logoMarkSvg`. Change the mark there, not in copies.

- All UI copy is Persian; shared wording lives in `src/shared/copy.ts`. No English UI text.
- Terminology: «مشتری», «فروشنده» (a Chinese seller or receiver), «واریزی», «حواله» (باز / بسته شد),
  «پرداخت ارزی», «فاکتور», «صورتحساب», «مغایرت», «نقش», «لاگ فعالیت». Code: `customer`, `supplier`,
  `deposit`, `havaleh`, `payout`, `invoice`, `statement`, `role`, `activity`.
- Use logical properties (`ms-*`, `ps-*`, `start-*`, `text-start`). Latin values in inputs get `dir="ltr"`.

## Layout

- `≥ 1024px`: sidebar and modals. Below: the page header, cards instead of tables (`DataTable` does both),
  bottom sheets, and a tab bar with the first four pages the role opens plus «بیشتر».
- `Page` (`app/Shell.tsx`) is every page's frame; `RecordList` (`components/RecordLists.tsx`) is the one
  list all four money records share (filters, sums, form, delete / restore), also used inside a customer's
  page with the customer fixed.
- Forms are dialogs rendered while open (`components/forms.tsx`); they validate with the shared Zod schema
  first and show the server's field errors after.
