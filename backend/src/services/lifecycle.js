// The lifecycle engine: runs every minute and moves listings up the rescue ladder.
//   1. nudge     slow seller -> the advisor messages the business
//   2. rescue    DISCOUNT -> RESCUE: the price drops to the rescue price (default Rs 50)
//   3. donate    unsold food -> DONATION, only for businesses that signed the donation agreement
//   4. expire    closing time passed -> EXPIRED
// Every step claims a listing with ONE atomic update, so two server instances (or a manual
// trigger from the admin) can never process the same listing twice.
const Listing = require('../models/Listing');
const User = require('../models/User');
const advisor = require('./advisor');
const cascade = require('./cascade');
const { notify, notifyMany } = require('./notify');

const defaultRescuePrice = () => Number(process.env.RESCUE_PRICE_DEFAULT) || 50;
const escapeRegex = (s) => String(s).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

// `expire: false` is used when an admin fast-forwards the clock for a demo, so that
// simulating a future time never permanently expires real listings.
async function runLifecycle(now = new Date(), { expire = true } = {}) {
  const summary = { nudged: 0, rescued: 0, donated: 0, expired: 0 };
  const businesses = new Map(); // small per-run cache
  const getBusiness = async (id) => {
    const key = String(id);
    if (!businesses.has(key)) businesses.set(key, await User.findById(id));
    return businesses.get(key);
  };

  // ---- 1. nudges ----
  const nudgeDue = await Listing.find({
    type: 'DISCOUNT',
    status: 'ACTIVE',
    remainingQuantity: { $gt: 0 },
    nudgeAt: { $lte: now },
    nudgeSentAt: null,
    rescueAt: { $gt: now },
    pickupEnd: { $gt: now },
  }).select('_id');
  for (const { _id } of nudgeDue) {
    const l = await Listing.findOneAndUpdate(
      { _id, type: 'DISCOUNT', status: 'ACTIVE', remainingQuantity: { $gt: 0 }, nudgeSentAt: null },
      { nudgeSentAt: now },
      { new: true }
    );
    if (!l) continue; // someone else handled it
    const advice = await advisor.advise(l, now);
    if (advice.recommendation.action === 'KEEP' || advice.recommendation.action === 'NONE') continue;
    await notify(l.business, {
      type: 'NUDGE',
      title: 'Slow seller: act before it is wasted',
      message: advice.message,
      data: { listingId: l._id, recommendation: advice.recommendation, forecast: advice.forecast },
    });
    summary.nudged++;
  }

  // ---- 2. rescue price ----
  const rescueDue = await Listing.find({
    type: 'DISCOUNT',
    status: 'ACTIVE',
    remainingQuantity: { $gt: 0 },
    rescueAt: { $lte: now },
    pickupEnd: { $gt: now },
  });
  for (const due of rescueDue) {
    const rescuePrice = due.rescuePrice ?? defaultRescuePrice();
    const l = await Listing.findOneAndUpdate(
      { _id: due._id, type: 'DISCOUNT', status: 'ACTIVE', remainingQuantity: { $gt: 0 } },
      { $set: { type: 'RESCUE', rescueStartedAt: now }, $min: { discountedPrice: rescuePrice } }, // never raises a price
      { new: true }
    );
    if (!l) continue;
    summary.rescued++;
    const biz = await getBusiness(l.business);
    await notify(l.business, {
      type: 'RESCUE_STARTED',
      title: 'Rescue price started',
      message: `${l.title}: ${l.remainingQuantity} ${l.unit} left, now Rs ${l.discountedPrice} each for approved community members.`,
      data: { listingId: l._id },
    });
    if (biz && biz.city) {
      const members = await User.find({
        role: 'CUSTOMER',
        communityStatus: 'APPROVED',
        isActive: true,
        city: new RegExp(`^${escapeRegex(biz.city)}$`, 'i'),
      })
        .select('_id')
        .limit(100);
      await notifyMany(
        members.map((m) => m._id),
        {
          type: 'RESCUE_AVAILABLE',
          title: 'Food at the rescue price',
          message: `${l.remainingQuantity} ${l.unit} of ${l.title} at Rs ${l.discountedPrice} from ${biz.organizationName || biz.name}.`,
          data: { listingId: l._id },
        }
      );
    }
  }

  // ---- 3. automatic donation (only with the business's standing agreement) ----
  const donateDue = await Listing.find({
    type: { $in: ['DISCOUNT', 'RESCUE'] },
    status: 'ACTIVE',
    remainingQuantity: { $gt: 0 },
    autoDonate: true,
    donateAt: { $lte: now },
    $or: [{ foodExpiresAt: null }, { foodExpiresAt: { $gt: now } }], // never donate food that is already unsafe
  });
  for (const l of donateDue) {
    const biz = await getBusiness(l.business);
    // The agreement can be withdrawn at any time; the listing's own flag alone is not enough.
    if (!biz || !biz.isActive || !biz.donationAgreement || !biz.donationAgreement.autoDonate) continue;
    const done = await cascade.donateLeftovers(l._id, { auto: true });
    if (!done) continue;
    await cascade.announceDonation(done.donation, biz, {
      auto: true,
      sold: done.before.quantity - done.before.remainingQuantity,
    });
    summary.donated++;
  }

  // ---- 4. expire ----
  if (expire) {
    const expired = await Listing.updateMany({ status: 'ACTIVE', pickupEnd: { $lte: now } }, { status: 'EXPIRED' });
    summary.expired = expired.modifiedCount || 0;
  }

  return summary;
}

let timer = null;
let running = false;

function startLifecycle() {
  if (timer) return timer;
  const ms = (Number(process.env.LIFECYCLE_INTERVAL_SECONDS) || 60) * 1000;
  timer = setInterval(async () => {
    if (running) return; // never overlap two runs
    running = true;
    try {
      const s = await runLifecycle();
      if (s.nudged || s.rescued || s.donated || s.expired) console.log('[lifecycle]', JSON.stringify(s));
    } catch (err) {
      console.error('[lifecycle] run failed:', err.message);
    } finally {
      running = false;
    }
  }, ms);
  timer.unref();
  return timer;
}

function stopLifecycle() {
  if (timer) clearInterval(timer);
  timer = null;
}

module.exports = { runLifecycle, startLifecycle, stopLifecycle };
