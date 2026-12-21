# 0001: Cloud-first web app with a local print agent

- Status: accepted
- Date: 2026-12-21

## Context

Buenas y Santas needs a POS for a single restaurant: a cashier at a SAT N150 all-in-one touchscreen, two Ethernet thermal printers (kitchen and cashier, with the cash drawer on the cashier printer), and an owner who wants to manage the business from home. One developer builds and supports it as a side project, so maintainability matters more than features.

The open question was how to handle the internet going down. Two constraints shaped the answer:

- A browser cannot open raw TCP sockets, so a web page alone cannot send ESC/POS to `printer:9100`. Some local process is needed for printing no matter what.
- The owner and the developer both need remote access: the owner for reports, closes and menu changes, the developer for support.

## Options considered

1. **PWA with a local queue.** Orders written to IndexedDB and synced when the connection returns, plus a separate print agent (QZ Tray, which needs a signing certificate for silent printing, or a custom one). Two local moving parts, business data in browser storage that can be evicted and is hard to back up, and one sync path per device.
2. **Local server on the cashier PC.** A Node service with SQLite as the source of truth that serves the UI, prints, and syncs to the cloud through an outbox. Fully offline-capable, but it makes the developer responsible for a local database, its backups, its sync and its upgrades on a machine they can only reach remotely, and remote access for the owner depends on that sync working.
3. **Cloud-first web app with a local print agent.** One Next.js app on Supabase serves both the cashier and the owner. The only local component is a small print agent that receives print jobs through Supabase Realtime and prints over TCP 9100. An offline fallback is added later through the same agent.

## Decision

Option 3: a cloud-first web app with a local print agent.

- Next.js (App Router, TypeScript) with Tailwind + shadcn/ui, one app for the cashier and the admin.
- Supabase (Postgres, Auth, Realtime) as the single source of truth. Writes go through Postgres functions that validate input; RLS on every table.
- A Node 26 print agent on the SAT: subscribes to print jobs (Realtime, with polling after reconnecting), claims each job atomically, prints, and reports status and a heartbeat back.
- An offline fallback (M2) through the print agent, with a durable local queue on disk.

The local server (option 2) was dropped after weighing it: maintainability and remote access, for the owner and for the developer, matter more than full offline-first operation. A cloud database removes local data management from the restaurant, gives the owner live data from home without a sync layer in between, and keeps the code on the SAT down to one small, mostly stateless service. Power outages are covered by a UPS, which leaves internet outages as the only gap, and that is what M2 addresses.

## Consequences

- **M1 needs internet to take orders and payments.** During an outage the restaurant uses a paper fallback (comanda pad) and enters orders afterwards. The print agent logs every connectivity loss and recovery from day one, so the real need for M2 is measured, not guessed.
- **M1 must not block M2.** Client-generated UUIDv7 IDs and idempotent inserts; append-only orders, rounds, lines, voids and payments with price snapshots; order numbers that don't depend on a single cloud sequence (offline orders get their own series); and a data-source interface in the cashier UI that can be swapped between the cloud and the local agent.
- **Printing is decoupled from sales.** A failed print never blocks an order or payment. Jobs retry automatically only when no bytes were written; after a partial write the job is marked unknown and only a manual reprint (marked "REIMPRESIÓN") sends it again, so the kitchen never receives an order twice by accident.
- **Status reaches the UI through the cloud.** The agent writes its heartbeat and printer reachability to Supabase instead of the browser calling `localhost`, which avoids Chrome's Local Network Access prompt in M1. M2 needs that permission granted to the app's origin through a browser policy on the kiosk.
- **Security moves to the database.** The SAT signs in as its own device user and cashier PINs are checked by a database function only that device can call; the owner uses email + password with app-enforced lockout; the print agent has its own restricted user; the service-role key never leaves the server.
- **Free tiers until go-live, with caveats.** Vercel Hobby is limited to personal, non-commercial use, so production hosting (Vercel Pro or Cloudflare) is decided before go-live; the app avoids Vercel-only features so that switch is a config change. Supabase Free has no downloadable backups, so a nightly `pg_dump` runs from GitHub Actions to a bucket the developer controls, with credentials only in GitHub secrets. Upgrading either service must require no code changes.
