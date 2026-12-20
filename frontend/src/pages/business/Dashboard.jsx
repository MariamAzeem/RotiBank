import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Activity, Gift, LifeBuoy, PackageCheck, ShoppingBag, Store, Wallet, XCircle } from 'lucide-react';
import { businessApi, listingsApi } from '../../api';
import { errorMessage } from '../../api/client';
import { useAuth } from '../../auth/AuthContext';
import { useToast } from '../../components/Toast';
import { Countdown, Kpi, Spinner } from '../../components/ui';
import { money } from '../../utils';

export default function Dashboard() {
  const { user } = useAuth();
  const toast = useToast();
  const [stats, setStats] = useState(null);
  const [listings, setListings] = useState([]);
  const [agreement, setAgreement] = useState(null);
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState(null);

  const load = useCallback(async () => {
    try {
      const [s, l, a] = await Promise.all([
        businessApi.stats(),
        listingsApi.mine(),
        businessApi.getAgreement().catch(() => null),
      ]);
      setStats(s.stats);
      setListings(l.listings || []);
      setAgreement(a?.agreement || a);
    } catch (err) {
      toast(errorMessage(err), 'err');
    } finally {
      setLoading(false);
    }
  }, [toast]);

  useEffect(() => { load(); }, [load]);

  const donate = async (l) => {
    if (!window.confirm(`Donate the remaining ${l.remainingQuantity} of "${l.title}" to charities?`)) return;
    setBusyId(l._id);
    try {
      const res = await listingsApi.donateRemaining(l._id);
      toast(res.message || `Donated ${res.donated ?? ''} items`, 'ok');
    } catch (err) {
      toast(errorMessage(err), 'err');
    } finally {
      setBusyId(null);
      load();
    }
  };

  if (loading) return <Spinner full />;
  const suggestions = listings.filter((l) => l.suggestDonate);
  const s = stats || {};

  return (
    <div className="page">
      <div className="page-head">
        <p className="muted">Welcome back</p>
        <h1>{user.organizationName || user.name}</h1>
      </div>

      {agreement && !agreement.autoDonate && (
        <Link to="/business/agreement" className="alert warn row mb" style={{ display: 'flex' }}>
          <span>📝</span>
          <span>Sign the donation agreement so unsold food can be automatically donated instead of wasted. <b>Review →</b></span>
        </Link>
      )}

      {suggestions.length > 0 && (
        <div className="stack mb">
          <h2>Donate the leftovers?</h2>
          {suggestions.map((l) => (
            <div key={l._id} className="card row between wrap" style={{ background: 'linear-gradient(135deg, var(--orange-soft), #fff)' }}>
              <div>
                <h3>{l.title}</h3>
                <p className="small muted">{l.remainingQuantity} left · closes <Countdown to={l.pickupEnd} /></p>
              </div>
              <button className="btn orange sm" disabled={busyId === l._id} onClick={() => donate(l)}>
                <Gift size={16} /> Donate remaining
              </button>
            </div>
          ))}
        </div>
      )}

      <h2 className="mb">Your impact</h2>
      <div className="grid tiles mb">
        <Kpi icon={Store} value={s.activeListings ?? 0} label="Active listings" />
        <Kpi icon={ShoppingBag} value={s.itemsSold ?? 0} label="Items sold" />
        <Kpi icon={Wallet} value={money(s.revenue)} label="Revenue" tone="orange" />
        <Kpi icon={Gift} value={s.itemsDonated ?? 0} label="Items donated" tone="navy" />
        <Kpi icon={LifeBuoy} value={s.itemsRescued ?? 0} label="Items rescued" />
        <Kpi icon={XCircle} value={s.itemsUnrescued ?? 0} label="Not rescued" tone="orange" />
        <Kpi icon={PackageCheck} value={s.ordersPickedUp ?? 0} label="Orders picked up" tone="navy" />
        <Kpi icon={Activity} value={s.donationsPickedUp ?? 0} label="Donations picked up" />
      </div>

      <div className="row wrap">
        <Link to="/business/new" className="btn">+ Add surplus food</Link>
        <Link to="/business/pickup" className="btn navy">Verify a pickup code</Link>
        <Link to="/business/listings" className="btn ghost">My listings</Link>
      </div>
    </div>
  );
}
