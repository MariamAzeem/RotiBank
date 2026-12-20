import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { publicApi } from '../api';

// The guide lists the counters (meals rescued, auto-donated, donated, partners) but not exact key
// names, so try a few likely ones.
const pick = (obj, keys) => {
  for (const k of keys) if (obj?.[k] != null) return obj[k];
  return 0;
};

export default function Landing() {
  const [impact, setImpact] = useState(null);

  useEffect(() => {
    publicApi.impact().then((r) => setImpact(r.impact || r)).catch(() => setImpact(null));
  }, []);

  const counters = [
    { label: 'Meals rescued', value: pick(impact, ['mealsRescued', 'rescued', 'itemsRescued']) },
    { label: 'Auto-donated', value: pick(impact, ['autoDonated', 'mealsAutoDonated', 'itemsAutoDonated']) },
    { label: 'Meals donated', value: pick(impact, ['donated', 'mealsDonated', 'itemsDonated']) },
    { label: 'Partners', value: pick(impact, ['partners', 'partnerCount']) },
  ];

  return (
    <div>
      <header className="topbar">
        <div className="topbar-inner">
          <div className="brand"><span className="brand-mark">🍞</span> Roti Bank</div>
          <div className="grow" />
          <Link to="/login" className="btn ghost sm">Log in</Link>
          <Link to="/register" className="btn sm">Join</Link>
        </div>
      </header>

      <section className="landing-hero">
        <div className="stack" style={{ gap: 22 }}>
          <span className="badge orange" style={{ width: 'fit-content' }}>Surplus food marketplace</span>
          <h1>
            Good food <span className="t">saved today</span> feeds someone <span className="o">tomorrow.</span>
          </h1>
          <p className="muted" style={{ fontSize: '1.1rem', maxWidth: 520 }}>
            Bakeries, kitchens and shops list what is left. Customers buy it at a discount. Whatever is still
            unsold is rescued for the community, then donated to verified charities.
          </p>
          <div className="row wrap">
            <Link to="/register" className="btn">Get started</Link>
            <Link to="/login" className="btn ghost">I have an account</Link>
          </div>
        </div>
        <div className="phone">
          <div className="mini"><span className="em">🥐</span><div><b>Butter croissants</b><div className="muted small">Rs 120 · 6 left · 1h 20m</div></div></div>
          <div className="mini"><span className="em">🍛</span><div><b>Chicken biryani</b><div className="muted small">Community price Rs 50</div></div></div>
          <div className="mini"><span className="em">🍞</span><div><b>Fresh bread · Hope Shelter</b><div className="muted small">Free donation · claimed</div></div></div>
        </div>
      </section>

      <section className="counters">
        {counters.map((c) => (
          <div key={c.label} className="counter"><b>{Number(c.value).toLocaleString()}</b><span>{c.label}</span></div>
        ))}
      </section>

      <section className="section">
        <h2 className="mb">The rescue ladder</h2>
      </section>
      <section className="ladder">
        <div className="card">
          <div className="step-no">1</div>
          <h3>Discount</h3>
          <p className="muted">Any customer can buy surplus food at a price the business sets.</p>
        </div>
        <div className="card">
          <div className="step-no" style={{ background: 'var(--orange)' }}>2</div>
          <h3>Rescue</h3>
          <p className="muted">Still unsold? It drops to a community price, open to approved community members.</p>
        </div>
        <div className="card">
          <div className="step-no" style={{ background: 'var(--navy)' }}>3</div>
          <h3>Donate</h3>
          <p className="muted">Last step: free for verified charities, if the business signed the donation agreement.</p>
        </div>
      </section>
      <p className="center muted small" style={{ padding: 40 }}>Roti Bank · nothing good goes to waste</p>
    </div>
  );
}
