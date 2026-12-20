import { useCallback, useEffect, useState } from 'react';
import { adminApi } from '../../api';
import { errorMessage } from '../../api/client';
import { useToast } from '../../components/Toast';
import { EmptyState, Spinner, StatusBadge } from '../../components/ui';
import { fmtDateTime, money } from '../../utils';

const TYPES = ['', 'DISCOUNT', 'RESCUE', 'DONATION'];
const STATUSES = ['', 'ACTIVE', 'SOLD_OUT', 'CLOSED', 'EXPIRED'];

export default function AllListings() {
  const toast = useToast();
  const [tab, setTab] = useState('listings');
  const [type, setType] = useState('');
  const [status, setStatus] = useState('');
  const [rows, setRows] = useState([]);
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      if (tab === 'listings') {
        const params = {};
        if (type) params.type = type;
        if (status) params.status = status;
        setRows((await adminApi.listings(params)).listings || []);
      } else {
        setRows((await adminApi.claims(status)).claims || []);
      }
    } catch (err) {
      toast(errorMessage(err), 'err');
    } finally {
      setLoading(false);
    }
  }, [tab, type, status, toast]);
  useEffect(() => { load(); }, [load]);

  const label = (s) => (s ? s.replace('_', ' ').toLowerCase().replace(/^\w/, (c) => c.toUpperCase()) : 'All');

  return (
    <div className="page">
      <div className="page-head"><h1>Oversight</h1></div>
      <div className="segmented mb">
        <button className={tab === 'listings' ? 'active' : ''} onClick={() => { setTab('listings'); setStatus(''); }}>Listings</button>
        <button className={tab === 'claims' ? 'active' : ''} onClick={() => { setTab('claims'); setStatus(''); }}>Claims</button>
      </div>
      {tab === 'listings' && (
        <div className="chips">
          {TYPES.map((t) => <button key={t || 'all'} className={`chip${type === t ? ' active' : ''}`} onClick={() => setType(t)}>{label(t)}</button>)}
        </div>
      )}
      <div className="chips">
        {(tab === 'listings' ? STATUSES : ['', 'CLAIMED', 'PICKED_UP', 'CANCELLED']).map((s) => (
          <button key={s || 'all'} className={`chip${status === s ? ' active' : ''}`} onClick={() => setStatus(s)}>{label(s)}</button>
        ))}
      </div>

      {loading ? <Spinner /> : rows.length === 0 ? <EmptyState emoji="📭" title="Nothing found" /> : (
        <div className="card table-wrap">
          {tab === 'listings' ? (
            <table className="tbl">
              <thead><tr><th>Title</th><th>Business</th><th>Type</th><th>Left</th><th>Price</th><th>Status</th><th>Pickup ends</th></tr></thead>
              <tbody>
                {rows.map((l) => (
                  <tr key={l._id}>
                    <td><b>{l.title}</b></td>
                    <td>{l.business?.organizationName || l.business?.name || '—'}</td>
                    <td><StatusBadge status={l.type} /></td>
                    <td>{l.remainingQuantity}/{l.quantity}</td>
                    <td>{l.type === 'DONATION' ? 'Free' : money(l.type === 'RESCUE' ? l.rescuePrice : l.discountedPrice)}</td>
                    <td><StatusBadge status={l.status} /></td>
                    <td className="muted">{fmtDateTime(l.pickupEnd)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          ) : (
            <table className="tbl">
              <thead><tr><th>Item</th><th>Charity</th><th>Business</th><th>Qty</th><th>Status</th><th>Created</th></tr></thead>
              <tbody>
                {rows.map((c) => (
                  <tr key={c._id}>
                    <td><b>{c.listing?.title || '—'}</b></td>
                    <td>{c.charity?.organizationName || c.charity?.name || '—'}</td>
                    <td>{c.business?.organizationName || c.business?.name || '—'}</td>
                    <td>{c.quantity}</td>
                    <td><StatusBadge status={c.status} /></td>
                    <td className="muted">{fmtDateTime(c.createdAt)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      )}
    </div>
  );
}
