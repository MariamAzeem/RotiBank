import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Gift, Lightbulb, Pencil, X } from 'lucide-react';
import { listingsApi } from '../../api';
import { errorMessage } from '../../api/client';
import { useToast } from '../../components/Toast';
import { Countdown, EmptyState, Field, Modal, Spinner, StatusBadge } from '../../components/ui';
import { describeNextStep, fmtDateTime, foodEmoji, localInputToIso, money, toLocalInput } from '../../utils';

const REC_STYLE = {
  NONE: 'grey', KEEP: 'ok', LOWER_PRICE: 'orange', WAIT_FOR_RESCUE: 'orange', AUTO_DONATE_SOON: 'orange', DONATE_NOW: 'bad',
};

const label = (k) => String(k).replace(/([A-Z])/g, ' $1').replace(/_/g, ' ').toLowerCase().replace(/^\w/, (c) => c.toUpperCase());

// The backend returns { listingId, recommendation: { action, ... }, forecast: {...}, message }.
// Be tolerant: recommendation may also be a plain string.
function AdviceCard({ id }) {
  const [advice, setAdvice] = useState(null);
  const [error, setError] = useState('');
  useEffect(() => {
    listingsApi.advice(id).then((r) => setAdvice(r.advice || r)).catch((e) => setError(errorMessage(e)));
  }, [id]);

  if (error) return <div className="alert err small">{error}</div>;
  if (!advice) return <div className="small muted">Loading advice…</div>;

  const rec = advice.recommendation;
  const action = typeof rec === 'string' ? rec : rec?.action || 'NONE';
  const detail = rec && typeof rec === 'object' ? rec.message || rec.reason || rec.label : '';
  const forecast = advice.forecast && typeof advice.forecast === 'object'
    ? Object.entries(advice.forecast).filter(([, v]) => ['number', 'string'].includes(typeof v)).slice(0, 5)
    : [];

  return (
    <div className="alert info stack" style={{ gap: 6 }}>
      <div className="row">
        <Lightbulb size={16} />
        <span className={`badge ${REC_STYLE[action] || ''}`}>{String(action).replace(/_/g, ' ')}</span>
      </div>
      <div>{advice.message || detail || 'No advice yet for this listing.'}</div>
      {forecast.length > 0 && (
        <div className="small" style={{ opacity: 0.85 }}>
          {forecast.map(([k, v]) => <span key={k} style={{ marginRight: 14 }}>{label(k)}: <b>{typeof v === 'number' ? Math.round(v * 100) / 100 : v}</b></span>)}
        </div>
      )}
    </div>
  );
}

function EditModal({ listing, onClose, onSaved }) {
  const toast = useToast();
  const [f, setF] = useState({
    title: listing.title || '', description: listing.description || '', quantity: listing.quantity,
    originalPrice: listing.originalPrice ?? '', discountedPrice: listing.discountedPrice ?? '',
    pickupEnd: toLocalInput(listing.pickupEnd),
  });
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });
  const isDiscount = listing.type === 'DISCOUNT';

  const save = async (e) => {
    e.preventDefault();
    setBusy(true);
    setError('');
    try {
      const body = { title: f.title, description: f.description, quantity: Number(f.quantity), pickupEnd: localInputToIso(f.pickupEnd) };
      if (isDiscount) {
        if (f.originalPrice !== '') body.originalPrice = Number(f.originalPrice);
        if (f.discountedPrice !== '') body.discountedPrice = Number(f.discountedPrice);
      }
      await listingsApi.update(listing._id, body);
      toast('Listing updated', 'ok');
      onSaved();
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal title="Edit listing" onClose={onClose}>
      <form className="stack" onSubmit={save}>
        {error && <div className="alert err">{error}</div>}
        <Field label="Title"><input className="input" required value={f.title} onChange={set('title')} /></Field>
        <Field label="Description"><textarea className="input" value={f.description} onChange={set('description')} /></Field>
        <div className="form-grid two">
          <Field label="Quantity"><input className="input" type="number" min={1} value={f.quantity} onChange={set('quantity')} /></Field>
          <Field label="Pickup ends"><input className="input" type="datetime-local" value={f.pickupEnd} onChange={set('pickupEnd')} /></Field>
          {isDiscount && <Field label="Original price"><input className="input" type="number" min={0} value={f.originalPrice} onChange={set('originalPrice')} /></Field>}
          {isDiscount && <Field label="Discounted price"><input className="input" type="number" min={0} value={f.discountedPrice} onChange={set('discountedPrice')} /></Field>}
        </div>
        <button className="btn block" disabled={busy}>{busy ? 'Saving…' : 'Save changes'}</button>
      </form>
    </Modal>
  );
}

export default function MyListings() {
  const toast = useToast();
  const [listings, setListings] = useState([]);
  const [loading, setLoading] = useState(true);
  const [filter, setFilter] = useState('ACTIVE');
  const [editing, setEditing] = useState(null);
  const [adviceFor, setAdviceFor] = useState(null);
  const [busyId, setBusyId] = useState(null);

  const load = useCallback(async () => {
    try {
      const res = await listingsApi.mine();
      setListings(res.listings || []);
    } catch (err) {
      toast(errorMessage(err), 'err');
    } finally {
      setLoading(false);
    }
  }, [toast]);

  useEffect(() => { load(); }, [load]);

  const run = async (id, fn, okMsg) => {
    setBusyId(id);
    try {
      const res = await fn();
      toast(okMsg || res?.message || 'Done', 'ok');
    } catch (err) {
      toast(errorMessage(err), 'err');
    } finally {
      setBusyId(null);
      load();
    }
  };

  const close = (l) => window.confirm(`Close "${l.title}"? It will stop being available.`) && run(l._id, () => listingsApi.close(l._id), 'Listing closed');
  const donate = (l) => window.confirm(`Donate the remaining ${l.remainingQuantity} to charities?`) && run(l._id, () => listingsApi.donateRemaining(l._id));

  const FILTERS = ['ACTIVE', 'SOLD_OUT', 'EXPIRED', 'CLOSED', 'ALL'];
  const shown = filter === 'ALL' ? listings : listings.filter((l) => l.status === filter);

  return (
    <div className="page">
      <div className="row between page-head">
        <div><h1>My listings</h1><p className="muted">Every listing climbs the rescue ladder automatically.</p></div>
        <Link to="/business/new" className="btn sm">+ New</Link>
      </div>
      <div className="chips">
        {FILTERS.map((s) => (
          <button key={s} className={`chip${filter === s ? ' active' : ''}`} onClick={() => setFilter(s)}>
            {s === 'ALL' ? 'All' : s.replace('_', ' ').toLowerCase().replace(/^\w/, (c) => c.toUpperCase())}
          </button>
        ))}
      </div>

      {loading ? <Spinner /> : shown.length === 0 ? (
        <EmptyState emoji="📋" title="No listings here" action={<Link to="/business/new" className="btn">Add surplus food</Link>} />
      ) : (
        <div className="stack">
          {shown.map((l) => {
            const active = l.status === 'ACTIVE';
            const next = describeNextStep(l.nextStep);
            return (
              <div key={l._id} className="card stack">
                <div className="row between">
                  <div className="row">
                    <span style={{ fontSize: '2rem' }}>{foodEmoji(l)}</span>
                    <div>
                      <h3>{l.title}</h3>
                      <div className="small muted">
                        {l.remainingQuantity}/{l.quantity} left ·{' '}
                        {l.type === 'DONATION' ? 'Free donation' : l.type === 'RESCUE' ? `Rescue ${money(l.rescuePrice)}` : money(l.discountedPrice)}
                      </div>
                    </div>
                  </div>
                  <div className="row" style={{ gap: 6 }}>
                    <StatusBadge status={l.type} />
                    <StatusBadge status={l.status} />
                  </div>
                </div>

                <div className="meta">
                  <span>Pickup ends {fmtDateTime(l.pickupEnd)}{active && <> (<Countdown to={l.pickupEnd} />)</>}</span>
                  {l.autoDonate && <span className="badge ok">Auto-donate on</span>}
                  {l.autoDonated && <span className="badge ok">Auto-donated</span>}
                </div>
                {active && next && <div className="small"><b>Next:</b> {next}</div>}

                {active && l.suggestDonate && (
                  <div className="alert warn">Food is left and closing soon. Donate the remaining food?</div>
                )}
                {adviceFor === l._id && <AdviceCard id={l._id} />}

                {active && (
                  <div className="row wrap">
                    {l.type !== 'DONATION' && (
                      <button className="btn ghost sm" onClick={() => setAdviceFor(adviceFor === l._id ? null : l._id)}>
                        <Lightbulb size={15} /> Advice
                      </button>
                    )}
                    {l.type !== 'DONATION' && l.remainingQuantity > 0 && (
                      <button className={`btn sm${l.suggestDonate ? ' orange' : ' ghost'}`} disabled={busyId === l._id} onClick={() => donate(l)}>
                        <Gift size={15} /> Donate remaining
                      </button>
                    )}
                    <button className="btn ghost sm" onClick={() => setEditing(l)}><Pencil size={15} /> Edit</button>
                    <button className="btn danger sm" disabled={busyId === l._id} onClick={() => close(l)}><X size={15} /> Close</button>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      {editing && <EditModal listing={editing} onClose={() => setEditing(null)} onSaved={() => { setEditing(null); load(); }} />}
    </div>
  );
}
