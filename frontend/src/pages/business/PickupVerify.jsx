import { useState } from 'react';
import { pickupApi } from '../../api';
import { errorMessage, errorStatus } from '../../api/client';
import { Field, StatusBadge } from '../../components/ui';
import { money } from '../../utils';

// The business never sees codes — the customer/charity shows theirs and the business types it here.
export default function PickupVerify() {
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState(null);
  const [error, setError] = useState('');

  const submit = async (e) => {
    e.preventDefault();
    setBusy(true);
    setError('');
    setResult(null);
    try {
      const res = await pickupApi.verify(code.replace('#', '').trim());
      setResult(res);
      setCode('');
    } catch (err) {
      setError(errorStatus(err) === 404 ? 'That code is wrong or has already been used.' : errorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  const item = result && (result.claim || result.order);

  return (
    <div className="page" style={{ maxWidth: 480 }}>
      <div className="page-head center">
        <h1>Verify pickup</h1>
        <p className="muted">Ask the customer or charity for their 4-digit code and type it below.</p>
      </div>
      <form className="card stack" onSubmit={submit}>
        <Field label="Pickup code">
          <input className="input code-input" inputMode="numeric" maxLength={5} placeholder="0000" autoFocus
            value={code} onChange={(e) => setCode(e.target.value.replace(/[^0-9#]/g, ''))} />
        </Field>
        {error && <div className="alert err">{error}</div>}
        <button className="btn navy block" disabled={busy || code.replace('#', '').length < 4}>{busy ? 'Checking…' : 'Verify & hand over'}</button>
      </form>

      {result && (
        <div className="card stack mt center" style={{ marginTop: 18 }}>
          <div style={{ fontSize: '3rem' }}>✅</div>
          <h2>{result.message || 'Pickup verified'}</h2>
          <div className="row" style={{ justifyContent: 'center' }}>
            <StatusBadge status={result.kind === 'CLAIM' ? 'DONATION' : 'DISCOUNT'} label={result.kind === 'CLAIM' ? 'Charity claim' : 'Customer order'} />
          </div>
          {item && (
            <p className="muted">
              {item.quantity} × {item.listing?.title || 'item'}
              {item.totalPrice != null && <> · collect {money(item.totalPrice)} cash</>}
            </p>
          )}
        </div>
      )}
    </div>
  );
}
