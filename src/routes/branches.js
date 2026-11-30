const router = require('express').Router();
const { pool } = require('../db');
const { authenticate, requirePermission } = require('../middleware/auth');

router.use(authenticate);

router.get('/', async (req, res, next) => {
  try {
    const result = await pool.query(
      `SELECT b.id, b.name, b.code
       FROM branches b
       JOIN user_branch_roles ubr ON ubr.branch_id = b.id
       WHERE b.restaurant_id = $1
         AND ubr.user_id = $2
         AND b.is_active = true
       ORDER BY b.name`,
      [req.auth.restaurantId, req.auth.userId]
    );
    res.json({ branches: result.rows });
  } catch (err) {
    next(err);
  }
});

router.post('/', requirePermission('branches.create'), async (req, res, next) => {
  try {
    const { name, code } = req.body || {};
    if (!name || !code) {
      return res.status(400).json({ error: 'name and code are required' });
    }
    const result = await pool.query(
      `INSERT INTO branches (restaurant_id, name, code)
       VALUES ($1, $2, $3)
       RETURNING id, name, code`,
      [req.auth.restaurantId, name, code]
    );
    res.status(201).json({ branch: result.rows[0] });
  } catch (err) {
    next(err);
  }
});

module.exports = router;
