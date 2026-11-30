// Smart Restaurant Ops — واجهة المخزون والـ BOM والكروت التشغيلية بالجرام
import React, { useCallback, useEffect, useState } from 'react'
import { inventoryEngine } from './inventoryEngine'

const DEFAULT_INGREDIENTS = [
  {
    id: 'ing_ribeye_raw',
    name: 'لحم ريب آي خام',
    unit: 'g',
    currentStock: 12000,
    reorderPoint: 3000,
    costPerUnit: 0.75,
  },
  {
    id: 'ing_dough_ball',
    name: 'عجينة بيتزا / فطير',
    unit: 'g',
    currentStock: 15000,
    reorderPoint: 4000,
    costPerUnit: 0.04,
  },
  {
    id: 'ing_mozzarella',
    name: 'جبنة موتزاريلا',
    unit: 'g',
    currentStock: 8000,
    reorderPoint: 2000,
    costPerUnit: 0.28,
  },
  {
    id: 'ing_boire_base',
    name: 'قاعدة بوا (بصل وكرفس مشوّح)',
    unit: 'g',
    currentStock: 6000,
    reorderPoint: 1500,
    costPerUnit: 0.09,
  },
]

const DEFAULT_BOM_CARDS = [
  {
    productId: 'prd_ribeye',
    productName: 'ريب آي ستيك (300g)',
    yieldGrams: 300,
    components: [
      { ingredientId: 'ing_ribeye_raw', qty: 300, unit: 'g' },
      { ingredientId: 'ing_boire_base', qty: 40, unit: 'g' },
    ],
  },
  {
    productId: 'prd_pizza',
    productName: 'بيتزا مارغريتا (420g)',
    yieldGrams: 420,
    components: [
      { ingredientId: 'ing_dough_ball', qty: 260, unit: 'g' },
      { ingredientId: 'ing_mozzarella', qty: 160, unit: 'g' },
    ],
  },
]

export default function InventoryBomView({ currentUser, onInventoryUpdated }) {
  const [ingredients, setIngredients] = useState(DEFAULT_INGREDIENTS)
  const [bomCards, setBomCards] = useState(DEFAULT_BOM_CARDS)
  const [selectedIngredientId, setSelectedIngredientId] = useState(DEFAULT_INGREDIENTS[0].id)
  const [gramsAmount, setGramsAmount] = useState(1000)
  const [wasteReason, setWasteReason] = useState('هدر تشذيب وتحضير بالجرام')
  const [selectedProductId, setSelectedProductId] = useState(DEFAULT_BOM_CARDS[0].productId)
  const [soldQty, setSoldQty] = useState(1)
  const [statusMsg, setStatusMsg] = useState('')
  const [errorMsg, setErrorMsg] = useState('')
  const [busy, setBusy] = useState(false)

  const restaurantId = currentUser?.restaurantId || 'rest_main'
  const branchId = currentUser?.branchId || 'br_1'

  const loadInventoryState = useCallback(async () => {
    try {
      if (typeof inventoryEngine.getIngredients === 'function') {
        const stored = await inventoryEngine.getIngredients(restaurantId, branchId)
        if (Array.isArray(stored) && stored.length > 0) {
          setIngredients(stored)
        }
      }
      if (typeof inventoryEngine.getBomCards === 'function') {
        const storedBom = await inventoryEngine.getBomCards(restaurantId, branchId)
        if (Array.isArray(storedBom) && storedBom.length > 0) {
          setBomCards(storedBom)
        }
      }
    } catch {
      // الاحتفاظ بالقيم الافتراضية الجاهزة للتجربة في حال عدم وجود سجلات سابقة
    }
  }, [restaurantId, branchId])

  useEffect(() => {
    loadInventoryState()
  }, [loadInventoryState])

  const executeOp = async (label, actionFn) => {
    setBusy(true)
    setStatusMsg('')
    setErrorMsg('')
    try {
      await actionFn()
      setStatusMsg(`تم تنفيذ: ${label}`)
      await loadInventoryState()
      if (onInventoryUpdated) await onInventoryUpdated()
    } catch (err) {
      setErrorMsg(err?.message || 'تعذر إتمام العملية على المخزون')
    } finally {
      setBusy(false)
    }
  }

  const handleReceiveStock = () =>
    executeOp(`إضافة ${gramsAmount}g للمخزون`, async () => {
      const qty = Number(gramsAmount)
      if (!qty || qty <= 0) throw new Error('أدخل كمية صحيحة بالجرام')

      if (typeof inventoryEngine.receiveStock === 'function') {
        await inventoryEngine.receiveStock({
          restaurantId,
          branchId,
          ingredientId: selectedIngredientId,
          qty,
          actor: currentUser,
        })
      }

      setIngredients((prev) =>
        prev.map((item) =>
          item.id === selectedIngredientId
            ? { ...item, currentStock: Number(item.currentStock || 0) + qty }
            : item
        )
      )
    })

  const handleRecordWaste = () =>
    executeOp(`تسجيل هدر ${gramsAmount}g`, async () => {
      const qty = Number(gramsAmount)
      if (!qty || qty <= 0) throw new Error('أدخل كمية هدر صحيحة بالجرام')

      if (typeof inventoryEngine.recordWaste === 'function') {
        await inventoryEngine.recordWaste({
          restaurantId,
          branchId,
          ingredientId: selectedIngredientId,
          qty,
          reason: wasteReason,
          actor: currentUser,
        })
      }

      setIngredients((prev) =>
        prev.map((item) =>
          item.id === selectedIngredientId
            ? { ...item, currentStock: Math.max(0, Number(item.currentStock || 0) - qty) }
            : item
        )
      )
    })

  const handleTestBomDeduction = () =>
    executeOp(`خصم BOM لعدد ${soldQty} من الصنف المختار`, async () => {
      const count = Number(soldQty)
      if (!count || count <= 0) throw new Error('أدخل عدد وحدات صحيح')

      const card = bomCards.find((c) => c.productId === selectedProductId)
      if (!card) throw new Error('كارت التشغيل غير موجود')

      if (typeof inventoryEngine.deductBomForSoldItems === 'function') {
        await inventoryEngine.deductBomForSoldItems({
          restaurantId,
          branchId,
          soldItems: [{ productId: card.productId, qty: count }],
          referenceId: `bom_test_${Date.now()}`,
          actor: currentUser,
        })
      }

      setIngredients((prev) =>
        prev.map((ing) => {
          const comp = card.components.find((c) => c.ingredientId === ing.id)
          if (!comp) return ing
          const deductGrams = comp.qty * count
          return {
            ...ing,
            currentStock: Math.max(0, Number(ing.currentStock || 0) - deductGrams),
          }
        })
      )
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
        المخزون والـ BOM والكروت التشغيلية (بالجرام)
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

      {/* جدول أرصدة الخامات ونقاط إعادة الطلب */}
      <table style={{ width: '100%', borderCollapse: 'collapse', marginBottom: '16px' }}>
        <thead>
          <tr style={{ background: '#f4f4f4', textAlign: 'right' }}>
            <th style={{ padding: '8px', borderBottom: '1px solid #ddd' }}>الخامة / المكون</th>
            <th style={{ padding: '8px', borderBottom: '1px solid #ddd' }}>الرصيد الحالي</th>
            <th style={{ padding: '8px', borderBottom: '1px solid #ddd' }}>حد إعادة الطلب</th>
            <th style={{ padding: '8px', borderBottom: '1px solid #ddd' }}>الحالة</th>
          </tr>
        </thead>
        <tbody>
          {ingredients.map((ing) => {
            const isLow = Number(ing.currentStock) <= Number(ing.reorderPoint)
            return (
              <tr key={ing.id} style={{ borderBottom: '1px solid #eee' }}>
                <td style={{ padding: '8px' }}>{ing.name}</td>
                <td style={{ padding: '8px' }}>
                  <strong>{ing.currentStock}</strong> {ing.unit || 'g'}
                </td>
                <td style={{ padding: '8px' }}>
                  {ing.reorderPoint} {ing.unit || 'g'}
                </td>
                <td style={{ padding: '8px', color: isLow ? '#c62828' : '#2e7d32', fontWeight: 'bold' }}>
                  {isLow ? 'منخفض / إعادة طلب' : 'سليم'}
                </td>
              </tr>
            )
          })}
        </tbody>
      </table>

      {/* حركة استلام أو هدر بالجرام */}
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
          marginBottom: '14px',
        }}
      >
        <select
          aria-label="اختيار الخامة"
          value={selectedIngredientId}
          onChange={(e) => setSelectedIngredientId(e.target.value)}
          style={{ padding: '6px 10px' }}
        >
          {ingredients.map((ing) => (
            <option key={ing.id} value={ing.id}>
              {ing.name}
            </option>
          ))}
        </select>

        <input
          type="number"
          min="1"
          step="50"
          value={gramsAmount}
          onChange={(e) => setGramsAmount(e.target.value)}
          style={{ width: '110px', padding: '6px 8px' }}
        />
        <span>جم</span>

        <input
          type="text"
          value={wasteReason}
          onChange={(e) => setWasteReason(e.target.value)}
          placeholder="سبب الهدر"
          style={{ flex: '1 1 180px', padding: '6px 8px' }}
        />

        <button type="button" disabled={busy} onClick={handleReceiveStock} style={{ padding: '6px 12px' }}>
          + توريد رصيد
        </button>
        <button type="button" disabled={busy} onClick={handleRecordWaste} style={{ padding: '6px 12px' }}>
          تسجيل هدر
        </button>
      </div>

      {/* الكروت التشغيلية واختبار خصم BOM */}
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
        <strong>كارت تشغيل (BOM):</strong>
        <select
          aria-label="اختيار كارت التشغيل"
          value={selectedProductId}
          onChange={(e) => setSelectedProductId(e.target.value)}
          style={{ padding: '6px 10px' }}
        >
          {bomCards.map((card) => (
            <option key={card.productId} value={card.productId}>
              {card.productName}
            </option>
          ))}
        </select>

        <input
          type="number"
          min="1"
          value={soldQty}
          onChange={(e) => setSoldQty(e.target.value)}
          style={{ width: '75px', padding: '6px 8px' }}
        />
        <span>وجبة</span>

        <button type="button" disabled={busy} onClick={handleTestBomDeduction} style={{ padding: '6px 12px' }}>
          تنفيذ خصم BOM
        </button>
      </div>
    </section>
  )
        }
