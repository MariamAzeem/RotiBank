import { Link } from 'react-router-dom';
import { Clock, MapPin, Store } from 'lucide-react';
import { Countdown } from './ui';
import { discountPct, foodEmoji, money } from '../utils';

// Home-screen style card from the reference kit: tinted image block, tag, title, meta row.
export default function ListingCard({ listing: l, to, action }) {
  const isDonation = l.type === 'DONATION';
  const isRescue = l.type === 'RESCUE';
  const price = isRescue ? l.rescuePrice : l.discountedPrice;
  const pct = discountPct(l.originalPrice, price);
  const biz = l.business || {};

  const body = (
    <>
      <div className="lcard-img">
        <span>{foodEmoji(l)}</span>
        <span className="tag">
          {isDonation && <span className="badge ok">Free donation</span>}
          {isRescue && <span className="badge orange">Community price</span>}
          {!isDonation && !isRescue && pct > 0 && <span className="badge orange">{pct}% off</span>}
        </span>
        <span className="tag-r">
          <span className="badge navy">{l.remainingQuantity ?? l.quantity} left</span>
        </span>
      </div>
      <div className="lcard-body">
        <div className="lcard-title">{l.title}</div>
        <div className="meta">
          <span><Store size={14} /> {biz.organizationName || biz.name || 'Business'}</span>
          {l.distanceKm != null && <span><MapPin size={14} /> {Number(l.distanceKm).toFixed(1)} km</span>}
          <span><Clock size={14} /> <Countdown to={l.pickupEnd} /></span>
        </div>
        <div className="row between" style={{ marginTop: 'auto' }}>
          {isDonation ? (
            <span className="price free">Free</span>
          ) : (
            <span className="price">
              {money(price)}
              {l.originalPrice > price && <s>{money(l.originalPrice)}</s>}
            </span>
          )}
          {action}
        </div>
      </div>
    </>
  );

  return to ? <Link to={to} className="lcard">{body}</Link> : <div className="lcard">{body}</div>;
}
