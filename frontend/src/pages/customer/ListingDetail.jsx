import { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { ArrowLeft, Clock, MapPin, Package, Tag, Phone, Store } from 'lucide-react';
import { listingsApi, ordersApi } from '../../api';
import { errorMessage, errorStatus } from '../../api/client';
import { useToast } from '../../components/Toast';
import { CodeDisplay, Countdown, EmptyState, Spinner } from '../../components/ui';
import { discountPct, fmtDateTime, foodEmoji, money } from '../../utils';

export default function ListingDetail() {
  const { id } = useParams();
  const navigate = useNavigate();
  const toast = useToast();
  const [listing, setListing] = useState(null);
  const [loading, setLoading] = useState(true);
  const [notFound, setNotFound] = useState(false);
  const [tab, setTab] = useState('details');
  const [qty, setQty] = useState(1);
  const [busy, setBusy] = useState(false);
  const [order, setOrder] = useState(null);
  const [error, setError] = useState('');
  const [needsCommunity, setNeedsCommunity] = useState(false);

  const load = useCallback(async () => {
    try {
      const res = await listingsApi.get(id);
      setListing(res.listing);
      setNotFound(false);
    } catch (err) {
      if (errorStatus(err) === 404) setNotFound(true);
      else setError(errorMessage(err));
    } finally {
      setLoading(false);
    }
  }, [id]);

  useEffect(() => { load(); }, [load]);

  if (loading) return <Spinner full />;
  if (notFound || !listing) {
    return (
      <div className="page">
        <EmptyState emoji="🫥" title="Listing not found" text="It may have sold out, expired or been closed."
          action={<Link to="/customer" className="btn">Back to food</Link>} />
      </div>
    );
  }

  const isRescue = listing.type === 'RESCUE';
  const price = isRescue ? listing.rescuePrice : listing.discountedPrice;
  const left = listing.remainingQuantity ?? listing.quantity;
  const maxQty = Math.max(1, isRescue ? Math.min(3, left) : left);
  const pct = discountPct(listing.originalPrice, price);
  const biz = listing.business || {};
  const over = new Date(listing.pickupEnd) < new Date() || listing.status !== 'ACTIVE' || left < 1;

  const buy = async () => {
    setBusy(true);
    setError('');
    setNeedsCommunity(false);
    try {
      const res = await ordersApi.create({ listingId: listing._id, quantity: qty });
      setOrder(res.order);
      toast(res.message || 'Order placed!', 'ok');
      load();
    } catch (err) {
      const status = errorStatus(err);
      setError(errorMessage(err));
      if (status === 403 && isRescue) setNeedsCommunity(true);
      if (status === 409) { toast(errorMessage(err), 'err'); await load(); setQty(1); }
    } finally {
      setBusy(false);
    }
  };

  // ----- success view: show the pickup code big -----
  if (order) {
    return (
      <div className="page" style={{ maxWidth: 520 }}>
        <div className="card stack center" style={{ gap: 18 }}>
          <div style={{ fontSize: '3.5rem' }}>🎉</div>
          <h1>Order placed</h1>
          <p className="muted">Show this code at {biz.organizationName || 'the shop'} and pay cash at pickup.</p>
          <CodeDisplay code={order.code} />
          <div className="row between"><span className="muted">Total</span><b>{money(order.totalPrice)}</b></div>
          <div className="row between"><span className="muted">Pick up before</span><b>{fmtDateTime(listing.pickupEnd)}</b></div>
          <Link to="/customer/orders" className="btn block">View my orders</Link>
          <Link to="/customer" className="btn ghost block">Keep browsing</Link>
        </div>
      </div>
    );
  }

  return (
    <>
      <div className="hero">
        <button className="icon-btn back" onClick={() => navigate(-1)} aria-label="Back"><ArrowLeft size={20} /></button>
        <span>{foodEmoji(listing)}</span>
      </div>
      <div className="sheet">
        <div className="row between">
          <h1 style={{ fontSize: '1.6rem' }}>{listing.title}</h1>
          <span className="badge"><Clock size={13} /> <Countdown to={listing.pickupEnd} /></span>
        </div>
        <div className="row mt" style={{ marginTop: 10 }}>
          {isRescue && <span className="badge orange">Community price</span>}
          {pct > 0 && <span className="badge orange">{pct}% off</span>}
          {listing.category && <span className="badge grey">{listing.category}</span>}
        </div>

        <div className="stat-tiles">
          <div className="stat-tile"><div className="stat-ico"><Tag size={18} /></div><div><b>{money(price)}</b><span>per {listing.unit || 'item'}{listing.originalPrice > price ? ` · was ${money(listing.originalPrice)}` : ''}</span></div></div>
          <div className="stat-tile"><div className="stat-ico"><Package size={18} /></div><div><b>{left}</b><span>left in stock</span></div></div>
          <div className="stat-tile"><div className="stat-ico"><Clock size={18} /></div><div><b>{fmtDateTime(listing.pickupEnd)}</b><span>pickup until</span></div></div>
          <div className="stat-tile"><div className="stat-ico"><MapPin size={18} /></div><div><b>{listing.distanceKm != null ? `${Number(listing.distanceKm).toFixed(1)} km` : (listing.city || biz.city || 'Nearby')}</b><span>distance</span></div></div>
        </div>

        <div className="segmented mb">
          <button className={tab === 'details' ? 'active' : ''} onClick={() => setTab('details')}>Details</button>
          <button className={tab === 'pickup' ? 'active' : ''} onClick={() => setTab('pickup')}>Pickup</button>
        </div>

        {tab === 'details' ? (
          <p className="muted" style={{ minHeight: 60 }}>{listing.description || 'No description provided.'}</p>
        ) : (
          <div className="stack" style={{ gap: 10 }}>
            <div className="row"><Store size={18} /> <b>{biz.organizationName || biz.name}</b></div>
            <div className="row muted"><MapPin size={16} /> {listing.address || biz.address || '—'}{(listing.city || biz.city) ? `, ${listing.city || biz.city}` : ''}</div>
            {biz.phone && <div className="row muted"><Phone size={16} /> {biz.phone}</div>}
            <div className="alert info">Cash at pickup — there is no online payment. You will get a 4-digit code to show the shop.</div>
          </div>
        )}

        {error && <div className="alert err mt" style={{ marginTop: 14 }}>{error}</div>}
        {needsCommunity && (
          <div className="alert warn" style={{ marginTop: 10 }}>
            Rescue prices are for approved community members. <Link to="/customer/community"><b>Apply for community pricing →</b></Link>
          </div>
        )}

        <div className="row between" style={{ marginTop: 22 }}>
          <div className="stepper">
            <button onClick={() => setQty((q) => Math.max(1, q - 1))} disabled={qty <= 1 || over}>−</button>
            <b>{qty}</b>
            <button onClick={() => setQty((q) => Math.min(maxQty, q + 1))} disabled={qty >= maxQty || over}>+</button>
          </div>
          <button className="btn navy grow" disabled={busy || over} onClick={buy}>
            {over ? 'Unavailable' : busy ? 'Placing…' : `Reserve · ${money(price * qty)}`}
          </button>
        </div>
        {isRescue && <p className="small muted" style={{ marginTop: 10 }}>Rescue orders: max 3 items per order and 2 open orders at a time.</p>}
      </div>
    </>
  );
}
