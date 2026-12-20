import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { businessApi, listingsApi } from '../../api';
import { errorMessage } from '../../api/client';
import { useToast } from '../../components/Toast';
import { Field } from '../../components/ui';
import { CATEGORIES, inFuture, localInputToIso } from '../../utils';

export default function CreateListing() {
  const navigate = useNavigate();
  const toast = useToast();
  const [type, setType] = useState('DISCOUNT');
  const [signed, setSigned] = useState(false);
  const [coords, setCoords] = useState(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [f, setF] = useState({
    title: '', description: '', category: 'Bakery', quantity: 10, unit: 'item',
    originalPrice: '', discountedPrice: '',
    pickupEnd: inFuture(3),
    // price ladder
    rescuePrice: 50, nudgeAt: inFuture(1), rescueAt: inFuture(2), donateAt: inFuture(3), foodExpiresAt: inFuture(4),
    autoDonate: false,
  });

  useEffect(() => {
    businessApi.getAgreement()
      .then((r) => {
        const a = r.agreement || r;
        setSigned(!!a?.autoDonate);
        setF((cur) => ({ ...cur, autoDonate: !!a?.autoDonate }));
      })
      .catch(() => {});
  }, []);

  const set = (k) => (e) => setF({ ...f, [k]: e.target.type === 'checkbox' ? e.target.checked : e.target.value });

  const useLocation = () => {
    navigator.geolocation?.getCurrentPosition(
      (p) => { setCoords({ latitude: p.coords.latitude, longitude: p.coords.longitude }); toast('Location attached', 'ok'); },
      () => setError('Could not get your location.')
    );
  };

  const submit = async (e) => {
    e.preventDefault();
    setError('');

    const body = {
      title: f.title, type, quantity: Number(f.quantity), unit: f.unit || undefined,
      category: f.category, description: f.description || undefined,
      pickupEnd: localInputToIso(f.pickupEnd), ...(coords || {}),
    };

    if (type === 'DISCOUNT') {
      body.discountedPrice = Number(f.discountedPrice);
      if (f.originalPrice) body.originalPrice = Number(f.originalPrice);
      if (body.originalPrice && body.discountedPrice >= body.originalPrice) {
        return setError('The discounted price must be lower than the original price.');
      }
      const t = [f.nudgeAt, f.rescueAt, f.donateAt, f.foodExpiresAt].map((v) => (v ? new Date(v).getTime() : null));
      const times = t.filter((x) => x != null);
      if (times.some((x, i) => i > 0 && x < times[i - 1])) {
        return setError('Ladder times must be in order: nudge, rescue, donate, then food expires.');
      }
      body.rescuePrice = Number(f.rescuePrice);
      body.nudgeAt = localInputToIso(f.nudgeAt);
      body.rescueAt = localInputToIso(f.rescueAt);
      body.donateAt = localInputToIso(f.donateAt);
      body.foodExpiresAt = localInputToIso(f.foodExpiresAt);
      body.autoDonate = signed ? !!f.autoDonate : false;
    }

    setBusy(true);
    try {
      await listingsApi.create(body);
      toast(type === 'DONATION' ? 'Donation posted to charities' : 'Listing is live', 'ok');
      navigate('/business/listings');
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="page" style={{ maxWidth: 720 }}>
      <div className="page-head"><h1>Add surplus food</h1><p className="muted">Sell it at a discount, or donate it straight away.</p></div>

      <form className="stack" onSubmit={submit}>
        <div className="segmented">
          <button type="button" className={type === 'DISCOUNT' ? 'active' : ''} onClick={() => setType('DISCOUNT')}>Sell at discount</button>
          <button type="button" className={type === 'DONATION' ? 'active' : ''} onClick={() => setType('DONATION')}>Donate</button>
        </div>
        {type === 'DONATION' && <div className="alert info">Donations are visible only to verified charities, never to customers.</div>}
        {error && <div className="alert err">{error}</div>}

        <div className="card stack">
          <h2>What is it?</h2>
          <Field label="Title"><input className="input" required value={f.title} onChange={set('title')} placeholder="e.g. Butter croissants" /></Field>
          <Field label="Description (optional)"><textarea className="input" value={f.description} onChange={set('description')} /></Field>
          <div className="form-grid two">
            <Field label="Category">
              <select className="input" value={f.category} onChange={set('category')}>
                {CATEGORIES.map((c) => <option key={c}>{c}</option>)}
              </select>
            </Field>
            <Field label="Unit"><input className="input" value={f.unit} onChange={set('unit')} placeholder="item, loaf, box…" /></Field>
            <Field label="Quantity"><input className="input" type="number" min={1} required value={f.quantity} onChange={set('quantity')} /></Field>
            <Field label="Pickup ends"><input className="input" type="datetime-local" required value={f.pickupEnd} onChange={set('pickupEnd')} /></Field>
          </div>
          <button type="button" className="btn ghost sm" style={{ width: 'fit-content' }} onClick={useLocation}>
            📍 {coords ? 'Location attached' : 'Use my current location'}
          </button>
        </div>

        {type === 'DISCOUNT' && (
          <>
            <div className="card stack">
              <h2>Step 1 · Discount price</h2>
              <div className="form-grid two">
                <Field label="Original price (Rs)"><input className="input" type="number" min={0} value={f.originalPrice} onChange={set('originalPrice')} /></Field>
                <Field label="Discounted price (Rs)"><input className="input" type="number" min={0} required value={f.discountedPrice} onChange={set('discountedPrice')} /></Field>
              </div>
            </div>

            <div className="card stack">
              <h2>Steps 2 &amp; 3 · Rescue ladder</h2>
              <p className="small muted">If food is still unsold, Roti Bank drops the price for community members, then donates it for free.</p>
              <Field label="Rescue price (Rs)" hint="Community members pay this. Default Rs 50.">
                <input className="input" type="number" min={0} value={f.rescuePrice} onChange={set('rescuePrice')} />
              </Field>
              <div className="form-grid two">
                <Field label="Nudge me at" hint="We remind you to decide"><input className="input" type="datetime-local" value={f.nudgeAt} onChange={set('nudgeAt')} /></Field>
                <Field label="Rescue pricing starts"><input className="input" type="datetime-local" value={f.rescueAt} onChange={set('rescueAt')} /></Field>
                <Field label="Donate to charities at"><input className="input" type="datetime-local" value={f.donateAt} onChange={set('donateAt')} /></Field>
                <Field label="Food expires at"><input className="input" type="datetime-local" value={f.foodExpiresAt} onChange={set('foodExpiresAt')} /></Field>
              </div>
              <label className="check">
                <input type="checkbox" checked={signed && f.autoDonate} disabled={!signed} onChange={set('autoDonate')} />
                <span>
                  Automatically donate leftovers at the donate time
                  {!signed && <> — <Link to="/business/agreement"><b>sign the donation agreement</b></Link> to enable this</>}
                </span>
              </label>
            </div>
          </>
        )}

        <button className="btn block" disabled={busy}>{busy ? 'Publishing…' : type === 'DONATION' ? 'Post donation' : 'Publish listing'}</button>
      </form>
    </div>
  );
}
