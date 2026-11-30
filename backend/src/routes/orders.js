const router = require('express').Router();
const { pool } = require('../db');
const { authenticate, requirePermission } = require('../middleware/auth');
router.use(authenticate);
router.get('/', async (req, res, next) => {
  try {
    const branchId = req.query.branch_id;
    if (!branchId) return res.status(400).json({ error: 'branch_id required' });
    const access = await pool.query('SELECT 1 FROM user_branch_roles WHERE user_id=$1 AND branch_id=$2', [req.auth.userId, branchId]);
    if (!access.rowCount) return res.status(403).json({ error: 'Branch access denied' });
    const result = await pool.query('SELECT id,order_number,status,order_type,total,created_at FROM orders WHERE restaurant_id=$1 AND branch_id=$2 ORDER BY created_at DESC LIMIT 100', [req.auth.restaurantId, branchId]);
    res.json({ orders: result.rows });
  } catch (err) { next(err); }
});
router.post('/', requirePermission('orders.create'), async (req, res, next) => {
  const client = await pool.connect();
  try {
    const { order_type, items } = req.body || {};
    if (!['dine_in','takeaway','delivery'].includes(order_type) || !Array.isArray(items) || !items.length)
      return res.status(400).json({ error: 'Valid order_type and non-empty items required' });
    await client.query('BEGIN');
    let total=0; const normalized=[];
    for (const item of items) {
      const qty=Number(item.quantity), price=Number(item.unit_price);
      if (!item.menu_item_id || !Number.isFinite(qty) || qty<=0 || !Number.isFinite(price) || price<0) throw Object.assign(new Error('Invalid order item'),{status:400});
      const valid=await client.query('SELECT id FROM menu_items WHERE id=$1 AND restaurant_id=$2 AND is_active=true', [item.menu_item_id, req.auth.restaurantId]);
      if (!valid.rowCount) throw Object.assign(new Error('Menu item not found'),{status:400});
      total+=qty*price; normalized.push({id:item.menu_item_id,qty,price,note:item.note||null});
    }
    const order=await client.query(`INSERT INTO orders(restaurant_id,branch_id,order_type,status,total)
      VALUES($1,$2,$3,'open',$4) RETURNING id,order_number,status,total,created_at`, [req.auth.restaurantId,req.branchId,order_type,total]);
    for(const it of normalized) await client.query('INSERT INTO order_items(order_id,menu_item_id,quantity,unit_price,note) VALUES($1,$2,$3,$4,$5)', [order.rows[0].id,it.id,it.qty,it.price,it.note]);
    await client.query('COMMIT'); res.status(201).json({ order: order.rows[0] });
  } catch(err) { await client.query('ROLLBACK'); next(err); }
  finally { client.release(); }
});
module.exports = router;
