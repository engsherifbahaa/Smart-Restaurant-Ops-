// Smart Restaurant Ops — الواجهة التشغيلية الرئيسية بالتبويبات وقوائم المتابعة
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
import PosFloorView from './pos/PosFloorView'
import InventoryBomView from './inventory/InventoryBomView'
import OpsQualityPrintView from './ops/OpsQualityPrintView'
import ShiftCloseView from './operations/ShiftCloseView'
import { seedDemoData } from './lib/demoSeed'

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

const HACCP_CHECKLIST = [
  { id: 'chk_cold_meat', title: 'حرارة ثلاجة اللحوم والأسماك', target: '0°C إلى 4°C' },
  { id: 'chk_cold_prep', title: 'حرارة ثلاجة التحضير والألبان', target: '0°C إلى 5°C' },
  { id: 'chk_freezer', title: 'حرارة الفريزر والتجميد', target: '-18°C أو أقل' },
  { id: 'chk_hot_hold', title: 'حرارة حفظ الطعام الساخن / البوفيه', target: '63°C فأعلى' },
  { id: 'chk_sanitation', title: 'نظافة الأسطح، السكاكين، وألواح التقطيع', target: 'تعقيم دوري ومفصول حسب الصنف' },
  { id: 'chk_receiving', title: 'فحص استلام الخامات وتواريخ الصلاحية و FIFO', target: 'مطابقة المواصفات وتاريخ الإنتاج/الانتهاء' },
]

export default function App() {
  const [activeTab, setActiveTab] = useState('pos_order')
  const [activeUserId, setActiveUserId] = useState(PRESET_USERS[0].id)
  const [allBranchesMode, setAllBranchesMode] = useState(false)
  const [allRestaurantsMode, setAllRestaurantsMode] = useState(false)
  const [dashboard, setDashboard] = useState(null)
  const [outboxCount, setOutboxCount] = useState(() => hybridStore.getOutboxCount())
  const [checkedHaccpIds, setCheckedHaccpIds] = useState({})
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

  const handleSampleHaccp = (itemTitle = 'ثلاجة اللحوم والأسماك', tempValue = 2.5) =>
    runAction(`تسجيل قراءة ${itemTitle}`, () =>
      qualityPrintExcelEngine.recordHaccpReading({
        restaurantId: currentUser.restaurantId || 'rest_main',
        branchId: currentUser.branchId || 'br_1',
        checkpointName: itemTitle,
        category: 'temperature',
        value: tempValue,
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

  const handleSeedDemo = () =>
    runAction('تعبئة بيانات تجريبية (Demo Seed)', async () => {
      await seedDemoData({
        restaurantId: currentUser?.restaurantId || 'rest_main',
        branchId: currentUser?.branchId || 'br_1',
        actor: currentUser,
      })
    })

  const toggleChecklistItem = (id) => {
    setCheckedHaccpIds((prev) => ({ ...prev, [id]: !prev[id] }))
  }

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

  const navTabs = [
    { id: 'pos_order', label: 'الأوردر والشيكات (الكابتن)' },
    { id: 'haccp', label: 'الهاسب (HACCP) والمتابعة' },
    { id: 'inventory', label: 'المخزون والـ BOM' },
    { id: 'shift', label: 'الوردية والخزينة' },
    { id: 'audit', label: 'المؤشرات وسجل المراجعة' },
  ]

  return (
    <main
      dir="rtl"
      style={{
        padding: '20px',
        maxWidth: '1160px',
        margin: '0 auto',
        lineHeight: 1.6,
        fontFamily: 'system-ui, -apple-system, sans-serif',
      }}
    >
      <header
        style={{
          display: 'flex',
          flexWrap: 'wrap',
          justifyContent: 'space-between',
          alignItems: 'center',
          gap: '12px',
          paddingBottom: '14px',
          borderBottom: '1px solid #ddd',
        }}
      >
        <div>
          <h1 style={{ margin: 0, fontSize: '24px' }}>Smart Restaurant Ops</h1>
          <div style={{ color: '#555', fontSize: '14px' }}>
            المستخدم: <strong>{currentUser.name}</strong> — الفرع: <strong>{currentUser.branchId || 'عام'}</strong>
          </div>
        </div>

        <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px', alignItems: 'center' }}>
          <select
            aria-label="اختيار الدور النشط"
            value={activeUserId}
            onChange={(e) => setActiveUserId(e.target.value)}
            style={{ padding: '8px 10px', borderRadius: '6px', border: '1px solid #ccc' }}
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

      {/* شريط التبويبات الرئيسي */}
      <nav
        aria-label="التبويبات التشغيلية"
        style={{
          display: 'flex',
          flexWrap: 'wrap',
          gap: '8px',
          margin: '14px 0',
          paddingBottom: '10px',
          borderBottom: '1px solid #eee',
        }}
      >
        {navTabs.map((tab) => {
          const active = activeTab === tab.id
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveTab(tab.id)}
              style={{
                padding: '9px 14px',
                borderRadius: '6px',
                border: active ? '1px solid #111' : '1px solid #ccc',
                background: active ? '#111' : '#f7f7f7',
                color: active ? '#fff' : '#222',
                fontWeight: active ? 'bold' : 'normal',
                cursor: 'pointer',
              }}
            >
              {tab.label}
            </button>
          )
        })}

        <button
          type="button"
          disabled={busy}
          onClick={handleSeedDemo}
          style={{
            padding: '9px 14px',
            borderRadius: '6px',
            border: '1px solid #1b5e20',
            background: '#eefaf0',
            color: '#1b5e20',
            fontWeight: 'bold',
            cursor: 'pointer',
            marginRight: 'auto',
          }}
        >
          تعبئة بيانات تجريبية (Demo Seed)
        </button>

        <button
          type="button"
          disabled={busy}
          onClick={handleFlushSync}
          style={{
            padding: '9px 14px',
            borderRadius: '6px',
            border: '1px solid #ccc',
            background: '#fff',
            cursor: 'pointer',
          }}
        >
          مزامنة Outbox ({outboxCount})
        </button>
      </nav>

      {statusMessage && (
        <div
          style={{
            padding: '10px 14px',
            marginBottom: '12px',
            background: '#eefaf0',
            border: '1px solid #9fd4ab',
            borderRadius: '6px',
          }}
        >
          {statusMessage}
        </div>
      )}
      {errorMessage && (
        <div
          style={{
            padding: '10px 14px',
            marginBottom: '12px',
            background: '#fff1f0',
            border: '1px solid #f5a39c',
            borderRadius: '6px',
          }}
        >
          {errorMessage}
        </div>
      )}

      {/* تبويب الأوردر والشيكات ومحاسبة الطاولات */}
      {activeTab === 'pos_order' && (
        <section>
          <PosFloorView currentUser={currentUser} onCheckUpdated={refreshAll} />
        </section>
      )}

      {/* تبويب الهاسب وقوائم المتابعة اليومية */}
      {activeTab === 'haccp' && (
        <section style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
          <div
            style={{
              border: '1px solid #ddd',
              borderRadius: '8px',
              padding: '16px',
              background: '#fff',
            }}
          >
            <h2 style={{ marginTop: 0, fontSize: '18px' }}>قوائم متابعة الهاسب (HACCP Checklists)</h2>
            <p style={{ color: '#555', marginTop: 0 }}>
              راجع بنود المتابعة اليومية، علّم على البند اللي تم فحصه، أو سجّل قراءة مباشرة في سجل الهاسب.
            </p>

            <div style={{ display: 'grid', gap: '10px' }}>
              {HACCP_CHECKLIST.map((item) => {
                const isDone = Boolean(checkedHaccpIds[item.id])
                return (
                  <div
                    key={item.id}
                    style={{
                      display: 'flex',
                      flexWrap: 'wrap',
                      justifyContent: 'space-between',
                      alignItems: 'center',
                      gap: '10px',
                      padding: '10px 12px',
                      border: '1px solid #e5e5e5',
                      borderRadius: '6px',
                      background: isDone ? '#f6fff8' : '#fafafa',
                    }}
                  >
                    <label style={{ display: 'flex', alignItems: 'center', gap: '8px', cursor: 'pointer' }}>
                      <input
                        type="checkbox"
                        checked={isDone}
                        onChange={() => toggleChecklistItem(item.id)}
                      />
                      <strong>{item.title}</strong>
                      <span style={{ color: '#555', fontSize: '13px' }}>({item.target})</span>
                    </label>

                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => handleSampleHaccp(item.title, 2.5)}
                      style={{
                        padding: '6px 12px',
                        borderRadius: '5px',
                        border: '1px solid #bbb',
                        background: '#fff',
                        cursor: 'pointer',
                      }}
                    >
                      تسجيل قراءة مطابقة
                    </button>
                  </div>
                )
              })}
            </div>
          </div>

          <OpsQualityPrintView currentUser={currentUser} onOpsUpdated={refreshAll} />
        </section>
      )}

      {/* تبويب المخزون والـ BOM */}
      {activeTab === 'inventory' && (
        <section>
          <InventoryBomView currentUser={currentUser} onInventoryUpdated={refreshAll} />
        </section>
      )}

      {/* تبويب الوردية والخزينة */}
      {activeTab === 'shift' && (
        <section style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
          <div style={{ display: 'flex', gap: '10px', flexWrap: 'wrap' }}>
            <button
              type="button"
              disabled={busy}
              onClick={handleSampleTreasury}
              style={{ padding: '8px 14px', borderRadius: '6px', border: '1px solid #ccc', cursor: 'pointer' }}
            >
              إيداع خزينة (2500)
            </button>
          </div>
          <ShiftCloseView currentUser={currentUser} onShiftUpdated={refreshAll} />
        </section>
      )}

      {/* تبويب المؤشرات وسجل المراجعة */}
      {activeTab === 'audit' && (
        <section style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
          <div
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fit, minmax(190px, 1fr))',
              gap: '12px',
            }}
          >
            <div style={{ padding: '12px', border: '1px solid #e2e2e2', borderRadius: '6px' }}>
              <div>إجمالي المبيعات</div>
              <strong>{kpis.grossSales}</strong>
            </div>
            <div style={{ padding: '12px', border: '1px solid #e2e2e2', borderRadius: '6px' }}>
              <div>الشيكات الفعلية</div>
              <strong>{kpis.activeChecksCount}</strong>
            </div>
            <div style={{ padding: '12px', border: '1px solid #e2e2e2', borderRadius: '6px' }}>
              <div>أوفيسر / ضيافة</div>
              <strong>{kpis.officerAndComplimentaryCount}</strong>
            </div>
            <div style={{ padding: '12px', border: '1px solid #e2e2e2', borderRadius: '6px' }}>
              <div>تنبيهات المخزون / HACCP</div>
              <strong>
                {kpis.unresolvedStockAlerts} / {kpis.unresolvedHaccpAlerts}
              </strong>
            </div>
            <div style={{ padding: '12px', border: '1px solid #e2e2e2', borderRadius: '6px' }}>
              <div>صافي حركة الخزينة</div>
              <strong>{kpis.netTreasuryFlow}</strong>
            </div>
            <div style={{ padding: '12px', border: '1px solid #e2e2e2', borderRadius: '6px' }}>
              <div>صلاحية حذف صنف من الشيك</div>
              <strong>{isBranchManagerOrAbove(currentUser) ? 'متاحة' : 'مقيدة'}</strong>
            </div>
          </div>

          <div style={{ border: '1px solid #e2e2e2', borderRadius: '8px', padding: '14px' }}>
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
          </div>
        </section>
      )}
    </main>
  )
}
