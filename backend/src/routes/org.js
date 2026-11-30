import { Router } from 'express'
import { pool } from '../db.js'
import { requireAuth, authorizeBranchAccess } from '../middleware/authAndScope.js'

const router = Router()

router.get('/restaurants', requireAuth, async (req, res) => {
  try {
    if (req.user.isPlatformAdmin) {
      const r = await pool.query(`SELECT * FROM restaurants WHERE active = TRUE ORDER BY created_at DESC`)
      return res.json({ restaurants: r.rows })
    }

    if (!req.user.allowedRestaurantIds.length) {
      return res.json({ restaurants: [] })
    }

    const r = await pool.query(
      `SELECT * FROM restaurants WHERE active = TRUE AND id = ANY($1::uuid[]) ORDER BY created_at DESC`,
      [req.user.allowedRestaurantIds]
    )
    return res.json({ restaurants: r.rows })
  } catch (err) {
    console.error('Get restaurants error:', err)
    return res.status(500).json({ error: 'تعذر جلب المطاعم' })
  }
})

router.post('/restaurants', requireAuth, async (req, res) => {
  try {
    if (!req.user.isPlatformAdmin && !req.user.permissions.has('restaurants.create')) {
      return res.status(403).json({ error: 'غير مصرح بإنشاء مطعم جديد' })
    }

    const { name, legal_name, default_currency } = req.body || {}
    if (!name?.trim()) {
      return res.status(400).json({ error: 'اسم المطعم مطلوب' })
    }

    const ins = await pool.query(
      `INSERT INTO restaurants (name, legal_name, default_currency)
       VALUES ($1, $2, COALESCE($3, 'EGP'))
       RETURNING *`,
      [name.trim(), legal_name?.trim() || null, default_currency || 'EGP']
    )
    return res.status(201).json({ restaurant: ins.rows[0] })
  } catch (err) {
    console.error('Create restaurant error:', err)
    return res.status(500).json({ error: 'تعذر إنشاء المطعم' })
  }
})

router.get('/branches', requireAuth, async (req, res) => {
  try {
    const { restaurantId } = req.query

    if (req.user.isPlatformAdmin) {
      const sql = restaurantId
        ? `SELECT * FROM branches WHERE active = TRUE AND restaurant_id = $1 ORDER BY created_at DESC`
        : `SELECT * FROM branches WHERE active = TRUE ORDER BY created_at DESC`
      const r = await pool.query(sql, restaurantId ? [restaurantId] : [])
      return res.json({ branches: r.rows })
    }

    if (!req.user.allowedBranchIds.length) {
      return res.json({ branches: [] })
    }

    const params = [req.user.allowedBranchIds]
    let sql = `SELECT * FROM branches WHERE active = TRUE AND id = ANY($1::uuid[])`
    if (restaurantId) {
      params.push(restaurantId)
      sql += ` AND restaurant_id = $2`
    }
    sql += ` ORDER BY created_at DESC`

    const r = await pool.query(sql, params)
    return res.json({ branches: r.rows })
  } catch (err) {
    console.error('Get branches error:', err)
    return res.status(500).json({ error: 'تعذر جلب الفروع' })
  }
})

router.post('/branches', requireAuth, async (req, res) => {
  try {
    const { restaurant_id, name, code, timezone } = req.body || {}
    if (!restaurant_id || !name?.trim()) {
      return res.status(400).json({ error: 'معرف المطعم واسم الفرع مطلوبان' })
    }

    if (!req.user.isPlatformAdmin && !req.user.allowedRestaurantIds.includes(restaurant_id)) {
      return res.status(403).json({ error: 'غير مصرح بإضافة فرع لهذا المطعم' })
    }

    const ins = await pool.query(
      `INSERT INTO branches (restaurant_id, name, code, timezone)
       VALUES ($1, $2, $3, COALESCE($4, 'Africa/Cairo'))
       RETURNING *`,
      [restaurant_id, name.trim(), code?.trim() || null, timezone || 'Africa/Cairo']
    )
    return res.status(201).json({ branch: ins.rows[0] })
  } catch (err) {
    console.error('Create branch error:', err)
    return res.status(500).json({ error: 'تعذر إنشاء الفرع' })
  }
})

router.get('/branch-context', requireAuth, authorizeBranchAccess('branchId'), async (req, res) => {
  try {
    const branchId = req.activeBranchId
    const [tablesRes, stationsRes, menuRes] = await Promise.all([
      pool.query(`SELECT * FROM dining_tables WHERE branch_id = $1 AND active = TRUE ORDER BY table_code`, [branchId]),
      pool.query(`SELECT * FROM stations WHERE branch_id = $1 AND active = TRUE ORDER BY name`, [branchId]),
      pool.query(`SELECT * FROM menu_items WHERE branch_id = $1 AND active = TRUE ORDER BY name`, [branchId]),
    ])

    return res.json({
      branchId,
      tables: tablesRes.rows,
      stations: stationsRes.rows,
      menuItems: menuRes.rows,
    })
  } catch (err) {
    console.error('Branch context error:', err)
    return res.status(500).json({ error: 'تعذر تحميل بيانات الفرع' })
  }
})

export default router
