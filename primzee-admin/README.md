# PRIMZEE Admin

Staff back office for PRIMZEE: React 19 + Vite + TypeScript (strict), Ant Design 6, TanStack Query, React Router.
API types are generated from `../primzee-api/openapi.yaml` (`npm run api:types`), never written by hand.

## Run locally

1. Start the API (see `../primzee-api/README.md`) and seed it: `uv run python manage.py seed_demo`.
   That prints two local staff sign-ins (DEBUG only):
   - `admin@example.com` (Super Admin)
   - `support@example.com` (Customer Support, read-mostly)
2. `cp .env.example .env.local` (only if the API isn't on `http://localhost:8000`)
3. `npm install && npm run dev` → http://localhost:5173 (the API's CORS list expects this port)

## Checks (same as CI)

`npm run format:check && npm run lint && npm run typecheck && npm run build && npm run test:e2e`

E2E runs against the dev server, so React and antd warnings fail the tests, and runs axe on each screen.

## Sections

Shown only to roles that have the permission (the API enforces it as well):

| Section   | Permission                                  | Notes                                           |
| --------- | ------------------------------------------- | ----------------------------------------------- |
| Dashboard | `dashboard.view`                            | Revenue only with `reports.finance`             |
| Orders    | `orders.view`, actions need `orders.update` | Pack picks a lot per box (first-expiring first) |
