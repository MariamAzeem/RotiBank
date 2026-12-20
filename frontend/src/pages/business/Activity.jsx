import { useCallback, useEffect, useState } from 'react';
import { claimsApi, ordersApi } from '../../api';
import { errorMessage } from '../../api/client';
import { useToast } from '../../components/Toast';
import { EmptyState, Spinner, StatusBadge } from '../../components/ui';
import { fmtDateTime, money } from '../../utils';

// No pickup code column here on purpose (guide: business never sees codes).
export default function Activity() {
  const toast = useToast();
  const [tab, setTab] = useState('orders');
  const [status, setStatus] = useState('');
  const [rows, setRows] = useState([]);
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const params = status ? { status } : {};
      if (tab === 'orders') setRows((await ordersApi.business(params)).orders || []);
      else setRows((await claimsApi.business(params)).claims || []);
    } catch (err) {
      toast(errorMessage(err), 'err');
    } finally {
      setLoading(false);
    }
  }, [tab, status, toast]);

  useEffect(() => { load(); }, [load]);

  const statuses = tab === 'orders' ? ['PLACED', 'PICKED_UP', 'CANCELLED'] : ['CLAIMED', 'PICKED_UP', 'CANCELLED'];

  return (
    <div className="page">
      <div className="page-head"><h1>Activity</h1><p className="muted">Orders and charity claims on your food.</p></div>
      <div className="segmented mb">
        <button className={tab === 'orders' ? 'active' : ''} onClick={() => { setTab('orders'); setStatus(''); }}>Customer orders</button>
        <button className={tab === 'claims' ? 'active' : ''} onClick={() => { setTab('claims'); setStatus(''); }}>Charity claims</button>
      </div>
      <div className="chips">
        <button className={`chip${!status ? ' active' : ''}`} onClick={() => setStatus('')}>All</button>
        {statuses.map((s) => (
          <button key={s} className={`chip${status === s ? ' active' : ''}`} onClick={() => setStatus(s)}>
            {s.replace('_', ' ').toLowerCase().replace(/^\w/, (c) => c.toUpperCase())}
          </button>
        ))}
      </div>

      {loading ? <Spinner /> : rows.length === 0 ? (
        <EmptyState emoji="📭" title="Nothing here yet" />
      ) : (
        <div className="card table-wrap">
          <table className="tbl">
            <thead>
              <tr>
                <th>Item</th><th>{tab === 'orders' ? 'Customer' : 'Charity'}</th><th>Qty</th>
                {tab === 'orders' && <th>Total</th>}<th>Status</th><th>When</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => {
                const who = tab === 'orders' ? r.customer : r.charity;
                return (
                  <tr key={r._id}>
                    <td><b>{r.listing?.title || '—'}</b>{r.tier === 'RESCUE' && <> <span className="badge orange">Rescue</span></>}</td>
                    <td>{who?.organizationName || who?.name || '—'}</td>
                    <td>{r.quantity}</td>
                    {tab === 'orders' && <td>{money(r.totalPrice)}</td>}
                    <td><StatusBadge status={r.status} /></td>
                    <td className="muted">{fmtDateTime(r.pickedUpAt || r.cancelledAt || r.createdAt)}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
