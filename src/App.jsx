import React, { useEffect, useState } from 'react'
import { hybridStore } from './cloud/hybridStore'

export default function App() {
  const [scope, setScope] = useState(() => hybridStore.getScope())
  const [outboxCount, setOutboxCount] = useState(() => hybridStore.getOutboxCount())

  useEffect(() => {
    setScope(hybridStore.getScope())
    setOutboxCount(hybridStore.getOutboxCount())

    const unsub = hybridStore.subscribe((event) => {
      if (event.type === 'scope_changed') {
        setScope({ ...event.scope })
      }
      setOutboxCount(hybridStore.getOutboxCount())
    })

    return unsub
  }, [])

  return (
    <main style={{ padding: '24px', maxWidth: '960px', margin: '0 auto' }}>
      <h1 style={{ margin: '0 0 8px' }}>Smart Restaurant Ops</h1>
      <p style={{ margin: '0 0 16px', color: '#555' }}>
        نواة التشغيل الهجينة جاهزة للعمل.
      </p>
      <div style={{ display: 'flex', gap: '16px', flexWrap: 'wrap' }}>
        <div>
          <strong>المطعم النشط:</strong> {scope.restaurantId}
        </div>
        <div>
          <strong>الفرع:</strong> {scope.allBranches ? 'كل الفروع' : scope.branchId || 'غير محدد'}
        </div>
        <div>
          <strong>عمليات منتظرة المزامنة (Outbox):</strong> {outboxCount}
        </div>
      </div>
    </main>
  )
}
// Smart Restaurant Ops — الواجهة التشغيلية الرئيسية الموحدة
import React, { useCallback, useEffect, useState } from 'react'
import { hybridStore } from './cloud/hybridStore'
import {
  PLATFORM_ROLES,
  RESTAURANT_ROLES,
  buildScopeForUser,
  isAppManager,
  isBranchManagerOrAbove,
} from './auth/rbacEngine'
import { posEngine } from './pos/posEngine'
import { inventoryEngine } from './inventory/inventoryEngine'
import { operationsEngine } from './operations/operationsEngine'
import { qualityPrintExcelEngine } from './ops/qualityPrintExcelEngine'
import { executiveAndApkEngine } from './admin/executiveAndApkEngine'

const PRESET_USERS = [
  {
    id: 'usr_super',
    name: 'شريف بهاء (مالك التطبيق)',
    platformRole: PLATFORM_ROLES.SUPER_ADMIN,
    restaurantId: 'rest_main',
    branchId: 'br_1',
    roles: [RESTAURANT_ROLES.RESTAURANT_OWNER],
  },
  {
    id: 'usr_owner',
    name: 'مالك المطعم',
    platformRole: PLATFORM_ROLES.NONE,
    restaurantId: 'rest_main',
    branchId: 'br_1',
    roles: [RESTAURANT_ROLES.RESTAURANT_OWNER],
  },
  {
    id: 'usr_bm',
    name: 'مدير الفرع',
    platformRole: PLATFORM_ROLES.NONE,
    restaurantId: 'rest_main',
    branchId: 'br_1',
    roles: [RESTAURANT_ROLES.BRANCH_MANAGER],
  },
  {
    id: 'usr_dm_kit',
    name: 'مدير قسم المطبخ',
    platformRole: PLATFORM_ROLES.NONE,
    restaurantId: 'rest_main',
    branchId: 'br_1',
    department: 'kitchen',
    managedDepartments: ['kitchen'],
    roles: [RESTAURANT_ROLES.DEPARTMENT_MANAGER, RESTAURANT_ROLES.HEAD_CHEF],
  },
  {
    id: 'usr_cap',
    name: 'كابتن الصالة',
    platformRole: PLATFORM_ROLES.NONE,
    restaurantId: 'rest_main',
    branchId: 'br_1',
    department: 'floor',
    roles: [RESTAURANT_ROLES.CAPTAIN],
  },
]

export default function App() {
  const [activeUserId, setActiveUserId] = useState(PRESET_USERS[0].id)
  const [allBranchesMode, setAllBranchesMode] = useState(false)
  const [allRestaurantsMode, setAllRestaurantsMode] = useState(false)
  const [dashboard, setDashboard] = useState(null)
  const [outboxCount, setOutboxCount] = useState(() => hybridStore.getOutboxCount())
  const [statusMessage, setStatusMessage] = useState('')
  const [errorMessage, setErrorMessage] = useState('')
  const [busy, setBusy] = useState(false)

  const currentUser = PRESET_USERS.find((u) => u.id === activeUserId) || PRESET_USERS[0]

  const refreshAll = useCallback(async () => {
    const scope = buildScopeForUser(currentUser, {
      allBranches: allBranchesMode,
      allRestaurants: allRestaurantsMode,
    })
    hybridStore.setScope(scope)
    setOutboxCount(hybridStore.getOutboxCount(scope.restaurantId))

    const summary = await executiveAndApkEngine.buildExecutiveDashboard({
      user: currentUser,
      scopeOverrides: {
        allBranches: allBranchesMode,
        allRestaurants: allRestaurantsMode,
      },
    })
    setDashboard(summary)
  }, [currentUser, allBranchesMode, allRestaurantsMode])

  useEffect(() => {
    refreshAll()
    const unsub = hybridStore.subscribe(() => {
      setOutboxCount(hybridStore.getOutboxCount())
    })
    return unsub
  }, [refreshAll])

  const runAction = async (label, fn) => {
    setBusy(true)
    setErrorMessage('')
    setStatusMessage('')
    try {
      await fn()
      setStatusMessage(`تم تنفيذ: ${label}`)
      await refreshAll()
    } catch (err) {
      setErrorMessage(err?.message || 'حدث خطأ أثناء تنفيذ العملية')
    } finally {
      setBusy(false)
    }
  }

  const handleSampleCheck = () =>
    runAction('فتح شيك تجريبي على طاولة T-01', async () => {
      const check = await posEngine.openTableCheck({
        restaurantId: currentUser.restaurantId || 'rest_main',
        branchId: currentUser.branchId || 'br_1',
        tableId: 'tbl_01',
        tableName: 'طاولة 01',
        captainId: currentUser.id,
        captainName: currentUser.name,
        label: 'شيك رئيسي',
        items: [
          { productId: 'prd_ribeye', name: 'ريب آي ستيك', qty: 1, price: 480 },
          { productId: 'prd_pizza', name: 'بيتزا مارغريتا', qty: 1, price: 210 },
        ],
        actor: currentUser,
      })

      await inventoryEngine.deductBomForSoldItems({
        restaurantId: check.restaurantId,
        branchId: check.branchId,
        soldItems: [
          { productId: 'prd_ribeye', qty: 1 },
          { productId: 'prd_pizza', qty: 1 },
        ],
        referenceId: check.id,
        actor: currentUser,
      })
    })

  const handleSampleHaccp = () =>
    runAction('تسجيل قراءة حرارة ثلاجة التحضير', () =>
      qualityPrintExcelEngine.recordHaccpReading({
        restaurantId: currentUser.restaurantId || 'rest_main',
        branchId: currentUser.branchId || 'br_1',
        checkpointName: 'ثلاجة اللحوم والأسماك',
        category: 'temperature',
        value: 2.5,
        unit: 'C',
        minAllowed: 0,
        maxAllowed: 4,
        actor: currentUser,
      })
    )

  const handleSampleTreasury = () =>
    runAction('تسجيل حركة إيداع بالخزينة', () =>
      operationsEngine.recordTreasuryTransaction({
        restaurantId: currentUser.restaurantId || 'rest_main',
        branchId: currentUser.branchId || 'br_1',
        type: 'deposit',
        amount: 2500,
        category: 'مبيعات وردية',
        description: 'إيداع نقدي تجريبي',
        actor: currentUser,
      })
    )

  const handleFlushSync = () =>
    runAction('مزامنة الطابور المحلي مع السحابة', () =>
      hybridStore.flushOutbox(currentUser.restaurantId || 'rest_main')
    )

  const kpis = dashboard?.kpis || {
    grossSales: 0,
    totalTips: 0,
    activeChecksCount: 0,
    officerAndComplimentaryCount: 0,
    unresolvedStockAlerts: 0,
    unresolvedHaccpAlerts: 0,
    openMaintenanceTickets: 0,
    treasuryDeposits: 0,
    treasuryExpenses: 0,
    netTreasuryFlow: 0,
  }

  return (
    <main style={{ padding: '20px', maxWidth: '1120px', margin: '0 auto', lineHeight: 1.6 }}>
      <header
        style={{
          display: 'flex',
          flexWrap: 'wrap',
          justifyContent: 'space-between',
          alignItems: 'center',
          gap: '12px',
          paddingBottom: '16px',
          borderBottom: '1px solid #ddd',
        }}
      >
        <div>
          <h1 style={{ margin: 0 }}>Smart Restaurant Ops</h1>
          <div style={{ color: '#555', fontSize: '14px' }}>
            المستخدم: <strong>{currentUser.name}</strong> — الفرع: <strong>{currentUser.branchId || 'عام'}</strong>
          </div>
        </div>

        <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px', alignItems: 'center' }}>
          <select
            aria-label="اختيار الدور النشط"
            value={activeUserId}
            onChange={(e) => setActiveUserId(e.target.value)}
            style={{ padding: '8px 10px' }}
          >
            {PRESET_USERS.map((u) => (
              <option key={u.id} value={u.id}>
                {u.name}
              </option>
            ))}
          </select>

          <label style={{ display: 'flex', alignItems: 'center', gap: '4px', fontSize: '14px' }}>
            <input
              type="checkbox"
              checked={allBranchesMode}
              onChange={(e) => setAllBranchesMode(e.target.checked)}
            />
            تجميع كل الفروع
          </label>

          {isAppManager(currentUser) && (
            <label style={{ display: 'flex', alignItems: 'center', gap: '4px', fontSize: '14px' }}>
              <input
                type="checkbox"
                checked={allRestaurantsMode}
                onChange={(e) => setAllRestaurantsMode(e.target.checked)}
              />
              كل المطاعم
            </label>
          )}
        </div>
      </header>

      <section style={{ display: 'flex', flexWrap: 'wrap', gap: '10px', margin: '16px 0' }}>
        <button type="button" disabled={busy} onClick={handleSampleCheck} style={{ padding: '8px 14px' }}>
          فتح شيك + خصم BOM
        </button>
        <button type="button" disabled={busy} onClick={handleSampleHaccp} style={{ padding: '8px 14px' }}>
          تسجيل قراءة HACCP
        </button>
        <button type="button" disabled={busy} onClick={handleSampleTreasury} style={{ padding: '8px 14px' }}>
          إيداع خزينة (2500)
        </button>
        <button type="button" disabled={busy} onClick={handleFlushSync} style={{ padding: '8px 14px' }}>
          مزامنة Outbox ({outboxCount})
        </button>
      </section>

      {statusMessage && (
        <div style={{ padding: '10px 14px', marginBottom: '12px', background: '#eefaf0', border: '1px solid #9fd4ab' }}>
          {statusMessage}
        </div>
      )}
      {errorMessage && (
        <div style={{ padding: '10px 14px', marginBottom: '12px', background: '#fff1f0', border: '1px solid #f5a39c' }}>
          {errorMessage}
        </div>
      )}

      <section
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(190px, 1fr))',
          gap: '12px',
          marginBottom: '20px',
        }}
      >
        <div style={{ padding: '12px', border: '1px solid #e2e2e2' }}>
          <div>إجمالي المبيعات</div>
          <strong>{kpis.grossSales}</strong>
        </div>
        <div style={{ padding: '12px', border: '1px solid #e2e2e2' }}>
          <div>الشيكات الفعلية</div>
          <strong>{kpis.activeChecksCount}</strong>
        </div>
        <div style={{ padding: '12px', border: '1px solid #e2e2e2' }}>
          <div>أوفيسر / ضيافة</div>
          <strong>{kpis.officerAndComplimentaryCount}</strong>
        </div>
        <div style={{ padding: '12px', border: '1px solid #e2e2e2' }}>
          <div>تنبيهات المخزون / HACCP</div>
          <strong>
            {kpis.unresolvedStockAlerts} / {kpis.unresolvedHaccpAlerts}
          </strong>
        </div>
        <div style={{ padding: '12px', border: '1px solid #e2e2e2' }}>
          <div>صافي حركة الخزينة</div>
          <strong>{kpis.netTreasuryFlow}</strong>
        </div>
        <div style={{ padding: '12px', border: '1px solid #e2e2e2' }}>
          <div>صلاحية حذف صنف من الشيك</div>
          <strong>{isBranchManagerOrAbove(currentUser) ? 'متاحة' : 'مقيدة'}</strong>
        </div>
      </section>

      <section style={{ border: '1px solid #e2e2e2', padding: '14px' }}>
        <h2 style={{ marginTop: 0, fontSize: '18px' }}>آخر سجلات المراجعة (Audit Log)</h2>
        {!dashboard?.recentAuditLogs?.length ? (
          <p style={{ color: '#666', margin: 0 }}>لا توجد سجلات مراجعة بعد.</p>
        ) : (
          <ul style={{ margin: 0, paddingRight: '20px' }}>
            {dashboard.recentAuditLogs.slice(0, 8).map((log) => (
              <li key={log.id} style={{ marginBottom: '6px' }}>
                <strong>{log.action}</strong> — بواسطة {log.actorName || log.actorId || 'نظام'} ({log.entityType})
              </li>
            ))}
          </ul>
        )}
      </section>
    </main>
  )
}
import PosFloorView from './pos/PosFloorView'
<PosFloorView currentUser={currentUser} onCheckUpdated={refreshAll} />
import InventoryBomView from './inventory/InventoryBomView'
<InventoryBomView currentUser={currentUser} onInventoryUpdated={refreshAll} />
import OpsQualityPrintView from './ops/OpsQualityPrintView'
<OpsQualityPrintView currentUser={currentUser} onOpsUpdated={refreshAll} />


