const router = require('express').Router();
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const { pool } = require('../db');

router.post('/login', async (req, res, next) => {
  try {
    const { restaurant_slug, email, password } = req.body || {};
    if (![restaurant_slug, email, password].every(v => typeof v === 'string' && v.trim()))
      return res.status(400).json({ error: 'restaurant_slug, email and password are required' });
    const q = await pool.query(`SELECT u.id, u.email, u.password_hash, u.restaurant_id, r.slug, r.name
      FROM app_users u JOIN restaurants r ON r.id=u.restaurant_id
      WHERE r.slug=$1 AND lower(u.email)=lower($2) AND u.is_active=true AND r.is_active=true LIMIT 1`, [restaurant_slug, email]);
    const user = q.rows[0];
    if (!user || !(await bcrypt.compare(password, user.password_hash)))
      return res.status(401).json({ error: 'Invalid credentials' });
    const token = jwt.sign({ userId: user.id, restaurantId: user.restaurant_id }, process.env.JWT_SECRET, { expiresIn: process.env.JWT_EXPIRES_IN || '8h' });
    res.json({ token, user: { id: user.id, email: user.email }, restaurant: { id: user.restaurant_id, name: user.name, slug: user.slug } });
  } catch (err) { next(err); }
});
module.exports = router;
