import React, { useMemo, useState } from 'react'

const CATEGORIES = [
  { key: 'الكل', label: 'الكل' },
  { key: 'مقبلات', label: 'مقبلات (Appetizers)' },
  { key: 'باستا', label: 'باستا (Pasta)' },
  { key: 'رئيسي', label: 'رئيسي (Main)' },
  { key: 'مشروبات', label: 'مشروبات (Drinks)' },
]

const SAMPLE_PRODUCTS = [
  { id: 1, name: 'بطاطس مقلية', cat: 'مقبلات', price: 85 },
  { id: 2, name: 'سلطة خضراء', cat: 'مقبلات', price: 95 },
  { id: 3, name: 'Chicken Alfredo', cat: 'باستا', price: 245 },
  { id: 4, name: 'Shrimp Rosé', cat: 'باستا', price: 310 },
  { id: 5, name: 'Grilled Chicken', cat: 'رئيسي', price: 290 },
  { id: 6, name: 'Beef Fajita', cat: 'رئيسي', price: 340 },
  { id: 7, name: 'Fresh Juice', cat: 'مشروبات', price: 75 },
  { id: 8, name: 'Iced Coffee', cat: 'مشروبات', price: 95 },
]

const ORDER_TYPES = [
  { value: 'dinein', label: 'داخل المطعم' },
  { value: 'takeaway', label: 'Take Away' },
  { value: 'delivery', label: 'Delivery' },
  { value: 'platform', label: 'منصة خارجية' },
]

const TABLES = ['طاولة 01', 'طاولة 02', 'طاولة 03', 'طاولة 04', 'بدون طاولة']
const PAYMENT_METHODS = ['Cash', 'Visa', 'InstaPay', 'Credit / حساب']

const fmt = (n) => `${Number(n || 0).toFixed(2)} ج.م`

export default function PosV3View() {
  const [orderType, setOrderType] = useState('dinein')
  const [table, setTable] = useState('طاولة 01')
  const [search, setSearch] = useState('')
  const [activeCat, setActiveCat] = useState('الكل')
  const [cart, setCart] = useState({})
  const [note, setNote] = useState('')
  const [payModalOpen, setPayModalOpen] = useState(false)
  const [paymentMethod, setPaymentMethod] = useState('Cash')

  const filteredProducts = useMemo(() => {
    const q = search.trim().toLowerCase()
    return SAMPLE_PRODUCTS.filter((p) => {
      const matchCat = activeCat === 'الكل' || p.cat === activeCat
      const matchQuery = !q || p.name.toLowerCase().includes(q) || p.cat.toLowerCase().includes(q)
      return matchCat && matchQuery
    })
  }, [activeCat, search])

  const cartEntries = useMemo(
    () =>
      Object.entries(cart)
        .map(([id, qty]) => {
          const product = SAMPLE_PRODUCTS.find((p) => String(p.id) === String(id))
          return product ? { product, qty } : null
        })
        .filter(Boolean),
    [cart]
  )

  const subtotal = useMemo(
    () => cartEntries.reduce((sum, entry) => sum + entry.product.price * entry.qty, 0),
    [cartEntries]
  )

  // قيم تجريبية داخل الواجهة لحين ربط إعدادات المطعم المعتمدة
  const service = subtotal * 0.12
  const tax = (subtotal + service) * 0.14
  const grandTotal = subtotal + service + tax

  const addItem = (id) => {
    setCart((prev) => ({ ...prev, [id]: (prev[id] || 0) + 1 }))
  }

  const adjustItem = (id, delta) => {
    setCart((prev) => {
      const nextQty = (prev[id] || 0) + delta
      const next = { ...prev }
      if (nextQty <= 0) {
        delete next[id]
      } else {
        next[id] = nextQty
      }
      return next
    })
  }

  const clearCart = () => {
    setCart({})
    setNote('')
  }

  const handleAddNote = () => {
    const nextNote = window.prompt('أدخل ملاحظة للطلب:', note)
    if (nextNote !== null) {
      setNote(nextNote)
    }
  }

  const handleOpenCheckout = () => {
    if (!cartEntries.length) {
      window.alert('أضف صنفًا أولًا')
      return
    }
    setPayModalOpen(true)
  }

  const handleConfirmPayment = () => {
    window.alert(
      `تم تسجيل عملية دفع تجريبية باستخدام ${paymentMethod} — لا يوجد حفظ فعلي أو خصم مخزون بعد.`
    )
    setPayModalOpen(false)
    clearCart()
  }

  const orderTypeLabel =
    ORDER_TYPES.find((t) => t.value === orderType)?.label || 'داخل المطعم'

  return (
    <div dir="rtl" style={{ maxWidth: '1300px', margin: '0 auto', color: '#172333' }}>
      <div
        style={{
          background: '#17324d',
          color: '#ffffff',
          padding: '16px 20px',
          borderRadius: '14px',
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          gap: '12px',
          flexWrap: 'wrap',
          marginBottom: '14px',
        }}
      >
        <div>
          <h2 style={{ margin: 0, fontSize: '20px' }}>Restaurant ERP — POS Prototype</h2>
          <small style={{ opacity: 0.85 }}>نموذج تجريبي لإدارة المنيو والطلبات</small>
        </div>
        <span
          style={{
            background: '#e9f6f4',
            color: '#087f75',
            padding: '4px 10px',
            borderRadius: '99px',
            fontSize: '12px',
            fontWeight: 600,
          }}
        >
          V3 · تجريبي
        </span>
      </div>

      {/* شريط التحكم في نوع الطلب والطاولة والبحث */}
      <div
        style={{
          display: 'flex',
          gap: '10px',
          flexWrap: 'wrap',
          marginBottom: '15px',
          alignItems: 'center',
        }}
      >
        <select
          aria-label="نوع الطلب"
          value={orderType}
          onChange={(e) => setOrderType(e.target.value)}
          style={{
            padding: '10px 12px',
            borderRadius: '9px',
            border: '1px solid #ccd5df',
            background: '#ffffff',
          }}
        >
          {ORDER_TYPES.map((t) => (
            <option key={t.value} value={t.value}>
              {t.label}
            </option>
          ))}
        </select>

        <select
          aria-label="اختيار الطاولة"
          value={table}
          onChange={(e) => setTable(e.target.value)}
          style={{
            padding: '10px 12px',
            borderRadius: '9px',
            border: '1px solid #ccd5df',
            background: '#ffffff',
          }}
        >
          {TABLES.map((tbl) => (
            <option key={tbl} value={tbl}>
              {tbl}
            </option>
          ))}
        </select>

        <input
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="ابحث عن صنف..."
          style={{
            padding: '10px 12px',
            borderRadius: '9px',
            border: '1px solid #ccd5df',
            background: '#ffffff',
            minWidth: '210px',
          }}
        />

        <button
          type="button"
          onClick={clearCart}
          style={{
            padding: '10px 12px',
            borderRadius: '9px',
            border: '1px solid #ccd5df',
            background: '#ffffff',
            cursor: 'pointer',
          }}
        >
          تفريغ الطلب
        </button>
      </div>

      {/* شبكة الفئات والأصناف + سلة الطلب الحالي */}
      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(300px, 1fr))',
          gap: '16px',
          alignItems: 'start',
        }}
      >
        <section
          style={{
            background: '#ffffff',
            border: '1px solid #e1e7ee',
            borderRadius: '14px',
            padding: '16px',
          }}
        >
          <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap', marginBottom: '14px' }}>
            {CATEGORIES.map((c) => {
              const active = activeCat === c.key
              return (
                <button
                  key={c.key}
                  type="button"
                  onClick={() => setActiveCat(c.key)}
                  style={{
                    padding: '8px 12px',
                    borderRadius: '9px',
                    border: active ? '1px solid #17324d' : '1px solid #ccd5df',
                    background: active ? '#17324d' : '#ffffff',
                    color: active ? '#ffffff' : '#172333',
                    cursor: 'pointer',
                    fontSize: '13px',
                  }}
                >
                  {c.label}
                </button>
              )
            })}
          </div>

          <div
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fill, minmax(145px, 1fr))',
              gap: '12px',
            }}
          >
            {filteredProducts.length ? (
              filteredProducts.map((p) => (
                <div
                  key={p.id}
                  style={{
                    border: '1px solid #e2e8ee',
                    borderRadius: '12px',
                    padding: '14px',
                    minHeight: '135px',
                    display: 'flex',
                    flexDirection: 'column',
                    justifyContent: 'space-between',
                  }}
                >
                  <div>
                    <h3 style={{ margin: '0 0 8px', fontSize: '15px' }}>{p.name}</h3>
                    <span style={{ color: '#667788', fontSize: '12px' }}>{p.cat}</span>
                  </div>
                  <div>
                    <div style={{ fontWeight: 'bold', color: '#087f75', marginTop: '8px' }}>
                      {fmt(p.price)}
                    </div>
                    <button
                      type="button"
                      onClick={() => addItem(p.id)}
                      style={{
                        width: '100%',
                        marginTop: '10px',
                        padding: '8px 10px',
                        borderRadius: '9px',
                        background: '#e9f6f4',
                        border: 0,
                        color: '#087f75',
                        fontWeight: 600,
                        cursor: 'pointer',
                      }}
                    >
                      + إضافة
                    </button>
                  </div>
                </div>
              ))
            ) : (
              <div style={{ padding: '28px', textAlign: 'center', color: '#667788', gridColumn: '1 / -1' }}>
                لا توجد أصناف مطابقة
              </div>
            )}
          </div>
        </section>

        <aside
          style={{
            background: '#ffffff',
            border: '1px solid #e1e7ee',
            borderRadius: '14px',
            padding: '16px',
          }}
        >
          <h3 style={{ marginTop: 0, fontSize: '17px' }}>الطلب الحالي</h3>
          <div style={{ color: '#667788', fontSize: '13px', marginBottom: '10px' }}>
            {orderTypeLabel} · {table}
            {note ? ` · ${note}` : ''}
          </div>

          {cartEntries.length ? (
            cartEntries.map(({ product, qty }) => (
              <div
                key={product.id}
                style={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  gap: '10px',
                  borderBottom: '1px solid #edf0f4',
                  padding: '10px 0',
                }}
              >
                <div>
                  <b>{product.name}</b>
                  <div style={{ color: '#667788', fontSize: '12px' }}>{fmt(product.price)}</div>
                </div>
                <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                  <button
                    type="button"
                    onClick={() => adjustItem(product.id, -1)}
                    style={{
                      padding: '4px 9px',
                      borderRadius: '7px',
                      border: '1px solid #ccd5df',
                      background: '#ffffff',
                      cursor: 'pointer',
                    }}
                  >
                    −
                  </button>
                  <span>{qty}</span>
                  <button
                    type="button"
                    onClick={() => adjustItem(product.id, 1)}
                    style={{
                      padding: '4px 9px',
                      borderRadius: '7px',
                      border: '1px solid #ccd5df',
                      background: '#ffffff',
                      cursor: 'pointer',
                    }}
                  >
                    +
                  </button>
                </div>
                <b>{fmt(product.price * qty)}</b>
              </div>
            ))
          ) : (
            <div style={{ padding: '28px', textAlign: 'center', color: '#667788' }}>
              الطلب فارغ
            </div>
          )}

          <div style={{ marginTop: '12px', display: 'grid', gap: '8px', fontSize: '14px' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between' }}>
              <span>الإجمالي قبل الخدمة والضريبة</span>
              <span>{fmt(subtotal)}</span>
            </div>
            <div style={{ display: 'flex', justifyContent: 'space-between' }}>
              <span>خدمة 12% (تجريبي)</span>
              <span>{fmt(service)}</span>
            </div>
            <div style={{ display: 'flex', justifyContent: 'space-between' }}>
              <span>ضريبة 14% (تجريبي)</span>
              <span>{fmt(tax)}</span>
            </div>
            <div
              style={{
                display: 'flex',
                justifyContent: 'space-between',
                fontSize: '18px',
                fontWeight: 'bold',
                borderTop: '1px solid #dfe5eb',
                paddingTop: '10px',
              }}
            >
              <span>الإجمالي</span>
              <span>{fmt(grandTotal)}</span>
            </div>
          </div>

          <div style={{ display: 'flex', gap: '8px', marginTop: '14px', flexWrap: 'wrap' }}>
            <button
              type="button"
              onClick={handleOpenCheckout}
              style={{
                padding: '10px 14px',
                borderRadius: '9px',
                border: 0,
                background: '#087f75',
                color: '#ffffff',
                fontWeight: 600,
                cursor: 'pointer',
              }}
            >
              تسجيل دفع تجريبي
            </button>
            <button
              type="button"
              onClick={handleAddNote}
              style={{
                padding: '10px 14px',
                borderRadius: '9px',
                border: '1px solid #ccd5df',
                background: '#ffffff',
                cursor: 'pointer',
              }}
            >
              ملاحظة
            </button>
          </div>

          <div
            style={{
              background: '#fff7df',
              border: '1px solid #f1dfaa',
              color: '#72520a',
              borderRadius: '10px',
              padding: '10px',
              marginTop: '12px',
              fontSize: '12px',
            }}
          >
            هذه محاكاة فقط. لا يتم حفظ فواتير أو خصم مخزون حقيقي.
          </div>
        </aside>
      </div>

      {payModalOpen && (
        <div
          style={{
            position: 'fixed',
            inset: 0,
            background: 'rgba(0, 0, 0, 0.45)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            padding: '20px',
            zIndex: 20,
          }}
        >
          <div
            style={{
              background: '#ffffff',
              borderRadius: '15px',
              padding: '20px',
              maxWidth: '420px',
              width: '100%',
            }}
          >
            <h3 style={{ marginTop: 0 }}>محاكاة الدفع</h3>
            <p>الإجمالي التجريبي: {fmt(grandTotal)}</p>
            <select
              aria-label="طريقة الدفع"
              value={paymentMethod}
              onChange={(e) => setPaymentMethod(e.target.value)}
              style={{
                width: '100%',
                padding: '11px',
                border: '1px solid #ccd5df',
                borderRadius: '9px',
                margin: '8px 0',
              }}
            >
              {PAYMENT_METHODS.map((m) => (
                <option key={m} value={m}>
                  {m}
                </option>
              ))}
            </select>
            <div style={{ display: 'flex', gap: '8px', justifyContent: 'flex-end', marginTop: '14px' }}>
              <button
                type="button"
                onClick={() => setPayModalOpen(false)}
                style={{
                  padding: '9px 14px',
                  borderRadius: '9px',
                  border: '1px solid #ccd5df',
                  background: '#ffffff',
                  cursor: 'pointer',
                }}
              >
                رجوع
              </button>
              <button
                type="button"
                onClick={handleConfirmPayment}
                style={{
                  padding: '9px 14px',
                  borderRadius: '9px',
                  border: 0,
                  background: '#087f75',
                  color: '#ffffff',
                  fontWeight: 600,
                  cursor: 'pointer',
                }}
              >
                تأكيد تجريبي
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
    }
                  
