import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { ordersApi } from '../../api';
import { errorMessage } from '../../api/client';
import { useToast } from '../../components/Toast';
import { CodeDisplay, Countdown, EmptyState, Spinner, StatusBadge } from '../../components/ui';
import { fmtDateTime, foodEmoji, money } from '../../utils';

export default function MyOrders() {
  const toast = useToast();
  const [orders, setOrders] = useState([]);
  const [loading, setLoading] = useState(true);
  const [tab, setTab] = useState('open');
  const [busyId, setBusyId] = useState(null);

  const load = useCallback(async () => {
    try {
      const res = await ordersApi.my();
      setOrders(res.orders || []);
    } catch (err) {
      toast(errorMessage(err), 'err');
    } finally {
      setLoading(false);
    }
  }, [toast]);

  useEffect(() => { load(); }, [load]);

  const cancel = async (o) => {
    if (!window.confirm('Cancel this order? The food goes back on sale.')) return;
    setBusyId(o._id);
    try {
      await ordersApi.cancel(o._id);
      toast('Order cancelled', 'ok');
    } catch (err) {
      toast(errorMessage(err), 'err');
    } finally {
      setBusyId(null);
      load();
    }
  };

  const open = orders.filter((o) => o.status === 'PLACED');
  const history = orders.filter((o) => o.status !== 'PLACED');
  const shown = tab === 'open' ? open : history;

  return (
    <div className="page" style={{ maxWidth: 720 }}>
      <div className="page-head"><h1>My orders</h1><p className="muted">Show the code at pickup and pay cash.</p></div>
      <div className="segmented mb">
        <button className={tab === 'open' ? 'active' : ''} onClick={() => setTab('open')}>Open ({open.length})</button>
        <button className={tab === 'history' ? 'active' : ''} onClick={() => setTab('history')}>History</button>
      </div>

      {loading ? <Spinner /> : shown.length === 0 ? (
        <EmptyState emoji="🛍️" title={tab === 'open' ? 'No open orders' : 'No past orders'}
          action={tab === 'open' && <Link to="/customer" className="btn">Find food</Link>} />
      ) : (
        <div className="stack">
          {shown.map((o) => (
            <div key={o._id} className="card stack">
              <div className="row between">
                <div className="row">
                  <span style={{ fontSize: '2rem' }}>{foodEmoji(o.listing)}</span>
                  <div>
                    <h3>{o.listing?.title || 'Order'}</h3>
                    <div className="small muted">{o.business?.organizationName || o.business?.name}</div>
                  </div>
                </div>
                <div className="row" style={{ gap: 6 }}>
                  {o.tier === 'RESCUE' && <span className="badge orange">Rescue</span>}
                  <StatusBadge status={o.status} />
                </div>
              </div>
              <div className="row between small">
                <span className="muted">{o.quantity} × {money(o.unitPrice)}</span>
                <b>{money(o.totalPrice)}</b>
              </div>
              {o.status === 'PLACED' && (
                <>
                  <CodeDisplay code={o.code} small />
                  <div className="row between small muted">
                    <span>Pick up before {fmtDateTime(o.listing?.pickupEnd)}</span>
                    <Countdown to={o.listing?.pickupEnd} />
                  </div>
                  <button className="btn danger sm" disabled={busyId === o._id} onClick={() => cancel(o)}>Cancel order</button>
                </>
              )}
              {o.status === 'PICKED_UP' && <div className="small muted">Picked up {fmtDateTime(o.pickedUpAt)}</div>}
              {o.status === 'CANCELLED' && <div className="small muted">Cancelled {fmtDateTime(o.cancelledAt)}</div>}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
