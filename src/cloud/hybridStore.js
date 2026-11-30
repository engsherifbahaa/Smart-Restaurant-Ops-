// Smart Restaurant Ops — النواة الهجينة للبيانات (Supabase Cloud + Local Cache & Outbox)
import { supabase as defaultSupabase } from '../lib/supabaseClient'

const TABLE = 'nabd_records'
const CACHE_PREFIX = 'sro_cache_v1'
const OUTBOX_PREFIX = 'sro_outbox_v1'

const GLOBAL_COLLECTIONS = new Set([
  'restaurants',
  'app_users',
  'role_permissions',
  'user_permissions',
])

const safeJsonParse = (raw, fallback) => {
  if (!raw) return fallback
  try {
    return JSON.parse(raw)
  } catch {
    return fallback
  }
}

const nowIso = () => new Date().toISOString()

const makeId = (prefix = 'rec') =>
  `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`

const normalizeScope = (scope = {}) => {
  const restaurantId = String(scope.restaurantId || scope.restId || 'rest_main').trim() || 'rest_main'
  const branchId = scope.branchId ? String(scope.branchId).trim() : null
  const allBranches = Boolean(scope.allBranches)
  const allRestaurants = Boolean(scope.allRestaurants)
  const department = scope.department ? String(scope.department).trim() : null
  const actorId = scope.actorId || scope.userId || null
  const platformRole = scope.platformRole || 'none'
  return {
    restaurantId,
    branchId,
    allBranches,
    allRestaurants,
    department,
    actorId,
    platformRole,
  }
}

const cacheKeyFor = (collection, scope) => {
  if (GLOBAL_COLLECTIONS.has(collection)) {
    return `${CACHE_PREFIX}:global:${collection}`
  }
  const restPart = scope.allRestaurants ? 'ALL_RESTAURANTS' : scope.restaurantId
  const branchPart = scope.allBranches ? 'ALL_BRANCHES' : scope.branchId || 'NO_BRANCH'
  return `${CACHE_PREFIX}:${restPart}:${branchPart}:${collection}`
}

const outboxKeyFor = (restaurantId) => `${OUTBOX_PREFIX}:${restaurantId || 'rest_main'}`

const readStorage = (key, fallback) => {
  try {
    return safeJsonParse(localStorage.getItem(key), fallback)
  } catch {
    return fallback
  }
}

const writeStorage = (key, value) => {
  try {
    localStorage.setItem(key, JSON.stringify(value))
  } catch {
    // تجاهل امتلاء التخزين المحلي مؤقتًا دون تعطيل التطبيق
  }
}

const matchesFilter = (item, filters = {}) => {
  if (!filters || typeof filters !== 'object') return true
  for (const [field, cond] of Object.entries(filters)) {
    if (cond === undefined || cond === null || cond === '') continue
    const val = item?.[field]
    if (typeof cond === 'object' && !Array.isArray(cond)) {
      if ('eq' in cond && val !== cond.eq) return false
      if ('ne' in cond && val === cond.ne) return false
      if ('gt' in cond && !(Number(val) > Number(cond.gt))) return false
      if ('gte' in cond && !(Number(val) >= Number(cond.gte))) return false
      if ('lt' in cond && !(Number(val) < Number(cond.lt))) return false
      if ('lte' in cond && !(Number(val) <= Number(cond.lte))) return false
      if ('in' in cond && Array.isArray(cond.in) && !cond.in.includes(val)) return false
    } else if (val !== cond) {
      return false
    }
  }
  return true
}

const sortRows = (rows, order) => {
  if (!order || !Array.isArray(rows)) return rows
  const desc = String(order).startsWith('-')
  const field = desc ? String(order).slice(1) : String(order)
  return [...rows].sort((a, b) => {
    const av = a?.[field] ?? ''
    const bv = b?.[field] ?? ''
    if (av < bv) return desc ? 1 : -1
    if (av > bv) return desc ? -1 : 1
    return 0
  })
}

export function createHybridStore(options = {}) {
  const client = options.supabase !== undefined ? options.supabase : defaultSupabase
  let currentScope = normalizeScope(options.scope || {})
  const listeners = new Set()

  const emit = (event) => {
    for (const fn of listeners) {
      try {
        fn(event)
      } catch {
        // عزل أخطاء المستمعين
      }
    }
  }

  const getScope = () => ({ ...currentScope })

  const setScope = (nextScope = {}) => {
    currentScope = normalizeScope({ ...currentScope, ...nextScope })
    emit({ type: 'scope_changed', scope: getScope() })
    return getScope()
  }

  const readCachedList = (collection, scope = currentScope) => {
    const key = cacheKeyFor(collection, scope)
    const rows = readStorage(key, [])
    return Array.isArray(rows) ? rows : []
  }

  const writeCachedList = (collection, rows, scope = currentScope) => {
    const key = cacheKeyFor(collection, scope)
    writeStorage(key, Array.isArray(rows) ? rows : [])
  }

  const upsertLocalRow = (collection, row, scope = currentScope) => {
    const list = readCachedList(collection, scope)
    const idx = list.findIndex((r) => r.id === row.id)
    const next = idx >= 0 ? [...list.slice(0, idx), row, ...list.slice(idx + 1)] : [row, ...list]
    writeCachedList(collection, next, scope)
    return row
  }

  const removeLocalRow = (collection, id, scope = currentScope) => {
    const list = readCachedList(collection, scope)
    const next = list.filter((r) => r.id !== id)
    writeCachedList(collection, next, scope)
  }

  const enqueueOutbox = (entry, scope = currentScope) => {
    const key = outboxKeyFor(scope.restaurantId)
    const queue = readStorage(key, [])
    const item = {
      queueId: makeId('q'),
      createdAt: nowIso(),
      attempts: 0,
      ...entry,
    }
    queue.push(item)
    writeStorage(key, queue)
    emit({ type: 'outbox_queued', item })
    return item
  }

  const getOutboxCount = (restaurantId = currentScope.restaurantId) => {
    const queue = readStorage(outboxKeyFor(restaurantId), [])
    return Array.isArray(queue) ? queue.length : 0
  }

  const rowToCloudPayload = (collection, row, scope) => {
    const isGlobal = GLOBAL_COLLECTIONS.has(collection)
    const restId = isGlobal ? 'global' : row.restaurantId || scope.restaurantId
    const branchId = isGlobal ? null : row.branchId ?? scope.branchId ?? null
    const department = row.department ?? scope.department ?? null
    return {
      id: `${collection}:${restId}:${row.id}`,
      collection,
      doc_id: String(row.id),
      rest_id: restId,
      branch_id: branchId,
      department,
      data: row,
      updated_at: nowIso(),
    }
  }

  const pushToCloud = async (collection, row, scope = currentScope) => {
    if (!client) {
      enqueueOutbox({ op: 'upsert', collection, row, scope }, scope)
      return { synced: false, queued: true }
    }
    try {
      const payload = rowToCloudPayload(collection, row, scope)
      const { error } = await client.from(TABLE).upsert(payload, { onConflict: 'id' })
      if (error) throw error
      return { synced: true, queued: false }
    } catch (err) {
      enqueueOutbox({ op: 'upsert', collection, row, scope }, scope)
      return { synced: false, queued: true, error: err?.message || String(err) }
    }
  }

  const deleteFromCloud = async (collection, id, scope = currentScope) => {
    if (!client) {
      enqueueOutbox({ op: 'delete', collection, id, scope }, scope)
      return { synced: false, queued: true }
    }
    try {
      const isGlobal = GLOBAL_COLLECTIONS.has(collection)
      const restId = isGlobal ? 'global' : scope.restaurantId
      const cloudId = `${collection}:${restId}:${id}`
      const { error } = await client.from(TABLE).delete().eq('id', cloudId)
      if (error) throw error
      return { synced: true, queued: false }
    } catch (err) {
      enqueueOutbox({ op: 'delete', collection, id, scope }, scope)
      return { synced: false, queued: true, error: err?.message || String(err) }
    }
  }

  const flushOutbox = async (restaurantId = currentScope.restaurantId) => {
    if (!client) return { flushed: 0, remaining: getOutboxCount(restaurantId) }
    const key = outboxKeyFor(restaurantId)
    const queue = readStorage(key, [])
    if (!Array.isArray(queue) || !queue.length) return { flushed: 0, remaining: 0 }

    const remaining = []
    let flushed = 0
    for (const item of queue) {
      try {
        if (item.op === 'delete') {
          const isGlobal = GLOBAL_COLLECTIONS.has(item.collection)
          const restId = isGlobal ? 'global' : item.scope?.restaurantId || restaurantId
          const { error } = await client.from(TABLE).delete().eq('id', `${item.collection}:${restId}:${item.id}`)
          if (error) throw error
        } else {
          const payload = rowToCloudPayload(item.collection, item.row, item.scope || currentScope)
          const { error } = await client.from(TABLE).upsert(payload, { onConflict: 'id' })
          if (error) throw error
        }
        flushed += 1
      } catch {
        remaining.push({ ...item, attempts: (item.attempts || 0) + 1 })
      }
    }
    writeStorage(key, remaining)
    emit({ type: 'outbox_flushed', flushed, remaining: remaining.length })
    return { flushed, remaining: remaining.length }
  }

  const fetchCloudRows = async (collection, scope = currentScope) => {
    if (!client) return null
    const isGlobal = GLOBAL_COLLECTIONS.has(collection)
    let query = client
      .from(TABLE)
      .select('doc_id, rest_id, branch_id, department, data, updated_at')
      .eq('collection', collection)

    if (isGlobal) {
      query = query.eq('rest_id', 'global')
    } else if (!scope.allRestaurants) {
      query = query.eq('rest_id', scope.restaurantId)
      if (!scope.allBranches && scope.branchId) {
        query = query.eq('branch_id', scope.branchId)
      }
    }

    const { data, error } = await query
    if (error) throw error
    return (data || []).map((rec) => ({
      ...(rec.data || {}),
      id: rec.data?.id || rec.doc_id,
      ...(isGlobal
        ? {}
        : {
            restaurantId: rec.data?.restaurantId || rec.rest_id,
            branchId: rec.data?.branchId ?? rec.branch_id ?? null,
          }),
    }))
  }

  const list = async (collection, filters = {}, readOpts = {}) => {
    const scope = normalizeScope({ ...currentScope, ...(readOpts.scope || {}) })
    const cached = readCachedList(collection, scope)

    if (client && readOpts.refresh !== false) {
      try {
        const cloudRows = await fetchCloudRows(collection, scope)
        if (Array.isArray(cloudRows)) {
          writeCachedList(collection, cloudRows, scope)
          const filtered = cloudRows.filter((r) => matchesFilter(r, filters))
          return sortRows(filtered, readOpts.order)
        }
      } catch {
        // العودة للكاش المحلي بأمان عند غياب الشبكة
      }
    }

    const filtered = cached.filter((r) => matchesFilter(r, filters))
    return sortRows(filtered, readOpts.order)
  }

  const getById = async (collection, id, readOpts = {}) => {
    const rows = await list(collection, { id }, readOpts)
    return rows[0] || null
  }

  const upsert = async (collection, inputData, customId, writeOpts = {}) => {
    const scope = normalizeScope({ ...currentScope, ...(writeOpts.scope || {}) })
    const isGlobal = GLOBAL_COLLECTIONS.has(collection)
    const id = customId || inputData?.id || makeId(collection.slice(0, 4))
    const prev = readCachedList(collection, scope).find((r) => r.id === id) || null
    const timestamp = nowIso()

    const record = {
      ...(prev || {}),
      ...(inputData || {}),
      id,
      ...(isGlobal
        ? {}
        : {
            restaurantId: inputData?.restaurantId || prev?.restaurantId || scope.restaurantId,
            branchId: inputData?.branchId !== undefined ? inputData.branchId : prev?.branchId ?? scope.branchId ?? null,
          }),
      createdAt: prev?.createdAt || inputData?.createdAt || timestamp,
      updatedAt: timestamp,
    }

    upsertLocalRow(collection, record, scope)
    const sync = await pushToCloud(collection, record, scope)
    emit({ type: 'upsert', collection, record, sync })
    return { record, sync }
  }

  const patch = async (collection, id, partialData, writeOpts = {}) => {
    const scope = normalizeScope({ ...currentScope, ...(writeOpts.scope || {}) })
    const existing = readCachedList(collection, scope).find((r) => r.id === id)
    if (!existing) {
      throw new Error(`Record not found in ${collection}: ${id}`)
    }
    return upsert(collection, { ...existing, ...(partialData || {}), id }, id, writeOpts)
  }

  const remove = async (collection, id, writeOpts = {}) => {
    const scope = normalizeScope({ ...currentScope, ...(writeOpts.scope || {}) })
    removeLocalRow(collection, id, scope)
    const sync = await deleteFromCloud(collection, id, scope)
    emit({ type: 'delete', collection, id, sync })
    return { deleted: true, id, sync }
  }

  const subscribe = (fn) => {
    listeners.add(fn)
    return () => listeners.delete(fn)
  }

  return {
    getScope,
    setScope,
    list,
    getById,
    upsert,
    patch,
    remove,
    flushOutbox,
    getOutboxCount,
    subscribe,
  }
}

export const hybridStore = createHybridStore()
