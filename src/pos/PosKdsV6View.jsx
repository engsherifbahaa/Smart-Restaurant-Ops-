import React, { useMemo, useState } from 'react'
import { v6OrderKdsEngine } from './v6OrderKdsEngine'

const STATIONS = ['all', 'Kitchen', 'Bar', 'Hookah']
const STAGES = [
  { key: 'new', label: 'طلبات جديدة' },
  { key: 'preparing', label: 'جاري التجهيز' },
  { key: 'ready', label: 'جاهز' },
]

export default function PosKdsV6View({ currentUser = null, apiBaseUrl = '' }) {
  const scope = useMemo(
    () => ({
      restaurantId: currentUser?.restaurantId || 'rest_main',
      branchId: currentUser?.branchId || 'br_1',
    }),
    [currentUser?.restaurantId, currentUser?.branchId]
  )

  const menu = useMemo(() => v6OrderKdsEngine.getDefaultMenu(), [])
  const [viewMode, setViewMode] = useState('pos') // pos | kds | orders
  const [state, setState] = useState(() => v6OrderKdsEngine.createInitialState(scope))
  const [cart, setCart] = useState([])
  const [orderType, setOrderType] = useState('Dining')
  const [table, setTable] = useState('T01')
  const [note, setNote] = useState('')
  const [stationFilter, setStationFilter] = useState('all')
  const [servingOrderId, setServingOrderId] = useState(null)
  const [feedback, setFeedback] = useState('')
  const [error, setError] = useState('')

  const addToCart = (item) => {
    setError('')
    setCart((prev) => {
      const existing = prev.find((c) => c.id === item.id)
      if (existing) {
        return prev.map((c) => (c.id === item.id ? { ...c, q: c.q + 1 } : c))
      }
      return [...prev, { id: item.id, n: item.name, p: item.price, s: item.station, q: 1 }]
    })
  }

  const adjustCartQty = (id, delta) => {
    setCart((prev) =>
      prev
        .map((c) => (c.id === id ? { ...c, q: c.q + delta } : c))
        .filter((c) => c.q > 0)
    )
  }

  const cartTotal = useMemo(
    () => cart.reduce((sum, item) => sum + item.p * item.q, 0),
    [cart]
  )

  const handleSendOrder = () => {
    setError('')
    setFeedback('')
    try {
      const next = v6OrderKdsEngine.sendOrderFromPos(state, {
        table,
        orderType,
        captainName: currentUser?.name || 'كابتن الصالة',
        note,
        cart,
        actor: currentUser,
      })
      const createdNum = next.createdOrder?.orderNumber
      const { createdOrder: _ignored, ...cleanState } = next
      setState(cleanState)
      setCart([])
      setNote('')
      setFeedback(`تم إرسال الطلب #${createdNum} وتوزيع أصنافه على المحطات.`)
    } catch (err) {
      setError(err?.message || 'تعذر إرسال الطلب')
    }
  }

  const handleItemStatus = (orderId, itemId, nextStatus) => {
    setError('')
    setState((prev) => v6OrderKdsEngine.updateItemStatus(prev, { orderId, itemId, nextStatus, actor: currentUser }))
  }

  const handleCancelItem = (orderId, itemId) => {
    const reason = window.prompt('سبب إلغاء الصنف بعد الإرسال (سيُحفظ في السجل):', 'إلغاء بطلب العميل')
    if (reason === null) return
    setState((prev) => v6OrderKdsEngine.cancelOrderItem(prev, { orderId, itemId, reason, actor: currentUser }))
  }

  const handleServeOrder = async (order) => {
    setError('')
    setFeedback('')
    setServingOrderId(order.id)

    try {
      // محاولة مزامنة التقديم مع الـ API إذا كان order.id رقميًا متاحًا في قاعدة البيانات
      if (Number.isInteger(Number(order.id)) && Number(order.id) > 0) {
        const res = await fetch(`${apiBaseUrl}/api/kds/orders/${Number(order.id)}/serve`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            actor_user_id: currentUser?.id || null,
            release_table: true,
          }),
        })
        if (!res.ok) {
          const data = await res.json().catch(() => ({}))
          throw new Error(data.error || 'تعذر تأكيد تقديم الطلب من الخادم')
        }
      }

      // تحديث حالة الأصناف النشطة إلى served في حالة الواجهة الحالية
      setState((prev) => ({
        ...prev,
        orders: prev.orders.map((ord) => {
          if (ord.id !== order.id) return ord
          return {
            ...ord,
            status: 'served',
            servedAt: new Date().toISOString(),
            items: ord.items.map((itm) =>
              itm.isCancelled ? itm : { ...itm, status: 'served', servedAt: new Date().toISOString() }
            ),
          }
        }),
        events: [
          {
            id: `srv_${Date.now()}`,
            orderId: order.id,
            eventType: 'ORDER_SERVED',
            fromStatus: 'ready',
            toStatus: 'served',
            reason: 'تم تأكيد التقديم من POS',
            createdAt: new Date().toISOString(),
          },
          ...prev.events,
        ],
      }))

      setFeedback(`تم تأكيد تقديم الطلب #${order.orderNumber || order.id} (SERVED).`)
    } catch (err) {
      setError(err?.message || 'تعذر تأكيد تقديم الطلب')
    } finally {
      setServingOrderId(null)
    }
  }

  const handleCloseOrder = (orderId) => {
    setError('')
    setFeedback('')
    try {
      setState((prev) => v6OrderKdsEngine.closeOrder(prev, { orderId, actor: currentUser }))
      setFeedback('تم إغلاق الأوردر بنجاح.')
    } catch (err) {
      setError(err?.message || 'لا يمكن إغلاق الأوردر')
    }
  }

  const isOrderReadyForServing = (ord) => {
    if (!ord || ord.status === 'closed' || ord.status === 'served') return false
    const activeItems = (ord.items || []).filter((i) => !i.isCancelled)
    if (!activeItems.length) return false
    return activeItems.every((i) => String(i.status).toLowerCase() === 'ready')
  }

  const activePosOrders = useMemo(
    () => state.orders.filter((ord) => ord.status !== 'closed'),
    [state.orders]
  )

  const kdsTickets = useMemo(() => {
    const list = []
    for (const ord of state.orders) {
      if (ord.status === 'closed') continue
      for (const itm of ord.items) {
        if (itm.status === 'served') continue
        if (stationFilter !== 'all' && itm.station !== stationFilter) continue
        list.push({ order: ord, item: itm })
      }
    }
    return list
  }, [state.orders, stationFilter])

  return (
    <div dir="rtl" style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '10px' }}>
        <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
          <button
            type="button"
            onClick={() => setViewMode('pos')}
            style={{
              padding: '9px 14px',
              borderRadius: '8px',
              border: 0,
              cursor: 'pointer',
              background: viewMode === 'pos' ? '#0f766e' : '#334155',
              color: '#fff',
              fontWeight: 600,
            }}
          >
            POS — البيع
          </button>
          <button
            type="button"
            onClick={() => setViewMode('kds')}
            style={{
              padding: '9px 14px',
              borderRadius: '8px',
              border: 0,
              cursor: 'pointer',
              background: viewMode === 'kds' ? '#0f766e' : '#334155',
              color: '#fff',
              fontWeight: 600,
            }}
          >
            KDS — المحطات ({kdsTickets.length})
          </button>
          <button
            type="button"
            onClick={() => setViewMode('orders')}
            style={{
              padding: '9px 14px',
              borderRadius: '8px',
              border: 0,
              cursor: 'pointer',
              background: viewMode === 'orders' ? '#0f766e' : '#334155',
              color: '#fff',
              fontWeight: 600,
            }}
          >
            الأوردرات والسجل ({state.orders.length})
          </button>
        </div>

        <div style={{ fontSize: '12px', color: '#64748b' }}>
          نطاق التشغيل: {scope.restaurantId} / {scope.branchId}
        </div>
      </div>

      {feedback && (
        <div style={{ padding: '10px 14px', borderRadius: '8px', background: '#ecfdf5', color: '#065f46', border: '1px solid #a7f3d0' }}>
          {feedback}
        </div>
      )}
      {error && (
        <div style={{ padding: '10px 14px', borderRadius: '8px', background: '#fef2f2', color: '#991b1b', border: '1px solid #fecaca' }}>
          {error}
        </div>
      )}

      {viewMode === 'pos' && (
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(290px, 1fr))', gap: '14px', alignItems: 'start' }}>
          <section style={{ background: '#fff', border: '1px solid #e2e8f0', borderRadius: '12px', padding: '14px' }}>
            <h3 style={{ marginTop: 0 }}>قائمة الأصناف</h3>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(150px, 1fr))', gap: '10px' }}>
              {menu.map((item) => (
                <div key={item.id} style={{ border: '1px solid #cbd5e1', borderRadius: '10px', padding: '12px', display: 'flex', flexDirection: 'column', justifyContent: 'space-between', gap: '8px' }}>
                  <div>
                    <strong>{item.name}</strong>
                    <div style={{ fontSize: '13px', color: '#0f766e', fontWeight: 700, marginTop: '4px' }}>{item.price} EGP</div>
                    <div style={{ fontSize: '12px', color: '#64748b' }}>المحطة: {item.station}</div>
                  </div>
                  <button
                    type="button"
                    onClick={() => addToCart(item)}
                    style={{ padding: '8px', borderRadius: '8px', border: 0, background: '#0f766e', color: '#fff', cursor: 'pointer' }}
                  >
                    إضافة
                  </button>
                </div>
              ))}
            </div>

            {activePosOrders.length > 0 && (
              <div style={{ marginTop: '18px', borderTop: '1px solid #e2e8f0', paddingTop: '14px' }}>
                <h4 style={{ margin: '0 0 10px' }}>متابعة جاهزية الأوردرات في POS</h4>
                <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                  {activePosOrders.map((ord) => {
                    const readyForServing = isOrderReadyForServing(ord)
                    const isServed = ord.status === 'served'
                    return (
                      <div
                        key={ord.id}
                        style={{
                          border: `1px solid ${readyForServing ? '#10b981' : '#e2e8f0'}`,
                          background: readyForServing ? '#ecfdf5' : '#f8fafc',
                          borderRadius: '8px',
                          padding: '10px',
                          display: 'flex',
                          justifyContent: 'space-between',
                          alignItems: 'center',
                          flexWrap: 'wrap',
                          gap: '8px',
                        }}
                      >
                        <div>
                          <strong>طلب #{ord.orderNumber}</strong> · {ord.table} ·{' '}
                          <span>
                            {isServed
                              ? 'تم التقديم (SERVED)'
                              : readyForServing
                              ? 'جاهز للتقديم (READY)'
                              : `قيد التنفيذ (${ord.status})`}
                          </span>
                        </div>

                        {readyForServing && (
                          <button
                            type="button"
                            disabled={servingOrderId === ord.id}
                            onClick={() => handleServeOrder(ord)}
                            style={{
                              padding: '6px 12px',
                              borderRadius: '6px',
                              border: 0,
                              background: '#047857',
                              color: '#fff',
                              fontWeight: 600,
                              cursor: 'pointer',
                            }}
                          >
                            {servingOrderId === ord.id ? 'جاري التأكيد...' : 'تم التقديم (SERVED)'}
                          </button>
                        )}
                      </div>
                    )
                  })}
                </div>
              </div>
            )}
          </section>

          <aside style={{ background: '#fff', border: '1px solid #e2e8f0', borderRadius: '12px', padding: '14px' }}>
            <h3 style={{ marginTop: 0 }}>الأوردر الحالي</h3>
            <label style={{ display: 'block', fontSize: '13px', marginBottom: '6px' }}>
              نوع الطلب
              <select
                value={orderType}
                onChange={(e) => setOrderType(e.target.value)}
                style={{ display: 'block', width: '100%', padding: '9px', borderRadius: '8px', border: '1px solid #cbd5e1', marginTop: '4px' }}
              >
                <option value="Dining">Dining</option>
                <option value="Takeaway">Takeaway</option>
                <option value="Delivery">Delivery</option>
                <option value="External Platform">External Platform</option>
              </select>
            </label>

            <label style={{ display: 'block', fontSize: '13px', marginTop: '10px' }}>
              الطاولة / بيانات الطلب
              <input
                value={table}
                onChange={(e) => setTable(e.target.value)}
                style={{ display: 'block', width: '100%', padding: '9px', borderRadius: '8px', border: '1px solid #cbd5e1', marginTop: '4px' }}
              />
            </label>

            <label style={{ display: 'block', fontSize: '13px', marginTop: '10px' }}>
              ملاحظة للأوردر
              <input
                value={note}
                onChange={(e) => setNote(e.target.value)}
                placeholder="مثال: بدون ملح إضافي..."
                style={{ display: 'block', width: '100%', padding: '9px', borderRadius: '8px', border: '1px solid #cbd5e1', marginTop: '4px' }}
              />
            </label>

            <div style={{ marginTop: '12px' }}>
              {!cart.length ? (
                <div style={{ textAlign: 'center', color: '#64748b', padding: '18px 8px', fontSize: '13px' }}>الأوردر فارغ</div>
              ) : (
                cart.map((c) => (
                  <div key={c.id} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '8px', padding: '8px 0', borderBottom: '1px solid #f1f5f9' }}>
                    <div>
                      <strong>{c.n}</strong>
                      <div style={{ fontSize: '12px', color: '#64748b' }}>{c.s} · {c.q} × {c.p}</div>
                    </div>
                    <div style={{ display: 'flex', gap: '4px', alignItems: 'center' }}>
                      <button type="button" onClick={() => adjustCartQty(c.id, -1)} style={{ padding: '4px 8px', borderRadius: '6px', border: '1px solid #cbd5e1', background: '#fff', cursor: 'pointer' }}>−</button>
                      <span>{c.q}</span>
                      <button type="button" onClick={() => adjustCartQty(c.id, 1)} style={{ padding: '4px 8px', borderRadius: '6px', border: '1px solid #cbd5e1', background: '#fff', cursor: 'pointer' }}>+</button>
                    </div>
                  </div>
                ))
              )}
            </div>

            <div style={{ fontSize: '18px', fontWeight: 700, margin: '12px 0' }}>الإجمالي: {cartTotal} EGP</div>

            <button
              type="button"
              onClick={handleSendOrder}
              style={{ width: '100%', padding: '10px', borderRadius: '8px', border: 0, background: '#0f766e', color: '#fff', fontWeight: 700, cursor: 'pointer' }}
            >
              إرسال الطلب للمحطات
            </button>
          </aside>
        </div>
      )}

      {viewMode === 'kds' && (
        <section style={{ background: '#111827', color: '#f8fafc', borderRadius: '12px', padding: '14px' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '10px', marginBottom: '12px' }}>
            <h3 style={{ margin: 0 }}>متابعة المحطات — KDS (حسب الصنف)</h3>
            <select
              value={stationFilter}
              onChange={(e) => setStationFilter(e.target.value)}
              style={{ padding: '8px 12px', borderRadius: '8px', background: '#1e293b', color: '#fff', border: '1px solid #475569' }}
            >
              {STATIONS.map((s) => (
                <option key={s} value={s}>
                  {s === 'all' ? 'كل المحطات' : s}
                </option>
              ))}
            </select>
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(260px, 1fr))', gap: '12px' }}>
            {STAGES.map((st) => {
              const stageTickets = kdsTickets.filter((t) => t.item.status === st.key)
              return (
                <div key={st.key} style={{ background: '#1e293b', borderRadius: '10px', padding: '12px' }}>
                  <h4 style={{ margin: '0 0 10px' }}>{st.label} ({stageTickets.length})</h4>
                  {!stageTickets.length ? (
                    <div style={{ color: '#94a3b8', fontSize: '13px', textAlign: 'center', padding: '20px 8px' }}>لا توجد أصناف</div>
                  ) : (
                    stageTickets.map(({ order, item }) => {
                      const mins = v6OrderKdsEngine.getPrepDurationMinutes(item)
                      return (
                        <div key={item.id} style={{ background: '#f8fafc', color: '#0f172a', borderRadius: '8px', padding: '10px', marginBottom: '10px', borderRight: '4px solid #0f766e' }}>
                          <div style={{ display: 'flex', justifyContent: 'space-between', fontWeight: 700, fontSize: '14px' }}>
                            <span>طلب #{order.orderNumber} · {order.table}</span>
                            <span style={{ fontSize: '11px', background: '#e2e8f0', padding: '2px 7px', borderRadius: '12px' }}>{item.station}</span>
                          </div>
                          <div style={{ fontSize: '12px', color: '#475569', margin: '4px 0' }}>
                            {order.orderType} · كابتن: {order.captainName} · زمن: {mins} د
                          </div>
                          <div style={{ fontWeight: 600, margin: '6px 0' }}>{item.quantity} × {item.name}</div>
                          {item.note && <div style={{ background: '#fef3c7', padding: '5px 7px', borderRadius: '6px', fontSize: '12px', marginBottom: '6px' }}>ملاحظة: {item.note}</div>}

                          <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap' }}>
                            {item.status === 'new' && (
                              <button type="button" onClick={() => handleItemStatus(order.id, item.id, 'preparing')} style={{ padding: '6px 9px', borderRadius: '6px', border: 0, background: '#0f172a', color: '#fff', fontSize: '12px', cursor: 'pointer' }}>
                                استلام / بدء
                              </button>
                            )}
                            {item.status === 'preparing' && (
                              <>
                                <button type="button" onClick={() => handleItemStatus(order.id, item.id, 'ready')} style={{ padding: '6px 9px', borderRadius: '6px', border: 0, background: '#047857', color: '#fff', fontSize: '12px', cursor: 'pointer' }}>
                                  جاهز
                                </button>
                                <button type="button" onClick={() => handleItemStatus(order.id, item.id, 'new')} style={{ padding: '6px 9px', borderRadius: '6px', border: 0, background: '#64748b', color: '#fff', fontSize: '12px', cursor: 'pointer' }}>
                                  رجوع
                                </button>
                              </>
             r' }}>−</button>
                      <span>{c.q}</span>
                      <button type="button" onClick={() => adjustCartQty(c.id, 1)} style={{ padding: '4px 8px', borderRadius: '6px', border: '1px solid #cbd5e1', background: '#fff', cursor: 'pointer' }}>+</button>
                    </div>
                  </div>
                ))
              )}
            </div>

            <div style={{ fontSize: '18px', fontWeight: 700, margin: '12px 0' }}>الإجمالي: {cartTotal} EGP</div>

            <button
              type="button"
              onClick={handleSendOrder}
              style={{ width: '100%', padding: '10px', borderRadius: '8px', border: 0, background: '#0f766e', color: '#fff', fontWeight: 700, cursor: 'pointer' }}
            >
              إرسال الطلب للمحطات
            </button>
          </aside>
        </div>
      )}

      {viewMode === 'kds' && (
        <section style={{ background: '#111827', color: '#f8fafc', borderRadius: '12px', padding: '14px' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '10px', marginBottom: '12px' }}>
            <h3 style={{ margin: 0 }}>متابعة المحطات — KDS (حسب الصنف)</h3>
            <select
              value={stationFilter}
              onChange={(e) => setStationFilter(e.target.value)}
              style={{ padding: '8px 12px', borderRadius: '8px', background: '#1e293b', color: '#fff', border: '1px solid #475569' }}
            >
              {STATIONS.map((s) => (
                <option key={s} value={s}>
                  {s === 'all' ? 'كل المحطات' : s}
                </option>
              ))}
            </select>
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(260px, 1fr))', gap: '12px' }}>
            {STAGES.map((st) => {
              const stageTickets = kdsTickets.filter((t) => t.item.status === st.key)
              return (
                <div key={st.key} style={{ background: '#1e293b', borderRadius: '10px', padding: '12px' }}>
                  <h4 style={{ margin: '0 0 10px' }}>{st.label} ({stageTickets.length})</h4>
                  {!stageTickets.length ? (
                    <div style={{ color: '#94a3b8', fontSize: '13px', textAlign: 'center', padding: '20px 8px' }}>لا توجد أصناف</div>
                  ) : (
                    stageTickets.map(({ order, item }) => {
                      const mins = v6OrderKdsEngine.getPrepDurationMinutes(item)
                      return (
                        <div key={item.id} style={{ background: '#f8fafc', color: '#0f172a', borderRadius: '8px', padding: '10px', marginBottom: '10px', borderRight: '4px solid #0f766e' }}>
                          <div style={{ display: 'flex', justifyContent: 'space-between', fontWeight: 700, fontSize: '14px' }}>
                            <span>طلب #{order.orderNumber} · {order.table}</span>
                            <span style={{ fontSize: '11px', background: '#e2e8f0', padding: '2px 7px', borderRadius: '12px' }}>{item.station}</span>
                          </div>
                          <div style={{ fontSize: '12px', color: '#475569', margin: '4px 0' }}>
                            {order.orderType} · كابتن: {order.captainName} · زمن: {mins} د
                          </div>
                          <div style={{ fontWeight: 600, margin: '6px 0' }}>{item.quantity} × {item.name}</div>
                          {item.note && <div style={{ background: '#fef3c7', padding: '5px 7px', borderRadius: '6px', fontSize: '12px', marginBottom: '6px' }}>ملاحظة: {item.note}</div>}

                          <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap' }}>
                            {item.status === 'new' && (
                              <button type="button" onClick={() => handleItemStatus(order.id, item.id, 'preparing')} style={{ padding: '6px 9px', borderRadius: '6px', border: 0, background: '#0f172a', color: '#fff', fontSize: '12px', cursor: 'pointer' }}>
                                استلام / بدء
                              </button>
                            )}
                            {item.status === 'preparing' && (
                              <>
                                <button type="button" onClick={() => handleItemStatus(order.id, item.id, 'ready')} style={{ padding: '6px 9px', borderRadius: '6px', border: 0, background: '#047857', color: '#fff', fontSize: '12px', cursor: 'pointer' }}>
                                  جاهز
                                </button>
                                <button type="button" onClick={() => handleItemStatus(order.id, item.id, 'new')} style={{ padding: '6px 9px', borderRadius: '6px', border: 0, background: '#64748b', color: '#fff', fontSize: '12px', cursor: 'pointer' }}>
                                  رجوع
                                </button>
                              </>
                            )}
                            {item.status === 'ready' && (
                              <button type="button" onClick={() => handleItemStatus(order.id, item.id, 'served')} style={{ padding: '6px 9px', borderRadius: '6px', border: 0, background: '#0f766e', color: '#fff', fontSize: '12px', cursor: 'pointer' }}>
                                تسليم للكابتن
                              </button>
                            )}
                            <button type="button" onClick={() => handleCancelItem(order.id, item.id)} style={{ padding: '6px 9px', borderRadius: '6px', border: 0, background: '#b91c1c', color: '#fff', fontSize: '12px', cursor: 'pointer' }}>
                              إلغاء صنف
                            </button>
                          </div>
                        </div>
                      )
                    })
                  )}
                </div>
              )
            })}
          </div>
        </section>
      )}

      {viewMode === 'orders' && (
        <section style={{ background: '#fff', border: '1px solid #e2e8f0', borderRadius: '12px', padding: '14px' }}>
          <h3 style={{ marginTop: 0 }}>الأوردرات وحالة الإغلاق وسجل الحركات</h3>
          {!state.orders.length ? (
            <div style={{ color: '#64748b', fontSize: '13px' }}>لا توجد أوردرات مسجلة بعد.</div>
          ) : (
            state.orders.map((ord) => {
              const closeCheck = v6OrderKdsEngine.canCloseOrder(ord)
              return (
                <div key={ord.id} style={{ border: '1px solid #e2e8f0', borderRadius: '10px', padding: '12px', marginBottom: '10px' }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '8px' }}>
                    <div>
                      <strong>طلب #{ord.orderNumber}</strong> · {ord.table} · {ord.orderType} · الحالة: <b>{ord.status}</b>
                    </div>
                    {ord.status !== 'closed' && (
                      <button
                        type="button"
                        onClick={() => handleCloseOrder(ord.id)}
                        style={{
                          padding: '7px 12px',
                          borderRadius: '8px',
                          border: 0,
                          background: closeCheck.ok ? '#047857' : '#94a3b8',
                          color: '#fff',
                          fontSize: '12px',
                          cursor: 'pointer',
                        }}
                      >
                        إغلاق الأوردر
                      </button>
                    )}
                  </div>
                  <div style={{ fontSize: '12px', color: '#64748b', marginTop: '4px' }}>{closeCheck.reason}</div>
                  <ul style={{ margin: '8px 0 0', paddingRight: '18px', fontSize: '13px' }}>
                    {ord.items.map((itm) => (
                      <li key={itm.id}>
                        {itm.quantity} × {itm.name} ({itm.station}) — <b>{itm.status}</b>
                        {itm.isCancelled && ` — ملغي: ${itm.cancelledReason}`}
                      </li>
                    ))}
                  </ul>
                </div>
              )
            })
          )}

          {state.events.length > 0 && (
            <div style={{ marginTop: '14px', borderTop: '1px solid #e2e8f0', paddingTop: '12px' }}>
              <h4 style={{ margin: '0 0 8px' }}>سجل التعديلات والإلغاءات والحالات ({state.events.length})</h4>
              <ul style={{ margin: 0, paddingRight: '18px', fontSize: '12px', color: '#334155' }}>
                {state.events.slice(0, 12).map((ev) => (
                  <li key={ev.id} style={{ marginBottom: '4px' }}>
                    [{ev.eventType}] طلب {ev.orderId} {ev.fromStatus ? `(${ev.fromStatus} → ${ev.toStatus})` : ''} {ev.reason ? `— السبب: ${ev.reason}` : ''}
                  </li>
                ))}
              </ul>
            </div>
          )}
        </section>
      )}
    </div>
  )
}
