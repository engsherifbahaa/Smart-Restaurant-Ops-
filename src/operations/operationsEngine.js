// Smart Restaurant Ops — محرك الموارد البشرية والحضور الجغرافي والورديات والخزينة
import { hybridStore as defaultStore } from '../cloud/hybridStore'
import { normalizeUser } from '../auth/rbacEngine'

const nowIso = () => new Date().toISOString()

const makeId = (prefix = 'ops') =>
  `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`

const roundMoney = (num) => Math.round((Number(num) || 0) * 100) / 100

// حساب المسافة بالمتر بين نقطتين جغرافيتين (Haversine)
export function calculateDistanceMeters(lat1, lng1, lat2, lng2) {
  const toRad = (deg) => (Number(deg) * Math.PI) / 180
  const R = 6371000
  const dLat = toRad(Number(lat2) - Number(lat1))
  const dLng = toRad(Number(lng2) - Number(lng1))
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) * Math.sin(dLng / 2)
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a))
  return Math.round(R * c)
}

export function createOperationsEngine(options = {}) {
  const store = options.store || defaultStore

  const writeAudit = async ({ actor, restaurantId, branchId, action, entityType, entityId, details = {} }) => {
    const u = normalizeUser(actor || {})
    return store.upsert(
      'audit_logs',
      {
        actorId: u.id,
        actorName: u.name,
        actorRoles: u.roles,
        platformRole: u.platformRole,
        action,
        entityType,
        entityId,
        details,
        createdAt: nowIso(),
      },
      null,
      { scope: { restaurantId, branchId } }
    )
  }

  // تسجيل الحضور بالـ GPS والتحقق من النطاق الجغرافي للفرع
  const clockInWithGps = async ({
    restaurantId,
    branchId,
    employeeId,
    employeeName,
    coords, // { lat, lng }
    branchGeofence, // { lat, lng, radiusMeters }
    actor,
  }) => {
    const scope = { restaurantId, branchId }
    const radius = Number(branchGeofence?.radiusMeters) || 150
    let distanceMeters = null
    let withinGeofence = true

    if (
      coords?.lat !== undefined &&
      coords?.lng !== undefined &&
      branchGeofence?.lat !== undefined &&
      branchGeofence?.lng !== undefined
    ) {
      distanceMeters = calculateDistanceMeters(coords.lat, coords.lng, branchGeofence.lat, branchGeofence.lng)
      withinGeofence = distanceMeters <= radius
    }

    const logId = makeId('att')
    const attendanceLog = {
      id: logId,
      restaurantId,
      branchId,
      employeeId,
      employeeName: employeeName || '',
      type: 'clock_in',
      coords: coords || null,
      distanceMeters,
      geofenceRadiusMeters: radius,
      withinGeofence,
      flaggedOutsideGeofence: !withinGeofence,
      timestamp: nowIso(),
    }

    await store.upsert('attendance_logs', attendanceLog, logId, { scope })

    if (!withinGeofence) {
      await store.upsert(
        'attendance_alerts',
        {
          id: makeId('att_alrt'),
          restaurantId,
          branchId,
          employeeId,
          employeeName: employeeName || '',
          distanceMeters,
          geofenceRadiusMeters: radius,
          createdAt: nowIso(),
        },
        null,
        { scope }
      )
    }

    await writeAudit({
      actor: actor || { id: employeeId, name: employeeName },
      restaurantId,
      branchId,
      action: 'clock_in_gps',
      entityType: 'attendance',
      entityId: logId,
      details: { employeeId, distanceMeters, withinGeofence },
    })

    return attendanceLog
  }

  const clockOutWithGps = async ({
    restaurantId,
    branchId,
    employeeId,
    employeeName,
    coords,
    branchGeofence,
    actor,
  }) => {
    const scope = { restaurantId, branchId }
    const radius = Number(branchGeofence?.radiusMeters) || 150
    let distanceMeters = null
    let withinGeofence = true

    if (
      coords?.lat !== undefined &&
      coords?.lng !== undefined &&
      branchGeofence?.lat !== undefined &&
      branchGeofence?.lng !== undefined
    ) {
      distanceMeters = calculateDistanceMeters(coords.lat, coords.lng, branchGeofence.lat, branchGeofence.lng)
      withinGeofence = distanceMeters <= radius
    }

    const logId = makeId('att')
    const attendanceLog = {
      id: logId,
      restaurantId,
      branchId,
      employeeId,
      employeeName: employeeName || '',
      type: 'clock_out',
      coords: coords || null,
      distanceMeters,
      geofenceRadiusMeters: radius,
      withinGeofence,
      flaggedOutsideGeofence: !withinGeofence,
      timestamp: nowIso(),
    }

    await store.upsert('attendance_logs', attendanceLog, logId, { scope })
    return attendanceLog
  }

  // فتح وردية جديدة
  const openShift = async ({
    restaurantId,
    branchId,
    shiftName = 'وردية صباحية',
    openingCash = 0,
    openedById,
    openedByName,
    actor,
  }) => {
    const scope = { restaurantId, branchId }
    const shiftId = makeId('shf')
    const shift = {
      id: shiftId,
      restaurantId,
      branchId,
      shiftName,
      status: 'open',
      openingCash: roundMoney(openingCash),
      openedById,
      openedByName: openedByName || '',
      openedAt: nowIso(),
      handoverNotes: '',
    }

    await store.upsert('shifts', shift, shiftId, { scope })
    await writeAudit({
      actor: actor || { id: openedById, name: openedByName },
      restaurantId,
      branchId,
      action: 'open_shift',
      entityType: 'shift',
      entityId: shiftId,
      details: { shiftName, openingCash: shift.openingCash },
    })
    return shift
  }

  // تسليم الوردية بين ورديتين
  const handoverShift = async ({
    restaurantId,
    branchId,
    shiftId,
    fromUserId,
    fromUserName,
    toUserId,
    toUserName,
    handoverCash = 0,
    notes = '',
    actor,
  }) => {
    const scope = { restaurantId, branchId }
    const currentShift = await store.getById('shifts', shiftId, { scope })
    if (!currentShift) {
      throw new Error('الوردية المحددة غير موجودة')
    }

    const updated = {
      ...currentShift,
      status: 'handed_over',
      handoverCash: roundMoney(handoverCash),
      handedOverFromId: fromUserId,
      handedOverFromName: fromUserName || '',
      handedOverToId: toUserId,
      handedOverToName: toUserName || '',
      handoverNotes: String(notes || ''),
      handedOverAt: nowIso(),
    }

    await store.upsert('shifts', updated, shiftId, { scope })
    await writeAudit({
      actor: actor || { id: fromUserId, name: fromUserName },
      restaurantId,
      branchId,
      action: 'handover_shift',
      entityType: 'shift',
      entityId: shiftId,
      details: { fromUserId, toUserId, handoverCash: updated.handoverCash, notes: updated.handoverNotes },
    })

    return updated
  }

  // إغلاق الدرج الأعمى وحساب الفروقات تلقائيًا
  const closeBlindDrawer = async ({
    restaurantId,
    branchId,
    shiftId,
    expectedCash,
    countedCash,
    closedById,
    closedByName,
    notes = '',
    actor,
  }) => {
    const scope = { restaurantId, branchId }
    const expected = roundMoney(expectedCash)
    const counted = roundMoney(countedCash)
    const variance = roundMoney(counted - expected)

    const closingId = makeId('drw')
    const closingDoc = {
      id: closingId,
      restaurantId,
      branchId,
      shiftId: shiftId || null,
      blindMode: true,
      expectedCash: expected,
      countedCash: counted,
      variance, // موجب = زيادة، سالب = عجز
      status: variance === 0 ? 'balanced' : variance > 0 ? 'over' : 'short',
      closedById,
      closedByName: closedByName || '',
      notes: String(notes || ''),
      closedAt: nowIso(),
    }

    await store.upsert('drawer_closings', closingDoc, closingId, { scope })

    if (shiftId) {
      const shift = await store.getById('shifts', shiftId, { scope })
      if (shift) {
        await store.upsert(
          'shifts',
          { ...shift, status: 'closed', drawerClosingId: closingId, closedAt: nowIso() },
          shiftId,
          { scope }
        )
      }
    }

    await writeAudit({
      actor: actor || { id: closedById, name: closedByName },
      restaurantId,
      branchId,
      action: 'close_blind_drawer',
      entityType: 'drawer_closing',
      entityId: closingId,
      details: { shiftId, expectedCash: expected, countedCash: counted, variance },
    })

    return closingDoc
  }

  // حركة خزينة (إيداع / صرف / تحويل)
  const recordTreasuryTransaction = async ({
    restaurantId,
    branchId,
    treasuryId = 'tr_main',
    type, // 'deposit' | 'expense' | 'transfer'
    amount,
    category = '',
    description = '',
    actor,
  }) => {
    const scope = { restaurantId, branchId }
    const parsedAmount = roundMoney(amount)
    if (!['deposit', 'expense', 'transfer'].includes(type) || parsedAmount <= 0) {
      throw new Error('نوع حركة الخزينة أو المبلغ غير صحيح')
    }

    const currentTreasury = (await store.getById('treasuries', treasuryId, { scope })) || {
      id: treasuryId,
      restaurantId,
      branchId,
      name: 'الخزينة الرئيسية',
      balance: 0,
    }

    const delta = type === 'deposit' ? parsedAmount : -parsedAmount
    const nextBalance = roundMoney((Number(currentTreasury.balance) || 0) + delta)

    const updatedTreasury = {
      ...currentTreasury,
      balance: nextBalance,
      updatedAt: nowIso(),
    }
    await store.upsert('treasuries', updatedTreasury, treasuryId, { scope })

    const txId = makeId('trx')
    const tx = {
      id: txId,
      restaurantId,
      branchId,
      treasuryId,
      type,
      amount: parsedAmount,
      category,
      description,
      balanceAfter: nextBalance,
      createdAt: nowIso(),
    }
    await store.upsert('treasury_transactions', tx, txId, { scope })

    await writeAudit({
      actor,
      restaurantId,
      branchId,
      action: `treasury_${type}`,
      entityType: 'treasury_transaction',
      entityId: txId,
      details: { treasuryId, type, amount: parsedAmount, balanceAfter: nextBalance },
    })

    return { treasury: updatedTreasury, transaction: tx }
  }

  return {
    calculateDistanceMeters,
    clockInWithGps,
    clockOutWithGps,
    openShift,
    handoverShift,
    closeBlindDrawer,
    recordTreasuryTransaction,
  }
}

export const operationsEngine = createOperationsEngine()
