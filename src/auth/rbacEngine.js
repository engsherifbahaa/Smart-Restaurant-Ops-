// Smart Restaurant Ops — محرك الصلاحيات والـ RBAC ومنح الإدارة العامة للتطبيق

export const PLATFORM_ROLES = {
  SUPER_ADMIN: 'super_admin',
  APP_MANAGER: 'app_manager',
  NONE: 'none',
}

export const RESTAURANT_ROLES = {
  RESTAURANT_OWNER: 'restaurant_owner',
  GENERAL_MANAGER: 'general_manager',
  BRANCH_MANAGER: 'branch_manager',
  DEPARTMENT_MANAGER: 'department_manager',
  FLOOR_MANAGER: 'floor_manager',
  CASHIER: 'cashier',
  CAPTAIN: 'captain',
  HEAD_CHEF: 'head_chef',
  SOUS_CHEF: 'sous_chef',
  CHEF_DE_PARTIE: 'chef_de_partie',
  COMMIS_CHEF: 'commis_chef',
  INVENTORY_MANAGER: 'inventory_manager',
  PURCHASING_OFFICER: 'purchasing_officer',
  ACCOUNTANT: 'accountant',
  HR_MANAGER: 'hr_manager',
  STAFF: 'staff',
}

const ROLE_HIERARCHY = {
  [RESTAURANT_ROLES.RESTAURANT_OWNER]: 100,
  [RESTAURANT_ROLES.GENERAL_MANAGER]: 90,
  [RESTAURANT_ROLES.BRANCH_MANAGER]: 80,
  [RESTAURANT_ROLES.DEPARTMENT_MANAGER]: 72,
  [RESTAURANT_ROLES.HEAD_CHEF]: 70,
  [RESTAURANT_ROLES.FLOOR_MANAGER]: 65,
  [RESTAURANT_ROLES.ACCOUNTANT]: 65,
  [RESTAURANT_ROLES.INVENTORY_MANAGER]: 65,
  [RESTAURANT_ROLES.PURCHASING_OFFICER]: 60,
  [RESTAURANT_ROLES.HR_MANAGER]: 60,
  [RESTAURANT_ROLES.SOUS_CHEF]: 55,
  [RESTAURANT_ROLES.CASHIER]: 50,
  [RESTAURANT_ROLES.CAPTAIN]: 45,
  [RESTAURANT_ROLES.CHEF_DE_PARTIE]: 40,
  [RESTAURANT_ROLES.COMMIS_CHEF]: 25,
  [RESTAURANT_ROLES.STAFF]: 20,
}

const KITCHEN_FALLBACK_CHAIN = [
  RESTAURANT_ROLES.COMMIS_CHEF,
  RESTAURANT_ROLES.CHEF_DE_PARTIE,
  RESTAURANT_ROLES.SOUS_CHEF,
  RESTAURANT_ROLES.HEAD_CHEF,
  RESTAURANT_ROLES.DEPARTMENT_MANAGER,
  RESTAURANT_ROLES.BRANCH_MANAGER,
]

export function normalizeUser(user = {}) {
  const roles =
    Array.isArray(user.roles) && user.roles.length
      ? [...new Set(user.roles)]
      : user.role
        ? [user.role]
        : [RESTAURANT_ROLES.STAFF]

  const platformRole = user.platformRole || PLATFORM_ROLES.NONE
  const hasAppManagerGrant = Boolean(user.canManageApp || platformRole === PLATFORM_ROLES.APP_MANAGER)

  return {
    id: user.id || null,
    name: user.name || '',
    platformRole,
    canManageApp: platformRole === PLATFORM_ROLES.SUPER_ADMIN || hasAppManagerGrant,
    restaurantId: user.restaurantId || null,
    branchId: user.branchId || null,
    allowedBranches: Array.isArray(user.allowedBranches) ? user.allowedBranches : [],
    department: user.department || null,
    managedDepartments: Array.isArray(user.managedDepartments)
      ? user.managedDepartments
      : user.department
        ? [user.department]
        : [],
    roles,
    extraPermissions: Array.isArray(user.extraPermissions) ? user.extraPermissions : [],
    revokedPermissions: Array.isArray(user.revokedPermissions) ? user.revokedPermissions : [],
  }
}

export function isSuperAdmin(user) {
  return normalizeUser(user).platformRole === PLATFORM_ROLES.SUPER_ADMIN
}

export function isAppManager(user) {
  const u = normalizeUser(user)
  return u.platformRole === PLATFORM_ROLES.SUPER_ADMIN || u.canManageApp
}

export function isRestaurantOwner(user) {
  const u = normalizeUser(user)
  return isAppManager(u) || u.roles.includes(RESTAURANT_ROLES.RESTAURANT_OWNER)
}

export function isBranchManagerOrAbove(user) {
  const u = normalizeUser(user)
  if (isAppManager(u) || isRestaurantOwner(u)) return true
  return u.roles.some((r) => (ROLE_HIERARCHY[r] || 0) >= ROLE_HIERARCHY[RESTAURANT_ROLES.BRANCH_MANAGER])
}

export function isDepartmentManager(user, department = null) {
  const u = normalizeUser(user)
  if (isBranchManagerOrAbove(u)) return true
  const hasDeptRole = u.roles.includes(RESTAURANT_ROLES.DEPARTMENT_MANAGER)
  if (!hasDeptRole) return false
  if (!department) return true
  return u.managedDepartments.includes(department) || u.department === department
}

export function canGrantAppManagement(actor) {
  return isSuperAdmin(actor)
}

export function applyAppManagementGrant(actor, targetUser, grant = true) {
  if (!canGrantAppManagement(actor)) {
    throw new Error('غير مصرح: منح أو سحب صلاحية الإدارة العامة للتطبيق متاح للمالك الرئيسي فقط')
  }
  const target = normalizeUser(targetUser)
  if (target.platformRole === PLATFORM_ROLES.SUPER_ADMIN) {
    throw new Error('لا يمكن تعديل صلاحية المالك الرئيسي للتطبيق')
  }
  return {
    ...target,
    platformRole: grant ? PLATFORM_ROLES.APP_MANAGER : PLATFORM_ROLES.NONE,
    canManageApp: Boolean(grant),
  }
}

export function resolveActiveKitchenAssignee(role, presentRoles = []) {
  const presentSet = new Set(presentRoles)
  const idx = KITCHEN_FALLBACK_CHAIN.indexOf(role)
  if (idx === -1) return role
  for (let i = idx; i < KITCHEN_FALLBACK_CHAIN.length; i += 1) {
    const candidate = KITCHEN_FALLBACK_CHAIN[i]
    if (presentSet.has(candidate)) return candidate
  }
  return RESTAURANT_ROLES.BRANCH_MANAGER
}

export function hasPermission(user, permission, context = {}) {
  const u = normalizeUser(user)

  if (u.revokedPermissions.includes(permission)) return false
  if (u.extraPermissions.includes(permission)) return true
  if (isSuperAdmin(u)) return true

  if (isAppManager(u)) {
    if (permission === 'grant_app_management') return false
    if (permission === 'delete_platform_system') return false
    return true
  }

  if (context.restaurantId && u.restaurantId && context.restaurantId !== u.restaurantId) {
    return false
  }
  if (
    context.branchId &&
    !isRestaurantOwner(u) &&
    u.branchId &&
    context.branchId !== u.branchId &&
    !u.allowedBranches.includes(context.branchId)
  ) {
    return false
  }

  if (isRestaurantOwner(u)) {
    if (permission === 'grant_app_management') return false
    return true
  }

  if (permission === 'void_check_item') {
    return isBranchManagerOrAbove(u)
  }

  if (permission === 'view_multi_branch_financials') {
    return false
  }

  if (permission === 'manage_branch_users' || permission === 'approve_stocktake_variance') {
    return isBranchManagerOrAbove(u)
  }

  if (permission === 'manage_department_operations') {
    return isDepartmentManager(u, context.department || null)
  }

  return u.roles.some((r) => (ROLE_HIERARCHY[r] || 0) >= 20)
}

export function buildScopeForUser(user, options = {}) {
  const u = normalizeUser(user)

  if (isAppManager(u)) {
    return {
      restaurantId: options.restaurantId || u.restaurantId || 'rest_main',
      branchId: options.branchId || u.branchId || null,
      allBranches: options.allBranches !== undefined ? Boolean(options.allBranches) : true,
      allRestaurants: options.allRestaurants !== undefined ? Boolean(options.allRestaurants) : true,
      department: options.department || null,
      actorId: u.id,
      platformRole: u.platformRole,
    }
  }

  if (isRestaurantOwner(u)) {
    const wantsConsolidated = Boolean(options.allBranches)
    return {
      restaurantId: u.restaurantId || options.restaurantId || 'rest_main',
      branchId: wantsConsolidated ? null : options.branchId || u.branchId || null,
      allBranches: wantsConsolidated,
      allRestaurants: false,
      department: options.department || null,
      actorId: u.id,
      platformRole: PLATFORM_ROLES.NONE,
    }
  }

  const effectiveDept = isBranchManagerOrAbove(u)
    ? options.department || null
    : options.department || u.department || null

  return {
    restaurantId: u.restaurantId || options.restaurantId || 'rest_main',
    branchId:
      options.branchId && u.allowedBranches.includes(options.branchId)
        ? options.branchId
        : u.branchId || null,
    allBranches: false,
    allRestaurants: false,
    department: effectiveDept,
    actorId: u.id,
    platformRole: PLATFORM_ROLES.NONE,
  }
}
