import React, { useEffect, useState } from 'react'

const STORAGE_KEY = 'restaurant_erp_admin_demo_v2'
const ROLES = ['مالك', 'مدير عام', 'مدير فرع', 'رئيس قسم', 'موظف', 'كاشير', 'أمين مخزن']

const EMPTY_DATA = { restaurants: [], branches: [], users: [] }

function loadDemoData() {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY)
    if (!raw) return { ...EMPTY_DATA }
    const parsed = JSON.parse(raw)
    return {
      restaurants: Array.isArray(parsed.restaurants) ? parsed.restaurants : [],
      branches: Array.isArray(parsed.branches) ? parsed.branches : [],
      users: Array.isArray(parsed.users) ? parsed.users : [],
    }
  } catch {
    return { ...EMPTY_DATA }
  }
}

export default function AdminV2View() {
  const [data, setData] = useState(loadDemoData)
  const [tab, setTab] = useState('restaurants')

  // حقول نموذج المطعم
  const [restName, setRestName] = useState('')
  const [restLegal, setRestLegal] = useState('')
  const [restCurrency, setRestCurrency] = useState('EGP')

  // حقول نموذج الفرع
  const [branchRestId, setBranchRestId] = useState('')
  const [branchName, setBranchName] = useState('')
  const [branchCode, setBranchCode] = useState('')
  const [branchAddress, setBranchAddress] = useState('')

  // حقول نموذج المستخدم
  const [userName, setUserName] = useState('')
  const [userEmail, setUserEmail] = useState('')
  const [userRole, setUserRole] = useState(ROLES[0])
  const [userRestId, setUserRestId] = useState('')
  const [userBranchId, setUserBranchId] = useState('')

  useEffect(() => {
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(data))
    } catch {
      // تجاهل أخطاء التخزين المحلي إن وجدت
    }
  }, [data])

  useEffect(() => {
    if (!data.restaurants.length) {
      setBranchRestId('')
      setUserRestId('')
      return
    }
    const firstId = String(data.restaurants[0].id)
    if (!data.restaurants.some((r) => String(r.id) === String(branchRestId))) {
      setBranchRestId(firstId)
    }
    if (!data.restaurants.some((r) => String(r.id) === String(userRestId))) {
      setUserRestId(firstId)
    }
  }, [data.restaurants, branchRestId, userRestId])

  const addRestaurant = (e) => {
    e.preventDefault()
    if (!restName.trim()) return
    const newRest = {
      id: Date.now(),
      name: restName.trim(),
      legal: restLegal.trim(),
      currency: restCurrency,
    }
    setData((prev) => ({ ...prev, restaurants: [...prev.restaurants, newRest] }))
    setRestName('')
    setRestLegal('')
    setRestCurrency('EGP')
  }

  const addBranch = (e) => {
    e.preventDefault()
    if (!branchRestId || !branchName.trim()) return
    const newBranch = {
      id: Date.now(),
      restaurant: Number(branchRestId),
      name: branchName.trim(),
      code: branchCode.trim(),
      address: branchAddress.trim(),
    }
    setData((prev) => ({ ...prev, branches: [...prev.branches, newBranch] }))
    setBranchName('')
    setBranchCode('')
    setBranchAddress('')
  }

  const addUser = (e) => {
    e.preventDefault()
    if (!userName.trim() || !userRestId) return
    const newUser = {
      id: Date.now(),
      name: userName.trim(),
      email: userEmail.trim(),
      role: userRole,
      restaurant: Number(userRestId),
      branch: userBranchId ? Number(userBranchId) : null,
    }
    setData((prev) => ({ ...prev, users: [...prev.users, newUser] }))
    setUserName('')
    setUserEmail('')
    setUserBranchId('')
  }

  const deleteItem = (type, id) => {
    if (!window.confirm('تأكيد حذف العنصر؟')) return
    setData((prev) => ({
      ...prev,
      [type]: prev[type].filter((item) => item.id !== id),
    }))
  }

  const resetAll = () => {
    if (!window.confirm('مسح كل بيانات النموذج من هذا المتصفح؟')) return
    setData({ ...EMPTY_DATA })
  }

  const getRestaurantName = (id) =>
    data.restaurants.find((r) => r.id === id)?.name || ''

  const getBranchName = (id) =>
    data.branches.find((b) => b.id === id)?.name || ''

  return (
    <div dir="rtl" style={{ maxWidth: '1100px', margin: '0 auto' }}>
      <div
        style={{
          background: '#fff7e6',
          border: '1px solid #f4dfad',
          padding: '12px 14px',
          borderRadius: '10px',
          fontSize: '13px',
          marginBottom: '14px',
        }}
      >
        هذه نسخة تجريبية تحفظ البيانات محليًا في هذا المتصفح فقط (LocalStorage). ليست نظامًا متعدد المستخدمين أو متصلًا بقاعدة البيانات.
      </div>

      <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap', marginBottom: '16px' }}>
        {[
          { id: 'restaurants', label: 'المطاعم' },
          { id: 'branches', label: 'الفروع' },
          { id: 'users', label: 'المستخدمون' },
        ].map((t) => {
          const active = tab === t.id
          return (
            <button
              key={t.id}
              type="button"
              onClick={() => setTab(t.id)}
              style={{
                border: active ? '1px solid #137c70' : '1px solid #dbe2e8',
                borderRadius: '9px',
                padding: '10px 14px',
                cursor: 'pointer',
                background: active ? '#137c70' : '#ffffff',
                color: active ? '#ffffff' : '#172536',
                fontWeight: active ? 700 : 400,
              }}
            >
              {t.label}
            </button>
          )
        })}
      </div>

      {tab === 'restaurants' && (
        <section
          style={{
            background: '#ffffff',
            border: '1px solid #e1e7ed',
            borderRadius: '14px',
            padding: '18px',
            marginBottom: '16px',
          }}
        >
          <h2 style={{ marginTop: 0, fontSize: '18px' }}>إدارة المطاعم</h2>
          <form
            onSubmit={addRestaurant}
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))',
              gap: '12px',
              alignItems: 'end',
            }}
          >
            <label style={{ fontSize: '13px', color: '#536477' }}>
              اسم المطعم
              <input
                required
                value={restName}
                onChange={(e) => setRestName(e.target.value)}
                style={{
                  display: 'block',
                  width: '100%',
                  marginTop: '6px',
                  padding: '10px',
                  border: '1px solid #dbe2e8',
                  borderRadius: '9px',
                }}
              />
            </label>

            <label style={{ fontSize: '13px', color: '#536477' }}>
              الاسم القانوني
              <input
                value={restLegal}
                onChange={(e) => setRestLegal(e.target.value)}
                style={{
                  display: 'block',
                  width: '100%',
                  marginTop: '6px',
                  padding: '10px',
                  border: '1px solid #dbe2e8',
                  borderRadius: '9px',
                }}
              />
            </label>

            <label style={{ fontSize: '13px', color: '#536477' }}>
              العملة
              <select
                value={restCurrency}
                onChange={(e) => setRestCurrency(e.target.value)}
                style={{
                  display: 'block',
                  width: '100%',
                  marginTop: '6px',
                  padding: '10px',
                  border: '1px solid #dbe2e8',
                  borderRadius: '9px',
                }}
              >
                <option value="EGP">EGP — جنيه مصري</option>
                <option value="SAR">SAR — ريال سعودي</option>
                <option value="AED">AED — درهم إماراتي</option>
                <option value="USD">USD — دولار</option>
              </select>
            </label>

            <button
              type="submit"
              style={{
                border: 0,
                borderRadius: '9px',
                padding: '11px 14px',
                cursor: 'pointer',
                background: '#137c70',
                color: '#ffffff',
                fontWeight: 600,
              }}
            >
              إضافة مطعم
            </button>
          </form>

          <div style={{ overflowX: 'auto' }}>
            <table style={{ width: '100%', borderCollapse: 'collapse', marginTop: '16px' }}>
              <thead>
                <tr>
                  <th style={{ textAlign: 'right', borderBottom: '1px solid #e5eaf0', padding: '10px', background: '#f8fafb' }}>الاسم</th>
                  <th style={{ textAlign: 'right', borderBottom: '1px solid #e5eaf0', padding: '10px', background: '#f8fafb' }}>الاسم القانوني</th>
                  <th style={{ textAlign: 'right', borderBottom: '1px solid #e5eaf0', padding: '10px', background: '#f8fafb' }}>العملة</th>
                  <th style={{ textAlign: 'right', borderBottom: '1px solid #e5eaf0', padding: '10px', background: '#f8fafb' }}>إجراء</th>
                </tr>
              </thead>
              <tbody>
                {data.restaurants.map((r) => (
                  <tr key={r.id}>
                    <td style={{ borderBottom: '1px solid #e5eaf0', padding: '10px' }}>{r.name}</td>
                    <td style={{ borderBottom: '1px solid #e5eaf0', padding: '10px' }}>{r.legal}</td>
                    <td style={{ borderBottom: '1px solid #e5eaf0', padding: '10px' }}>{r.currency}</td>
                    <td style={{ borderBottom: '1px solid #e5eaf0', padding: '10px' }}>
                      <button
                        type="button"
                        onClick={() => deleteItem('restaurants', r.id)}
                        style={{
                          border: 0,
                          borderRadius: '7px',
                          padding: '6px 10px',
                          fontSize: '12px',
                          cursor: 'pointer',
                          background: '#b42318',
                          color: '#ffffff',
                        }}
                      >
                        حذف
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {tab === 'branches' && (
        <section
          style={{
            background: '#ffffff',
            border: '1px solid #e1e7ed',
            borderRadius: '14px',
            padding: '18px',
            marginBottom: '16px',
          }}
        >
          <h2 style={{ marginTop: 0, fontSize: '18px' }}>إدارة الفروع</h2>
          <form
            onSubmit={addBranch}
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fit, minmax(170px, 1fr))',
              gap: '12px',
              alignItems: 'end',
            }}
          >
            <label style={{ fontSize: '13px', color: '#536477' }}>
              المطعم
              <select
                required
                value={branchRestId}
                onChange={(e) => setBranchRestId(e.target.value)}
                style={{
                  display: 'block',
                  width: '100%',
                  marginTop: '6px',
                  padding: '10px',
                  border: '1px solid #dbe2e8',
                  borderRadius: '9px',
                }}
              >
                {data.restaurants.length ? (
                  data.restaurants.map((r) => (
                    <option key={r.id} value={r.id}>
                      {r.name}
                    </option>
                  ))
                ) : (
                  <option value="">لا توجد بيانات</option>
                )}
              </select>
            </label>

            <label style={{ fontSize: '13px', color: '#536477' }}>
              اسم الفرع
              <input
                required
                value={branchName}
                onChange={(e) => setBranchName(e.target.value)}
                style={{
                  display: 'block',
                  width: '100%',
                  marginTop: '6px',
                  padding: '10px',
                  border: '1px solid #dbe2e8',
                  borderRadius: '9px',
                }}
              />
            </label>

            <label style={{ fontSize: '13px', color: '#536477' }}>
              كود الفرع
              <input
                value={branchCode}
                onChange={(e) => setBranchCode(e.target.value)}
                style={{
                  display: 'block',
                  width: '100%',
                  marginTop: '6px',
                  padding: '10px',
                  border: '1px solid #dbe2e8',
                  borderRadius: '9px',
                }}
              />
            </label>

            <label style={{ fontSize: '13px', color: '#536477' }}>
              العنوان
              <input
                value={branchAddress}
                onChange={(e) => setBranchAddress(e.target.value)}
                style={{
                  display: 'block',
                  width: '100%',
                  marginTop: '6px',
                  padding: '10px',
                  border: '1px solid #dbe2e8',
                  borderRadius: '9px',
                }}
              />
            </label>

            <button
              type="submit"
              style={{
                border: 0,
                borderRadius: '9px',
                padding: '11px 14px',
                cursor: 'pointer',
                background: '#137c70',
                color: '#ffffff',
                fontWeight: 600,
              }}
            >
              إضافة فرع
            </button>
          </form>

          <div style={{ overflowX: 'auto' }}>
            <table style={{ width: '100%', borderCollapse: 'collapse', marginTop: '16px' }}>
              <thead>
                <tr>
                  <th style={{ textAlign: 'right', borderBottom: '1px solid #e5eaf0', padding: '10px', background: '#f8fafb' }}>المطعم</th>
                  <th style={{ textAlign: 'right', borderBottom: '1px solid #e5eaf0', padding: '10px', background: '#f8fafb' }}>الفرع</th>
                  <th style={{ textAlign: 'right', borderBottom: '1px solid #e5eaf0', padding: '10px', background: '#f8fafb' }}>الكود</th>
                  <th style={{ textAlign: 'right', borderBottom: '1px solid #e5eaf0', padding: '10px', background: '#f8fafb' }}>العنوان</th>
                  <th style={{ textAlign: 'right', borderBottom: '1px solid #e5eaf0', padding: '10px', background: '#f8fafb' }}>إجراء</th>
                </tr>
              </thead>
              <tbody>
                {data.branches.map((b) => (
                  <tr key={b.id}>
                    <td style={{ borderBottom: '1px solid #e5eaf0', padding: '10px' }}>{getRestaurantName(b.restaurant)}</td>
                    <td style={{ borderBottom: '1px solid #e5eaf0', padding: '10px' }}>{b.name}</td>
                    <td style={{ borderBottom: '1px solid #e5eaf0', padding: '10px' }}>{b.code}</td>
                    <td style={{ borderBottom: '1px solid #e5eaf0', padding: '10px' }}>{b.address}</td>
                    <td style={{ borderBottom: '1px solid #e5eaf0', padding: '10px' }}>
                      <button
                        type="button"
                        onClick={() => deleteItem('branches', b.id)}
                        style={{
                          border: 0,
                          borderRadius: '7px',
                          padding: '6px 10px',
                          fontSize: '12px',
                          cursor: 'pointer',
                          background: '#b42318',
                          color: '#ffffff',
                        }}
                      >
                        حذف
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {tab === 'users' && (
        <section
          style={{
            background: '#ffffff',
            border: '1px solid #e1e7ed',
            borderRadius: '14px',
            padding: '18px',
            marginBottom: '16px',
          }}
        >
          <h2 style={{ marginTop: 0, fontSize: '18px' }}>إدارة المستخدمين (عرض تجريبي)</h2>
          <form
            onSubmit={addUser}
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fit, minmax(170px, 1fr))',
              gap: '12px',
              alignItems: 'end',
            }}
          >
            <label style={{ fontSize: '13px', color: '#536477' }}>
              الاسم
              <input
                required
                value={userName}
                onChange={(e) => setUserName(e.target.value)}
                style={{
                  display: 'block',
                  width: '100%',
                  marginTop: '6px',
                  padding: '10px',
                  border: '1px solid #dbe2e8',
                  borderRadius: '9px',
                }}
              />
            </label>

            <label style={{ fontSize: '13px', color: '#536477' }}>
              البريد
              <input
                type="email"
                value={userEmail}
                onChange={(e) => setUserEmail(e.target.value)}
                style={{
                  display: 'block',
                  width: '100%',
                  marginTop: '6px',
                  padding: '10px',
                  border: '1px solid #dbe2e8',
                  borderRadius: '9px',
                }}
              />
            </label>

            <label style={{ fontSize: '13px', color: '#536477' }}>
              الدور
              <select
                value={userRole}
                onChange={(e) => setUserRole(e.target.value)}
                style={{
                  display: 'block',
                  width: '100%',
                  marginTop: '6px',
                  padding: '10px',
                  border: '1px solid #dbe2e8',
                  borderRadius: '9px',
                }}
              >
                {ROLES.map((role) => (
                  <option key={role} value={role}>
                    {role}
                  </option>
                ))}
              </select>
            </label>

            <label style={{ fontSize: '13px', color: '#536477' }}>
              المطعم
              <select
                required
                value={userRestId}
                onChange={(e) => {
                  setUserRestId(e.target.value)
                  setUserBranchId('')
                }}
                style={{
                  display: 'block',
                  width: '100%',
                  marginTop: '6px',
                  padding: '10px',
                  border: '1px solid #dbe2e8',
                  borderRadius: '9px',
                }}
              >
                {data.restaurants.length ? (
                  data.restaurants.map((r) => (
                    <option key={r.id} value={r.id}>
                      {r.name}
                    </option>
                  ))
                ) : (
                  <option value="">لا توجد بيانات</option>
                )}
              </select>
            </label>

            <label style={{ fontSize: '13px', color: '#536477' }}>
              الفرع
              <select
                value={userBranchId}
                onChange={(e) => setUserBranchId(e.target.value)}
                style={{
                  display: 'block',
                  width: '100%',
                  marginTop: '6px',
                  padding: '10px',
                  border: '1px solid #dbe2e8',
                  borderRadius: '9px',
                }}
              >
                <opti
