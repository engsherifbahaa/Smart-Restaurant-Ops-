const jwt = require('jsonwebtoken');
const { pool } = require('../db');

function authenticate(req, res, next) {
  const token = (req.headers.authorization || '').replace(/^Bearer\s+/i, '');
  if (!token) return res.status(401).json({ error: 'Authentication required' });
  try {
    req.auth = jwt.verify(token, process.env.JWT_SECRET);
    next();
  } catch {
    return res.status(401).json({ error: 'Invalid or expired token' });
  }
}

// Authorization is evaluated against the database on every request, not token claims alone.
function requirePermission(permission) {
  return async (req, res, next) => {
    try {
      const branchId = req.params.branchId || (req.body && req.body.branch_id) || req.query.branch_id || null;
      if (!branchId && permission !== 'branches.create') {
        return res.status(400).json({ error: 'branch_id required' });
      }

      const result = await pool.query(
        `SELECT 1
         FROM user_branch_roles ubr
         JOIN role_permissions rp ON rp.role_id = ubr.role_id
         JOIN permissions p ON p.id = rp.permission_id
         JOIN branches b ON b.id = ubr.branch_id
         WHERE ubr.user_id = $1
           AND b.restaurant_id = $2
           AND p.code = $3
           AND b.is_active = true
           AND ($4::uuid IS NULL OR ubr.branch_id = $4::uuid)
         LIMIT 1`,
        [req.auth.userId, req.auth.restaurantId, permission, branchId]
      );

      if (!result.rowCount) {
        return res.status(403).json({ error: 'Permission denied for this branch' });
      }

      req.branchId = branchId;
      next();
    } catch (err) {
      next(err);
    }
  };
}

module.exports = { authenticate, requirePermission };
