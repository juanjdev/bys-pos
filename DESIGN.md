# Buenas y Santas POS: design spec

The visual source of truth is the design canvas (exported to `docs/design/screens/` as PNG and HTML, one file per screen). This document turns it into rules. When the PNGs and this file disagree, ask.

All prices and figures in the screens are examples. Real menu data comes from the admin.

## Principles

- Calm, professional, minimal. A tool people use 10 hours a day: nothing loud, nothing decorative that doesn't carry information.
- The brand carries the personality: deep green, mustard and wine from the Buenas y Santas identity, the fedora hat, the geometric pattern (only on the PIN screen).
- Touch first: 58 px for a screen's primary call to action (Cobrar, Confirmar pago, Cerrar caja, Abrir caja) and for footer action pairs (Agregar ronda next to Cobrar mesa); 52 px for dialog actions and payment keypad keys; 64 px for PIN keys; 44 px for header actions (Abrir mesa, Exportar Excel) and as the minimum for everything else. No hover-only affordances.
- Always say what's missing. A disabled button never appears without a line that explains why.
- Numbers are the product: money is large, bold and tabular.

### Not allowed (anti-slop)

- No gradients, glassmorphism, glow, neon, or decorative blur.
- No emoji anywhere (UI, logs, toasts).
- No colored left-border cards.
- No generic SaaS illustrations, no stock "empty state" art.
- No drop shadows on cards. Cards are white with a 1 px warm border. Shadows only on modals and on the selected segment of a segmented control.
- No more than one primary (filled green) button per view area.
- No Title Case. Sentence case in Spanish ("Cobrar mesa", not "Cobrar Mesa").
- No truncated text. If it doesn't fit, the layout changes.

## Colors

| Token | Hex | Use |
|---|---|---|
| brand-900 | #0D433C | Rail and sidebar background, primary buttons, selected states |
| brand-600 | #26644F | Positive money, links, toggles on |
| brand-50 | #E4EEEA | Secondary "+" buttons, selected tint, info notes |
| mustard-500 | #B8951C | Accent: active nav dot, avatars, badges, warnings |
| mustard-50 | #F5EDD3 | Warning backgrounds, change ("Vueltas") callout |
| mustard-ink | #5E4B0E | Text on mustard-50 |
| wine-700 | #6C1417 | Danger, voids, shortages, late timers |
| wine-50 | #F4E4E2 | Danger backgrounds |
| ochre-600 | #9C7725 | Empanadas category |
| ochre-50 | #F1E6D2 | Empanadas tile tint |
| ochre-ink | #6E5418 | Empanadas tile icon |
| info-500 | #3F7FA6 | Nequi, Bebidas category |
| info-50 | #E2ECF1 | Bebidas tile tint |
| info-ink | #2C5974 | Bebidas tile icon |
| success-500 | #2E8B57 | Status dots (connected, open) |
| success-50 | #E3EFE8 | Success chips ("Cuadrada", "Entregado") |
| ink | #17201E | Primary text |
| muted | #5B6763 | Secondary text (passes 4.5:1 on white and on bg) |
| bg | #F6F4EE | App background (warm off-white) |
| surface | #FFFFFF | Cards, panels |
| surface-2 | #F3F1EA | Keypad keys, quiet fills |
| line | #E6E2D9 | Card and input borders |
| line-soft | #EFECE4 | Dividers inside cards |
| on-dark-muted | #C9DAD4 | Inactive text on the green rail |

Category colors: Hamburguesas mustard-500, Empanadas ochre-600, Perros wine-700, Arepas y más brand-600, Bebidas info-500. Category tiles use the light tint of the color with a dark ink for the icon: Hamburguesas mustard-50 / mustard-ink, Empanadas ochre-50 / ochre-ink, Perros wine-50 / wine-700, Arepas y más brand-50 / brand-600, Bebidas info-50 / info-ink. Every icon color must pass 4.5:1 on its tint (mustard-500 and info-500 fail as icon colors, so they are used only for dots and chips).

Categories come from the database, so the color and icon map is keyed by category with an explicit neutral default: an unknown category gets a neutral gray tint and a generic food icon, never another category's color or icon.

Status semantics: ok = success, warning = mustard, late/danger = wine. Kitchen timers: under 10 min ok, 10 to 15 warning, over 15 late (filled wine chip, white text).

## Typography

- Family: Plus Jakarta Sans (400, 500, 600, 700, 800), self-hosted via next/font.
- `font-variant-numeric: tabular-nums` on every number (money, quantities, times).
- Scale: 11 (rail labels only), 12, 13, 14, 15 (body and list items), 17, 20, 22, 24 (screen titles), 26, 28 to 30 (totals), 38 to 40 (payment total).
- Weights: 600 for labels and list items, 700 for titles and money, 800 for big totals. Titles use letter-spacing -0.02em.
- Money format: "$ 55.000" (space after the sign, dot thousands, no decimals). Negative: "− $ 2.000" with a real minus sign.
- Time format: "11:42 a. m.". Dates: "Martes 22 de diciembre".

## Spacing, radius, size

- Spacing on a 4 px base; common gaps 6, 8, 10, 12, 14, 16, 18, 20, 24.
- Radius: 10 (small keys), 12 (buttons, inputs, chips that are buttons), 14 (primary buttons), 16 to 18 (cards), 20 to 24 (big panels, modals), pill for status chips.
- Cashier frame: 1366x768. Must also work at 1024x768 (SAT screen to confirm): product grid goes 4 → 3 columns, cart panel 372 → 320 px, header chips collapse into one status chip.
- Admin frame: 1440x900, sidebar 244 px. Admin screens are responsive: fully usable on a tablet, and on a phone the daily summary, cash closes and close review must read well (quick checks). Menu editing on a phone is nice to have, not required.

## Layout

- Cashier: 84 px green rail (logo hat, Caja, Mesas, Cocina, Arqueo, avatar, Salir), content area, right panel 372 to 420 px for the current order or detail.
- Admin: 244 px green sidebar with the white wordmark, nav items with a small dot (mustard when active), user card at the bottom.
- Icons: lucide-react at stroke 1.75 for UI. Food category icons (burger, hot dog, empanada) are custom SVG components in the same stroke style.

## Components (build these first, on shadcn/ui)

Button (primary, outline, ghost, danger-text, danger, sizes 44/52/58), segmented control (equal split, as in the cart's Para llevar / Mesa, or hug content, as in the admin's Hoy / Semana / Mes), status chip (ok, warning, danger, neutral), status dot pill, product tile (icon tile, name up to 2 lines, price, quantity badge), cart line (name, modifiers, stepper, line total), qty stepper (44 px buttons), keypad (numbers, 000, backspace), quick cash buttons, KPI card, card section with title, data table, toggle switch, modal dialog, alert banner, category chip with color dot, avatar initials.

Component rules:

- danger-text (wine text, no fill) is for low-stakes removal such as "Quitar" and "Vaciar". danger (filled wine-700, white text) confirms a destructive action inside a dialog, such as "Anular pedido".
- Selected category chip: solid brand-900 with white text, keeping the category color dot (same as "Todo").
- Selected quick-cash button: 2 px brand-900 border, brand-50 fill, brand-900 text.
- Keypads never produce leading zeros: on an empty or zero value, "0" and "000" do nothing. The table-number keypad has no "000" key.

## Screens

1. PIN: brand panel with the geometric pattern, cashier picker, 4 dots, keypad, status line.
2. Nuevo pedido: categories with color dots, 4-column product grid, cart with merged lines and modifiers, takeaway/table toggle, big "Cobrar $ X".
3. Cobrar: total and progress, 4 payment methods, registered payments list, cash received with quick bills, keypad, change ("Vueltas") callout, explicit hint text.
4. Cuentas abiertas: table cards with total, time open and round status; detail panel with rounds, line voids (strikethrough plus reason), "Agregar ronda" and "Cobrar mesa".
5. Cocina: one card per round, timer chip by threshold, items with modifiers, print status with reprint, "Entregado".
6. Cierre de caja: open-tab warning, expected cash breakdown, other methods, movements and drawer openings, count by denomination, counted vs expected, "Faltan / Sobran", "Cerrar caja".
7. Abrir cajón: modal with reason presets, amount keypad when the reason moves money, optional note.
8. Admin resumen: period toggle, Excel export, KPIs, sales by hour, payment mix, top products, last closes with status.
9. Admin revisar cierre: KPIs with difference highlighted, sales by method, movements, drawer openings, voids, review note and "Marcar como revisado".
10. Admin menú y precios: product table with category, price, extras and availability toggle; edit panel with extras and removable ingredients; note that price changes only affect new orders.

## Motion

Subtle and fast. Motion explains a change, never decorates.

- Durations 120 to 220 ms, ease-out for entering, ease-in for leaving. No bounces or springs with overshoot.
- Tap feedback: scale 0.97 on press for tiles and buttons.
- Cart: a new line slides and fades in (8 px), quantity changes animate the number, totals count briefly.
- Panels and modals: fade plus 8 px rise. Toasts slide from the top right.
- Everything respects `prefers-reduced-motion` (no movement, instant state).
