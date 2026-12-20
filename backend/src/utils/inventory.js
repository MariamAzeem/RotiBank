const Listing = require('../models/Listing');
const Claim = require('../models/Claim');
const Order = require('../models/Order');
const AppError = require('./AppError');

// Reserve `qty` units of a listing ATOMICALLY.
// The conditions and the decrement happen in ONE database operation, so two people
// grabbing the last items at the same moment can never both succeed.
// `types` = the listing types this caller may take from, e.g. 'DONATION' or ['DISCOUNT', 'RESCUE'].
async function reserveStock(listingId, qty, types) {
  const allowed = Array.isArray(types) ? types : [types];
  const listing = await Listing.findOneAndUpdate(
    {
      _id: listingId,
      type: { $in: allowed },
      status: 'ACTIVE',
      pickupEnd: { $gt: new Date() },
      remainingQuantity: { $gte: qty },
    },
    { $inc: { remainingQuantity: -qty } },
    { new: true }
  );

  if (!listing) {
    // Work out a helpful reason for the failure
    const existing = await Listing.findById(listingId);
    if (!existing) throw new AppError('Listing not found', 404);
    if (!allowed.includes(existing.type)) {
      if (existing.type === 'RESCUE') {
        throw new AppError(
          'Rescue-price food is for approved community members. Apply with POST /api/auth/community-application',
          403
        );
      }
      throw new AppError(allowed.includes('DONATION') ? 'This listing is not a donation' : 'This listing is not for sale', 400);
    }
    if (existing.status !== 'ACTIVE' || existing.pickupEnd <= new Date()) {
      throw new AppError('This listing is no longer available', 409);
    }
    throw new AppError(`Only ${existing.remainingQuantity} left, you asked for ${qty}`, 409);
  }

  if (listing.remainingQuantity === 0) {
    await Listing.updateOne({ _id: listing._id, remainingQuantity: 0, status: 'ACTIVE' }, { status: 'SOLD_OUT' });
    listing.status = 'SOLD_OUT';
  }
  return listing;
}

// Give units back (cancelled claim/order). Does nothing for CLOSED or EXPIRED listings,
// e.g. one that was already converted into a donation.
async function releaseStock(listingId, qty) {
  await Listing.updateOne({ _id: listingId, status: { $in: ['ACTIVE', 'SOLD_OUT'] } }, { $inc: { remainingQuantity: qty } });
  await Listing.updateOne({ _id: listingId, status: 'SOLD_OUT', remainingQuantity: { $gt: 0 } }, { status: 'ACTIVE' });
}

// Generate a 4-digit pickup code (like "4821") that is not used by any other
// open claim/order of the SAME business, so the business can verify by code alone.
async function generatePickupCode(businessId) {
  for (let i = 0; i < 30; i++) {
    const code = String(Math.floor(1000 + Math.random() * 9000));
    const [c, o] = await Promise.all([
      Claim.exists({ business: businessId, code, status: 'CLAIMED' }),
      Order.exists({ business: businessId, code, status: 'PLACED' }),
    ]);
    if (!c && !o) return code;
  }
  throw new AppError('Could not generate a pickup code, please try again', 500);
}

module.exports = { reserveStock, releaseStock, generatePickupCode };
