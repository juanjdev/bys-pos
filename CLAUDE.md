# Buenas y Santas POS

## Context

Buenas y Santas is a small fast-food restaurant (comidas rápidas) in Colombia run by my parents. This is the first step in digitalizing the business: a custom POS that also covers the back-office work my dad currently does by hand (daily cash close, monthly close, expenses, inventory).

I'm building it myself as a side project instead of buying an off-the-shelf POS (Siigo, Loggro, Alegra, etc.). The reason is fit: the software should match how my parents actually run the business, not the other way around. The trade-off is that I am also the support team, so reliability and simplicity matter more than features.

Users:
- Cajero (every employee): takes orders, manages open tabs per table, sees the kitchen queue, charges, opens the drawer, closes the cash session.
- Kitchen: receives printed tickets. No screen in M1.
- Administrador (the owners and family: my parents, my sister and me): full access, from the restaurant or from anywhere through the same web app, and can also take orders at the SAT. Not necessarily technical.
- Roles, not people: the UI never names family relationships. Several people can hold each role (administrador, cajero); names come from the users table. Product details live in `PRODUCT.md`.

UI language is Spanish (es-CO). Currency is COP, with no decimals.

## Out of scope (for now)

- Electronic invoicing / DIAN (documento equivalente electrónico POS, factura electrónica). Explicitly deferred. Don't design around it yet, but don't make choices that would make adding it later painful (keep sales and payments as immutable records).
- Card terminal integration. Card payments go through a separate datáfono; the POS only records the payment method.
- Delivery, discounts, courtesies, tips and split bill.
- Multi-location features. Only one sede for now, but every business table carries `location_id` from day one.

## Scope, deliberately small

### M1: go-live (the only thing being built now)

1. Menu: products, categories, prices, simple modifiers (e.g. "sin cebolla", extras).
2. Two order types:
   - Takeaway: paid at order time. Order, payments, kitchen ticket and receipt are created in one transaction; if the payment is invalid, nothing is created and nothing prints.
   - Dine-in: an open tab per table, paid at the end. Items can be added at any time; each addition is a new round of append-only lines and prints a kitchen ticket with only the new items ("Ronda N", table number). Only one open tab per table. The tab closes with the payment. The table is a plain number field.
3. Voids, always as new records, never edits. A correction is a void plus a new order.
   - Line void on open tabs: a cashier or admin voids a single line with a reason. The line is excluded from totals, and a kitchen ticket marked "ANULADO" prints with the item, the table and the round.
   - Order void: works on open and closed orders, takeaway and dine-in, with a required reason. It records a void for the order and a void (refund) for each of its non-voided payments.
   - Permissions: a cashier can void a closed order only while the cash session in which it was paid is still open. After that session is closed, only an admin can void it.
   - Cash effect: refunds are recorded in the current open cash session, per payment method, separate from manual cash movements. Cash refunds lower expected cash there. A closed cash close is never altered; voiding an order from an earlier session shows up as a refund in today's session. Card and transfer refunds are recorded too, but the actual refund on the datáfono or Nequi happens outside the system. A cash refund opens the drawer, recorded as a drawer opening linked to the void.
   - Kitchen: if any round of a voided order is not yet "entregado", an "ANULADO" ticket prints for those rounds.
   - Voids are highlighted in the admin views and summarized in the cash close (count, amount, by user, with reasons).
4. Kitchen queue per round: a round is "en cocina" once its ticket is sent, and the cashier marks it "entregado". Each round shows its elapsed time. The status model is extensible so a KDS can add more statuses later.
5. Kitchen tickets printed on a network thermal printer.
6. Payments: cash / card / transfer (Nequi, Daviplata). An order can be paid with several methods (e.g. part cash, part Nequi) as long as the non-voided payments add up exactly to the order total. This is not split bill. Change is computed on the cash portion only. Receipt printed, cash drawer opens when there is cash.
   - Cashier drawer access: while a cash session is open, any cashier can tap "Abrir cajón" and pick a reason with one tap: "Pago a proveedor", "Compra", "Cambio/sencillo", "Emergencia", "Otro" (optional note). Reasons that move money ("Pago a proveedor" and "Compra" out, "Cambio/sencillo" in or out) ask for the amount and record a cash movement linked to the opening, so the close reconciles. "Emergencia" and "Otro" open immediately with no amount.
   - The drawer also opens automatically when a cash session is opened, when a cash movement is recorded, and when the cashier starts the count for the close.
   - Every opening is a drawer_openings record (user, reason, note, time, linked record or movement), visible to the admin from home and listed in the cash close.
7. Cash session and close (cierre de caja), done at the restaurant because the count is physical: opening cash, cash movements (cash in / cash out with a preset reason and an optional note), sales and refunds by payment method, expected vs counted, difference, and a summary of voids. Expected cash = opening + cash sales - cash refunds + cash in - cash out. Payments and refunds need an open cash session. The admin reviews closes from home and can mark one as reviewed with a note (a new record, not an edit). The exact process with my parents is not settled yet, so keep this flow in one place and easy to change.
8. Admin from home: menu and prices, orders and open tabs, cash closes, daily sales by payment method.
9. Auth: PIN (4 digits) for cashiers at the SAT; email + password for the owner.
10. Backups and SAT setup (kiosk browser + print agent) before go-live.

### M2: offline fallback

When the internet is down, the cashier keeps working through the print agent:
- the agent holds a durable local queue on disk (not browser storage);
- the cashier UI can create orders, print kitchen tickets and receipts, and record payments through the agent;
- everything uploads automatically on reconnect (idempotent inserts) and is flagged as "created offline" in the admin views;
- the menu and hashed cashier PINs are cached from the last sync; a stale menu during an outage is acceptable;
- closing a cash session requires connectivity;
- offline order numbers use their own series so they never collide with cloud ones.

### Later (after M2)

- Expenses, inventory by recipe, monthly close.
- Kitchen display screen (KDS), visual table map.
- Multiple locations.

When in doubt, cut scope. A boring, reliable system the restaurant uses daily beats a complete system that never ships.

## Architecture principles

- Cloud-first: one web app on Supabase is the source of truth for the cashier and for the owner at home. The only local component in M1 is a small print agent on the SAT. Decision record: `docs/adr/0001-cloud-first-with-print-agent.md`.
- M1 must not block M2. These rules hold from day one:
  - IDs are UUIDv7 generated on the client; every write is idempotent. A retried or concurrent identical submit returns the existing record, never a raw database error; an id reused for something else fails with `duplicate_id`.
  - Orders, rounds, lines, line voids, order events and voids, payments, payment voids (refunds), cash movements, drawer openings, closes and close reviews are append-only. Corrections are new records, never edits. The database enforces it.
  - Order lines and modifiers snapshot product name and price at the time of sale. Changing the menu never alters past orders or closes.
  - In M1 the server checks the snapshot against the current menu. On a mismatch it fails with `menu_changed` and returns the current price and availability of every affected item, so the cashier UI can refresh the draft, show "el precio de X cambió" and let the cashier confirm without losing it. In M2, orders created offline with cached prices are accepted as-is.
  - Order numbers don't depend on a single cloud sequence: `series + seq`, unique per location and business day; offline orders in M2 use their own series.
  - The cashier UI talks to a data-source interface that can be swapped between the cloud and the local agent.
- Printing never blocks an order or payment. Print jobs are recorded with a status. Automatic retry only when no bytes were written; after a partial write the job is "unknown" and only a manual reprint sends it again. Manual reprints are marked "REIMPRESIÓN".
- A ticket counts as printed once all its bytes are flushed and the agent closes its side of the connection; the agent never waits for the printer to close. Where the printer supports it (configurable per printer), the agent queries its real-time status (DLE EOT) before sending, so "sin papel", "tapa abierta" or "fuera de línea" fail clearly instead of ending as unknown.
- The print agent logs connectivity loss and recovery (start, end, duration) from day one, so we know how often M2 is actually needed.
- Money is stored as integers (COP).
- Everything is stored in UTC and displayed in America/Bogota.

## Stack (locked)

- Next.js (App Router, TypeScript), Tailwind CSS + shadcn/ui. One app for the cashier and the admin.
- UI source of truth: `DESIGN.md` at the repo root (tokens, components, screens, motion and the "not allowed" list), with the screen exports in `docs/design/screens/` (PNG = visual target, HTML = exact values) and the logos in `apps/web/public/brand/`. Follow it strictly; when the PNGs and DESIGN.md disagree, ask. Every screen is checked with Playwright screenshots at 1366x768 and 1024x768 against its PNG, with no truncated text at either size.
- Supabase: Postgres, Auth, Realtime. Writes go through Postgres functions (RPCs) that validate input.
- Print agent: small Node 26 service on the SAT. Subscribes to print jobs via Supabase Realtime (with polling after reconnecting), sends ESC/POS over TCP 9100, reports job status and a heartbeat.
- pnpm workspaces, Vitest, zod, Supabase CLI (local stack on Docker).
- Shared pure domain logic lives in `packages/core`, written test-first.
- Database migrations live in `supabase/migrations`. Until the staging environment exists, they may be edited in place (only local databases have applied them; run `supabase db reset`). From staging on, every change is a new migration.

## Hosting and cost

Target: USD 0/month until go-live, apart from the domain.
- Vercel Hobby. Its terms limit it to personal, non-commercial use, so it is for building and testing; production hosting is decided before go-live (Vercel Pro or Cloudflare). Keep the app portable: no Vercel-only features (KV, Blob, Edge Config, Vercel Cron, `@vercel/*` SDKs). Moving hosts must be a config change, not a rewrite.
- Supabase Free. Daily use prevents the inactivity pause. Don't rely on plan-specific features; upgrading to Pro must need no code changes.
- Backups: nightly `pg_dump` with a read-only role, run by GitHub Actions on the private repo, uploaded to a bucket I control (R2 or B2), keeping 30 copies. Database credentials live only in GitHub secrets, never on the SAT.
- Paid plans are revisited before go-live; my parents decide then.

## Environments

- Development (steps 1-9) runs fully local: Supabase through the CLI on Docker, and a fake TCP printer for printing. No cloud accounts are needed to develop.
- `supabase/seed.sql` is local-only test data (a location, station/admin/agent users with local passwords, two cashiers with known PINs, a sample menu). The CLI applies it only on the local stack; it is never pushed to staging or production, and its credentials are never used anywhere else. `pnpm --filter @bys/print-agent fake-printers` runs two local fake printers (kitchen 9101, cashier 9102) that print tickets to the terminal.
- Staging: once the cashier flow works locally (around step 6), a Supabase cloud project and a Vercel Hobby project get a test deploy. The goal is to catch what doesn't show up locally (env vars, Realtime in production, the print agent connecting from another network) and to test on the real SAT as soon as it arrives.
- Production: step 10 only. Production environment, backups bucket, domain, SAT packaging and the paid plan decision.

## Accounts and secrets

- I create every cloud account and project myself (Supabase, Vercel, R2/B2, domain registrar), always with my personal account (GitHub `juanjdev`, personal email), never a corporate one. Claude guides me through it and configures the code, but never creates accounts, signs in, or runs commands that authenticate against these services on my behalf.
- Secrets (Supabase keys, database URLs, agent credentials) live only in `.env.local` files and in the hosting/CI secret stores. `.gitignore` covers `.env*` except `.env.example`.
- Every app that reads environment variables ships an `.env.example` with placeholder values documenting each variable, updated in the same change that adds the variable.
- Never print secrets in logs, test output or command output.

## Security

- RLS on every table, deny by default.
- The SAT signs in as its own device user. Cashier PINs are verified by a database function only the device can call, hashed with bcrypt and locked out after repeated failures. A PIN is never a login from the internet.
- The owner signs in with email + password, with lockout on repeated failures enforced by the app (Supabase's built-in limit is per IP only). Public sign-up is disabled. Admin route protection goes through a single guard, so MFA can be added later in one place.
- The print agent has its own restricted user: it can only read and update its location's print jobs and write heartbeats and connectivity events.
- The Supabase service-role key lives only on the server, never on the SAT.

Domain: `pos.buenasysantas.food`

## Hardware and network

- Cashier: SAT N150 all-in-one POS terminal, 15" touchscreen, 8 GB RAM, 256 GB SSD, Ethernet. Windows or Linux variant only, never Android. CPU to be confirmed on the unit. OS not decided yet.
- It runs only the browser in kiosk mode and the print agent.
- Screen: the UI targets 1024x768 and 1366x768 until the real resolution is confirmed. Touch-first, large targets, nothing that depends on hover. A USB keyboard stays at the restaurant for admin tasks that need typing.
- Printers: two 80 mm thermal printers on Ethernet (TCP 9100), kitchen and cashier. The cash drawer connects to the cashier printer via RJ11. No USB printing.
- Network: the ISP's router plus an unmanaged gigabit switch; printers on fixed IPs (DHCP reservation). Optional 4G failover.
- UPS for the SAT, router, switch and printers. Power outages are covered by hardware, not software.
- In M1, an internet outage means a paper fallback (comanda pad, entered later).

## Working rules for Claude Code

- This is a personal project on a work computer. Never use, configure or reference corporate email, accounts or credentials.
- Never change git config.
- Never commit, push, add remotes or open PRs. When a commit is appropriate, give me the git commands and I'll run them.
- Never add Claude/AI as co-author on anything.
- Code should read like a human wrote it: minimal comments, no emojis in logs or output.
- Code, identifiers and commits in English; user-facing UI text in Spanish.
- Prefer small, reviewable changes. Ask before adding a new dependency or changing the architecture.
