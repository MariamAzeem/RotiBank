import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { claimsApi } from '../../api';
import { errorMessage } from '../../api/client';
import { useToast } from '../../components/Toast';
import { CodeDisplay, Countdown, EmptyState, Spinner, StatusBadge } from '../../components/ui';
import { fmtDateTime, foodEmoji } from '../../utils';

export default function MyClaims() {
  const toast = useToast();
  const [claims, setClaims] = useState([]);
  const [loading, setLoading] = useState(true);
  const [tab, setTab] = useState('open');

  const load = useCallback(async () => {
    try {
      const res = await claimsApi.my();
      setClaims(res.claims || []);
    } catch (err) {
      toast(errorMessage(err), 'err');
    } finally {
      setLoading(false);
    }
  }, [toast]);

  useEffect(() => { load(); }, [load]);

  const cancel = async (c) => {
    if (!window.confirm('Cancel this claim? The food becomes available to other charities.')) return;
    try {
      await claimsApi.cancel(c._id);
      toast('Claim cancelled', 'ok');
    } catch (err) {
      toast(errorMessage(err), 'err');
    } finally {
      load();
    }
  };

  const open = claims.filter((c) => c.status === 'CLAIMED');
  const history = claims.filter((c) => c.status !== 'CLAIMED');
  const shown = tab === 'open' ? open : history;

  return (
    <div className="page" style={{ maxWidth: 720 }}>
      <div className="page-head"><h1>My claims</h1><p className="muted">Show the big code to the business when you collect.</p></div>
      <div className="segmented mb">
        <button className={tab === 'open' ? 'active' : ''} onClick={() => setTab('open')}>To collect ({open.length})</button>
        <button className={tab === 'history' ? 'active' : ''} onClick={() => setTab('history')}>History</button>
      </div>

      {loading ? <Spinner /> : shown.length === 0 ? (
        <EmptyState emoji="📦" title={tab === 'open' ? 'Nothing to collect' : 'No history yet'}
          action={tab === 'open' && <Link to="/charity" className="btn">See donations</Link>} />
      ) : (
        <div className="stack">
          {shown.map((c) => (
            <div key={c._id} className="card stack">
              <div className="row between">
                <div className="row">
                  <span style={{ fontSize: '2rem' }}>{foodEmoji(c.listing)}</span>
                  <div>
                    <h3>{c.listing?.title || 'Donation'}</h3>
                    <div className="small muted">{c.business?.organizationName || c.business?.name} · {c.quantity} {c.listing?.unit || 'items'}</div>
                  </div>
                </div>
                <StatusBadge status={c.status} />
              </div>
              {c.status === 'CLAIMED' && (
                <>
                  <CodeDisplay code={c.code} />
                  <div className="row between small muted">
                    <span>{c.business?.address || c.listing?.address || ''}</span>
                    <span>Collect before {fmtDateTime(c.listing?.pickupEnd)} · <Countdown to={c.listing?.pickupEnd} /></span>
                  </div>
                  <button className="btn danger sm" onClick={() => cancel(c)}>Cancel claim</button>
                </>
              )}
              {c.status === 'PICKED_UP' && <div className="small muted">Collected {fmtDateTime(c.pickedUpAt)}</div>}
              {c.status === 'CANCELLED' && <div className="small muted">Cancelled {fmtDateTime(c.cancelledAt)}</div>}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
