import React, { useState } from 'react'
import AdminV2View from './admin/AdminV2View'
import PosV3View from './pos/PosV3View'
import KdsV4View from './pos/KdsV4View'
import PosKdsV6View from './pos/PosKdsV6View
import KdsBoard from './KdsBoard';

const MODULES = [
  { id: 'dashboard', ico: '⌂', label: 'لوحة التحكم' },
  { id: 'pos', ico: '▣', label: 'المبيعات POS' },
  { id: 'menu_recipes', ico: '🍽', label: 'المنيو والوصفات' },
  { id: 'inventory', ico: '▤', label: 'المخازن والمخزون' },
  { id: 'purchasing', ico: '🛒', label: 'المشتريات والموردين' },
  { id: 'finance', ico: '₪', label: 'المالية والخزائن' },
  { id: 'hr', ico: '♙', label: 'الموارد البشرية' },
  { id: 'operations', ico: '☑', label: 'التشغيل والمهام' },
  { id: 'food_safety', ico: '✓', label: 'سلامة الغذاء' },
  { id: 'maintenance', ico: '⚙', label: 'الصيانة والأصول' },
  { id: 'reports', ico: '▥', label: 'التقارير' },
  { id: 'settings', ico: '⚙', label: 'الإعدادات' },
]

const RESTAURANTS = [
  { id: 'gosto_demo', name: 'Gosto — تجريبي', branches: ['الفرع الرئيسي', 'فرع تجريبي 2'] },
  { id: 'demo_2', name: 'Restaurant Demo 2', branches: ['الفرع الرئيسي', 'فرع تجريبي 2'] },
]

const STYLES = `
:root{
  --bg:#f4f6f8;--panel:#fff;--ink:#172536;--muted:#718096;
  --line:#e4e9ef;--accent:#137c70;--accent2:#e6f4f1;--nav:#15283b
}
*{box-sizing:border-box}
body{margin:0;background:var(--bg);font-family:Tahoma,Arial,sans-serif;color:var(--ink)}
.shell{display:grid;grid-template-columns:260px 1fr;min-height:100vh}
.side{background:var(--nav);color:#fff;padding:22px 16px}
.brand{font-size:22px;font-weight:700;margin-bottom:24px}
.brand small{display:block;font-size:12px;color:#a9bfce;margin-top:5px}
.nav button{display:flex;width:100%;align-items:center;gap:12px;border:0;background:transparent;color:#d5e1ea;text-align:right;padding:13px;border-radius:10px;font:inherit;cursor:pointer;margin:4px 0}
.nav button:hover,.nav button.active{background:#24435b;color:#fff}
.nav .ico{width:24px;text-align:center}
.main{padding:24px 28px}
.top{display:flex;align-items:center;justify-content:space-between;gap:16px;flex-wrap:wrap}
.top h1{margin:0;font-size:25px}
.muted{color:var(--muted);font-size:13px}
.controls{display:flex;gap:8px;align-items:center;flex-wrap:wrap}
.controls select,.controls button{background:#fff;border:1px solid var(--line);padding:10px 12px;border-radius:9px;font:inherit;color:var(--ink)}
.controls button{cursor:pointer}
.cards{display:grid;grid-template-columns:repeat(4,minmax(150px,1fr));gap:14px;margin:22px 0}
.card,.box{background:var(--panel);border:1px solid var(--line);border-radius:14px;padding:18px}
.metric{font-size:25px;font-weight:700;margin-top:9px}
.label{font-size:13px;color:var(--muted)}
.content{display:grid;grid-template-columns:1.4fr 1fr;gap:16px}
.box h2{font-size:17px;margin:0 0 14px}
.list{display:flex;flex-direction:column;gap:12px}
.row{display:flex;justify-content:space-between;gap:10px;padding-bottom:10px;border-bottom:1px solid var(--line)}
.row:last-child{border:0;padding:0}
.pill{background:var(--accent2);color:var(--accent);padding:5px 9px;border-radius:20px;font-size:12px}
.placeholder{padding:40px 20px;text-align:center;color:var(--muted);background:#fbfcfd;border:1px dashed var(--line);border-radius:12px}
.footer{margin-top:18px;color:var(--muted);font-size:12px}
.login{position:fixed;inset:0;background:#13283a;display:flex;align-items:center;justify-content:center;padding:20px;z-index:10}
.login-card{width:min(420px,100%);background:white;border-radius:18px;padding:30px}
.login-card h1{margin:0 0 8px}
.login-card label{display:block;margin-top:16px;font-size:13px}
.login-card input{width:100%;padding:12px;margin-top:6px;border:1px solid var(--line);border-radius:10px;font:inherit}
.login-card button{width:100%;padding:13px;margin-top:20px;background:var(--accent);color:#fff;border:0;border-radius:10px;font:inherit;cursor:pointer}
.hidden{display:none}
@media(max-width:900px){.shell{grid-template-columns:1fr}.side{padding:12px}.nav{display:grid;grid-template-columns:repeat(2,1fr)}.main{padding:16px}.cards{grid-template-columns:repeat(2,1fr)}.content{grid-template-columns:1fr}}
@media(max-width:500px){.nav{grid-template-columns:1fr}.cards{grid-template-columns:1fr 1fr}}
`

export default function App() {
  const [loggedIn, setLoggedIn] = useState(false)
  const [username, setUsername] = useState('')
  const [password, setPassword] = useState('')
  const [activeModuleId, setActiveModuleId] = useState('dashboard')
  const [selectedRestaurantId, setSelectedRestaurantId] = useState(RESTAURANTS[0].id)
  const [selectedBranch, setSelectedBranch] = useState(RESTAURANTS[0].branches[0])

  const currentRestaurant =
    RESTAURANTS.find((r) => r.id === selectedRestaurantId) || RESTAURANTS[0]
  const currentModule =
    MODULES.find((m) => m.id === activeModuleId) || MODULES[0]

  const handleRestaurantChange = (e) => {
    const nextRest = RESTAURANTS.find((r) => r.id === e.target.value) || RESTAURANTS[0]
    setSelectedRestaurantId(nextRest.id)
    setSelectedBranch(nextRest.branches[0] || '')
  }

  const handleEnter = (e) => {
    e.preventDefault()
    if (!username.trim()) {
      window.alert('اكتب اسم مستخدم للعرض التجريبي')
      return
    }
    setActiveModuleId('dashboard')
    setLoggedIn(true)
  }

  const handleLogout = () => {
    setPassword('')
    setLoggedIn(false)
  }

  return (
    <div dir="rtl" lang="ar">
      <style>{STYLES}</style>

      {!loggedIn && (
        <div id="login" className="login">
          <form className="login-card" onSubmit={handleEnter}>
            <h1>Restaurant ERP</h1>
            <div className="muted">النظام الإداري للمطاعم</div>
            <label>
              اسم المستخدم
              <input
                id="user"
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                placeholder="أدخل اسم المستخدم"
              />
            </label>
            <label>
              كلمة المرور
              <input
                id="pass"
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="كلمة المرور"
              />
            </label>
            <button type="submit">تسجيل الدخول للعرض التجريبي</button>
            <p className="muted">
              هذه نسخة تصميمية تجريبية؛ تسجيل الدخول غير متصل بخادم.
            </p>
          </form>
        </div>
      )}

      <div className="shell">
        <aside className="side">
          <div className="brand">
            Restaurant ERP
            <small>إدارة المطاعم والفروع</small>
          </div>
          <nav className="nav" id="nav" aria-label="القائمة الرئيسية">
            {MODULES.map((m) => (
              <button
                key={m.id}
                type="button"
                className={activeModuleId === m.id ? 'active' : ''}
                onClick={() => setActiveModuleId(m.id)}
              >
                <span className="ico">{m.ico}</span>
                <span>{m.label}</span>
              </button>
            ))}
          </nav>
        </aside>

        <main className="main">
          <header className="top">
            <div>
              <h1 id="heading">{currentModule.label}</h1>
              <div className="muted">
                واجهة تأسيسية — النسخة الأولى ({currentRestaurant.name} — {selectedBranch})
              </div>
            </div>
            <div className="controls">
              <select
                id="restaurant"
                aria-label="اختيار المطعم"
                value={selectedRestaurantId}
                onChange={handleRestaurantChange}
              >
                {RESTAURANTS.map((r) => (
                  <option key={r.id} value={r.id}>
                    {r.name}
                  </option>
                ))}
              </select>
              <select
                id="branch"
                aria-label="اختيار الفرع"
                value={selectedBranch}
                onChange={(e) => setSelectedBranch(e.target.value)}
              >
                {currentRestaurant.branches.map((b) => (
                  <option key={b} value={b}>
                    {b}
                  </option>
                ))}
              </select>
              <button type="button" onClick={handleLogout}>
                خروج
              </button>
            </div>
          </header>

          {activeModuleId === 'dashboard' ? (
            <>
              <section className="cards" id="metrics">
                <div className="card">
                  <div className="label">المبيعات</div>
                  <div className="metric">—</div>
                  <div className="muted">بانتظار ربط البيانات</div>
                </div>
                <div className="card">
                  <div className="label">الفواتير</div>
                  <div className="metric">—</div>
                  <div className="muted">بانتظار ربط البيانات</div>
                </div>
                <div className="card">
                  <div className="label">المخزون</div>
                  <div className="metric">—</div>
                  <div className="muted">بانتظار ربط البيانات</div>
                </div>
                <div className="card">
                  <div className="label">تنبيهات التشغيل</div>
                  <div className="metric">—</div>
                  <div className="muted">بانتظار ربط البيانات</div>
                </div>
              </section>

              <section className="content">
                <div className="box">
                  <h2 id="boxTitle">ملخص النظام</h2>
                  <div id="primary">
                    <div className="placeholder">
                      لوحة التحكم الرئيسية جاهزة كهيكل واجهة.
                      <br />
                      البيانات الفعلية ستظهر بعد بناء وحدات التشغيل وربط قاعدة البيانات.
                    </div>
                  </div>
                </div>

                <div className="box">
                  <h2>التنبيهات ومركز المتابعة</h2>
                  <div className="list">
                    <div className="row">
                      <span>المكونات المعروضة</span>
                      <span className="pill">Prototype</span>
                    </div>
                    <div className="row">
                      <span>حالة الربط بقاعدة البيانات</span>
                      <span className="pill">غير متصل</span>
                    </div>
                    <div className="row">
                      <span>إدارة الصلاحيات</span>
                      <span className="pill">قيد التصميم</span>
                    </div>
                    <div className="row">
                      <span>سجل التدقيق</span>
                      <span className="pill">قيد التصميم</span>
                    </div>
                  </div>
                </div>
              </section>
            </>
          ) : (
            <section className="content" style={{ marginTop: '22px' }}>
              <div className="box">
                <h2 id="boxTitle">{currentModule.label}</h2>
                <div id="primary">
                  <div className="placeholder">
                    <strong>{currentModule.label}</strong>
                    <br />
                    <br />
                    تم تجهيز مكان الوحدة ضمن الهيكل العام.
                    <br />
                    سيتم بناء وظائفها وربطها بالبيانات في مراحل التطوير التالية.
                  </div>
                </div>
              </div>

              <div className="box">
                <h2>التنبيهات ومركز المتابعة</h2>
                <div className="list">
                  <div className="row">
                    <span>المكونات المعروضة</span>
                    <span className="pill">Prototype</span>
                  </div>
                  <div className="row">
                    <span>حالة الربط بقاعدة البيانات</span>
                    <span className="pill">غير متصل</span>
                  </div>
                  <div className="row">
                    <span>إدارة الصلاحيات</span>
                    <span className="pill">قيد التصميم</span>
                  </div>
                  <div className="row">
                    <span>سجل التدقيق</span>
                    <span className="pill">قيد التصميم</span>
                  </div>
                </div>
              </div>
            </section>
          )}

          <div className="footer">
            Prototype V1 · بيانات العرض غير حقيقية · لا تستخدم لاتخاذ قرارات مالية
          </div>
        </main>
      </div>
    </div>
  )
}
