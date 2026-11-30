import { Router } from 'express'
import bcrypt from 'bcryptjs'
import jwt from 'jsonwebtoken'
import { pool } from '../db.js'
import { requireAuth } from '../middleware/authAndScope.js'

const router = Router()

router.post('/login', async (req, res) => {
  try {
    const { email, password } = req.body || {}
    if (!email || !password) {
      return res.status(400).json({ error: 'البريد الإلكتروني وكلمة المرور مطلوبان' })
    }

    const result = await pool.query(
      `SELECT id, email, display_name, password_hash, active
       FROM app_users
       WHERE LOWER(email) = LOWER($1)`,
      [String(email).trim()]
    )

    const user = result.rows[0]
    if (!user || !user.active || !user.password_hash) {
      return res.status(401).json({ error: 'بيانات الدخول غير صحيحة' })
    }

    const validPassword = await bcrypt.compare(String(password), user.password_hash)
    if (!validPassword) {
      return res.status(401).json({ error: 'بيانات الدخول غير صحيحة' })
    }

    const token = jwt.sign(
      { userId: user.id, email: user.email },
      process.env.JWT_SECRET,
      { expiresIn: process.env.JWT_EXPIRES_IN || '12h' }
    )

    return res.json({
      token,
      user: {
        id: user.id,
        email: user.email,
        displayName: user.display_name,
      },
    })
  } catch (err) {
    console.error('Login error:', err)
    return res.status(500).json({ error: 'خطأ في الخادم أثناء تسجيل الدخول' })
  }
})

router.get('/me', requireAuth, (req, res) => {
  return res.json({
    id: req.user.id,
    email: req.user.email,
    displayName: req.user.display_name,
    isPlatformAdmin: req.user.isPlatformAdmin,
    assignments: req.user.assignments,
    permissions: [...req.user.permissions],
  })
})

export default router
