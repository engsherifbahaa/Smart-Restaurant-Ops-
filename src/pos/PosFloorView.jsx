// Smart Restaurant Ops — واجهة إدارة الصالة والشيكات للكابتن (نقل أصناف وتقسيم بالأسماء)
import React, { useCallback, useEffect, useState } from 'react'
import { posEngine } from './posEngine'
import { inventoryEngine } from '../inventory/inventoryEngine'
import { isBranchManagerOrAbove } from '../auth/rbacEngine'

export default function PosFloorView({ currentUser, onCheckUpdated }) {
  const [tables, setTables] = useState([])
  const [activeChecks, setActiveChecks] = useState([])
  const [activeTable, setActiveTable] = useState(null)
  const [activeCheck, setActiveCheck] = useState(null)
  const [selectedLineItemId, setSelectedLineItemId] = useState('')
  const [targetCheckId, setTargetCheckId] = useState('')
  const [targetTableId, setTargetTableId] = useState('')
  const [guestNamesText, setGuestNamesText] = useState('ضيف 1, ضيف 2')
  const [checkType, setCheckType] = useState('standard')
  const [statusMsg, setStatusMsg] = useState('')
  const [errorMsg, setErrorMsg] = useState('')

  const sampleMenu = [
    { id: 'prd_ribeye', name: 'ريب آي ستيك', price: 480 },
    { id: 'prd_pizza', name: 'بيتزا مارغريتا', price: 210 },
    { id: 'prd_burger', name: 'برجر كلاسيك', price: 190 },
    { id: 'prd_feteer', name: 'فطير شرقي مشكل', price: 230 },
  ]

  const restaurantId = currentUser?.restaurantId || 'rest_main'
  const branchId = currentUser?.branchId || 'br_1'

  const loadFloorData = useCallback(async () => {
    try {
      const activeTables = await posEngine.getActiveTables(restaurantId, branchId)
      setTables(activeTables || [])
      if (typeof posEngine.getOpenChecks === 'function') {
        const open = await posEngine.getOpenChecks(restaurantId, branchId)
        setActiveChecks(open || [])
      }
    } catch {
      setErrorMsg('حدث خطأ أثناء تحميل بيانات الصالة')
    }
  }, [restaurantId, branchId])

  useEffect(() => {
    loadFloorData()
  }, [loadFloorData])

  const handleSelectTable = async (table) => {
    setActiveTable(table)
    setErrorMsg('')
    setStatusMsg('')
    setSelectedLineItemId('')
    if (table.activeCheckId) {
      const check = await posEngine.getCheckById(table.activeCheckId)
      setActiveCheck(check)
      setCheckType(check?.type || 'standard')
    } else {
      setActiveCheck(null)
    }
  }

  const handleOpenCheck = async () => {
    if (!activeTable) return
    try {
      const newCheck = await posEngine.openTableCheck({
        restaurantId,
        branchId,
        tableId: activeTable.id,
        tableName: activeTable.name,
        captainId: currentUser.id,
        captainName: currentUser.name,
        label: `شيك ${activeTable.name}`,
        items: [],
        actor: currentUser,
      })
      setActiveCheck(newCheck)
      await loadFloorData()
      setStatusMsg(`تم فتح شيك جديد على ${activeTable.name}`)
      if (onCheckUpdated) onCheckUpdated()
    } catch (err) {
      setErrorMsg(err.message || 'فشل فتح الشيك')
    }
  }

  const handleAddItem = async (item) => {
    if (!activeCheck) return
    try {
      const updatedCheck = await posEngine.addItemToCheck({
        checkId: activeCheck.id,
        item: { productId: item.id, name: item.name, qty: 1, price: item.price },
        actor: currentUser,
      })
      setActiveCheck(updatedCheck)
      setStatusMsg(`تمت إضافة ${item.name}`)
      if (onCheckUpdated) onCheckUpdated()
    } catch (err) {
      setErrorMsg(err.message)
    }
  }

  const handleRemoveItem = async (lineItemId) => {
    if (!activeCheck) return
    if (!isBranchManagerOrAbove(currentUser)) {
      setErrorMsg('تنبيه: صلاحية إلغاء الأصناف تتطلب موافقة مدير الفرع')
      return
    }
    try {
      const updatedCheck = await posEngine.removeItemFromCheck({
        checkId: activeCheck.id,
        lineItemId,
        actor: currentUser,
      })
      setActiveCheck(updatedCheck)
      setStatusMsg('تم حذف الصنف من الشيك')
      if (onCheckUpdated) onCheckUpdated()
    } catch (err) {
      setErrorMsg(err.message)
    }
  }

  const handleTransferItemToCheck = async () => {
    if (!activeCheck || !selectedLineItemId || !targetCheckId) return
    try {
      if (typeof posEngine.transferItemBetweenChecks === 'function') {
        await posEngine.transferItemBetweenChecks({
          fromCheckId: activeCheck.id,
          toCheckId: targetCheckId,
          lineItemId: selectedLineItemId,
          actor: currentUser,
        })
      } else if (typeof posEngine.moveItemToCheck === 'function') {
        await posEngine.moveItemToCheck({
          sourceCheckId: activeCheck.id,
          destinationCheckId: targetCheckId,
          lineItemId: selectedLineItemId,
          actor: currentUser,
        })
      } else {
        throw new Error('دالة نقل الصنف بين الشيكات غير مفعلة في posEngine')
      }

      const refreshed = await posEngine.getCheckById(activeCheck.id)
      setActiveCheck(refreshed)
      setSelectedLineItemId('')
      await loadFloorData()
      setStatusMsg('تم نقل الصنف إلى الشيك المحدد بنجاح')
      if (onCheckUpdated) onCheckUpdated()
    } catch (err) {
      setErrorMsg(err.message || 'تعذر نقل الصنف بين الشيكات')
    }
  }

  const handleMoveTable = async () => {
    if (!activeCheck || !targetTableId) return
    try {
      await posEngine.moveTableCheck({
        checkId: activeCheck.id,
        fromTableId: activeTable.id,
        toTableId: targetTableId,
        actor: currentUser,
      })
      setStatusMsg('تم نقل الشيك بنجاح إلى الطاولة الجديدة')
      setActiveCheck(null)
      setActiveTable(null)
      await loadFloorData()
      if (onCheckUpdated) onCheckUpdated()
    } catch (err) {
      setErrorMsg(err.message || 'فشل نقل الطاولة')
    }
  }

  const handleSplitByGuests = async () => {
    if (!activeCheck) return
    const guestNames = guestNamesText
      .split(/[,،\n]+/)
      .map((s) => s.trim())
      .filter(Boolean)

    if (guestNames.length < 2) {
      setErrorMsg('أدخل اسمين على الأقل مفصولين بفاصلة لتقسيم الشيك بالأسماء')
      return
    }

    try {
      if (typeof posEngine.splitCheckByGuests === 'function') {
        await posEngine.splitCheckByGuests({
          checkId: activeCheck.id,
          guestNames,
          actor: currentUser,
        })
      } else {
        await posEngine.splitCheck({
          checkId: activeCheck.id,
          partsCount: guestNames.length,
          guestNames,
          actor: currentUser,
        })
      }
      setStatusMsg(`تم تقسيم الشيك إلى (${guestNames.join(' - ')})`)
      await loadFloorData()
      if (onCheckUpdated) onCheckUpdated()
    } catch (err) {
      setErrorMsg(err.message || 'فشل تقسيم الشيك بالأسماء')
    }
  }

  const handleCloseAndPay = async () => {
    if (!activeCheck) return
    try {
      await inventoryEngine.deductBomForSoldItems({
        restaurantId,
        branchId,
        soldItems: activeCheck.items.map((i) => ({ productId: i.productId, qty: i.qty })),
        referenceId: activeCheck.id,
        actor: currentUser,
      })

      await posEngine.closeAndPayCheck({
        checkId: activeCheck.id,
        paymentType: 'cash',
        type: checkType,
        actor: currentUser,
      })

      setStatusMsg(
        `تم إغلاق وتسديد الشيك (${checkType === 'officer' ? 'أوفيسر' : checkType === 'complimentary' ? 'ضيافة' : 'نقدي'}) وخصم المكونات من المخزون`
      )
      setActiveCheck(null)
      setActiveTable(null)
      await loadFloorData()
      if (onCheckUpdated) onCheckUpdated()
    } catch (err) {
      setErrorMsg(err.message || 'فشل إغلاق الشيك')
    }
  }

  return (
    <div style={{ display: 'grid', gridTemplateColumns: '1fr 1.25fr', gap: '16px', padding: '10px' }}>
      <section style={{ border: '1px solid #ddd', padding: '14px', borderRadius: '8px', background: '#fafafa' }}>
        <h3 style={{ marginTop: 0 }}>خريطة طاولات الصالة</h3>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(100px, 1fr))', gap: '10px' }}>
          {tables.map((tbl) => {
            const isSelected = activeTable?.id === tbl.id
            const isBusy = Boolean(tbl.activeCheckId)
            return (
              <button
                key={tbl.id}
                type="button"
                onClick={() => handleSelectTable(tbl)}
                style={{
                  padding: '16px 8px',
                  borderRadius: '6px',
                  border: isSelected ? '2px solid #0070f3' : '1px solid #ccc',
                  background: isBusy ? '#ffeef0' : '#eefaf0',
                  fontWeight: 'bold',
                  cursor: 'pointer',
                }}
              >
                <div>{tbl.name}</div>
                <small style={{ color: isBusy ? '#d91c1c' : '#2e7d32' }}>
                  {isBusy ? 'مشغولة' : 'متاحة'}
                </small>
              </button>
            )
          })}
        </div>
      </section>

      <section style={{ border: '1px solid #ddd', padding: '14px', borderRadius: '8px' }}>
        <h3 style={{ marginTop: 0 }}>
          {activeTable ? `تفاصيل ${activeTable.name}` : 'اختر طاولة للبدء'}
        </h3>

        {statusMsg && <div style={{ color: 'green', marginBottom: '8px' }}>{statusMsg}</div>}
        {errorMsg && <div style={{ color: 'red', marginBottom: '8px' }}>{errorMsg}</div>}

        {activeTable && !activeCheck && (
          <button type="button" onClick={handleOpenCheck} style={{ padding: '10px 18px', fontSize: '15px' }}>
            + فتح شيك جديد
          </button>
        )}

        {activeCheck && (
          <div>
            <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '10px' }}>
              <span>رقم الشيك: <strong>{activeCheck.id}</strong></span>
              <span>الكابتن: <strong>{activeCheck.captainName}</strong></span>
            </div>

            <div style={{ marginBottom: '12px', background: '#f5f5f5', padding: '8px', borderRadius: '4px' }}>
              <label style={{ marginRight: '8px' }}>نوع الشيك: </label>
              <select value={checkType} onChange={(e) => setCheckType(e.target.value)} style={{ padding: '4px 8px' }}>
                <option value="standard">مبيعات عادية</option>
                <option value="officer">أوفيسر (Officer)</option>
                <option value="complimentary">ضيافة (Complimentary)</option>
              </select>
            </div>

            <table style={{ width: '100%', borderCollapse: 'collapse', marginBottom: '12px' }}>
              <thead>
                <tr style={{ background: '#eee', textAlign: 'right' }}>
                  <th style={{ padding: '6px' }}>اختيار</th>
                  <th style={{ padding: '6px' }}>الصنف</th>
                  <th style={{ padding: '6px' }}>العدد</th>
                  <th style={{ padding: '6px' }}>السعر</th>
                  <th style={{ padding: '6px' }}>حذف</th>
                </tr>
              </thead>
              <tbody>
                {activeCheck.items?.map((item, idx) => {
                  const rowId = item.lineItemId || `${item.productId}_${idx}`
                  return (
                    <tr key={rowId} style={{ borderBottom: '1px solid #eee' }}>
                      <td style={{ padding: '6px' }}>
                        <input
                          type="radio"
                          name="selectedLineItem"
                          checked={selectedLineItemId === rowId}
                          onChange={() => setSelectedLineItemId(rowId)}
                        />
                      </td>
                      <td style={{ padding: '6px' }}>{item.name}</td>
                      <td style={{ padding: '6px' }}>{item.qty}</td>
                      <td style={{ padding: '6px' }}>{item.price * item.qty} ج.م</td>
                      <td style={{ padding: '6px' }}>
                        <button
                          type="button"
                          onClick={() => handleRemoveItem(item.lineItemId)}
                          style={{ background: '#ff4d4f', color: '#fff', border: 'none', borderRadius: '3px', cursor: 'pointer' }}
                        >
                          ✕
                        </button>
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>

            <div style={{ fontSize: '16px', fontWeight: 'bold', marginBottom: '12px' }}>
              الإجمالي: {activeCheck.items?.reduce((sum, i) => sum + i.price * i.qty, 0) || 0} ج.م
            </div>

            <div style={{ borderTop: '1px solid #eee', paddingTop: '10px', marginBottom: '12px' }}>
              <div><strong>إضافة صنف سريع:</strong></div>
              <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap', marginTop: '6px' }}>
                {sampleMenu.map((m) => (
                  <button key={m.id} type="button" onClick={() => handleAddItem(m)} style={{ padding: '6px 10px' }}>
                    + {m.name} ({m.price}ج)
                  </button>
                ))}
              </div>
            </div>

            {/* نقل صنف محدد إلى شيك آخر نشط */}
            <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap', alignItems: 'center', marginBottom: '10px' }}>
              <select
                value={targetCheckId}
                onChange={(e) => setTargetCheckId(e.target.value)}
                style={{ padding: '6px' }}
              >
                <option value="">اختر شيكًا لنقل الصنف المحدد إليه...</option>
                {activeChecks
                  .filter((c) => c.id !== activeCheck.id)
                  .map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.label || c.id} ({c.tableName || c.tableId})
                    </option>
                  ))}
              </select>
              <button
                type="button"
                onClick={handleTransferItemToCheck}
                disabled={!selectedLineItemId || !targetCheckId}
              >
                نقل الصنف لشيك آخر
              </button>
            </div>

            {/* نقل الطاولة بالكامل وتقسيم الشيك بالأسماء */}
            <div style={{ display: 'flex', flexDirection: 'column', gap: '8px', borderTop: '1px solid #eee', paddingTop: '10px' }}>
              <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap', alignItems: 'center' }}>
                <select value={targetTableId} onChange={(e) => setTargetTableId(e.target.value)} style={{ padding: '6px' }}>
                  <option value="">اختر طاولة لنقل الشيك...</option>
                  {tables.filter((t) => t.id !== activeTable.id && !t.activeCheckId).map((t) => (
                    <option key={t.id} value={t.id}>{t.name}</option>
                  ))}
                </select>
                <button type="button" onClick={handleMoveTable} disabled={!targetTableId}>
                  نقل الشيك لطاولة أخرى
                </button>
              </div>

              <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap', alignItems: 'center' }}>
                <input
                  type="text"
                  value={guestNamesText}
                  onChange={(e) => setGuestNamesText(e.target.value)}
                  placeholder="أسماء الضيوف (مثال: ضيف 1, ضيف 2)"
                  style={{ flex: '1 1 200px', padding: '6px 8px' }}
                />
                <button type="button" onClick={handleSplitByGuests}>تقسيم الشيك بالأسماء</button>
              </div>

              <button
                type="button"
                onClick={handleCloseAndPay}
                style={{ padding: '10px', background: '#2e7d32', color: '#fff', border: 'none', borderRadius: '4px', fontWeight: 'bold', marginTop: '6px', cursor: 'pointer' }}
              >
                إغلاق الشيك وتسديد الفاتورة + خصم المخزون
              </button>
            </div>
          </div>
        )}
      </section>
    </div>
  )
}
: 'bold', marginBottom: '12px' }}>
              الإجمالي: {activeCheck.items?.reduce((sum, i) => sum + i.price * i.qty, 0) || 0} ج.م
            </div>

            {/* لوحة إضافة أصناف سريعة */}
            <div style={{ borderTop: '1px solid #eee', paddingTop: '10px', marginBottom: '12px' }}>
              <div><strong>إضافة صنف سريع:</strong></div>
              <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap', marginTop: '6px' }}>
                {sampleMenu.map((m) => (
                  <button key={m.id} type="button" onClick={() => handleAddItem(m)} style={{ padding: '6px 10px' }}>
                    + {m.name} ({m.price}ج)
                  </button>
                ))}
              </div>
            </div>

            {/* عمليات الشيك: نقل وطاولة وتقسيم وتسديد */}
            <div style={{ display: 'flex', flexDirection: 'column', gap: '8px', borderTop: '1px solid #eee', paddingTop: '10px' }}>
              <div style={{ display: 'flex', gap: '6px', alignItems: 'center' }}>
                <select value={targetTableId} onChange={(e) => setTargetTableId(e.target.value)} style={{ padding: '6px' }}>
                  <option value="">اختر طاولة لنقل الشيك...</option>
                  {tables.filter((t) => t.id !== activeTable.id && !t.activeCheckId).map((t) => (
                    <option key={t.id} value={t.id}>{t.name}</option>
                  ))}
                </select>
                <button type="button" onClick={handleMoveTable} disabled={!targetTableId}>
                  نقل الشيك لطاولة أخرى
                </button>
              </div>

              <div style={{ display: 'flex', gap: '6px', alignItems: 'center' }}>
                <input
                  type="number"
                  min="2"
                  max="6"
                  value={splitCount}
                  onChange={(e) => setSplitCount(e.target.value)}
                  style={{ width: '60px', padding: '6px' }}
                />
                <button type="button" onClick={handleSplitCheck}>تقسيم الشيك</button>
              </div>

              <button
                type="button"
                onClick={handleCloseAndPay}
                style={{ padding: '10px', background: '#2e7d32', color: '#fff', border: 'none', borderRadius: '4px', fontWeight: 'bold', marginTop: '6px', cursor: 'pointer' }}
              >
                إغلاق الشيك وتسديد الفاتورة + خصم المخزون
              </button>
            </div>
          </div>
        )}
      </section>
    </div>
  )
      }

