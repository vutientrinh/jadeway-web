# Web frontend — what is done

> Updated 2026-12-05, from `team/board.md` and the git log. Open work: [`README.md`](README.md).
> Everything runs on a **mock API** (MSW). Stack: React 19, TypeScript, Vite, TanStack Query, Tailwind v4 + shadcn/ui.

| Area | Delivered |
| --- | --- |
| Scaffold (TASK-005) | Vite + React + TS, router, TanStack Query, generated API client, MSW mocks, Vitest |
| Full site on mock (TASK-012, 013) | Shell, payments/orders/customers screens, UI/UX upgrade, `/lab` prototypes |
| P1 banking (TASK-014) | Shopper auth + OTP, wallet (top-up, send, statement), bank-sim console, admin ledger / wallets / audit |
| P2 marketplace (TASK-015..018) | Commerce core (types, hooks, mock), storefront W-10..W-20 (home, search, category, product, shop, cart, checkout, pay, orders), seller portal, admin marketplace screens |
| Shopper UX (TASK-020, 025) | Shop / cart / orders findings fixed; seller product form, account management, checkout layout |
| Brand + taste (TASK-026, 029) | Jadeway brand tokens, `ui-taste` pass on every screen, logo, imagery and illustrations |
| Layout + theme (TASK-028) | Page-layout system, light / dark theme switch |
| Navigation (TASK-034) | Shopper header, Categories mega menu / sheet, tabs, bell, avatar menu, footer |
| Seller alignment (TASK-036) | Seller portal UI alignment and bug fixes |
| UX cleanup (TASK-037) | Account Security / Address tabs, admin Ctrl K hint, theme popup |
| Help, legal, notifications (TASK-039) | `/help`, legal pages, footer links, `/notifications`, shopper 404 |
| Controls v3 (TASK-047..049) | Shared `Button`/`IconButton`/fields/`SegmentedControl` with sliding pill, menus that follow their trigger's theme, soft focus shadow, table rows open on click; every screen migrated, lint rule bans hand-made controls; `/dev/controls` preview; real mock product names; refund validation hotfix |
| Returns (TASK-040) | Returns and disputes for shopper (W-21/22), seller (S-08) and admin (A-16); contract in `docs/product/api/p3-returns.md` |

Tests: 364 green (48 files), run 2026-12-09. Lint (0 warnings), tsc and build clean.

Note: on the board TASK-039 and TASK-040 still read IN_PROGRESS, but their work is merged (PR #3).
