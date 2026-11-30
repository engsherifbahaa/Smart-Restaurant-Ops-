// src/routes/kds.js
const express = require('express');
const router = express.Router();
const pool = require('../db');

const VALID_STATIONS = new Set(['ALL', 'KITCHEN', 'BAR', 'HOOKAH']);

const ALLOWED_TRANSITIONS = {
  PENDING: ['PREPARING'],
  PREPARING: ['READY'],
  READY: []
};

function normalizeStation(station) {
  if (!station) return 'ALL';
  return String(station).trim().toUpperCase();
}

function normalizeStatus(status) {
  if (!status) return null;
  return String(status).trim().toUpperCase();
}

/**
 * GET /api/kds/orders
 * Query params: branch_id (required), station (optional: ALL | KITCHEN | BAR | HOOKAH), restaurant_id (optional)
 */
router.get('/orders', async (req, res, next) => {
  try {
    const branchId = Number(req.query.branch_id);
    const restaurantId = req.query.restaurant_id ? Number(req.query.restaurant_id) : null;
    const station = normalizeStation(req.query.station);

    if (!branchId || Number.isNaN(branchId)) {
      return res.status(400).json({ error: 'branch_id مطلوب ويجب أن يكون رقمًا صحيحًا' });
    }

    if (!VALID_STATIONS.has(station)) {
      return res.status(400).json({
        error: 'station غير صالح؛ القيم المسموحة هي ALL أو KITCHEN أو BAR أو HOOKAH'
      });
    }

    const params = [branchId];
    let whereSql = `
      WHERE oi.branch_id = $1
        AND oi.is_cancelled = false
        AND COALESCE(UPPER(o.status), 'OPEN') NOT IN ('CLOSED', 'CANCELLED', 'SERVED')
        AND COALESCE(UPPER(oi.status), 'PENDING') IN ('PENDING', 'PREPARING', 'READY')
    `;

    if (restaurantId && !Number.isNaN(restaurantId)) {
      params.push(restaurantId);
      whereSql += ` AND oi.restaurant_id = $${params.length}`;
    }

    if (station !== 'ALL') {
      params.push(station);
      whereSql += ` AND UPPER(COALESCE(oi.station_code, '')) = $${params.length}`;
    }

    const sql = `
      SELECT
        o.id AS order_id,
        o.restaurant_id,
        o.branch_id,
        o.table_id,
        dt.code AS table_code,
        dt.name AS table_name,
        o.order_number,
        o.order_type,
        UPPER(COALESCE(o.status, 'OPEN')) AS order_status,
        o.note AS order_note,
        o.opened_at,
        o.created_at AS order_created_at,
        oi.id AS item_id,
        oi.station_id,
        UPPER(COALESCE(oi.station_code, 'KITCHEN')) AS station_code,
        oi.item_name,
        oi.quantity,
        UPPER(COALESCE(oi.status, 'PENDING')) AS item_status,
        oi.note AS item_note,
        oi.sent_at,
        oi.started_at,
        oi.ready_at,
        oi.created_at AS item_created_at,
        ROUND(
          GREATEST(
            0,
            EXTRACT(EPOCH FROM (NOW() - COALESCE(oi.started_at, oi.sent_at, oi.created_at))) / 60.0
          )::numeric,
          1
        ) AS elapsed_minutes
      FROM order_items oi
      JOIN orders o ON o.id = oi.order_id
      LEFT JOIN dining_tables dt ON dt.id = o.table_id
      ${whereSql}
      ORDER BY COALESCE(oi.sent_at, oi.created_at) ASC, oi.id ASC
    `;

    const { rows } = await pool.query(sql, params);

    const ordersMap = new Map();
    for (const row of rows) {
      if (!ordersMap.has(row.order_id)) {
        ordersMap.set(row.order_id, {
          order_id: row.order_id,
          restaurant_id: row.restaurant_id,
          branch_id: row.branch_id,
          table_id: row.table_id,
          table_code: row.table_code,
          table_name: row.table_name,
          order_number: row.order_number,
          order_type: row.order_type,
          order_status: row.order_status,
          order_note: row.order_note,
          opened_at: row.opened_at,
          order_created_at: row.order_created_at,
          items: []
        });
      }

      ordersMap.get(row.order_id).items.push({
        item_id: row.item_id,
        station_id: row.station_id,
        station_code: row.station_code,
        item_name: row.item_name,
        quantity: Number(row.quantity),
        status: row.item_status,
        note: row.item_note,
        sent_at: row.sent_at,
        started_at: row.started_at,
        ready_at: row.ready_at,
        elapsed_minutes: Number(row.elapsed_minutes ?? 0)
      });
    }

    return res.json({
      branch_id: branchId,
      station,
      orders_count: ordersMap.size,
      orders: Array.from(ordersMap.values())
    });
  } catch (err) {
    next(err);
  }
});

/**
 * GET /api/kds/orders/:orderId/status
 * يسمح للـ POS بمتابعة جاهزية الطلب الكلية وحالة كل محطة
 */
router.get('/orders/:orderId/status', async (req, res, next) => {
  try {
    const orderId = Number(req.params.orderId);
    if (!orderId || Number.isNaN(orderId)) {
      return res.status(400).json({ error: 'orderId غير صالح' });
    }

    const orderRes = await pool.query(
      `SELECT id, restaurant_id, branch_id, order_number, status, opened_at, closed_at
       FROM orders WHERE id = $1`,
      [orderId]
    );

    if (orderRes.rows.length === 0) {
      return res.status(404).json({ error: 'الطلب غير موجود' });
    }

    const itemsRes = await pool.query(
      `SELECT
         id,
         UPPER(COALESCE(station_code, 'KITCHEN')) AS station_code,
         item_name,
         quantity,
         UPPER(COALESCE(status, 'PENDING')) AS status,
         sent_at,
         started_at,
         ready_at
       FROM order_items
       WHERE order_id = $1 AND is_cancelled = false
       ORDER BY id ASC`,
      [orderId]
    );

    const activeItems = itemsRes.rows;
    const allReady = activeItems.length > 0 && activeItems.every((i) => i.status === 'READY');

    return res.json({
      order: orderRes.rows[0],
      all_items_ready: allReady,
      items: activeItems
    });
  } catch (err) {
    next(err);
  }
});

/**
 * PATCH /api/kds/items/:itemId/status
 * Body: { status: 'PREPARING' | 'READY', actor_user_id?: number, reason?: string }
 */
router.patch('/items/:itemId/status', async (req, res, next) => {
  const client = await pool.connect();
  try {
    const itemId = Number(req.params.itemId);
    const nextStatus = normalizeStatus(req.body?.status);
    const actorUserId = req.body?.actor_user_id
      ? Number(req.body.actor_user_id)
      : (req.user?.id ? Number(req.user.id) : null);
    const reason = req.body?.reason ? String(req.body.reason).trim() : null;

    if (!itemId || Number.isNaN(itemId)) {
      return res.status(400).json({ error: 'itemId غير صالح' });
    }

    if (!['PREPARING', 'READY'].includes(nextStatus)) {
      return res.status(400).json({ error: 'الحالة المطلوبة يجب أن تكون PREPARING أو READY' });
    }

    await client.query('BEGIN');

    const itemRes = await client.query(
      `SELECT
         id, restaurant_id, branch_id, order_id, station_id, station_code,
         item_name, quantity, unit_price, status, is_cancelled,
         sent_at, started_at, ready_at, served_at, cancelled_at
       FROM order_items
       WHERE id = $1
       FOR UPDATE`,
      [itemId]
    );

    if (itemRes.rows.length === 0) {
      await client.query('ROLLBACK');
      return res.status(404).json({ error: 'الصنف غير موجود في الطلب' });
    }

    const item = itemRes.rows[0];
    if (item.is_cancelled) {
      await client.query('ROLLBACK');
      return res.status(409).json({ error: 'لا يمكن تحديث صنف ملغي' });
    }

    const currentStatus = normalizeStatus(item.status) || 'PENDING';
    const allowed = ALLOWED_TRANSITIONS[currentStatus] || [];

    if (!allowed.includes(nextStatus)) {
      await client.query('ROLLBACK');
      return res.status(409).json({
        error: `انتقال غير مسموح من ${currentStatus} إلى ${nextStatus}`
      });
    }

    const updateRes = await client.query(
      `
      UPDATE order_items
      SET
        status = $1,
        started_at = CASE
          WHEN $1 = 'PREPARING' AND started_at IS NULL THEN NOW()
          ELSE started_at
        END,
        ready_at = CASE
          WHEN $1 = 'READY' THEN COALESCE(ready_at, NOW())
          ELSE ready_at
        END
      WHERE id = $2
      RETURNING
        id, restaurant_id, branch_id, order_id, station_id, station_code,
        item_name, quantity, status, is_cancelled, sent_at, started_at, ready_at
      `,
      [nextStatus, itemId]
    );

    const updatedItem = updateRes.rows[0];

    await client.query(
      `
      INSERT INTO order_item_events (
        restaurant_id, branch_id, order_id, order_item_id,
        actor_user_id, event_type, from_status, to_status, reason, payload
      )
      VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10::jsonb)
      `,
      [
        updatedItem.restaurant_id,
        updatedItem.branch_id,
        updatedItem.order_id,
        updatedItem.id,
        actorUserId,
        nextStatus === 'PREPARING' ? 'KDS_START_PREP' : 'KDS_ITEM_READY',
        currentStatus,
        nextStatus,
        reason,
        JSON.stringify({
          station_code: updatedItem.station_code,
          started_at: updatedItem.started_at,
          ready_at: updatedItem.ready_at
        })
      ]
    );

    const remainingRes = await client.query(
      `
      SELECT COUNT(*)::int AS pending_or_prep_count
      FROM order_items
      WHERE order_id = $1
        AND is_cancelled = false
        AND UPPER(COALESCE(status, 'PENDING')) <> 'READY'
      `,
      [updatedItem.order_id]
    );

    let orderBecameReady = false;
    if (remainingRes.rows[0].pending_or_prep_count === 0) {
      const orderUpd = await client.query(
        `
        UPDATE orders
        SET status = 'READY'
        WHERE id = $1
          AND UPPER(COALESCE(status, '')) NOT IN ('READY', 'SERVED', 'CLOSED', 'CANCELLED')
        RETURNING id, status
        `,
        [updatedItem.order_id]
      );

      if (orderUpd.rows.length > 0) {
        orderBecameReady = true;
        await client.query(
          `
          INSERT INTO audit_logs (
            restaurant_id, branch_id, actor_user_id, action, entity_type, entity_id, reason, after_data
          )
          VALUES ($1, $2, $3, 'ORDER_READY_FOR_POS', 'orders', $4, $5, $6::jsonb)
          `,
          [
            updatedItem.restaurant_id,
            updatedItem.branch_id,
            actorUserId,
            String(updatedItem.order_id),
            'جميع أصناف الطلب أصبحت جاهزة في KDS',
            JSON.stringify({ order_id: updatedItem.order_id, status: 'READY' })
          ]
        );
      }
    }

    await client.query('COMMIT');

    return res.json({
      item: updatedItem,
      order_became_ready: orderBecameReady
    });
  } catch (err) {
    await client.query('ROLLBACK');
    next(err);
  } finally {
    client.release();
  }
});
/**
 * POST /api/kds/orders/:orderId/serve
 * Body: { actor_user_id?: number, release_table?: boolean }
 */
router.post('/orders/:orderId/serve', async (req, res, next) => {
  const client = await pool.connect();
  try {
    const orderId = Number(req.params.orderId);
    const actorUserId = req.body?.actor_user_id
      ? Number(req.body.actor_user_id)
      : (req.user?.id ? Number(req.user.id) : null);
    const releaseTable = req.body?.release_table !== false;

    if (!orderId || Number.isNaN(orderId)) {
      return res.status(400).json({ error: 'orderId غير صالح' });
    }

    await client.query('BEGIN');

    const orderRes = await client.query(
      `SELECT id, restaurant_id, branch_id, table_id, status
       FROM orders
       WHERE id = $1
       FOR UPDATE`,
      [orderId]
    );

    if (orderRes.rows.length === 0) {
      await client.query('ROLLBACK');
      return res.status(404).json({ error: 'الطلب غير موجود' });
    }

    const order = orderRes.rows[0];
    const currentStatus = normalizeStatus(order.status) || 'OPEN';

    if (['CANCELLED', 'VOID', 'CLOSED'].includes(currentStatus)) {
      await client.query('ROLLBACK');
      return res.status(409).json({ error: `لا يمكن تقديم طلب بحالة ${currentStatus}` });
    }

    const unreadyRes = await client.query(
      `SELECT COUNT(*)::int AS unready_count
       FROM order_items
       WHERE order_id = $1
         AND is_cancelled = false
         AND UPPER(COALESCE(status, 'PENDING')) <> 'READY'`,
      [orderId]
    );

    if (unreadyRes.rows[0].unready_count > 0) {
      await client.query('ROLLBACK');
      return res.status(409).json({ error: 'لا يمكن تأكيد التقديم قبل جاهزية جميع الأصناف' });
    }

    await client.query(
      `UPDATE order_items
       SET status = 'SERVED',
           served_at = COALESCE(served_at, NOW())
       WHERE order_id = $1
         AND is_cancelled = false`,
      [orderId]
    );

    const updatedOrderRes = await client.query(
      `UPDATE orders
       SET status = 'SERVED',
           closed_at = COALESCE(closed_at, NOW())
       WHERE id = $1
       RETURNING id, restaurant_id, branch_id, table_id, status, closed_at`,
      [orderId]
    );

    if (releaseTable && order.table_id) {
      await client.query(
        `UPDATE dining_tables
         SET status = 'AVAILABLE'
         WHERE id = $1`,
        [order.table_id]
      );
    }

    await client.query(
      `INSERT INTO audit_logs (
         restaurant_id, branch_id, actor_user_id, action, entity_type, entity_id, reason, after_data
       )
       VALUES ($1, $2, $3, 'ORDER_SERVED_FROM_POS', 'orders', $4, $5, $6::jsonb)`,
      [
        order.restaurant_id,
        order.branch_id,
        actorUserId,
        String(order.id),
        'تأكيد تقديم الطلب من شاشة POS',
        JSON.stringify({ order_id: order.id, status: 'SERVED', table_id: order.table_id })
      ]
    );

    await client.query('COMMIT');

    return res.json({
      order: updatedOrderRes.rows[0],
      served: true
    });
  } catch (err) {
    await client.query('ROLLBACK');
    next(err);
  } finally {
    client.release();
  }
});
/**
 * POST /api/kds/orders/:orderId/close
 * Body: { actor_user_id?: number }
 */
router.post('/orders/:orderId/close', async (req, res, next) => {
  const client = await pool.connect();
  try {
    const orderId = Number(req.params.orderId);
    const actorUserId = req.body?.actor_user_id
      ? Number(req.body.actor_user_id)
      : (req.user?.id ? Number(req.user.id) : null);

    if (!orderId || Number.isNaN(orderId)) {
      return res.status(400).json({ error: 'orderId غير صالح' });
    }

    await client.query('BEGIN');

    const orderRes = await client.query(
      `SELECT id, restaurant_id, branch_id, table_id, order_type, status
       FROM orders
       WHERE id = $1
       FOR UPDATE`,
      [orderId]
    );

    if (orderRes.rows.length === 0) {
      await client.query('ROLLBACK');
      return res.status(404).json({ error: 'الطلب غير موجود' });
    }

    const order = orderRes.rows[0];
    const currentStatus = normalizeStatus(order.status) || 'OPEN';

    if (currentStatus === 'CLOSED') {
      await client.query('ROLLBACK');
      return res.status(409).json({ error: 'الطلب مغلق بالفعل' });
    }

    if (['CANCELLED', 'VOID'].includes(currentStatus)) {
      await client.query('ROLLBACK');
      return res.status(409).json({ error: `لا يمكن إغلاق طلب بحالة ${currentStatus}` });
    }

    const unfinishedRes = await client.query(
      `SELECT COUNT(*)::int AS unfinished_count
       FROM order_items
       WHERE order_id = $1
         AND is_cancelled = false
         AND UPPER(COALESCE(status, 'PENDING')) NOT IN ('READY', 'SERVED')`,
      [orderId]
    );

    if (unfinishedRes.rows[0].unfinished_count > 0) {
      await client.query('ROLLBACK');
      return res.status(409).json({
        error: 'لا يمكن إغلاق الطلب لوجود أصناف لم تجهز أو لم تُسلّم بعد'
      });
    }

    const closedOrderRes = await client.query(
      `UPDATE orders
       SET status = 'CLOSED',
           closed_at = COALESCE(closed_at, NOW())
       WHERE id = $1
       RETURNING id, restaurant_id, branch_id, table_id, status, closed_at`,
      [orderId]
    );

    if (order.table_id) {
      await client.query(
        `UPDATE dining_tables
         SET status = 'AVAILABLE'
         WHERE id = $1`,
        [order.table_id]
      );
    }

    await client.query(
      `INSERT INTO audit_logs (
         restaurant_id, branch_id, actor_user_id, action, entity_type, entity_id, reason, after_data
       )
       VALUES ($1, $2, $3, 'ORDER_CLOSED', 'orders', $4, $5, $6::jsonb)`,
      [
        order.restaurant_id,
        order.branch_id,
        actorUserId,
        String(order.id),
        'إغلاق الأوردر بعد التقديم',
        JSON.stringify({ order_id: order.id, status: 'CLOSED', table_id: order.table_id })
      ]
    );

    await client.query('COMMIT');

    return res.json({
      order: closedOrderRes.rows[0],
      closed: true
    });
  } catch (err) {
    await client.query('ROLLBACK');
    next(err);
  } finally {
    client.release();
  }
});

/**
 * POST /api/kds/orders/:orderId/serve
 * Body: { actor_user_id?: number, release_table?: boolean }
 */
router.post('/orders/:orderId/serve', async (req, res, next) => {
  const client = await pool.connect();
  try {
    const orderId = Number(req.params.orderId);
    const actorUserId = req.body?.actor_user_id
      ? Number(req.body.actor_user_id)
      : (req.user?.id ? Number(req.user.id) : null);
    const releaseTable = req.body?.release_table !== false;

    if (!orderId || Number.isNaN(orderId)) {
      return res.status(400).json({ error: 'orderId غير صالح' });
    }

    await client.query('BEGIN');

    const orderRes = await client.query(
      `SELECT id, restaurant_id, branch_id, table_id, status
       FROM orders
       WHERE id = $1
       FOR UPDATE`,
      [orderId]
    );

    if (orderRes.rows.length === 0) {
      await client.query('ROLLBACK');
      return res.status(404).json({ error: 'الطلب غير موجود' });
    }

    const order = orderRes.rows[0];
    const currentStatus = normalizeStatus(order.status) || 'OPEN';

    if (['CANCELLED', 'VOID', 'CLOSED'].includes(currentStatus)) {
      await client.query('ROLLBACK');
      return res.status(409).json({ error: `لا يمكن تقديم طلب بحالة ${currentStatus}` });
    }

    const unreadyRes = await client.query(
      `SELECT COUNT(*)::int AS unready_count
       FROM order_items
       WHERE order_id = $1
         AND is_cancelled = false
         AND UPPER(COALESCE(status, 'PENDING')) <> 'READY'`,
      [orderId]
    );

    if (unreadyRes.rows[0].unready_count > 0) {
      await client.query('ROLLBACK');
      return res.status(409).json({ error: 'لا يمكن تأكيد التقديم قبل جاهزية جميع الأصناف' });
    }

    // 1. فك مكونات الأصناف الهرمية حتى الخامات البدائية (RAW) وحساب إجمالي الخصم
    const inventoryDeductRes = await client.query(
      `
      WITH RECURSIVE order_menu_items AS (
        SELECT menu_item_id, SUM(quantity)::numeric(14,6) AS total_qty
        FROM order_items
        WHERE order_id = $1 AND is_cancelled = false AND menu_item_id IS NOT NULL
        GROUP BY menu_item_id
      ),
      bom_tree AS (
        SELECT
          bc.component_item_id AS item_id,
          ((omi.total_qty * bc.quantity_required) / NULLIF(parent.yield_qty, 0))::numeric(14, 6) AS required_qty,
          1 AS depth,
          ARRAY[parent.id, bc.component_item_id] AS visited_path
        FROM order_menu_items omi
        JOIN bom_components bc ON bc.parent_item_id = omi.menu_item_id
        JOIN stock_items parent ON parent.id = bc.parent_item_id

        UNION ALL

        SELECT
          bc.component_item_id AS item_id,
          ((bt.required_qty * bc.quantity_required) / NULLIF(parent.yield_qty, 0))::numeric(14, 6) AS required_qty,
          bt.depth + 1,
          bt.visited_path || bc.component_item_id
        FROM bom_tree bt
        JOIN stock_items curr ON curr.id = bt.item_id
        JOIN bom_components bc ON bc.parent_item_id = bt.item_id
        JOIN stock_items parent ON parent.id = bc.parent_item_id
        WHERE UPPER(curr.item_type) <> 'RAW'
          AND NOT (bc.component_item_id = ANY(bt.visited_path))
      )
      SELECT
        si.id AS raw_item_id,
        si.name AS raw_item_name,
        ROUND(SUM(bt.required_qty)::numeric, 4) AS total_deduct_qty
      FROM bom_tree bt
      JOIN stock_items si ON si.id = bt.item_id
      WHERE UPPER(si.item_type) = 'RAW'
      GROUP BY si.id, si.name;
      `,
      [orderId]
    );

    // 2. تنفيذ الخصم المباشر من المخزون لكل خامة بدائية
    for (const raw of inventoryDeductRes.rows) {
      await client.query(
        `
        UPDATE stock_items
        SET current_stock = current_stock - $1
        WHERE id = $2 AND branch_id = $3
        `,
        [raw.total_deduct_qty, raw.raw_item_id, order.branch_id]
      );
    }

    // 3. تحديث حالة الأصناف إلى SERVED
    await client.query(
      `UPDATE order_items
       SET status = 'SERVED',
           served_at = COALESCE(served_at, NOW())
       WHERE order_id = $1
         AND is_cancelled = false`,
      [orderId]
    );

    // 4. تحديث حالة الأوردر وإخلاء الطاولة
    const updatedOrderRes = await client.query(
      `UPDATE orders
       SET status = 'SERVED',
           closed_at = COALESCE(closed_at, NOW())
       WHERE id = $1
       RETURNING id, restaurant_id, branch_id, table_id, status, closed_at`,
      [orderId]
    );

    if (releaseTable && order.table_id) {
      await client.query(
        `UPDATE dining_tables
         SET status = 'AVAILABLE'
         WHERE id = $1`,
        [order.table_id]
      );
    }

    // 5. تسجيل حدث التقديم وخصم المخزون
    await client.query(
      `INSERT INTO audit_logs (
         restaurant_id, branch_id, actor_user_id, action, entity_type, entity_id, reason, after_data
       )
       VALUES ($1, $2, $3, 'ORDER_SERVED_WITH_BOM_DEDUCTION', 'orders', $4, $5, $6::jsonb)`,
      [
        order.restaurant_id,
        order.branch_id,
        actorUserId,
        String(order.id),
        'تأكيد التقديم وخصم الخامات البدائية تلقائيًا',
        JSON.stringify({
          order_id: order.id,
          status: 'SERVED',
          table_id: order.table_id,
          deducted_raw_items: inventoryDeductRes.rows
        })
      ]
    );

    await client.query('COMMIT');

    return res.json({
      order: updatedOrderRes.rows[0],
      served: true,
      deducted_items_count: inventoryDeductRes.rows.length
    });
  } catch (err) {
    await client.query('ROLLBACK');
    next(err);
  } finally {
    client.release();
  }
});

module.exports = router;
