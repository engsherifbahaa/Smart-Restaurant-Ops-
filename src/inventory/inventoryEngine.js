// Smart Restaurant Ops — محرك المخزون والـ BOM والباتشات وفروق الأسعار والجرد
import { hybridStore as defaultStore } from '../cloud/hybridStore'
import { isBranchManagerOrAbove, normalizeUser } from '../auth/rbacEngine'

const nowIso = () => new Date().toISOString()

const makeId = (prefix = 'inv') =>
  `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`

const roundQty = (num) => Math.round((Number(num) || 0) * 1000) / 1000
const roundMoney = (num) => Math.round((Number(num) || 0) * 100) / 100

export function explodeBom(recipe, recipesById = {}, itemsById = {}, qtyMultiplier = 1, visited = new Set()) {
  if (!recipe || visited.has(recipe.id)) return []
  const nextVisited = new Set(visited)
  nextVisited.add(recipe.id)

  const batchSize = Math.max(1, Number(recipe.batchSize) || 1)
  const yieldFactor = Math.min(1, Math.max(0.01, (Number(recipe.yieldPercent) || 100) / 100))
  const effectiveScale = (Number(qtyMultiplier) || 1) / (batchSize * yieldFactor)

  const flatRequirements = []
  const ingredients = Array.isArray(recipe.ingredients) ? recipe.ingredients : []

  for (const ing of ingredients) {
    const requiredQty = roundQty((Number(ing.qty) || 0) * effectiveScale)
    if (requiredQty <= 0) continue

    if (ing.subRecipeId && recipesById[ing.subRecipeId]) {
      const subFlat = explodeBom(
        recipesById[ing.subRecipeId],
        recipesById,
        itemsById,
        requiredQty,
        nextVisited
      )
      flatRequirements.push(...subFlat)
    } else {
      const itemMeta = itemsById[ing.itemId] || {}
      flatRequirements.push({
        itemId: ing.itemId,
        itemName: ing.itemName || itemMeta.name || ing.itemId,
        unit: ing.unit || itemMeta.unit || 'g',
        qty: requiredQty,
        unitCost: Number(itemMeta.avgCost ?? ing.unitCost ?? 0),
        warehouseId: ing.warehouseId || itemMeta.warehouseId || 'wh_main',
      })
    }
  }

  return flatRequirements
}

export function calculateRecipeCost(recipe, recipesById = {}, itemsById = {}) {
  const flat = explodeBom(recipe, recipesById, itemsById, 1)
  const totalBatchCost = roundMoney(
    flat.reduce((sum, row) => sum + (Number(row.qty) || 0) * (Number(row.unitCost) || 0), 0)
  )
  const portions = Math.max(1, Number(recipe?.portions ?? recipe?.batchSize) || 1)
  const costPerPortion = roundMoney(totalBatchCost / portions)
  return { totalBatchCost, costPerPortion, portions, breakdown: flat }
}

export function createInventoryEngine(options = {}) {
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

  // خصم الخامات تلقائيًا حسب كارت الصنف والـ BOM عند إرسال طلب أو إغلاق بيع
  const deductBomForSoldItems = async ({
    restaurantId,
    branchId,
    soldItems = [], // [{ productId, recipeId, qty }]
    referenceId,
    actor,
  }) => {
    const scope = { restaurantId, branchId }
    const [recipes, items, balances] = await Promise.all([
      store.list('recipes', {}, { scope }),
      store.list('inventory_items', {}, { scope }),
      store.list('inventory_balances', {}, { scope }),
    ])

    const recipesById = Object.fromEntries(recipes.map((r) => [r.id, r]))
    const recipesByProductId = Object.fromEntries(
      recipes.filter((r) => r.productId).map((r) => [r.productId, r])
    )
    const itemsById = Object.fromEntries(items.map((i) => [i.id, i]))

    const balanceMap = new Map()
    for (const bal of balances) {
      const key = `${bal.warehouseId || 'wh_main'}:${bal.itemId}`
      balanceMap.set(key, { ...bal })
    }

    const totalDeducted = new Map()

    for (const sold of soldItems) {
      const recipe =
        (sold.recipeId && recipesById[sold.recipeId]) ||
        (sold.productId && recipesByProductId[sold.productId]) ||
        null
      if (!recipe) continue

      const exploded = explodeBom(recipe, recipesById, itemsById, Number(sold.qty) || 1)
      for (const req of exploded) {
        const key = `${req.warehouseId}:${req.itemId}`
        const prevQty = totalDeducted.get(key)?.qty || 0
        totalDeducted.set(key, {
          ...req,
          qty: roundQty(prevQty + req.qty),
        })
      }
    }

    const movements = []
    const shortages = []

    for (const [key, req] of totalDeducted.entries()) {
      const existingBal = balanceMap.get(key) || {
        id: makeId('bal'),
        restaurantId,
        branchId,
        warehouseId: req.warehouseId,
        itemId: req.itemId,
        itemName: req.itemName,
        unit: req.unit,
        qty: 0,
        shelfLifeDays: itemsById[req.itemId]?.shelfLifeDays || null,
      }

      const currentQty = Number(existingBal.qty) || 0
      const nextQty = roundQty(currentQty - req.qty)

      if (nextQty < 0) {
        shortages.push({
          itemId: req.itemId,
          itemName: req.itemName,
          warehouseId: req.warehouseId,
          requestedQty: req.qty,
          availableQty: currentQty,
          deficitQty: roundQty(Math.abs(nextQty)),
        })
      }

      const updatedBal = {
        ...existingBal,
        qty: nextQty,
        updatedAt: nowIso(),
      }
      balanceMap.set(key, updatedBal)
      await store.upsert('inventory_balances', updatedBal, updatedBal.id, { scope })

      const mv = {
        id: makeId('mv'),
        restaurantId,
        branchId,
        warehouseId: req.warehouseId,
        itemId: req.itemId,
        itemName: req.itemName,
        unit: req.unit,
        type: 'bom_deduction',
        qtyDelta: roundQty(-req.qty),
        referenceId: referenceId || null,
        createdAt: nowIso(),
      }
      await store.upsert('inventory_movements', mv, mv.id, { scope })
      movements.push(mv)
    }

    if (shortages.length > 0) {
      await store.upsert(
        'stock_alerts',
        {
          id: makeId('alrt'),
          restaurantId,
          branchId,
          type: 'negative_or_short_stock',
          referenceId: referenceId || null,
          shortages,
          resolved: false,
          createdAt: nowIso(),
        },
        null,
        { scope }
      )
    }

    await writeAudit({
      actor,
      restaurantId,
      branchId,
      action: 'deduct_bom_inventory',
      entityType: 'pos_order',
      entityId: referenceId || 'order',
      details: { movementsCount: movements.length, shortagesCount: shortages.length },
    })

    return { movements, shortages }
  }

  // تحويل بين المخازن (رئيسي <-> فرعي) مع نقل مدة الصلاحية FIFO
  const transferBetweenWarehouses = async ({
    restaurantId,
    branchId,
    fromWarehouseId,
    toWarehouseId,
    itemId,
    qty,
    expiryDate,
    shelfLifeDays,
    actor,
  }) => {
    const scope = { restaurantId, branchId }
    const moveQty = roundQty(qty)
    if (!fromWarehouseId || !toWarehouseId || fromWarehouseId === toWarehouseId || moveQty <= 0) {
      throw new Error('بيانات التحويل بين المخازن أو الكمية غير صحيحة')
    }

    const balances = await store.list('inventory_balances', {}, { scope })
    const fromKey = `${fromWarehouseId}:${itemId}`
    const toKey = `${toWarehouseId}:${itemId}`

    const fromBal = balances.find((b) => `${b.warehouseId}:${b.itemId}` === fromKey)
    if (!fromBal || Number(fromBal.qty) < moveQty) {
      throw new Error('الرصيد المتاح في المخزن المصدر لا يكفي للتحويل')
    }

    const toBal = balances.find((b) => `${b.warehouseId}:${b.itemId}` === toKey) || {
      id: makeId('bal'),
      restaurantId,
      branchId,
      warehouseId: toWarehouseId,
      itemId,
      itemName: fromBal.itemName,
      unit: fromBal.unit,
      qty: 0,
    }

    const effectiveShelfLife = shelfLifeDays ?? fromBal.shelfLifeDays ?? null
    const effectiveExpiry = expiryDate || fromBal.expiryDate || null

    const updatedFrom = {
      ...fromBal,
      qty: roundQty(Number(fromBal.qty) - moveQty),
      updatedAt: nowIso(),
    }
    const updatedTo = {
      ...toBal,
      qty: roundQty(Number(toBal.qty) + moveQty),
      shelfLifeDays: effectiveShelfLife,
      expiryDate: effectiveExpiry,
      updatedAt: nowIso(),
    }

    await store.upsert('inventory_balances', updatedFrom, updatedFrom.id, { scope })
    await store.upsert('inventory_balances', updatedTo, updatedTo.id, { scope })

    const transferDoc = {
      id: makeId('trf'),
      restaurantId,
      branchId,
      fromWarehouseId,
      toWarehouseId,
      itemId,
      itemName: fromBal.itemName,
      unit: fromBal.unit,
      qty: moveQty,
      shelfLifeDays: effectiveShelfLife,
      expiryDate: effectiveExpiry,
      createdAt: nowIso(),
    }
    await store.upsert('warehouse_transfers', transferDoc, transferDoc.id, { scope })

    await writeAudit({
      actor,
      restaurantId,
      branchId,
      action: 'warehouse_transfer',
      entityType: 'warehouse_transfer',
      entityId: transferDoc.id,
      details: transferDoc,
    })

    return transferDoc
  }

  // تسجيل توريد ومتابعة فروق أسعار الموردين
  const recordPurchaseWithVariance = async ({
    restaurantId,
    branchId,
    supplierId,
    supplierName,
    itemId,
    itemName,
    qty,
    unitPrice,
    alertThresholdPercent = 5,
    actor,
  }) => {
    const scope = { restaurantId, branchId }
    const parsedQty = roundQty(qty)
    const parsedPrice = roundMoney(unitPrice)
    if (!itemId || parsedQty <= 0 || parsedPrice < 0) {
      throw new Error('بيانات التوريد غير صحيحة')
    }

    const item = await store.getById('inventory_items', itemId, { scope })
    const previousPrice = roundMoney(item?.lastPurchasePrice ?? item?.avgCost ?? parsedPrice)
    const priceDiff = roundMoney(parsedPrice - previousPrice)
    const variancePercent =
      previousPrice > 0 ? Math.round(((parsedPrice - previousPrice) / previousPrice) * 10000) / 100 : 0

    const nextAvgCost =
      item && Number(item.totalStockQty) > 0
        ? roundMoney(
            ((Number(item.avgCost) || previousPrice) * Number(item.totalStockQty) +
              parsedPrice * parsedQty) /
              (Number(item.totalStockQty) + parsedQty)
          )
        : parsedPrice

    const updatedItem = {
      ...(item || { id: itemId, name: itemName || itemId, unit: 'g' }),
      id: itemId,
      name: itemName || item?.name || itemId,
      lastPurchasePrice: parsedPrice,
      avgCost: nextAvgCost,
      totalStockQty: roundQty((Number(item?.totalStockQty) || 0) + parsedQty),
      updatedAt: nowIso(),
    }
    await store.upsert('inventory_items', updatedItem, itemId, { scope })

    const receipt = {
      id: makeId('pur'),
      restaurantId,
      branchId,
      supplierId: supplierId || null,
      supplierName: supplierName || '',
      itemId,
      itemName: updatedItem.name,
      qty: parsedQty,
      unitPrice: parsedPrice,
      previousPrice,
      priceDiff,
      variancePercent,
      lineTotal: roundMoney(parsedQty * parsedPrice),
      createdAt: nowIso(),
    }
    await store.upsert('purchase_receipts', receipt, receipt.id, { scope })

    if (Math.abs(variancePercent) >= Number(alertThresholdPercent || 5)) {
      await store.upsert(
        'price_variance_alerts',
        {
          id: makeId('pvar'),
          restaurantId,
          branchId,
          purchaseId: receipt.id,
          supplierName: receipt.supplierName,
          itemId,
          itemName: updatedItem.name,
          previousPrice,
          newPrice: parsedPrice,
          priceDiff,
          variancePercent,
          createdAt: nowIso(),
        },
        null,
        { scope }
      )
    }

    await writeAudit({
      actor,
      restaurantId,
      branchId,
      action: 'purchase_receipt_recorded',
      entityType: 'purchase_receipt',
      entityId: receipt.id,
      details: receipt,
    })

    return receipt
  }

  // اعتماد الجرد الفعلي وتسوية الفروقات (للمدير المسؤول ومن يعلوه)
  const approveStocktake = async ({
    restaurantId,
    branchId,
    warehouseId = 'wh_main',
    counts = [], // [{ itemId, countedQty }]
    actor,
  }) => {
    if (!isBranchManagerOrAbove(actor)) {
      throw new Error('غير مصرح: اعتماد الجرد وتسوية الفروقات متاح لمدير الفرع ومن يعلوه فقط')
    }

    const scope = { restaurantId, branchId }
    const balances = await store.list('inventory_balances', { warehouseId }, { scope })
    const balByItem = Object.fromEntries(balances.map((b) => [b.itemId, b]))
    const variances = []

    for (const c of counts) {
      const bal = balByItem[c.itemId]
      const systemQty = roundQty(bal?.qty || 0)
      const countedQty = roundQty(c.countedQty)
      const diffQty = roundQty(countedQty - systemQty)

      variances.push({
        itemId: c.itemId,
        itemName: bal?.itemName || c.itemId,
        unit: bal?.unit || 'g',
        systemQty,
        countedQty,
        diffQty,
      })

      if (bal) {
        await store.upsert(
          'inventory_balances',
          { ...bal, qty: countedQty, lastStocktakeAt: nowIso(), updatedAt: nowIso() },
          bal.id,
          { scope }
        )
      }
    }

    const u = normalizeUser(actor)
    const stocktakeDoc = {
      id: makeId('stk'),
      restaurantId,
      branchId,
      warehouseId,
      variances,
      approvedBy: u.id,
      approvedByName: u.name,
      createdAt: nowIso(),
    }
    await store.upsert('stocktakes', stocktakeDoc, stocktakeDoc.id, { scope })

    await writeAudit({
      actor,
      restaurantId,
      branchId,
      action: 'approve_stocktake',
      entityType: 'stocktake',
      entityId: stocktakeDoc.id,
      details: { warehouseId, itemsCount: variances.length },
    })

    return stocktakeDoc
  }

  return {
    explodeBom,
    calculateRecipeCost,
    deductBomForSoldItems,
    transferBetweenWarehouses,
    recordPurchaseWithVariance,
    approveStocktake,
  }
}

export const inventoryEngine = createInventoryEngine()
      
