# Restaurant ERP API – V7 scaffold

A development scaffold for a multi-tenant restaurant ERP API (Node.js / Express / PostgreSQL). It is **not production-ready**.

## Requirements
- Node.js 20+ recommended
- PostgreSQL 15+

## Setup
1. Copy `.env.example` to `.env` and configure `DATABASE_URL`, `JWT_SECRET` (long random secret), and `CORS_ORIGIN`.
2. Create the PostgreSQL database.
3. Apply the migration: `psql "$DATABASE_URL" -f db/migrations/001_core.sql`
4. For initial tenant/branch/admin bootstrap, add these variables to `.env`: `RESTAURANT_NAME`, `RESTAURANT_SLUG`, `BRANCH_NAME`, `BRANCH_CODE`, `ADMIN_EMAIL`, `ADMIN_PASSWORD` (12+ characters), optional `ADMIN_NAME`.
5. Run `npm install`, then `node scripts/bootstrap.js`. Bootstrap is intended to be run once per empty database/tenant setup; no idempotent duplicate creation is attempted.
6. Remove bootstrap credentials from the environment after use.
7. Start with `npm start`; health check at `/api/health`.

## Endpoints
- `POST /api/auth/login` – body `{ restaurant_slug, email, password }`
- `GET /api/branches` – authenticated; lists branches assigned to user
- `POST /api/branches` – bearer token; `branch_id` scope is required in body/query for permission middleware in this scaffold (see limitations)
- `GET /api/orders?branch_id=<uuid>` – authenticated, branch membership check
- `POST /api/orders` – authenticated, permission check; body `{ branch_id, order_type, items:[{menu_item_id,quantity,unit_price,note}] }`
- `GET /api/health`

## Important limitations before deployment
- No formal migration runner, automated tests, password-reset flow, throttling, lockout, audit log, or refresh-token revocation.
- No tenant-safe RLS configured; application-level scoping is not sufficient alone for production.
- Order pricing is supplied by the client and must be replaced with server-side menu price resolution. Taxes, service, payments, inventory, KDS, modifiers, and transactional outbox are not implemented.
- Review role/permission model, branch creation permissions, error handling, logging, CORS, and schema before deployment. Use HTTPS, secret management, backups, monitoring, and security testing.
