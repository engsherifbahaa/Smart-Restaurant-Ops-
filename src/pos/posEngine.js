// Smart Restaurant Ops — محرك الـ POS والصالة والشيكات والتقسيم والتحويل والتبس
import { hybridStore as defaultStore } from '../cloud/hybridStore'
import { isBranchManagerOrAbove, normalizeUser } from '../auth/rbacEngine'

const nowIso = () => new Date().toISOString()

const makeId = (prefix = 'pos') =>
  `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`

const roundMoney = (num) => Math.round((Number(num) || 0) * 100) / 100

export function calculateCheckTotals(check = {}, policy = {}) {
  const serviceRate = Number(policy.serviceChargePercent ?? check.serviceChargePercent ?? 0) / 100
  const taxRate = Number(policy.taxPercent ?? check.taxPercent ?? 0) / 100
  const items = Array.isArray(check.items) ? check.items : []

  const activeItems = items.filter((item) => item.status !== 'voided')
  const subtotal = roundMoney(
    activeItems.reduce((sum, item) => sum + (Number(item.price) || 0) * (Number(item.qty) || 1), 0)
  )

  const discountAmount = roundMoney(Number(check.discountAmount) || 0)
  const discountedSubtotal = Math.max(0, roundMoney(subtotal - discountAmount))

  const isExempt = check.checkType === 'officer' || check.checkType === 'complimentary'
  const serviceCharge = isExempt ? 0 : roundMoney(discountedSubtotal * serviceRate)
  const taxAmount = isExempt ? 0 : roundMoney((discountedSubtotal + serviceCharge) * taxRate)
  const total = roundMoney(discountedSubtotal + serviceCharge + taxAmount)
  const paidAmount = roundMoney(
    (Array.isArray(check.payments) ? check.payments : []).reduce((s, p) => s + (Number(p.amount) || 0), 0)
  )
  const remainingAmount = Math.max(0, roundMoney(total - paidAmount))

  return {
    subtotal,
    discountAmount,
    serviceCharge,
    taxAmount,
    total,
    paidAmount,
    remainingAmount,
  }
}

export function createPosEngine(options = {}) {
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

  const openTableCheck = async ({
    restaurantId,
    branchId,
    tableId,
    tableName,
    captainId,
    captainName,
    checkType = 'regular', // 'regular' | 'officer' | 'complimentary'
    label = 'شيك 1',
    items = [],
    serviceChargePercent = 12,
    taxPercent = 14,
    actor,
  }) => {
    const checkId = makeId('chk')
    const normalizedItems = (items || []).map((it) => ({
      lineId: it.lineId || makeId('ln'),
      productId: it.productId,
      name: it.name,
      qty: Number(it.qty) || 1,
      price: Number(it.price) || 0,
      modifiers: Array.isArray(it.modifiers) ? it.modifiers : [],
      notes: it.notes || '',
      kdsStatus: it.kdsStatus || 'pending',
      status: 'active',
      addedAt: nowIso(),
    }))

    const baseCheck = {
      id: checkId,
      restaurantId,
      branchId,
      tableId,
      tableName: tableName || tableId,
      captainId,
      captainName: captainName || '',
      checkType,
      label,
      status: 'open',
      items: normalizedItems,
      payments: [],
      discountAmount: 0,
      serviceChargePercent,
      taxPercent,
      openedAt: nowIso(),
    }

    baseCheck.totals = calculateCheckTotals(baseCheck)
    const { record } = await store.upsert('pos_checks', baseCheck, checkId, {
      scope: { restaurantId, branchId },
    })

    await store.upsert(
      'pos_tables',
      {
        id: tableId,
        restaurantId,
        branchId,
        name: tableName || tableId,
        captainId,
        captainName: captainName || '',
        status: 'occupied',
      },
      tableId,
      { scope: { restaurantId, branchId } }
    )

    await writeAudit({
      actor,
      restaurantId,
      branchId,
      action: 'open_check',
      entityType: 'pos_check',
      entityId: checkId,
      details: { tableId, checkType, label },
    })

    return record
  }

  // تحويل منتج من شيك/ترابيزة لأخرى
  const transferCheckItem = async ({
    sourceCheckId,
    targetCheckId,
    lineId,
    qtyToTransfer,
    actor,
  }) => {
    const sourceCheck = await store.getById('pos_checks', sourceCheckId)
    const targetCheck = await store.getById('pos_checks', targetCheckId)
    if (!sourceCheck || !targetCheck) {
      throw new Error('الشيك المصدر أو الشيك الهدف غير موجود')
    }
    if (sourceCheck.restaurantId !== targetCheck.restaurantId || sourceCheck.branchId !== targetCheck.branchId) {
      throw new Error('لا يمكن تحويل صنف بين فروع أو مطاعم مختلفة')
    }

    const srcItems = [...(sourceCheck.items || [])]
    const idx = srcItems.findIndex((i) => i.lineId === lineId && i.status !== 'voided')
    if (idx === -1) {
      throw new Error('الصنف المطلوب تحويله غير موجود أو ملغي')
    }

    const srcItem = srcItems[idx]
    const moveQty = Math.min(Number(qtyToTransfer) || Number(srcItem.qty) || 1, Number(srcItem.qty) || 1)
    if (moveQty <= 0) {
      throw new Error('كمية التحويل غير صحيحة')
    }

    if (moveQty >= Number(srcItem.qty)) {
      srcItems.splice(idx, 1)
    } else {
      srcItems[idx] = { ...srcItem, qty: Number(srcItem.qty) - moveQty }
    }

    const movedItem = {
      ...srcItem,
      lineId: makeId('ln'),
      qty: moveQty,
      transferredFromCheckId: sourceCheck.id,
      transferredFromTableId: sourceCheck.tableId,
      transferredAt: nowIso(),
    }

    const tgtItems = [...(targetCheck.items || []), movedItem]

    const updatedSource = { ...sourceCheck, items: srcItems }
    updatedSource.totals = calculateCheckTotals(updatedSource)

    const updatedTarget = { ...targetCheck, items: tgtItems }
    updatedTarget.totals = calculateCheckTotals(updatedTarget)

    await store.upsert('pos_checks', updatedSource, updatedSource.id, {
      scope: { restaurantId: sourceCheck.restaurantId, branchId: sourceCheck.branchId },
    })
    await store.upsert('pos_checks', updatedTarget, updatedTarget.id, {
      scope: { restaurantId: targetCheck.restaurantId, branchId: targetCheck.branchId },
    })

    await writeAudit({
      actor,
      restaurantId: sourceCheck.restaurantId,
      branchId: sourceCheck.branchId,
      action: 'transfer_check_item',
      entityType: 'pos_check',
      entityId: sourceCheck.id,
      details: {
        fromCheckId: sourceCheck.id,
        fromTableId: sourceCheck.tableId,
        toCheckId: targetCheck.id,
        toTableId: targetCheck.tableId,
        itemName: srcItem.name,
        qty: moveQty,
      },
    })

    return { sourceCheck: updatedSource, targetCheck: updatedTarget }
  }

  // صلاحية حذف منتج من الشيك مفتوحة لمديري الفروع ومن فوقهم فقط
  const voidCheckItem = async ({
    checkId,
    lineId,
    reason,
    disposition = 'void', // 'void' | 'waste'
    actor,
  }) => {
    if (!isBranchManagerOrAbove(actor)) {
      throw new Error('غير مصرح: حذف أي منتج من الشيك متاح لمدير الفرع ومن يعلوه فقط')
    }
    if (!reason || !String(reason).trim()) {
      throw new Error('سبب حذف المنتج من الشيك إلزامي')
    }

    const check = await store.getById('pos_checks', checkId)
    if (!check) {
      throw new Error('الشيك غير موجود')
    }

    const items = [...(check.items || [])]
    const idx = items.findIndex((i) => i.lineId === lineId)
    if (idx === -1) {
      throw new Error('الصنف غير موجود في الشيك')
    }

    const targetItem = items[idx]
    const u = normalizeUser(actor)

    items[idx] = {
      ...targetItem,
      status: 'voided',
      voidReason: String(reason).trim(),
      voidDisposition: disposition === 'waste' ? 'waste' : 'void',
      voidedBy: u.id,
      voidedByName: u.name,
      voidedAt: nowIso(),
    }

    const updatedCheck = { ...check, items }
    updatedCheck.totals = calculateCheckTotals(updatedCheck)

    await store.upsert('pos_checks', updatedCheck, updatedCheck.id, {
      scope: { restaurantId: check.restaurantId, branchId: check.branchId },
    })

    if (disposition === 'waste') {
      await store.upsert(
        'pos_waste_logs',
        {
          checkId: check.id,
          tableId: check.tableId,
          productId: targetItem.productId,
          itemName: targetItem.name,
          qty: targetItem.qty,
          reason: String(reason).trim(),
          recordedBy: u.id,
          recordedByName: u.name,
          createdAt: nowIso(),
        },
        null,
        { scope: { restaurantId: check.restaurantId, branchId: check.branchId } }
      )
    }

    await writeAudit({
      actor,
      restaurantId: check.restaurantId,
      branchId: check.branchId,
      action: 'void_check_item',
      entityType: 'pos_check',
      entityId: check.id,
      details: {
        tableId: check.tableId,
        itemName: targetItem.name,
        qty: targetItem.qty,
        reason: String(reason).trim(),
        disposition,
      },
    })

    return updatedCheck
  }

  // تحويل الطاولة بالكامل بكافة شيكاتها المفتوحة
  const transferWholeTable = async ({
    restaurantId,
    branchId,
    fromTableId,
    toTableId,
    toTableName,
    newCaptainId,
    newCaptainName,
    actor,
  }) => {
    if (!fromTableId || !toTableId || fromTableId === toTableId) {
      throw new Error('يجب اختيار طاولة مصدر وطاولة هدف مختلفة')
    }

    const checks = await store.list(
      'pos_checks',
      { tableId: fromTableId, status: 'open' },
      { scope: { restaurantId, branchId } }
    )

    const movedChecks = []
    for (const chk of checks) {
      const updated = {
        ...chk,
        tableId: toTableId,
        tableName: toTableName || toTableId,
        captainId: newCaptainId || chk.captainId,
        captainName: newCaptainName ?? chk.captainName,
        transferredFromTableId: fromTableId,
        transferredAt: nowIso(),
      }
      await store.upsert('pos_checks', updated, updated.id, {
        scope: { restaurantId, branchId },
      })
      movedChecks.push(updated)
    }

    await store.upsert(
      'pos_tables',
      {
        id: fromTableId,
        restaurantId,
        branchId,
        status: 'available',
        captainId: null,
        captainName: '',
      },
      fromTableId,
      { scope: { restaurantId, branchId } }
    )

    const firstCaptainId = newCaptainId || movedChecks[0]?.captainId || null
    const firstCaptainName = newCaptainName ?? movedChecks[0]?.captainName ?? ''

    await store.upsert(
      'pos_tables',
      {
        id: toTableId,
        restaurantId,
        branchId,
        name: toTableName || toTableId,
        status: movedChecks.length ? 'occupied' : 'available',
        captainId: movedChecks.length ? firstCaptainId : null,
        captainName: movedChecks.length ? firstCaptainName : '',
      },
      toTableId,
      { scope: { restaurantId, branchId } }
    )

    await writeAudit({
      actor,
      restaurantId,
      branchId,
      action: 'transfer_whole_table',
      entityType: 'pos_table',
      entityId: fromTableId,
      details: {
        fromTableId,
        toTableId,
        movedChecksCount: movedChecks.length,
        newCaptainId: firstCaptainId,
      },
    })

    return { fromTableId, toTableId, movedChecks }
  }

  // تقسيم الطاولة / الشيك لعدة شيكات فرعية ليحاسب كل فرد لوحده
  const splitCheck = async ({
    sourceCheckId,
    splits = [], // [{ label, lineIds?: [], equalShare?: boolean, shareRatio?: number }]
    actor,
  }) => {
    const sourceCheck = await store.getById('pos_checks', sourceCheckId)
    if (!sourceCheck) {
      throw new Error('الشيك الأساسي غير موجود')
    }
    if (!Array.isArray(splits) || splits.length < 2) {
      throw new Error('تقسيم الشيك يتطلب شيكين فرعيين على الأقل')
    }

    const activeItems = (sourceCheck.items || []).filter((i) => i.status !== 'voided')
    const claimedLineIds = new Set()
    const createdSubChecks = []

    const hasExplicitLines = splits.some((s) => Array.isArray(s.lineIds) && s.lineIds.length > 0)

    if (hasExplicitLines) {
      for (let i = 0; i < splits.length; i += 1) {
        const sp = splits[i]
        const chosenIds = Array.isArray(sp.lineIds) ? sp.lineIds : []
        const subItems = activeItems
          .filter((item) => chosenIds.includes(item.lineId) && !claimedLineIds.has(item.lineId))
          .map((item) => {
            claimedLineIds.add(item.lineId)
            return { ...item, lineId: makeId('ln') }
          })

        const subId = makeId('chk')
        const subCheck = {
          ...sourceCheck,
          id: subId,
          parentCheckId: sourceCheck.id,
          label: sp.label || `شيك فرعي ${i + 1}`,
          status: 'open',
          items: subItems,
          payments: [],
          discountAmount: 0,
          openedAt: nowIso(),
        }
        subCheck.totals = calculateCheckTotals(subCheck)
        await store.upsert('pos_checks', subCheck, subId, {
          scope: { restaurantId: sourceCheck.restaurantId, branchId: sourceCheck.branchId },
        })
        createdSubChecks.push(subCheck)
      }

      const remainingItems = activeItems.filter((item) => !claimedLineIds.has(item.lineId))
      const updatedSource = {
        ...sourceCheck,
        items: remainingItems,
        status: remainingItems.length === 0 ? 'split_closed' : 'open',
      }
      updatedSource.totals = calculateCheckTotals(updatedSource)
      await store.upsert('pos_checks', updatedSource, updatedSource.id, {
        scope: { restaurantId: sourceCheck.restaurantId, branchId: sourceCheck.branchId },
      })
    } else {
      // تقسيم بالتساوي أو بنسب على أصناف الشيك
      const totalRatio = splits.reduce((acc, s) => acc + (Number(s.shareRatio) || 1), 0) || splits.length
      for (let i = 0; i < splits.length; i += 1) {
        const sp = splits[i]
        const ratio = (Number(sp.shareRatio) || 1) / totalRatio
        const proportionalItems = activeItems.map((item) => ({
          ...item,
          lineId: makeId('ln'),
          price: roundMoney((Number(item.price) || 0) * ratio),
        }))

        const subId = makeId('chk')
        const subCheck = {
          ...sourceCheck,
          id: subId,
          parentCheckId: sourceCheck.id,
          label: sp.label || `شيك فرعي ${i + 1}`,
          status: 'open',
          items: proportionalItems,
          payments: [],
          discountAmount: 0,
          openedAt: nowIso(),
        }
        subCheck.totals = calculateCheckTotals(subCheck)
        await store.upsert('pos_checks', subCheck, subId, {
          scope: { restaurantId: sourceCheck.restaurantId, branchId: sourceCheck.branchId },
        })
        createdSubChecks.push(subCheck)
      }

      const closedSource = {
        ...sourceCheck,
        status: 'split_closed',
        splitIntoCheckIds: createdSubChecks.map((c) => c.id),
      }
      await store.upsert('pos_checks', closedSource, closedSource.id, {
        scope: { restaurantId: sourceCheck.restaurantId, branchId: sourceCheck.branchId },
      })
    }

    await writeAudit({
      actor,
      restaurantId: sourceCheck.restaurantId,
      branchId: sourceCheck.branchId,
      action: 'split_check',
      entityType: 'pos_check',
      entityId: sourceCheck.id,
      details: {
        tableId: sourceCheck.tableId,
        subCheckIds: createdSubChecks.map((c) => c.id),
      },
    })

    return createdSubChecks
  }

  // حساب عدد الطاولات والشيكات الفعلية للكابتن (باستثناء الأوفيسر والضيافة)
  const summarizeCaptainShift = (checks = [], captainId) => {
    const captainChecks = checks.filter(
      (c) =>
        c.captainId === captainId &&
        c.status !== 'split_closed' &&
        c.checkType !== 'officer' &&
        c.checkType !== 'complimentary'
    )
    const uniqueTables = new Set(captainChecks.map((c) => c.tableId).filter(Boolean))
    const totalSales = roundMoney(
      captainChecks.reduce((sum, c) => sum + (c.totals?.total ?? calculateCheckTotals(c).total), 0)
    )
    const totalTips = roundMoney(
      captainChecks.reduce((sum, c) => sum + (Number(c.tipAmount) || 0), 0)
    )

    return {
      captainId,
      tablesCount: uniqueTables.size,
      checksCount: captainChecks.length,
      totalSales,
      totalTips,
    }
  }

  return {
    openTableCheck,
    transferCheckItem,
    voidCheckItem,
    transferWholeTable,
    splitCheck,
    calculateCheckTotals,
    summarizeCaptainShift,
  }
}

export const posEngine = createPosEngine()
                                        
