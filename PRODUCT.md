# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users

The UI names roles, never family relationships. Several people can hold each role; their names come from the users table.

- **Administrador**: the owners and family. Full access: menu and prices, cash close review, reports and users, and they can also take orders at the SAT. Reviews from anywhere, mainly on a computer, with a phone for quick checks and sometimes a tablet. Not necessarily technical.
- **Cajero**: every other person is an employee with the cashier role: orders, tabs, payments, kitchen queue, cash drawer and cash session. Works standing at a 15" touchscreen all-in-one (SAT N150), in a rush at peak hours (lunch and evening), often with busy or greasy hands, in a noisy room. An order must take as few taps as possible.
- **Kitchen**: reads printed tickets per round from a distance and in a hurry, so ticket text must be large and scannable. No kitchen screen yet.

## Product Purpose

A custom point of sale for Buenas y Santas, comidas rápidas, built to match how the owners actually run the restaurant instead of adapting to an off-the-shelf POS. It is the first step in digitalizing the business and replaces work done by hand: taking orders, kitchen tickets, payments and the daily cash close. Success means the restaurant uses it every day, the cash close reconciles, and an administrador can check the day from anywhere.

## Positioning

Built by the family for one restaurant: the flows (takeaway paid up front, tabs per table with rounds, voids with reasons, cash drawer openings tied to a record) mirror how this restaurant works, and the developer is also the support team, so reliability and simplicity outrank features.

## Operating Context

- The business is Buenas y Santas, comidas rápidas. A separate charcutería business under the same brand is out of scope for now.
- One location, one cashier station; two 80 mm network thermal printers (kitchen and cashier) and a cash drawer on the cashier printer, driven by a local print agent.
- Cloud web app (Supabase) as the source of truth; an internet outage falls back to paper in M1, with an offline mode planned for M2.
- Daily rituals: open the cash session with the opening cash, take orders all day, count the drawer and close the session; an administrador reviews the close afterwards.
- UI language Spanish (es-CO); currency COP with no decimals; times shown in America/Bogota.

## Capabilities and Constraints

- M1 scope: menu with categories, products and simple modifiers; takeaway and dine-in tabs; line and order voids with reasons; kitchen queue per round ("en cocina" / "entregado"); kitchen tickets and receipts; payments by cash, card, Nequi and Daviplata, mixed allowed, exact total; cash drawer access with preset reasons; cash session and close with movements and a void summary; admin views from anywhere; PIN login at the SAT for both roles, email and password for administradores outside the SAT.
- Admin screens are responsive: designed at 1440 px, fully usable on a tablet, and on a phone the daily summary, cash closes and close review must read well. Editing the menu on a phone is nice to have, not required.
- Out of scope for now: electronic invoicing (DIAN), card terminal integration, delivery, discounts, courtesies, tips, split bill, multiple locations, inventory, expenses, monthly close, kitchen display screen.
- Sales, payments and cash records are append-only; corrections are new records.
- Prices in the design are examples; real data comes from the database.
- Terminology the UI uses: pedido, mesa, ronda, para llevar, cobrar, anular, cajón, caja abierta, cierre de caja, vueltas, faltan / sobran.

## Brand Commitments

- Name: Buenas y Santas. Identity: deep green, mustard and wine; the fedora hat; a geometric pattern used only on the PIN screen. Logos in `apps/web/public/brand/`.
- Design source of truth: `DESIGN.md` at the repo root, with screen exports in `docs/design/screens/`.
- Voice: plain, calm Spanish in sentence case; every disabled action says why.

## Evidence on Hand

- Ten final design screens (PNG plus an HTML export) in `docs/design/screens/`.
- A local seed with a sample menu (`supabase/seed.sql`); the real menu is not loaded yet.
- No real sales data, testimonials or metrics yet; do not invent any.

## Product Principles

- A boring, reliable tool the restaurant uses every day beats a complete one that never ships; when in doubt, cut scope.
- Money is the product: amounts are always exact, visible and reconciled.
- Never lose an order or a payment: retries are safe and printing never blocks a sale.
- Say what is missing: no silent failure, no unexplained disabled action.
- Touch first for long shifts: large targets, calm screens.

## Accessibility & Inclusion

- Text contrast at least 4.5:1 and touch targets at least 44 px (from DESIGN.md).
- Respect reduced motion (from DESIGN.md).
- Administradores are not necessarily technical: admin screens use plain words.
