import { Router } from 'express'
import { pool } from '../db.js'
import { requireAuth, authorizeBranchAccess } from '../middleware/authAndScope.js'

const router = Router()

const ALLOWED_ITEM_STATUSES = new Set(['new', 'accepted', 'in_progress', 'ready', 'served', 'cancelled'])

router.get('/', requireAuth, authorizeBranchAccess('branchId'), async (req, res) => {
  try {
    const branchId = req.activeBranchId
    const ordersRes = await pool.query(
      `SELECT o.*, dt.table_code
       FROM orders o
       LEFT JOIN dining_tables dt ON dt.id = o.table_id
       WHERE o.branch_id = $1
       ORDER BY o.created_at DESC
       LIMIT 100`,
      [branchId]
    )

    const orderIds = ordersRes.rows.map((o) => o.id)
    let itemsByOrder = {}

    if (orderIds.length) {
      const itemsRes = await pool.query(
        `SELECT oi.*, s.name AS station_name, s.station_type
         FROM order_items oi
         LEFT JOIN stations s ON s.id = oi.station_id
         WHERE oi.order_id = ANY($1::uuid[])
         ORDER BY oi.created_at ASC`,
        [orderIds]
      )

      itemsByOrder = itemsRes.rows.reduce((acc, row) => {
        acc[row.order_id] = acc[row.order_id] || []
        acc[row.order_id].push(row)
        return acc
      }, {})
    }

    const orders = ordersRes.rows.map((o) => ({
      ...o,
      items: itemsByOrder[o.id] || [],
    }))

    return res.json({ orders })
  } catch (err) {
    console.error('Fetch orders error:', err)
    return res.status(500).json({ error: 'تعذر جلب الطلبات' })
  }
})

router.post('/', requireAuth, authorizeBranchAccess('branch_id'), async (req, res) => {
  const client = await pool.connect()
  try {
    const branchId = req.activeBranchId
    const {
      order_type = 'dine_in',
      table_id = null,
      customer_name = null,
      customer_phone = null,
      notes = null,
      items = [],
    } = req.body || {}

    if (!Array.isArray(items) || items.length === 0) {
      return res.status(400).json({ error: 'يجب إضافة صنف واحد على الأقل للطلب' })
    }

    await client.query('BEGIN')

    const subtotal = items.reduce(
      (sum, it) => sum + Number(it.qty || 1) * Number(it.unit_price || 0),
      0
    )

    const orderInsert = await client.query(
      `INSERT INTO orders (
         branch_id, order_type, table_id, created_by,
         customer_name, customer_phone, notes, status,
         subtotal, total
       )
       VALUES ($1, $2, $3, $4, $5, $6, $7, 'sent', $8, $8)
       RETURNING *`,
      [
        branchId,
        order_type,
        table_id || null,
        req.user.id,
        customer_name,
        customer_phone,
        notes,
        subtotal.toFixed(2),
      ]
    )

    const order = orderInsert.rows[0]
    const now = new Date()
    const insertedItems = []

    for (const it of items) {
      const qty = Number(it.qty || 1)
      const unitPrice = Number(it.unit_price || 0)
      if (qty <= 0 || unitPrice < 0 || !it.item_name_snapshot?.trim()) {
        throw new Error('بيانات صنف غير صالحة داخل الطلب')
      }

      const itemRes = await client.query(
        `INSERT INTO order_items (
           order_id, menu_item_id, station_id, item_name_snapshot,
           qty, unit_price, modifiers, notes, status, sent_at
         )
         VALUES ($1, $2, $3, $4, $5, $6, $7::jsonb, $8, 'new', $9)
         RETURNING *`,
        [
          order.id,
          it.menu_item_id || null,
          it.station_id || null,
          it.item_name_snapshot.trim(),
          qty,
          unitPrice.toFixed(2),
          JSON.stringify(Array.isArray(it.modifiers) ? it.modifiers : []),
          it.notes || null,
          now,
        ]
      )

      const createdItem = itemRes.rows[0]
      insertedItems.push(createdItem)

      await client.query(
        `INSERT INTO order_events (order_id, order_item_id, actor_id, event_type, new_value, note)
         VALUES ($1, $2, $3, 'sent_to_station', $4::jsonb, 'إرسال الصنف للمحطة')`,
        [
          order.id,
          createdItem.id,
          req.user.id,
          JSON.stringify({ status: createdItem.status, station_id: createdItem.station_id }),
        ]
      )
    }

    await client.query('COMMIT')

    return res.status(201).json({
      order: {
        ...order,
        items: insertedItems,
      },
    })
  } catch (err) {
    await client.query('ROLLBACK')
    console.error('Create order error:', err)
    return res.status(400).json({ error: err?.message || 'تعذر إنشاء الطلب' })
  } finally {
    client.release()
  }
})

router.patch('/items/:itemId/status', requireAuth, async (req, res) => {
  const client = await pool.connect()
  try {
    const { itemId } = req.params
    const { status, reason = null } = req.body || {}

    if (!ALLOWED_ITEM_STATUSES.has(status)) {
      return res.status(400).json({ error: 'حالة الصنف غير صالحة' })
    }

    await client.query('BEGIN')

    const existingRes = await client.query(
      `SELECT oi.*, o.branch_id
       FROM order_items oi
       JOIN orders o ON o.id = oi.order_id
       WHERE oi.id = $1`,
      [itemId]
    )

    if (!existingRes.rows.length) {
      await client.query('ROLLBACK')
      return res.status(404).json({ error: 'الصنف غير موجود' })
    }

    const current = existingRes.rows[0]
    if (!req.user.isPlatformAdmin && !req.user.allowedBranchIds.includes(current.branch_id)) {
      await client.query('ROLLBACK')
      return res.status(403).json({ error: 'غير مصرح بتعديل طلبات هذا الفرع' })
    }

    const now = new Date()
    const startedAt = status === 'in_progress' && !current.started_at ? now : current.started_at
    const readyAt = status === 'ready' ? now : current.ready_at
    const servedAt = status === 'served' ? now : current.served_at
    const cancelledAt = status === 'cancelled' ? now : current.cancelled_at

    const updatedRes = await client.query(
      `UPDATE order_items
       SET status = $1,
           started_at = $2,
           ready_at = $3,
           served_at = $4,
           cancelled_at = $5
       WHERE id = $6
       RETURNING *`,
      [status, startedAt, readyAt, servedAt, cancelledAt, itemId]
    )

    await client.query(
      `INSERT INTO order_events (order_id, order_item_id, actor_id, event_type, old_value, new_value, note)
       VALUES ($1, $2, $3, $4, $5::jsonb, $6::jsonb, $7)`,
      [
        current.order_id,
        current.id,
        req.user.id,
        status === 'cancelled' ? 'item_cancelled' : 'item_status_changed',
        JSON.stringify({ status: current.status }),
        JSON.stringify({ status }),
        reason,
      ]
    )

    await client.query('COMMIT')
    return res.json({ item: updatedRes.rows[0] })
  } catch (err) {
    await client.query('ROLLBACK')
    console.error('Update order item status error:', err)
    return res.status(500).json({ error: 'تعذر تحديث حالة الصنف' })
  } finally {
    client.release()
  }
})

export default router
        
