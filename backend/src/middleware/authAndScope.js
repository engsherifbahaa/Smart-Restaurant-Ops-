import jwt from 'jsonwebtoken'
import { pool } from '../db.js'

export async function requireAuth(req, res, next) {
  try {
    const authHeader = req.headers.authorization || ''
    const token = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : null

    if (!token) {
      return res.status(401).json({ error: 'مطلوب تسجيل الدخول (Missing Bearer Token)' })
    }

    const payload = jwt.verify(token, process.env.JWT_SECRET)

    const userRes = await pool.query(
      `SELECT id, email, display_name, active
       FROM app_users
       WHERE id = $1 AND active = TRUE`,
      [payload.userId]
    )

    if (!userRes.rows.length) {
      return res.status(401).json({ error: 'المستخدم غير موجود أو غير نشط' })
    }

    const accessRes = await pool.query(
      `SELECT
         ubr.branch_id,
         b.restaurant_id,
         b.name AS branch_name,
         r.id AS role_id,
         r.name AS role_name,
         r.is_platform_role,
         COALESCE(
           ARRAY_AGG(DISTINCT p.code) FILTER (WHERE p.code IS NOT NULL),
           '{}'
         ) AS permissions
       FROM user_branch_roles ubr
       JOIN branches b ON b.id = ubr.branch_id AND b.active = TRUE
       JOIN restaurants rest ON rest.id = b.restaurant_id AND rest.active = TRUE
       JOIN roles r ON r.id = ubr.role_id
       LEFT JOIN role_permissions rp ON rp.role_id = r.id
       LEFT JOIN permissions p ON p.id = rp.permission_id
       WHERE ubr.user_id = $1
       GROUP BY ubr.branch_id, b.restaurant_id, b.name, r.id, r.name, r.is_platform_role`,
      [userRes.rows[0].id]
    )

    const assignments = accessRes.rows
    const isPlatformAdmin = assignments.some((a) => a.is_platform_role)
    const allowedRestaurantIds = [...new Set(assignments.map((a) => a.restaurant_id))]
    const allowedBranchIds = [...new Set(assignments.map((a) => a.branch_id))]
    const allPermissions = new Set(assignments.flatMap((a) => a.permissions || []))

    req.user = {
      ...userRes.rows[0],
      isPlatformAdmin,
      assignments,
      allowedRestaurantIds,
      allowedBranchIds,
      permissions: allPermissions,
    }

    return next()
  } catch (err) {
    return res.status(401).json({ error: 'جلسة الدخول غير صالحة أو منتهية' })
  }
}

export function authorizeBranchAccess(branchIdParam = 'branchId') {
  return (req, res, next) => {
    const requestedBranchId =
      req.body?.[branchIdParam] || req.query?.[branchIdParam] || req.params?.[branchIdParam]

    if (!requestedBranchId) {
      return res.status(400).json({ error: 'معرف الفرع مطلوب (branchId)' })
    }

    if (req.user?.isPlatformAdmin) {
      req.activeBranchId = requestedBranchId
      return next()
    }

    if (!req.user?.allowedBranchIds?.includes(requestedBranchId)) {
      return res.status(403).json({ error: 'غير مصرح لك بالوصول إلى هذا الفرع' })
    }

    req.activeBranchId = requestedBranchId
    return next()
  }
}

export function requirePermission(permissionCode) {
  return (req, res, next) => {
    if (req.user?.isPlatformAdmin) return next()
    if (!req.user?.permissions?.has(permissionCode)) {
      return res.status(403).json({ error: `لا تملك الصلاحية المطلوبة: ${permissionCode}` })
    }
    return next()
  }
}
