# WARRIOR FIT — Train. Track. Grow.

Commercial Gym Management & Pro Shop POS Web Application.

## Repository Structure

- `frontend/` — React + Vite + TypeScript + Tailwind CSS + shadcn/ui PWA application
- `supabase/` — Supabase CLI configuration, PostgreSQL migrations, RLS/Storage policies, transactional RPCs, and seed data

## Getting Started

```powershell
cd frontend
npm install
npm run dev
```

Configure `frontend/.env` (see `frontend/.env.example`) with `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY`.

## Verification Commands (inside `frontend/`)

- `npm test` — Run unit tests (Vitest)
- `npm run lint` — Run linter (`oxlint`)
- `npm run build` — Type-check (`tsc -b`) and build production bundle + PWA service worker
