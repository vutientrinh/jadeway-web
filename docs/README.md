# Web frontend docs

Done: [`DONE.md`](DONE.md). How the code works: [`HOW-IT-WORKS.md`](HOW-IT-WORKS.md). Run it: [`../README.md`](../README.md).
Specs: `docs/product/screens-web.md`, `docs/design/DESIGN.md`, `docs/product/api/`.

## To do

| # | Task | Notes |
| --- | --- | --- |
| 1 | Check the navigation (TASK-034) | Browser check at 375 / 769 / 1024 / 1920 px, light theme, shopper and seller roles |
| 2 | Shopper account hub + `/me` sub-routes (TASK-035) | Notifications and help pages already exist |
| 3 | Motion system (TASK-030) | Web + app; DESIGN says 400–900 ms for success motion |
| 4 | i18n en + vi (TASK-031) | Waiting for your decisions D1–D5; see `docs/i18n/` |
| 5 | Back office by role (TASK-033) | Finance, support and other roles see only their modules |
| 6 | Missing screens from the audit (TASK-038) | Money-out slice (withdraw, payouts) waits for your decision |
| 7 | Seller portal leftovers (TASK-036) | DataTable chips on mobile, low-stock and compare-at mocks |
| 8 | Join the real backend | Needs backend auth first; then switch endpoints with `VITE_MOCK=0` |

## Working rules

- Per feature: finish, add 3–5 lines to `DONE.md`, tick it here.
- Delete one-off plans when done (the `PLAN.md` files under `src/features/` were folded into `DONE.md` and removed).
- Money is a decimal string, never a float. Tokens only in `src/index.css`.
