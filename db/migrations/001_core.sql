CREATE EXTENSION IF NOT EXISTS pgcrypto;
CREATE TABLE IF NOT EXISTS restaurants (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), name text NOT NULL, slug text UNIQUE NOT NULL,
 is_active boolean NOT NULL DEFAULT true, created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS branches (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), restaurant_id uuid NOT NULL REFERENCES restaurants(id),
 name text NOT NULL, code text NOT NULL, is_active boolean NOT NULL DEFAULT true,
 created_at timestamptz NOT NULL DEFAULT now(), UNIQUE(restaurant_id,code), UNIQUE(restaurant_id,id)
);
CREATE TABLE IF NOT EXISTS app_users (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), restaurant_id uuid NOT NULL REFERENCES restaurants(id),
 email text NOT NULL, password_hash text NOT NULL, full_name text NOT NULL DEFAULT '',
 is_active boolean NOT NULL DEFAULT true, created_at timestamptz NOT NULL DEFAULT now(), UNIQUE(restaurant_id,email), UNIQUE(restaurant_id,id)
);
CREATE TABLE IF NOT EXISTS roles (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), restaurant_id uuid NOT NULL REFERENCES restaurants(id),
 name text NOT NULL, code text NOT NULL, UNIQUE(restaurant_id,code), UNIQUE(restaurant_id,id)
);
CREATE TABLE IF NOT EXISTS permissions (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), code text UNIQUE NOT NULL, description text NOT NULL DEFAULT ''
);
CREATE TABLE IF NOT EXISTS role_permissions (
 role_id uuid NOT NULL REFERENCES roles(id) ON DELETE CASCADE, permission_id uuid NOT NULL REFERENCES permissions(id) ON DELETE CASCADE,
 PRIMARY KEY(role_id,permission_id)
);
CREATE TABLE IF NOT EXISTS user_branch_roles (
 restaurant_id uuid NOT NULL REFERENCES restaurants(id), user_id uuid NOT NULL, branch_id uuid NOT NULL, role_id uuid NOT NULL,
 PRIMARY KEY(user_id,branch_id,role_id),
 FOREIGN KEY(restaurant_id,user_id) REFERENCES app_users(restaurant_id,id) ON DELETE CASCADE,
 FOREIGN KEY(restaurant_id,branch_id) REFERENCES branches(restaurant_id,id) ON DELETE CASCADE,
 FOREIGN KEY(restaurant_id,role_id) REFERENCES roles(restaurant_id,id) ON DELETE CASCADE
);
CREATE TABLE IF NOT EXISTS menu_categories (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), restaurant_id uuid NOT NULL REFERENCES restaurants(id), name text NOT NULL, sort_order int NOT NULL DEFAULT 0
);
CREATE TABLE IF NOT EXISTS menu_items (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), restaurant_id uuid NOT NULL REFERENCES restaurants(id), category_id uuid REFERENCES menu_categories(id),
 name text NOT NULL, sku text, price numeric(12,2) NOT NULL DEFAULT 0 CHECK(price>=0), is_active boolean NOT NULL DEFAULT true,
 UNIQUE(restaurant_id,sku)
);
CREATE TABLE IF NOT EXISTS orders (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), restaurant_id uuid NOT NULL REFERENCES restaurants(id), branch_id uuid NOT NULL,
 order_number bigint GENERATED ALWAYS AS IDENTITY, order_type text NOT NULL CHECK(order_type IN ('dine_in','takeaway','delivery')),
 status text NOT NULL DEFAULT 'open', total numeric(12,2) NOT NULL DEFAULT 0, created_at timestamptz NOT NULL DEFAULT now(),
 FOREIGN KEY(restaurant_id,branch_id) REFERENCES branches(restaurant_id,id)
);
CREATE TABLE IF NOT EXISTS order_items (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), order_id uuid NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
 menu_item_id uuid NOT NULL REFERENCES menu_items(id), quantity numeric(12,3) NOT NULL CHECK(quantity>0),
 unit_price numeric(12,2) NOT NULL CHECK(unit_price>=0), note text
);
INSERT INTO permissions(code,description) VALUES
 ('orders.create','Create orders'),('branches.create','Create branches')
 ON CONFLICT(code) DO NOTHING;
