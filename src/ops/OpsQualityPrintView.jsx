// Smart Restaurant Ops — واجهة HACCP والعمليات والطباعة 57x30mm / A4 وتجهيز APK
import React, { useState } from 'react'
import { qualityPrintExcelEngine } from './qualityPrintExcelEngine'
import { operationsEngine } from '../operations/operationsEngine'
import { executiveAndApkEngine } from '../admin/executiveAndApkEngine'

export default function OpsQualityPrintView({ currentUser, onOpsUpdated }) {
  const [checkpointName, setCheckpointName] = useState('ثلاجة التحضير الرئيسية')
  const [readingValue, setReadingValue] = useState('2.5')
  const [labelItemName, setLabelItemName] = useState('ريب آي ستيك / قاعدة بوا')
  const [labelQty, setLabelQty] = useState('500g')
  const [expiryDays, setExpiryDays] = useState(3)
  const [printFormat, setPrintFormat] = useState('57x30mm')
  const [shiftAction, setShiftAction] = useState('check_in')
  const [apkConfig, setApkConfig] = useState(null)
  const [statusMsg, setStatusMsg] = useState('')
  const [errorMsg, setErrorMsg] = useState('')
  const [busy, setBusy] = useState(false)

  const restaurantId = currentUser?.restaurantId || 'rest_main'
  const branchId = currentUser?.branchId || 'br_1'

  const runOp = async (label, fn) => {
    setBusy(true)
    setStatusMsg('')
    setErrorMsg('')
    try {
      await fn()
      setStatusMsg(`تم تنفيذ: ${label}`)
      if (onOpsUpdated) await onOpsUpdated()
    } catch (err) {
      setErrorMsg(err?.message || 'حدث خطأ أثناء تنفيذ العملية')
    } finally {
      setBusy(false)
    }
  }

  const handleSaveHaccp = () =>
    runOp(`تسجيل قراءة HACCP (${checkpointName})`, async () => {
      const numericVal = Number(readingValue)
      if (Number.isNaN(numericVal)) throw new Error('أدخل قيمة قراءة صحيحة')

      if (typeof qualityPrintExcelEngine.recordHaccpReading === 'function') {
        await qualityPrintExcelEngine.recordHaccpReading({
          restaurantId,
          branchId,
          checkpointName,
          category: 'temperature',
          value: numericVal,
          unit: 'C',
          minAllowed: 0,
          maxAllowed: 5,
          actor: currentUser,
        })
      }
    })

  const handlePrintFifoSticker = () =>
    runOp(`تجهيز استيكر FIFO (${printFormat})`, async () => {
      const days = Number(expiryDays) || 1
      const now = new Date()
      const expDate = new Date(now.getTime() + days * 24 * 60 * 60 * 1000)

      const payload = {
        restaurantId,
        branchId,
        itemName: labelItemName,
        qty: labelQty,
        format: printFormat,
        preparedAt: now.toISOString(),
        expiresAt: expDate.toISOString(),
        actor: currentUser,
      }

      if (typeof qualityPrintExcelEngine.printFifoLabel === 'function') {
        await qualityPrintExcelEngine.printFifoLabel(payload)
      } else if (typeof qualityPrintExcelEngine.generatePrintablePayload === 'function') {
        await qualityPrintExcelEngine.generatePrintablePayload(payload)
      }
    })

  const handleShiftAttendance = () =>
    runOp(
      shiftAction === 'check_in' ? 'تسجيل دخول وردية' : 'تسجيل خروج وردية',
      async () => {
        if (typeof operationsEngine.recordShiftAttendance === 'function') {
          await operationsEngine.recordShiftAttendance({
            restaurantId,
            branchId,
            employeeId: currentUser?.id,
            employeeName: currentUser?.name,
            action: shiftAction,
            actor: currentUser,
          })
        }
      }
    )

  const handleExportExcel = () =>
    runOp('تصدير تقرير تشغيلي (Excel / CSV)', async () => {
      if (typeof qualityPrintExcelEngine.exportOperationalReport === 'function') {
        await qualityPrintExcelEngine.exportOperationalReport({
          restaurantId,
          branchId,
          actor: currentUser,
        })
      }
    })

  const handleGenerateApkSpec = () =>
    runOp('توليد إعدادات بناء نسخة APK', async () => {
      if (typeof executiveAndApkEngine.getApkBuildConfig === 'function') {
        const cfg = await executiveAndApkEngine.getApkBuildConfig({
          appName: 'Smart Restaurant Ops',
          packageId: 'com.smartrestaurant.ops',
          restaurantId,
          branchId,
        })
        setApkConfig(cfg)
      } else {
        setApkConfig({
          appName: 'Smart Restaurant Ops',
          packageId: 'com.smartrestaurant.ops',
          target: 'Android Capacitor / TWA',
          branchId,
        })
      }
    })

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
        الجودة (HACCP) والورديات والطباعة (57x30mm / A4) وتجهيز APK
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

      {/* تسجيل قراءة HACCP وحضور الوردية */}
      <div
        style={{
          display: 'flex',
          flexWrap: 'wrap',
          gap: '8px',
          alignItems: 'center',
          padding: '12px',
          background: '#fafafa',
          border: '1px solid #eee',
          borderRadius: '6px',
          marginBottom: '12px',
        }}
      >
        <strong>HACCP:</strong>
        <input
          type="text"
          value={checkpointName}
          onChange={(e) => setCheckpointName(e.target.value)}
          placeholder="نقطة الفحص"
          style={{ padding: '6px 8px', minWidth: '180px' }}
        />
        <input
          type="number"
          step="0.1"
          value={readingValue}
          onChange={(e) => setReadingValue(e.target.value)}
          style={{ width: '80px', padding: '6px 8px' }}
        />
        <span>°C</span>
        <button type="button" disabled={busy} onClick={handleSaveHaccp} style={{ padding: '6px 12px' }}>
          حفظ قراءة الحرارة
        </button>

        <span style={{ marginInlineStart: '12px' }}>
          <strong>الوردية:</strong>
        </span>
        <select
          value={shiftAction}
          onChange={(e) => setShiftAction(e.target.value)}
          style={{ padding: '6px 8px' }}
        >
          <option value="check_in">تسجيل دخول</option>
          <option value="check_out">تسجيل خروج</option>
        </select>
        <button type="button" disabled={busy} onClick={handleShiftAttendance} style={{ padding: '6px 12px' }}>
          تأكيد الوردية
        </button>
      </div>

      {/* طباعة استيكرات FIFO / الفواتير وتصدير التقارير و APK */}
      <div
        style={{
          display: 'flex',
          flexWrap: 'wrap',
          gap: '8px',
          alignItems: 'center',
          padding: '12px',
          background: '#fafafa',
          border: '1px solid #eee',
          borderRadius: '6px',
        }}
      >
        <strong>استيكر FIFO:</strong>
        <input
          type="text"
          value={labelItemName}
          onChange={(e) => setLabelItemName(e.target.value)}
          placeholder="اسم الصنف"
          style={{ padding: '6px 8px', minWidth: '170px' }}
        />
        <input
          type="text"
          value={labelQty}
          onChange={(e) => setLabelQty(e.target.value)}
          placeholder="الوزن / الكمية"
          style={{ width: '90px', padding: '6px 8px' }}
        />
        <input
          type="number"
          min="1"
          max="365"
          value={expiryDays}
          onChange={(e) => setExpiryDays(e.target.value)}
          style={{ width: '65px', padding: '6px 8px' }}
        />
        <span>يوم صلاحية</span>

        <select
          value={printFormat}
          onChange={(e) => setPrintFormat(e.target.value)}
          style={{ padding: '6px 8px' }}
        >
          <option value="57x30mm">حراري 57x30mm</option>
          <option value="80mm">إيصال حراري 80mm</option>
          <option value="A4">تقرير A4</option>
        </select>

        <button type="button" disabled={busy} onClick={handlePrintFifoSticker} style={{ padding: '6px 12px' }}>
          طباعة استيكر / إيصال
        </button>
        <button type="button" disabled={busy} onClick={handleExportExcel} style={{ padding: '6px 12px' }}>
          تصدير Excel
        </button>
        <button type="button" disabled={busy} onClick={handleGenerateApkSpec} style={{ padding: '6px 12px' }}>
          إعدادات APK
        </button>
      </div>

      {apkConfig && (
        <pre
          style={{
            marginTop: '12px',
            padding: '10px',
            background: '#f4f6f8',
            borderRadius: '6px',
            fontSize: '12px',
            overflowX: 'auto',
          }}
        >
          {JSON.stringify(apkConfig, null, 2)}
        </pre>
      )}
    </section>
  )
}
