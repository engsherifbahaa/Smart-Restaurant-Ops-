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
