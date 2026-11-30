// Smart Restaurant Ops — لوحة القيادة التنفيذية وإدارة صلاحيات المنصة وتهيئة APK
import { hybridStore as defaultStore } from '../cloud/hybridStore'
import {
  applyAppManagementGrant,
  canGrantAppManagement,
  isAppManager,
  isRestaurantOwner,
  normalizeUser,
} from '../auth/rbacEngine'

const nowIso = () => new Date().toISOString()

const makeId = (prefix = 'adm') =>
  `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`

const roundMoney = (num) => Math.round((Number(num) || 0) * 100) / 100

export function createExecutiveAndApkEngine(options = {}) {
  const store = options.store || defaultStore

  const writeAudit = async ({ actor, restaurantId = 'global', branchId = null, action, entityType, entityId, details = {} }) => {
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

  // منح أو سحب صلاحية "الإدارة العامة للتطبيق" (للمالك الرئيسي super_admin فقط)
  const grantOrRevokeAppManager = async ({ actor, targetUserId, grant = true }) => {
    if (!canGrantAppManagement(actor)) {
      throw new Error('غير مصرح: منح أو سحب صلاحية الإدارة العامة للتطبيق متاح للمالك الرئيسي فقط')
    }

    const users = await store.list('app_users', {}, { scope: { allRestaurants: true } })
    const existing = users.find((u) => u.id === targetUserId) || { id: targetUserId, name: targetUserId }
    const updatedUser = applyAppManagementGrant(actor, existing, grant)

    const { record } = await store.upsert('app_users', updatedUser, updatedUser.id, {
      scope: { restaurantId: 'global' },
    })

    await writeAudit({
      actor,
      restaurantId: 'global',
      action: grant ? 'grant_app_manager' : 'revoke_app_manager',
      entityType: 'app_user',
      entityId: updatedUser.id,
      details: { targetUserId: updatedUser.id, grant: Boolean(grant) },
    })

    return record
  }

  // تجميع مؤشرات الأداء التنفيذية حسب النطاق (فرع، كل فروع المطعم، أو كل المنصة)
  const buildExecutiveDashboard = async ({ user, scopeOverrides = {} }) => {
    const u = normalizeUser(user || {})
    const wantsAllBranches = Boolean(scopeOverrides.allBranches)
    const wantsAllRestaurants = Boolean(scopeOverrides.allRestaurants) && isAppManager(u)

    const readScope = {
      restaurantId: scopeOverrides.restaurantId || u.restaurantId || 'rest_main',
      branchId: wantsAllBranches ? null : scopeOverrides.branchId || u.branchId || null,
      allBranches: wantsAllBranches && (isRestaurantOwner(u) || isAppManager(u)),
      allRestaurants: wantsAllRestaurants,
    }

    const [checks, stockAlerts, haccpAlerts, maintenance, treasuryTx, auditLogs] = await Promise.all([
      store.list('pos_checks', {}, { scope: readScope }),
      store.list('stock_alerts', {}, { scope: readScope }),
      store.list('haccp_alerts', {}, { scope: readScope }),
      store.list('maintenance_tickets', {}, { scope: readScope }),
      store.list('treasury_transactions', {}, { scope: readScope }),
      store.list('audit_logs', {}, { scope: readScope, order: '-createdAt' }),
    ])

    const validChecks = checks.filter(
      (c) => c.status !== 'split_closed' && c.checkType !== 'officer' && c.checkType !== 'complimentary'
    )
    const officerOrCompChecks = checks.filter(
      (c) => c.checkType === 'officer' || c.checkType === 'complimentary'
    )

    const grossSales = roundMoney(
      validChecks.reduce((sum, c) => sum + (Number(c.totals?.total) || 0), 0)
    )
    const totalTips = roundMoney(
      validChecks.reduce((sum, c) => sum + (Number(c.tipAmount) || 0), 0)
    )

    const openTickets = maintenance.filter((t) => t.status !== 'resolved').length
    const unresolvedStockAlerts = stockAlerts.filter((a) => !a.resolved).length
    const unresolvedHaccpAlerts = haccpAlerts.filter((a) => !a.resolved).length

    const deposits = roundMoney(
      treasuryTx.filter((t) => t.type === 'deposit').reduce((s, t) => s + (Number(t.amount) || 0), 0)
    )
    const expenses = roundMoney(
      treasuryTx.filter((t) => t.type === 'expense').reduce((s, t) => s + (Number(t.amount) || 0), 0)
    )

    return {
      scope: readScope,
      kpis: {
        grossSales,
        totalTips,
        activeChecksCount: validChecks.length,
        officerAndComplimentaryCount: officerOrCompChecks.length,
        unresolvedStockAlerts,
        unresolvedHaccpAlerts,
        openMaintenanceTickets: openTickets,
        treasuryDeposits: deposits,
        treasuryExpenses: expenses,
        netTreasuryFlow: roundMoney(deposits - expenses),
      },
      recentAuditLogs: auditLogs.slice(0, 25),
    }
  }

  // حفظ وتهيئة بيانات إصدار APK بعد نشر الويب
  const saveApkReleaseConfig = async ({
    versionName = '1.0.0',
    versionCode = 1,
    webUrl = '',
    apkDownloadUrl = '',
    packageName = 'com.smartrestaurant.ops',
    releaseNotes = '',
    actor,
  }) => {
    if (!isAppManager(actor)) {
      throw new Error('غير مصرح: إعدادات إصدار APK متاحة لإدارة التطبيق فقط')
    }

    const configDoc = {
      id: 'apk_release_current',
      appName: 'Smart Restaurant Ops',
      packageName,
      versionName,
      versionCode: Number(versionCode) || 1,
      webUrl: String(webUrl || '').trim(),
      apkDownloadUrl: String(apkDownloadUrl || '').trim(),
      releaseNotes: String(releaseNotes || '').trim(),
      updatedAt: nowIso(),
    }

    const { record } = await store.upsert('app_releases', configDoc, configDoc.id, {
      scope: { restaurantId: 'global' },
    })

    await writeAudit({
      actor,
      restaurantId: 'global',
      action: 'save_apk_release_config',
      entityType: 'app_release',
      entityId: configDoc.id,
      details: { versionName, versionCode, packageName },
    })

    return record
  }

  const getApkReleaseConfig = async () => {
    const rows = await store.list('app_releases', { id: 'apk_release_current' }, { scope: { restaurantId: 'global' } })
    return rows[0] || {
      id: 'apk_release_current',
      appName: 'Smart Restaurant Ops',
      packageName: 'com.smartrestaurant.ops',
      versionName: '1.0.0',
      versionCode: 1,
      webUrl: '',
      apkDownloadUrl: '',
      releaseNotes: '',
    }
  }

  return {
    grantOrRevokeAppManager,
    buildExecutiveDashboard,
    saveApkReleaseConfig,
    getApkReleaseConfig,
  }
}

export const executiveAndApkEngine = createExecutiveAndApkEngine()
