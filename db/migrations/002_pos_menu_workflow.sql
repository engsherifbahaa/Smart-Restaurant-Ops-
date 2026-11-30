CREATE TABLE IF NOT EXISTS menu_item_branch_prices (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), restaurant_id uuid NOT NULL, branch_id uuid NOT NULL, menu_item_id uuid NOT NULL,
 order_type text NOT NULL CHECK(order_type IN ('dine_in','takeaway','delivery')), price numeric(12,2) NOT NULL CHECK(price>=0),
 UNIQUE(branch_id,menu_item_id,order_type),
 FOREIGN KEY(restaurant_id,branch_id) REFERENCES branches(restaurant_id,id) ON DELETE CASCADE,
 FOREIGN KEY(restaurant_id,menu_item_id) REFERENCES menu_items(restaurant_id,id) ON DELETE CASCADE
);
ALTER TABLE orders ADD COLUMN IF NOT EXISTS dining_table_id uuid;
ALTER TABLE orders ADD COLUMN IF NOT EXISTS notes text;
ALTER TABLE orders ADD COLUMN IF NOT EXISTS updated_at timestamptz NOT NULL DEFAULT now();
ALTER TABLE orders ADD COLUMN IF NOT EXISTS closed_at timestamptz;
CREATE TABLE IF NOT EXISTS dining_tables (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), restaurant_id uuid NOT NULL, branch_id uuid NOT NULL, table_number text NOT NULL,
 seats int NOT NULL DEFAULT 2 CHECK(seats>0), status text NOT NULL DEFAULT 'available' CHECK(status IN ('available','occupied','reserved','disabled')),
 UNIQUE(branch_id,table_number), FOREIGN KEY(restaurant_id,branch_id) REFERENCES branches(restaurant_id,id) ON DELETE CASCADE
);
CREATE TABLE IF NOT EXISTS order_events (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), restaurant_id uuid NOT NULL, branch_id uuid NOT NULL, order_id uuid NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
 event_type text NOT NULL, old_status text, new_status text, actor_user_id uuid, details jsonb NOT NULL DEFAULT '{}', created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS order_item_modifiers (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), order_item_id uuid NOT NULL REFERENCES order_items(id) ON DELETE CASCADE,
 name text NOT NULL, price numeric(12,2) NOT NULL DEFAULT 0 CHECK(price>=0)
);
CREATE INDEX IF NOT EXISTS idx_orders_branch_status_created ON orders(branch_id,status,created_at DESC);
CREATE INDEX IF NOT EXISTS idx_menu_items_restaurant_active ON menu_items(restaurant_id,is_active);
