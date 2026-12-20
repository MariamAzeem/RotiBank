import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { Search, Navigation } from 'lucide-react';
import { listingsApi } from '../../api';
import { errorMessage } from '../../api/client';
import { useAuth } from '../../auth/AuthContext';
import ListingCard from '../../components/ListingCard';
import { Countdown, EmptyState, Spinner, StatusBadge } from '../../components/ui';
import { discountPct, foodEmoji, money } from '../../utils';

export default function Marketplace() {
  const { user } = useAuth();
  const [listings, setListings] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [q, setQ] = useState('');
  const [category, setCategory] = useState('All');
  const [coords, setCoords] = useState(null);
  const [radius, setRadius] = useState(10);

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const params = coords ? { lat: coords.lat, lng: coords.lng, radiusKm: radius } : {};
      const res = await listingsApi.list(params);
      setListings(res.listings || []);
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setLoading(false);
    }
  }, [coords, radius]);

  useEffect(() => { load(); }, [load]);

  const nearMe = () => {
    if (coords) return setCoords(null);
    navigator.geolocation?.getCurrentPosition(
      (p) => setCoords({ lat: p.coords.latitude, lng: p.coords.longitude }),
      () => setError('Location permission was denied.')
    );
  };

  const categories = useMemo(() => ['All', ...new Set(listings.map((l) => l.category).filter(Boolean))], [listings]);
  const visible = useMemo(() => listings.filter((l) => {
    if (category !== 'All' && l.category !== category) return false;
    if (q && !`${l.title} ${l.business?.organizationName || ''}`.toLowerCase().includes(q.toLowerCase())) return false;
    return true;
  }), [listings, q, category]);

  // "Featured" row = the deepest discounts / community-price items.
  const featured = useMemo(
    () => [...listings]
      .sort((a, b) => (b.type === 'RESCUE') - (a.type === 'RESCUE')
        || discountPct(b.originalPrice, b.discountedPrice) - discountPct(a.originalPrice, a.discountedPrice))
      .slice(0, 4),
    [listings]
  );

  const status = user.communityStatus || 'NONE';

  return (
    <div className="page">
      <div className="row between page-head">
        <div>
          <p className="muted">Hello, {user.name?.split(' ')[0]} 👋</p>
          <h1>Food near you</h1>
        </div>
        <Link to="/customer/community" className="row" title="Community pricing status">
          <StatusBadge status={status} label={status === 'NONE' ? 'Community pricing' : `Community: ${status.toLowerCase()}`} />
        </Link>
      </div>

      <div className="row mb">
        <label className="search grow">
          <Search size={18} />
          <input placeholder="Search food or shop" value={q} onChange={(e) => setQ(e.target.value)} />
        </label>
        <button className={`icon-btn`} style={coords ? { background: 'var(--teal)', color: '#fff' } : {}} onClick={nearMe} title="Sort by distance">
          <Navigation size={18} />
        </button>
      </div>
      {coords && (
        <div className="row mb small muted">
          Within
          <select className="input" style={{ width: 90, padding: '6px 10px' }} value={radius} onChange={(e) => setRadius(Number(e.target.value))}>
            {[2, 5, 10, 25, 50].map((r) => <option key={r} value={r}>{r} km</option>)}
          </select>
        </div>
      )}

      {status !== 'APPROVED' && (
        <Link to="/customer/community" className="alert warn row mb" style={{ display: 'flex' }}>
          <span>🛟</span>
          <span>
            {status === 'PENDING' ? 'Your community pricing application is under review.' :
              status === 'REJECTED' ? 'Your community application was not approved. Tap to see details.' :
                'Struggling to afford meals? Apply for community pricing to unlock Rs 50 rescue meals.'}
          </span>
        </Link>
      )}

      {error && <div className="alert err mb">{error}</div>}
      {loading ? <Spinner /> : listings.length === 0 ? (
        <EmptyState emoji="🥐" title="Nothing on sale right now" text="New surplus food appears here as businesses list it." />
      ) : (
        <>
          {featured.length > 0 && (
            <>
              <div className="row between"><h2>Featured</h2></div>
              <div className="featured mb">
                {featured.map((l, i) => (
                  <Link key={l._id} to={`/customer/listings/${l._id}`} className={`fcard${i % 2 ? ' alt' : ''}`}>
                    <span className="big-emoji">{foodEmoji(l)}</span>
                    <h3>{l.title}</h3>
                    <div className="stack" style={{ gap: 8 }}>
                      <span className="pill">{l.business?.organizationName || 'Local business'}</span>
                      <div className="row between">
                        <b style={{ fontSize: '1.3rem' }}>{money(l.type === 'RESCUE' ? l.rescuePrice : l.discountedPrice)}</b>
                        <span className="pill"><Countdown to={l.pickupEnd} /></span>
                      </div>
                    </div>
                  </Link>
                ))}
              </div>
            </>
          )}

          <h2>Category</h2>
          <div className="chips mb">
            {categories.map((c) => (
              <button key={c} className={`chip${category === c ? ' active' : ''}`} onClick={() => setCategory(c)}>{c}</button>
            ))}
          </div>

          <h2 className="mb">{coords ? 'Nearest first' : 'Popular right now'}</h2>
          {visible.length === 0 ? (
            <EmptyState emoji="🔍" title="No matches" text="Try another search or category." />
          ) : (
            <div className="grid">
              {visible.map((l) => <ListingCard key={l._id} listing={l} to={`/customer/listings/${l._id}`} />)}
            </div>
          )}
        </>
      )}
    </div>
  );
}
