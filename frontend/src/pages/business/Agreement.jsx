import { useCallback, useEffect, useState } from 'react';
import { businessApi } from '../../api';
import { errorMessage } from '../../api/client';
import { useToast } from '../../components/Toast';
import { Spinner } from '../../components/ui';
import { fmtDateTime } from '../../utils';

export default function Agreement() {
  const toast = useToast();
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [agree, setAgree] = useState(false);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    try {
      setData(await businessApi.getAgreement());
    } catch (err) {
      toast(errorMessage(err), 'err');
    } finally {
      setLoading(false);
    }
  }, [toast]);
  useEffect(() => { load(); }, [load]);

  const update = async (autoDonate) => {
    if (!autoDonate && !window.confirm('Withdraw the agreement? Automatic donation stops for all your open listings.')) return;
    setBusy(true);
    try {
      await businessApi.putAgreement(autoDonate);
      toast(autoDonate ? 'Agreement signed. Thank you!' : 'Agreement withdrawn', 'ok');
      setAgree(false);
      await load();
    } catch (err) {
      toast(errorMessage(err), 'err');
    } finally {
      setBusy(false);
    }
  };

  if (loading) return <Spinner full />;
  const a = data?.agreement || data || {};
  const terms = data?.terms || a.terms;
  const signed = !!a.autoDonate;

  return (
    <div className="page" style={{ maxWidth: 700 }}>
      <div className="page-head">
        <h1>Donation agreement</h1>
        <p className="muted">Let Roti Bank donate your unsold food instead of letting it go to waste.</p>
      </div>

      <div className="card stack">
        <div className="row between">
          <h2>Status</h2>
          <span className={`badge ${signed ? 'ok' : 'orange'}`}>{signed ? 'Signed' : 'Not signed'}</span>
        </div>
        {signed && (
          <p className="small muted">
            Accepted {a.acceptedAt ? fmtDateTime(a.acceptedAt) : ''}{a.version ? ` · version ${a.version}` : ''}
          </p>
        )}
        <div className="card flat" style={{ background: 'var(--bg)', whiteSpace: 'pre-wrap' }}>
          {terms || 'By signing, you allow Roti Bank to automatically convert unsold food on your listings into free donations for verified charities once the donate time is reached.'}
        </div>

        {!signed ? (
          <>
            <label className="check">
              <input type="checkbox" checked={agree} onChange={(e) => setAgree(e.target.checked)} />
              <span>I have read the terms and agree to automatic donation of unsold food.</span>
            </label>
            <button className="btn block" disabled={!agree || busy} onClick={() => update(true)}>{busy ? 'Signing…' : 'Sign agreement'}</button>
          </>
        ) : (
          <button className="btn danger block" disabled={busy} onClick={() => update(false)}>Withdraw agreement</button>
        )}
      </div>
    </div>
  );
}
