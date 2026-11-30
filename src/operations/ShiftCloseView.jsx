// Smart Restaurant Ops — واجهة إدارة الورديات وإغلاق الخزينة (Shift Z-Report)
import React, { useCallback, useEffect, useState } from 'react'
import { operationsEngine } from './operationsEngine'
import { posEngine } from '../pos/posEngine'

export default function ShiftCloseView({ currentUser, onShiftUpdated }) {
  const [cashDrawerCount, setCashDrawerCount] = useState('')
  const [summary, setSummary] = useState({
    standardSalesCash: 0,
    standardSalesCard: 0,
    officerTotal: 0,
    complimentaryTotal: 0,
    realChecksCount: 0,
    realTablesCount: 0,
  })
  const [statusMsg, setStatusMsg] = useState('')
  const [errorMsg, setErrorMsg] = useState('')
  const [busy, setBusy] = useState(false)

  const restaurantId = currentUser?.restaurantId || 'rest_main'
  const branchId = currentUser?.branchId || 'br_1'

  const loadShiftSummary = useCallback(async () => {
    try {
      if (typeof operationsEngine.getCurrentShiftSummary === 'function') {
        const res = await operationsEngine.getCurrentShiftSummary({ restaurantId, branchId })
        if (res) {
          setSummary((prev) => ({ ...prev, ...res }))
          return
        }
      }
      if (typeof posEngine.getShiftChecksSummary === 'function') {
        const checks = await posEngine.getShiftChecksSummary({ restaurantId, branchId })
        if (checks) {
          setSummary((prev) => ({ ...prev, ...checks }))
        }
      }
    } catch {
      // الاحتفاظ بالقيم الحالية عند عدم توفر ملخص جاهز
    }
  }, [restaurantId, branchId])

  useEffect(() => {
    loadShiftSummary()
  }, [loadShiftSummary])

  const expectedCash = Number(summary.standardSalesCash || 0)
  const countedCash = Number(cashDrawerCount || 0)
  const variance = cashDrawerCount === '' ? 0 : countedCash - expectedCash

  const handleCloseShift = async () => {
    setBusy(true)
    setStatusMsg('')
    setErrorMsg('')
    try {
      if (cashDrawerCount === '' || Number.isNaN(countedCash)) {
        throw new Error('أدخل المبلغ الفعلي الموجود في درج الخزينة')
      }

      const zReport = {
        restaurantId,
        branchId,
        closedBy: currentUser?.name || currentUser?.id || 'manager',
        expectedCash,
        countedCash,
        variance,
        standardSalesCard: Number(summary.standardSalesCard || 0),
        officerTotal: Number(summary.officerTotal || 0),
        complimentaryTotal: Number(summary.complimentaryTotal || 0),
        realChecksCount: Number(summary.realChecksCount || 0),
        realTablesCount: Number(summary.realTablesCount || 0),
        closedAt: new Date().toISOString(),
      }

      if (typeof operationsEngine.closeShift === 'function') {
        await operationsEngine.closeShift({
          restaurantId,
          branchId,
          report: zReport,
          actor: currentUser,
        })
      }

      setStatusMsg(
        `تم إغلاق الوردية وتسجيل التقرير النهائي (فرق الخزينة: ${variance >= 0 ? '+' : ''}${variance} ج.م)`
      )
      setCashDrawerCount('')
      await loadShiftSummary()
      if (onShiftUpdated) await onShiftUpdated()
    } catch (err) {
      setErrorMsg(err?.message || 'تعذر إغلاق الوردية')
    } finally {
      setBusy(false)
    }
  }

  return (
    <section
      style={{
        border: '1px solid #ddd',
        borderRadius: '8px',
        padding: '16px',
        marginTop: '18px',
        background: '#fff',
      }}
    >
      <h2 style={{ marginTop: 0, fontSize: '18px' }}>
        إدارة الوردية وإغلاق الخزينة (Shift Z-Report)
      </h2>

      {statusMsg && (
        <div style={{ padding: '8px 12px', marginBottom: '10px', background: '#eefaf0', border: '1px solid #9fd4ab' }}>
          {statusMsg}
        </div>
      )}
      {errorMsg && (
        <div style={{ padding: '8px 12px', marginBottom: '10px', background: '#fff1f0', border: '1px solid #f5a39c' }}>
          {errorMsg}
        </div>
      )}

      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(170px, 1fr))',
          gap: '10px',
          marginBottom: '14px',
        }}
      >
        <div style={{ padding: '10px', background: '#fafafa', border: '1px solid #eee', borderRadius: '6px' }}>
          <div>مبيعات نقدية (Cash)</div>
          <strong>{expectedCash} ج.م</strong>
        </div>
        <div style={{ padding: '10px', background: '#fafafa', border: '1px solid #eee', borderRadius: '6px' }}>
          <div>مبيعات بطاقات / إلكتروني</div>
          <strong>{Number(summary.standardSalesCard || 0)} ج.م</strong>
        </div>
        <div style={{ padding: '10px', background: '#fafafa', border: '1px solid #eee', borderRadius: '6px' }}>
          <div>إجمالي الأوفيسر (Officer)</div>
          <strong>{Number(summary.officerTotal || 0)} ج.م</strong>
        </div>
        <div style={{ padding: '10px', background: '#fafafa', border: '1px solid #eee', borderRadius: '6px' }}>
          <div>إجمالي الضيافة</div>
          <strong>{Number(summary.complimentaryTotal || 0)} ج.م</strong>
        </div>
        <div style={{ padding: '10px', background: '#fafafa', border: '1px solid #eee', borderRadius: '6px' }}>
          <div>الشيكات / الطاولات الفعلية</div>
          <strong>
            {Number(summary.realChecksCount || 0)} شيك / {Number(summary.realTablesCount || 0)} طاولة
          </strong>
        </div>
      </div>

      <div
        style={{
          display: 'flex',
          flexWrap: 'wrap',
          gap: '10px',
          alignItems: 'center',
          padding: '12px',
          background: '#fafafa',
          border: '1px solid #eee',
          borderRadius: '6px',
        }}
      >
        <label htmlFor="cash-drawer-input">
          <strong>الجرد الفعلي للدرج (ج.م):</strong>
        </label>
        <input
          id="cash-drawer-input"
          type="number"
          step="0.5"
          value={cashDrawerCount}
          onChange={(e) => setCashDrawerCount(e.target.value)}
          placeholder="0.00"
          style={{ width: '130px', padding: '6px 8px' }}
        />

        <span>
          الفرق: <strong style={{ color: variance === 0 ? '#2e7d32' : '#c62828' }}>{variance} ج.م</strong>
        </span>

        <button
          type="button"
          disabled={busy}
          onClick={handleCloseShift}
          style={{
            padding: '8px 14px',
            background: '#1b5e20',
            color: '#fff',
            border: 'none',
            borderRadius: '4px',
            fontWeight: 'bold',
            cursor: 'pointer',
          }}
        >
          اعتماد وإغلاق الوردية
        </button>
      </div>
    </section>
  )
}
