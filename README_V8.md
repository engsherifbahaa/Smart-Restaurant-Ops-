# Restaurant ERP V8 — POS API & Menu Workflow

Adds branch-aware menu reads, order creation using server-side prices, table availability validation, order status workflow and order event audit.

## Migration
Apply migrations in order against the PostgreSQL database:
1. `db/migrations/001_core.sql`
2. `db/migrations/002_pos_menu_workflow.sql`

## Endpoints (JWT required)
- `GET /api/menu?branch_id=<uuid>&order_type=dine_in|takeaway|delivery` — categories and active items with branch/order-type price overrides.
- `GET /api/menu/tables?branch_id=<uuid>` — table list and status.
- `GET /api/orders?branch_id=<uuid>` — recent branch orders.
- `POST /api/orders` — create order; prices are read from DB (client unit_price is ignored).
  Example body: `{ "branch_id":"...", "order_type":"dine_in", "dining_table_id":"...", "items":[{"menu_item_id":"...","quantity":2,"note":"no onions"}] }`
- `GET /api/orders/:orderId/items?branch_id=<uuid>` — order details.
- `PATCH /api/orders/:orderId/status` — update order state, audit event and release table on cancelled/closed.
  Body: `{ "branch_id":"...", "status":"sent_to_kitchen" }`

## Notes
This is a development scaffold. Status transition policy, fine-grained permissions, table management writes, modifier catalog and pricing, taxes/service fees, payment capture, inventory deduction and KDS realtime transport are not implemented yet. Run a security review and integration tests before live restaurant use.
