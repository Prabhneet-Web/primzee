# primzee-web

PRIMZEE Web (Next.js 16, App Router, Cache Components). The design is ported from the approved mockup; the rules are in `../design-system/primzee/MASTER.md`, and the screens follow `../docs/ia.md`.

```sh
cp .env.example .env.local
npm ci
npm run dev                 # needs primzee-api on :8000 (see ../primzee-api/README.md)
```

- `/en` and `/ar` (RTL) via `src/proxy.ts`; strings live in `src/app/[lang]/dictionaries/*.json` (ar is typed against en).
- Catalogue reads are `'use cache'` functions in `src/lib/catalog.ts`; client-safe helpers are in `src/lib/attributes.ts`.
- API types are generated: `npm run api:types` after the API schema changes.
- Checks (the same as CI): `npm run format:check && npm run lint && npm run typecheck && npm run build && npm run test:e2e`.
