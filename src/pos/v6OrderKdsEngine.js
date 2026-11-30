// Smart Restaurant Ops — V6 Order & KDS Unified Engine
// يربط فتح الأوردر في POS، توجيه الأصناف للمحطات، تتبع حالة كل صنف ووقت التجهيز، وتسجيل التعديلات والإلغاءات

const DEFAULT_MENU = [
  { id: 'm1', name: 'Chicken Parmesan', price: 220, station: 'Kitchen', prepMinutes: 18 },
  { id: 'm2', name: 'Beef Stroganoff', price: 260, station: 'Kitchen', prepMinutes: 20 },
  { id: 'm3', name: 'Pasta Alfredo', price: 180, station: 'Kitchen', prepMinutes: 14 },
  { id: 'm4', name: 'Crispy Calamari', price: 240, station: 'Kitchen', prepMinutes: 12 },
  { id: 'm5', name: 'Fresh Lemon', price: 55, station: 'Bar', prepMinutes: 5 },
  { id: 'm6', name: 'Mojito', price: 85, station: 'Bar', prepMinutes: 6 },
  { id: 'm7', name: 'Hookah', price: 200, station: 'Hookah', prepMinutes: 10 },
]

function scopeOrDefault(state) {
  return {
    restaurantId: state?.scope?.restaurantId || 'rest_main',
    branchId: state?.scope?.branchId || 'br_1',
  }
}

function createEvent({ scope, orderId, orderItemId = null, actor = null, eventType, fromStatus = null, toStatus = null, reason = '', payload = null }) {
  return {
    id: `evt_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
    restaurantId: scope.restaurantId,
    branchId: scope.branchId,
    orderId,
    orderItemId,
    actorId: actor?.id || null,
    actorName: actor?.name || 'نظام',
    eventType,
    fromStatus,
    toStatus,
    reason,
    payload,
    createdAt: new Date().toISOString(),
  }
}

function deriveOrderStatus(order) {
  if (!order || order.status === 'closed' || order.status === 'served') {
    return order?.status || 'sent'
  }
  const activeItems = (order.items || []).filter((i) => !i.isCancelled)
  if (!activeItems.length) return order.status
  if (activeItems.every((i) => i.status === 'served')) return 'served'
  if (activeItems.every((i) => i.status === 'ready' || i.status === 'served')) return 'ready'
  return 'sent'
}

export const v6OrderKdsEngine = {
  getDefaultMenu() {
    return [...DEFAULT_MENU]
  },

  createInitialState(scope = { restaurantId: 'rest_main', branchId: 'br_1' }) {
    return {
      scope: {
        restaurantId: scope.restaurantId || 'rest_main',
        branchId: scope.branchId || 'br_1',
      },
      nextOrderSeq: 201,
      orders: [],
      events: [],
    }
  },

  /**
   * إرسال طلب جديد من POS وتوزيع كل صنف على محطته (Kitchen / Bar / Hookah)
   */
  sendOrderFromPos(state, { table = 'T01', orderType = 'Dining', captainName = 'كابتن', note = '', cart = [], actor = null }) {
    if (!Array.isArray(cart) || cart.length === 0) {
      throw new Error('أضف صنفًا واحدًا على الأقل قبل إرسال الطلب')
    }

    const activeScope = scopeOrDefault(state)
    const orderNumber = Number(state?.nextOrderSeq) || 201
    const orderId = `ord_${activeScope.restaurantId}_${activeScope.branchId}_${orderNumber}`
    const nowIso = new Date().toISOString()

    const items = cart.map((c, idx) => ({
      id: `${orderId}_itm_${idx + 1}_${Date.now().toString(36)}`,
      orderId,
      orderNumber,
      table,
      orderType,
      captainName,
      menuItemId: c.id || null,
      name: c.n || c.name,
      quantity: Number(c.q || c.quantity || 1),
      unitPrice: Number(c.p || c.price || 0),
      station: c.s || c.station || 'Kitchen',
      status: 'new', // new | preparing | ready | served | cancelled
      note: c.note || note || '',
      isCancelled: false,
      cancelledReason: '',
      sentAt: nowIso,
      startedAt: null,
      readyAt: null,
      servedAt: null,
      cancelledAt: null,
    }))

    const newOrder = {
      id: orderId,
      orderNumber,
      restaurantId: activeScope.restaurantId,
      branchId: activeScope.branchId,
      table,
      orderType,
      captainName,
      note,
      status: 'sent',
      openedAt: nowIso,
      closedAt: null,
      items,
    }

    const sentEvent = createEvent({
      scope: activeScope,
      orderId,
      actor,
      eventType: 'sent_to_station',
      toStatus: 'sent',
      payload: { orderNumber, table, orderType, itemsCount: items.length },
    })

    return {
      ...state,
      scope: activeScope,
      nextOrderSeq: orderNumber + 1,
      orders: [newOrder, ...(state?.orders || [])],
      events: [sentEvent, ...(state?.events || [])],
      createdOrder: newOrder,
    }
  },

  /**
   * تغيير حالة صنف واحد بشكل مستقل داخل الأوردر وقياس زمن التجهيز
   */
  updateItemStatus(state, { orderId, itemId, nextStatus, actor = null }) {
    const allowed = ['new', 'preparing', 'ready', 'served']
    if (!allowed.includes(nextStatus)) {
      throw new Error('حالة الصنف غير صالحة')
    }

    const activeScope = scopeOrDefault(state)
    const nowIso = new Date().toISOString()
    let prevStatus = null
    let changed = false

    const orders = (state?.orders || []).map((ord) => {
      if (ord.id !== orderId) return ord
      const items = ord.items.map((itm) => {
        if (itm.id !== itemId || itm.isCancelled) return itm
        prevStatus = itm.status
        changed = true
        return {
          ...itm,
          status: nextStatus,
          startedAt: nextStatus === 'preparing' ? itm.startedAt || nowIso : itm.startedAt,
          readyAt: nextStatus === 'ready' ? nowIso : itm.readyAt,
          servedAt: nextStatus === 'served' ? nowIso : itm.servedAt,
        }
      })
      const updatedOrder = { ...ord, items }
      return { ...updatedOrder, status: deriveOrderStatus(updatedOrder) }
    })

    if (!changed) return state

    const evt = createEvent({
      scope: activeScope,
      orderId,
      orderItemId: itemId,
      actor,
      eventType: 'status_changed',
      fromStatus: prevStatus,
      toStatus: nextStatus,
    })

    return {
      ...state,
      orders,
      events: [evt, ...(state?.events || [])],
    }
  },

  /**
   * إلغاء صنف بعد الإرسال دون مسح أثره من السجل
   */
  cancelOrderItem(state, { orderId, itemId, reason = 'إلغاء بعد الإرسال', actor = null }) {
    const activeScope = scopeOrDefault(state)
    const nowIso = new Date().toISOString()
    let prevStatus = null
    let cancelled = false

    const orders = (state?.orders || []).map((ord) => {
      if (ord.id !== orderId) return ord
      const items = ord.items.map((itm) => {
        if (itm.id !== itemId || itm.isCancelled) return itm
        prevStatus = itm.status
        cancelled = true
        return {
          ...itm,
          status: 'cancelled',
          isCancelled: true,
          cancelledReason: reason || 'إلغاء بعد الإرسال',
          cancelledAt: nowIso,
        }
      })
      const updatedOrder = { ...ord, items }
      return { ...updatedOrder, status: deriveOrderStatus(updatedOrder) }
    })

    if (!cancelled) return state

    const evt = createEvent({
      scope: activeScope,
      orderId,
      orderItemId: itemId,
      actor,
      eventType: 'cancelled',
      fromStatus: prevStatus,
      toStatus: 'cancelled',
      reason: reason || 'إلغاء بعد الإرسال',
    })

    return {
      ...state,
      orders,
      events: [evt, ...(state?.events || [])],
    }
  },

  /**
   * حساب زمن التجهيز بالدقائق بين الإرسال والجاهزية
   */
  getPrepDurationMinutes(item, nowMs = Date.now()) {
    if (!item?.sentAt) return 0
    const startMs = new Date(item.sentAt).getTime()
    const endMs = item.readyAt ? new Date(item.readyAt).getTime() : nowMs
    return Math.max(0, Math.round((endMs - startMs) / 60000))
  },

  /**
   * حساب زمن التحضير الفعلي من لحظة بدء التجهيز إن وُجدت
   */
  getActivePrepMinutes(item, nowMs = Date.now()) {
    const anchor = item?.startedAt || item?.sentAt
    if (!anchor) return 0
    const startMs = new Date(anchor).getTime()
    const endMs = item.readyAt ? new Date(item.readyAt).getTime() : nowMs
    return Math.max(0, Math.round((endMs - startMs) / 60000))
  },

  /**
   * التحقق من جاهزية الأوردر للإغلاق (عدم وجود أصناف غير ملغاة ما زالت جديدة أو قيد التجهيز)
   */
  canCloseOrder(order) {
    if (!order) return { ok: false, reason: 'الأوردر غير موجود' }
    const activeItems = (order.items || []).filter((i) => !i.isCancelled)
    const pending = activeItems.filter((i) => i.status === 'new' || i.status === 'preparing')
    if (pending.length > 0) {
      return {
        ok: false,
        reason: `يوجد ${pending.length} أصناف ما زالت قيد التجهيز أو لم تُسلّم بعد`,
      }
    }
    return { ok: true, reason: 'جاهز للإغلاق' }
  },

  closeOrder(state, { orderId, actor = null }) {
    const activeScope = scopeOrDefault(state)
    const target = (state?.orders || []).find((o) => o.id === orderId)
    const check = this.canCloseOrder(target)
    if (!check.ok) {
      throw new Error(check.reason)
    }

    const nowIso = new Date().toISOString()
    const orders = (state?.orders || []).map((o) =>
      o.id === orderId ? { ...o, status: 'closed', closedAt: nowIso } : o
    )
    const evt = createEvent({
      scope: activeScope,
      orderId,
      actor,
      eventType: 'closed',
      fromStatus: target.status,
      toStatus: 'closed',
    })

    return {
      ...state,
      orders,
      events: [evt, ...(state?.events || [])],
    }
  },
}
