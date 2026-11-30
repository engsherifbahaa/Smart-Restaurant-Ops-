// Smart Restaurant Ops — الجودة HACCP والصيانة واستيراد/تصدير إكسل والطباعة المزدوجة (80mm / A4)
import { hybridStore as defaultStore } from '../cloud/hybridStore'
import { normalizeUser } from '../auth/rbacEngine'

const nowIso = () => new Date().toISOString()

const makeId = (prefix = 'ops') =>
  `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`

const escapeCsvField = (val) => {
  const str = val === null || val === undefined ? '' : String(val)
  const needsQuotes = /[",\n\r]/.test(str)
  const escaped = str.replace(/"/g, '""')
  return needsQuotes ? `"${escaped}"` : escaped
}

const splitCsvLine = (line) => {
  const fields = []
  let current = ''
  let inQuotes = false

  for (let i = 0; i < line.length; i += 1) {
    const ch = line[i]
    if (ch === '"') {
      if (inQuotes && line[i + 1] === '"') {
        current += '"'
        i += 1
      } else {
        inQuotes = !inQuotes
      }
    } else if (ch === ',' && !inQuotes) {
      fields.push(current.trim())
      current = ''
    } else {
      current += ch
    }
  }
  fields.push(current.trim())
  return fields
}

export function exportRowsToCsv(rows = [], columns = null) {
  const list = Array.isArray(rows) ? rows : []
  const cols =
    Array.isArray(columns) && columns.length
      ? columns
      : list.length
        ? Object.keys(list[0]).map((k) => ({ key: k, label: k }))
        : []

  const headerLine = cols.map((c) => escapeCsvField(c.label ?? c.key)).join(',')
  const bodyLines = list.map((row) =>
    cols.map((c) => escapeCsvField(row?.[c.key])).join(',')
  )

  const bom = '\uFEFF'
  return bom + [headerLine, ...bodyLines].join('\n')
}

export function parseCsvTemplate(csvText = '', fieldMap = {}) {
  const cleanedText = String(csvText || '').replace(/^\uFEFF/, '').trim()
  if (!cleanedText) return []

  const lines = cleanedText.split(/\r?\n/).filter((l) => l.trim().length > 0)
  if (lines.length < 2) return []

  const headers = splitCsvLine(lines[0])
  const rows = []

  for (let i = 1; i < lines.length; i += 1) {
    const values = splitCsvLine(lines[i])
    const record = {}
    headers.forEach((h, idx) => {
      const targetKey = fieldMap[h] || h
      record[targetKey] = values[idx] ?? ''
    })
    rows.push(record)
  }

  return rows
}

export function buildPrintPayload({
  paperSize = '80mm', // '80mm' | 'A4'
  docType = 'receipt', // 'receipt' | 'kds_ticket' | 'fifo_label' | 'report_a4'
  title = '',
  restaurantName = '',
  branchName = '',
  meta = {},
  items = [],
  summary = {},
}) {
  const normalizedSize = paperSize === 'A4' ? 'A4' : '80mm'
  return {
    paperSize: normalizedSize,
    widthCss: normalizedSize === 'A4' ? '210mm' : '80mm',
    docType,
    title,
    restaurantName,
    branchName,
    meta,
    items,
    summary,
    generatedAt: nowIso(),
  }
}

export function createQualityPrintExcelEngine(options = {}) {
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

  // تسجيل قراءة HACCP والتحقق من الحدود المسموحة
  const recordHaccpReading = async ({
    restaurantId,
    branchId,
    checkpointName,
    category = 'temperature', // 'temperature' | 'sanitation' | 'receiving' | 'cooking'
    value,
    unit = 'C',
    minAllowed = null,
    maxAllowed = null,
    correctiveAction = '',
    actor,
  }) => {
    const scope = { restaurantId, branchId }
    const numVal = Number(value)
    let status = 'pass'

    if (!Number.isNaN(numVal)) {
      if (minAllowed !== null && numVal < Number(minAllowed)) status = 'out_of_range'
      if (maxAllowed !== null && numVal > Number(maxAllowed)) status = 'out_of_range'
    }

    const logId = makeId('haccp')
    const u = normalizeUser(actor || {})
    const log = {
      id: logId,
      restaurantId,
      branchId,
      checkpointName,
      category,
      value: Number.isNaN(numVal) ? value : numVal,
      unit,
      minAllowed,
      maxAllowed,
      status, // 'pass' | 'out_of_range'
      correctiveAction: String(correctiveAction || ''),
      recordedById: u.id,
      recordedByName: u.name,
      recordedAt: nowIso(),
    }

    await store.upsert('haccp_logs', log, logId, { scope })

    if (status === 'out_of_range') {
      await store.upsert(
        'haccp_alerts',
        {
          id: makeId('haccp_alrt'),
          restaurantId,
          branchId,
          haccpLogId: logId,
          checkpointName,
          value: log.value,
          unit,
          minAllowed,
          maxAllowed,
          correctiveAction: log.correctiveAction,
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
      action: 'record_haccp_reading',
      entityType: 'haccp_log',
      entityId: logId,
      details: { checkpointName, value: log.value, status },
    })

    return log
  }

  // فتح بلاغ صيانة أو عطل في الفرع
  const logMaintenanceTicket = async ({
    restaurantId,
    branchId,
    equipmentName,
    department = '',
    priority = 'normal', // 'low' | 'normal' | 'high' | 'critical'
    issueDescription,
    estimatedCost = 0,
    actor,
  }) => {
    const scope = { restaurantId, branchId }
    if (!equipmentName || !String(issueDescription || '').trim()) {
      throw new Error('اسم المعدة ووصف العطل مطلوبان لفتح بلاغ الصيانة')
    }

    const ticketId = makeId('mnt')
    const u = normalizeUser(actor || {})
    const ticket = {
      id: ticketId,
      restaurantId,
      branchId,
      equipmentName: String(equipmentName).trim(),
      department,
      priority,
      issueDescription: String(issueDescription).trim(),
      estimatedCost: Number(estimatedCost) || 0,
      status: 'open', // 'open' | 'in_progress' | 'resolved'
      reportedById: u.id,
      reportedByName: u.name,
      createdAt: nowIso(),
    }

    await store.upsert('maintenance_tickets', ticket, ticketId, { scope })
    await writeAudit({
      actor,
      restaurantId,
      branchId,
      action: 'log_maintenance_ticket',
      entityType: 'maintenance_ticket',
      entityId: ticketId,
      details: { equipmentName: ticket.equipmentName, priority },
    })

    return ticket
  }

  const updateMaintenanceStatus = async ({
    restaurantId,
    branchId,
    ticketId,
    status,
    actualCost,
    resolutionNotes = '',
    actor,
  }) => {
    const scope = { restaurantId, branchId }
    const ticket = await store.getById('maintenance_tickets', ticketId, { scope })
    if (!ticket) {
      throw new Error('بلاغ الصيانة غير موجود')
    }

    const updated = {
      ...ticket,
      status,
      actualCost: actualCost !== undefined ? Number(actualCost) || 0 : ticket.actualCost,
      resolutionNotes: String(resolutionNotes || ticket.resolutionNotes || ''),
      updatedAt: nowIso(),
      resolvedAt: status === 'resolved' ? nowIso() : ticket.resolvedAt || null,
    }

    await store.upsert('maintenance_tickets', updated, ticketId, { scope })
    await writeAudit({
      actor,
      restaurantId,
      branchId,
      action: 'update_maintenance_status',
      entityType: 'maintenance_ticket',
      entityId: ticketId,
      details: { status, actualCost: updated.actualCost },
    })

    return updated
  }

  // استيراد صفوف من قالب CSV/Excel وتخزينها في المخزن الهجين
  const importCollectionFromCsv = async ({
    restaurantId,
    branchId,
    collection,
    csvText,
    fieldMap = {},
    actor,
  }) => {
    const scope = { restaurantId, branchId }
    const rows = parseCsvTemplate(csvText, fieldMap)
    const saved = []

    for (const row of rows) {
      const id = row.id || makeId(collection.slice(0, 4))
      const { record } = await store.upsert(
        collection,
        { ...row, id, restaurantId, branchId },
        id,
        { scope }
      )
      saved.push(record)
    }

    await writeAudit({
      actor,
      restaurantId,
      branchId,
      action: 'import_csv_collection',
      entityType: collection,
      entityId: collection,
      details: { importedCount: saved.length },
    })

    return saved
  }

  return {
    exportRowsToCsv,
    parseCsvTemplate,
    buildPrintPayload,
    recordHaccpReading,
    logMaintenanceTicket,
    updateMaintenanceStatus,
    importCollectionFromCsv,
  }
}

export const qualityPrintExcelEngine = createQualityPrintExcelEngine()
