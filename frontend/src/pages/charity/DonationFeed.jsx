import { useCallback, useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { claimsApi, listingsApi } from '../../api';
import { errorMessage, errorStatus } from '../../api/client';
import ListingCard from '../../components/ListingCard';
import { useToast } from '../../components/Toast';
import { Countdown, EmptyState, Field, Modal, Spinner } from '../../components/ui';

export default function DonationFeed() {
  const toast = useToast();
  const navigate = useNavigate();
  const [listings, setListings] = useState([]);
  const [loading, setLoading] = useState(true);
  const [target, setTarget] = useState(null);
  const [qty, setQty] = useState(1);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    try {
      const res = await listingsApi.list();
      setListings(res.listings || []);
    } catch (err) {
      if (errorStatus(err) !== 401) toast(errorMessage(err), 'err');
    } finally {
      setLoading(false);
    }
  }, [toast]);

  // Poll every 25s so new donations appear without a refresh (no websockets in the API).
  useEffect(() => {
    load();
    const t = setInterval(load, 25000);
    return () => clearInterval(t);
  }, [load]);

  const openClaim = (l) => {
    setTarget(l);
    setQty(l.remainingQuantity ?? l.quantity);
    setError('');
  };

  const claim = async () => {
    setBusy(true);
    setError('');
    try {
      await claimsApi.create({ listingId: target._id, quantity: Number(qty) });
      toast('Claimed! Show the code at pickup.', 'ok');
      setTarget(null);
      navigate('/charity/claims');
    } catch (err) {
      setError(errorMessage(err));
      if (errorStatus(err) === 409) { toast(errorMessage(err), 'err'); setTarget(null); }
      load();
    } finally {
      setBusy(false);
    }
  };

  const max = target ? (target.remainingQuantity ?? target.quantity) : 1;

  return (
    <div className="page">
      <div className="page-head">
        <h1>Donation feed</h1>
        <p className="muted">Free food from local businesses. Updates every few seconds.</p>
      </div>
      {loading ? <Spinner /> : listings.length === 0 ? (
        <EmptyState emoji="🎁" title="No donations right now" text="New donations show up here automatically." />
      ) : (
        <div className="grid">
          {listings.map((l) => (
            <ListingCard key={l._id} listing={l}
              action={<button className="btn sm" onClick={() => openClaim(l)}>Claim</button>} />
          ))}
        </div>
      )}

      {target && (
        <Modal title={`Claim ${target.title}`} onClose={() => setTarget(null)}>
          <div className="stack">
            <p className="muted">
              {target.business?.organizationName} · {target.remainingQuantity ?? target.quantity} {target.unit || 'items'} left ·{' '}
              <Countdown to={target.pickupEnd} />
            </p>
            {error && <div className="alert err">{error}</div>}
            <Field label="How many do you want?" hint="You can claim part of a donation; the rest stays available for others.">
              <input className="input" type="number" min={1} max={max} value={qty}
                onChange={(e) => setQty(Math.max(1, Math.min(max, Number(e.target.value) || 1)))} />
            </Field>
            <button className="btn block" disabled={busy} onClick={claim}>{busy ? 'Claiming…' : 'Confirm claim'}</button>
          </div>
        </Modal>
      )}
    </div>
  );
}
