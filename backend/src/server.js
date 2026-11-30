import express from 'express'
import dotenv from 'dotenv'
import { pool } from './db.js'
import authRoutes from './routes/auth.js'
import orgRoutes from './routes/org.js'
import ordersRoutes from './routes/orders.js'

dotenv.config()

const app = express()
app.use(express.json())

app.get('/health', async (_req, res) => {
  try {
    await pool.query('SELECT 1')
    return res.json({ ok: true, service: 'restaurant-erp-v7-api' })
  } catch (err) {
    return res.status(500).json({ ok: false, error: 'Database connection failed' })
  }
})

app.use('/api/auth', authRoutes)
app.use('/api/org', orgRoutes)
app.use('/api/orders', ordersRoutes)

const port = Number(process.env.PORT || 4000)
app.listen(port, () => {
  console.log(`Restaurant ERP V7 API running on port ${port}`)
})
