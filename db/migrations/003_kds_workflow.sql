-- 003_kds_workflow.sql
-- توحيد وتأمين فهارس وحالات عمل شاشة KDS على الأعمدة الحالية

BEGIN;

-- فهارس لتسريع استعلامات محطات KDS وحالات الأصناف والطلبات
CREATE INDEX IF NOT EXISTS idx_order_items_kds_station
  ON order_items (restaurant_id, branch_id, station_code, status, created_at)
  WHERE is_cancelled = false;

CREATE INDEX IF NOT EXISTS idx_order_items_order_status
  ON order_items (order_id, status, is_cancelled);

CREATE INDEX IF NOT EXISTS idx_orders_branch_status_created
  ON orders (restaurant_id, branch_id, status, created_at);

CREATE INDEX IF NOT EXISTS idx_order_item_events_item_created
  ON order_item_events (order_item_id, created_at DESC);

-- توحيد القيم الابتدائية لحالة الأصناف غير الملغاة إذا كانت فارغة
UPDATE order_items
SET status = 'PENDING'
WHERE is_cancelled = false
  AND (status IS NULL OR btrim(status) = '');

COMMIT;
