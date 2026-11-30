// Smart Restaurant Ops — الواجهة التشغيلية الرئيسية بالتنسيق الموحد والتبويبات
import React, { useCallback, useEffect, useState } from 'react'
import { hybridStore } from './cloud/hybridStore'
import {
  PLATFORM_ROLES,
  RESTAURANT_ROLES,
  buildScopeForUser,
  isAppManager,
  isBranchManagerOrAbove,
} from './auth/rbacEngine'
import { operationsEngine } from './operations/operationsEngine'
import { qualityPrintExcelEngine } from './ops/qualityPrintExcelEngine'
import { executiveAndApkEngine } from './admin/executiveAndApkEngine'
import PosFloorView from './pos/PosFloorView'
import InventoryBomView from './inventory/InventoryBomView'
import OpsQualityPrintView from './ops/OpsQualityPrintView'
import HaccpChecklistView from './ops/HaccpChecklistView'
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

const THEME = {
  pageBg: '#f4f6f9',
  cardBg: '#ffffff',
  subtleBg: '#f8fafc',
  border: '#e2e8f0',
  text: '#0f172a',
  muted: '#475569',
  primary: '#0f172a',
  primaryText: '#ffffff',
  accent: '#15803d',
  accentBg: '#f0fdf4',
  accentBorder: '#86efac',
  dangerBg: '#fef2f2',
  dangerBorder: '#fca5a5',
  dangerText: '#991b1b',
}

export default function App() {
  const [activeTab, setActiveTab] = useState('pos_order')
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

  const kpiCards = [
    { label: 'إجمالي المبيعات', value: kpis.grossSales },
    { label: 'الشيكات الفعلية', value: kpis.activeChecksCount },
    { label: 'أوفيسر / ضيافة', value: kpis.officerAndComplimentaryCount },
    { label: 'تنبيهات المخزون / HACCP', value: `${kpis.unresolvedStockAlerts} / ${kpis.unresolvedHaccpAlerts}` },
    { label: 'صافي حركة الخزينة', value: kpis.netTreasuryFlow },
    { label: 'صلاحية حذف صنف من الشيك', value: isBranchManagerOrAbove(currentUser) ? 'متاحة' : 'مقيدة' },
  ]

  return (
    <div
      dir="rtl"
      style={{
        minHeight: '100vh',
        background: THEME.pageBg,
        color: THEME.text,
        padding: '20px 14px',
        lineHeight: 1.65,
        fontFamily: 'system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif',
      }}
    >
      <main style={{ maxWidth: '1200px', margin: '0 auto' }}>
        {/* الهيدر الرئيسي واختيار الدور والنطاق */}
        <header
          style={{
            background: THEME.cardBg,
            border: `1px solid ${THEME.border}`,
            borderRadius: '12px',
            padding: '16px 20px',
            boxShadow: '0 1px 3px rgba(15, 23, 42, 0.04)',
            display: 'flex',
            flexWrap: 'wrap',
            justifyContent: 'space-between',
            alignItems: 'center',
            gap: '14px',
          }}
        >
          <div>
            <h1 style={{ margin: 0, fontSize: '22px', fontWeight: 700 }}>Smart Restaurant Ops</h1>
            <div style={{ color: THEME.muted, fontSize: '13px', marginTop: '2px' }}>
              المستخدم: <strong style={{ color: THEME.text }}>{currentUser.name}</strong> — الفرع:{' '}
              <strong style={{ color: THEME.text }}>{currentUser.branchId || 'عام'}</strong>
            </div>
          </div>

          <div style={{ display: 'flex', flexWrap: 'wrap', gap: '10px', alignItems: 'center' }}>
            <select
              aria-label="اختيار الدور النشط"
              value={activeUserId}
              onChange={(e) => setActiveUserId(e.target.value)}
              style={{
                padding: '8px 12px',
                borderRadius: '8px',
                border: `1px solid ${THEME.border}`,
                background: THEME.subtleBg,
                color: THEME.text,
                fontSize: '13px',
                cursor: 'pointer',
              }}
            >
              {PRESET_USERS.map((u) => (
                <option key={u.id} value={u.id}>
                  {u.name}
                </option>
              ))}
            </select>

            <label
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: '6px',
                fontSize: '13px',
                padding: '6px 10px',
                borderRadius: '8px',
                background: THEME.subtleBg,
                border: `1px solid ${THEME.border}`,
                cursor: 'pointer',
              }}
            >
              <input
                type="checkbox"
                checked={allBranchesMode}
                onChange={(e) => setAllBranchesMode(e.target.checked)}
              />
              تجميع كل الفروع
            </label>

            {isAppManager(currentUser) && (
              <label
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: '6px',
                  fontSize: '13px',
                  padding: '6px 10px',
                  borderRadius: '8px',
                  background: THEME.subtleBg,
                  border: `1px solid ${THEME.border}`,
                  cursor: 'pointer',
                }}
              >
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

        {/* شريط التبويبات والأدوات السريعة */}
        <nav
          aria-label="التبويبات التشغيلية"
          style={{
            background: THEME.cardBg,
            border: `1px solid ${THEME.border}`,
            borderRadius: '12px',
            padding: '10px 14px',
            marginTop: '12px',
            display: 'flex',
            flexWrap: 'wrap',
            alignItems: 'center',
            gap: '8px',
            boxShadow: '0 1px 2px rgba(15, 23, 42, 0.03)',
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
                  padding: '8px 14px',
                  borderRadius: '8px',
                  border: active ? `1px solid ${THEME.primary}` : `1px solid ${THEME.border}`,
                  background: active ? THEME.primary : THEME.subtleBg,
                  color: active ? THEME.primaryText : THEME.text,
                  fontWeight: active ? 600 : 500,
                  fontSize: '13px',
                  cursor: 'pointer',
                  transition: 'all 0.15s ease',
                }}
              >
                {tab.label}
              </button>
            )
          })}

          <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px', marginRight: 'auto' }}>
            <button
              type="button"
              disabled={busy}
              onClick={handleSeedDemo}
              style={{
                padding: '8px 13px',
                borderRadius: '8px',
                border: `1px solid ${THEME.accentBorder}`,
                background: THEME.accentBg,
                color: THEME.accent,
                fontWeight: 600,
                fontSize: '13px',
                cursor: busy ? 'not-allowed' : 'pointer',
              }}
            >
              تعبئة بيانات تجريبية (Demo Seed)
            </button>

            <button
              type="button"
              disabled={busy}
              onClick={handleFlushSync}
              style={{
                padding: '8px 13px',
                borderRadius: '8px',
                border: `1px solid ${THEME.border}`,
                background: THEME.cardBg,
                color: THEME.text,
                fontSize: '13px',
                cursor: busy ? 'not-allowed' : 'pointer',
              }}
            >
              مزامنة Outbox ({outboxCount})
            </button>
          </div>
        </nav>

        {/* رسائل الحالة والخطأ */}
        {statusMessage && (
          <div
            style={{
              padding: '11px 16px',
              marginTop: '12px',
              background: THEME.accentBg,
              border: `1px solid ${THEME.accentBorder}`,
              color: THEME.accent,
              borderRadius: '10px',
              fontSize: '14px',
              fontWeight: 500,
            }}
          >
            {statusMessage}
          </div>
        )}

        {errorMessage && (
          <div
            style={{
              padding: '11px 16px',
              marginTop: '12px',
              background: THEME.dangerBg,
              border: `1px solid ${THEME.dangerBorder}`,
              color: THEME.dangerText,
              borderRadius: '10px',
              fontSize: '14px',
              fontWeight: 500,
            }}
          >
            {errorMessage}
          </div>
        )}

        {/* محتوى التبويب النشط */}
        <div style={{ marginTop: '14px' }}>
          {activeTab === 'pos_order' && (
            <section
              style={{
                background: THEME.cardBg,
                border: `1px solid ${THEME.border}`,
                borderRadius: '12px',
                padding: '16px',
                boxShadow: '0 1px 3px rgba(15, 23, 42, 0.04)',
              }}
            >
              <PosFloorView currentUser={currentUser} onCheckUpdated={refreshAll} />
            </section>
          )}

          {activeTab === 'haccp' && (
            <section style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
              <HaccpChecklistView currentUser={currentUser} onChecklistLogged={refreshAll} />
              <div
                style={{
                  background: THEME.cardBg,
                  border: `1px solid ${THEME.border}`,
                  borderRadius: '12px',
                  padding: '16px',
                  boxShadow: '0 1px 3px rgba(15, 23, 42, 0.04)',
                }}
              >
                <OpsQualityPrintView currentUser={currentUser} onOpsUpdated={refreshAll} />
              </div>
            </section>
          )}

          {activeTab === 'inventory' && (
            <section
              style={{
                background: THEME.cardBg,
                border: `1px solid ${THEME.border}`,
                borderRadius: '12px',
                padding: '16px',
                boxShadow: '0 1px 3px rgba(15, 23, 42, 0.04)',
              }}
            >
              <InventoryBomView currentUser={currentUser} onInventoryUpdated={refreshAll} />
            </section>
          )}

          {activeTab === 'shift' && (
            <section style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
              <div
                style={{
                  background: THEME.cardBg,
                  border: `1px solid ${THEME.border}`,
                  borderRadius: '12px',
                  padding: '14px 16px',
                  display: 'flex',
                  gap: '10px',
                  flexWrap: 'wrap',
                  alignItems: 'center',
                }}
              >
                <button
                  type="button"
                  disabled={busy}
                  onClick={handleSampleTreasury}
                  style={{
                    padding: '8px 14px',
                    borderRadius: '8px',
                    border: `1px solid ${THEME.primary}`,
                    background: THEME.primary,
                    color: THEME.primaryText,
                    fontSize: '13px',
                    fontWeight: 500,
                    cursor: busy ? 'not-allowed' : 'pointer',
                  }}
                >
                  إيداع خزينة (2500)
                </button>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => handleSampleHaccp('مراجعة حرارة الوردية', 2.5)}
                  style={{
                    padding: '8px 14px',
                    borderRadius: '8px',
                    border: `1px solid ${THEME.border}`,
                    background: THEME.subtleBg,
                    color: THEME.text,
                    fontSize: '13px',
                    fontWeight: 500,
                    cursor: busy ? 'not-allowed' : 'pointer',
                  }}
                >
                  تسجيل قراءة حرارة سريعة
                </button>
              </div>

              <div
                style={{
                  background: THEME.cardBg,
                  border: `1px solid ${THEME.border}`,
                  borderRadius: '12px',
                  padding: '16px',
                  boxShadow: '0 1px 3px rgba(15, 23, 42, 0.04)',
                }}
              >
                <ShiftCloseView currentUser={currentUser} onShiftUpdated={refreshAll} />
              </div>
            </section>
          )}

          {activeTab === 'audit' && (
            <section style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
              <div
                style={{
                  display: 'grid',
                  gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))',
                  gap: '12px',
                }}
              >
                {kpiCards.map((card) => (
                  <div
                    key={card.label}
                    style={{
                      background: THEME.cardBg,
                      padding: '14px 16px',
                      border: `1px solid ${THEME.border}`,
                      borderRadius: '12px',
                      boxShadow: '0 1px 2px rgba(15, 23, 42, 0.03)',
                    }}
                  >
                    <div style={{ color: THEME.muted, fontSize: '13px' }}>{card.label}</div>
                    <strong style={{ fontSize: '19px', display: 'block', marginTop: '4px' }}>{card.value}</strong>
                  </div>
                ))}
              </div>

              <div
                style={{
                  background: THEME.cardBg,
                  border: `1px solid ${THEME.border}`,
                  borderRadius: '12px',
                  padding: '16px 20px',
                  boxShadow: '0 1px 3px rgba(15, 23, 42, 0.04)',
                }}
              >
                <h2 style={{ marginTop: 0, fontSize: '17px', fontWeight: 700 }}>آخر سجلات المراجعة (Audit Log)</h2>
                {!dashboard?.recentAuditLogs?.length ? (
                  <p style={{ color: THEME.muted, margin: 0, fontSize: '14px' }}>لا توجد سجلات مراجعة بعد.</p>
                ) : (
                  <ul style={{ margin: 0, paddingRight: '20px', fontSize: '1
