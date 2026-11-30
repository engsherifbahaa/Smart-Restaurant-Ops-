import React, { useEffect, useState, useCallback } from 'react';

const STATIONS = ['ALL', 'KITCHEN', 'BAR', 'HOOKAH'];

export default function KdsBoard({ apiBaseUrl = '', branchId = 1 }) {
  const [station, setStation] = useState('KITCHEN');
  const [orders, setOrders] = useState([]);
  const [loading, setLoading] = useState(false);
  const [busyItemId, setBusyItemId] = useState(null);
  const [error, setError] = useState('');

  const fetchKdsOrders = useCallback(async () => {
    try {
      setLoading(true);
      setError('');
      const url = `${apiBaseUrl}/api/kds/orders?branch_id=${branchId}&station=${station}`;
      const res = await fetch(url);
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'تعذر جلب طلبات KDS');
      setOrders(data.orders || []);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }, [apiBaseUrl, branchId, station]);

  useEffect(() => {
    fetchKdsOrders();
    const timer = setInterval(fetchKdsOrders, 10000);
    return () => clearInterval(timer);
  }, [fetchKdsOrders]);

  async function updateItemStatus(itemId, nextStatus) {
    try {
      setBusyItemId(itemId);
      setError('');
      const res = await fetch(`${apiBaseUrl}/api/kds/items/${itemId}/status`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ status: nextStatus })
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'تعذر تحديث حالة الصنف');
      await fetchKdsOrders();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusyItemId(null);
    }
  }

  return (
    <div dir="rtl" style={{ padding: 16, fontFamily: 'sans-serif' }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
        <h2 style={{ margin: 0 }}>شاشة KDS — فرع #{branchId}</h2>
        <button onClick={fetchKdsOrders} disabled={loading}>
          {loading ? 'جاري التحديث...' : 'تحديث'}
        </button>
      </div>

      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginBottom: 16 }}>
        {STATIONS.map((st) => (
          <button
            key={st}
            onClick={() => setStation(st)}
            style={{
              padding: '8px 14px',
              fontWeight: station === st ? 'bold' : 'normal',
              border: '1px solid #ccc',
              borderRadius: 6
            }}
          >
            {st}
          </button>
        ))}
      </div>

      {error && <div style={{ color: '#b91c1c', marginBottom: 12 }}>{error}</div>}

      {orders.length === 0 && !loading ? (
        <p>لا توجد أصناف نشطة لهذه المحطة حاليًا.</p>
      ) : (
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(280px, 1fr))', gap: 12 }}>
          {orders.map((order) => (
            <div key={order.order_id} style={{ border: '1px solid #ddd', borderRadius: 8, padding: 12 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 8 }}>
                <strong>طلب #{order.order_number || order.order_id}</strong>
                <span>{order.table_name || order.table_code || order.order_type}</span>
              </div>

              {order.items.map((item) => (
                <div
                  key={item.item_id}
                  style={{
                    borderTop: '1px solid #eee',
                    paddingTop: 8,
                    marginTop: 8,
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                    gap: 8
                  }}
                >
                  <div>
                    <div>
                      <strong>{item.item_name}</strong> × {item.quantity}
                    </div>
                    <small>
                      المحطة: {item.station_code} | الحالة: {item.status} | {item.elapsed_minutes} د
                    </small>
                    {item.note && <div><small>ملاحظة: {item.note}</small></div>}
                  </div>

                  <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                    {item.status === 'PENDING' && (
                      <button
                        disabled={busyItemId === item.item_id}
                        onClick={() => updateItemStatus(item.item_id, 'PREPARING')}
                      >
                        بدء التجهيز
                      </button>
                    )}
                    {item.status === 'PREPARING' && (
                      <button
                        disabled={busyItemId === item.item_id}
                        onClick={() => updateItemStatus(item.item_id, 'READY')}
                      >
                        جاهز
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
