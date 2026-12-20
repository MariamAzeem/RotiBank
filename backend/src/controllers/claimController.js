const Claim = require('../models/Claim');
const AppError = require('../utils/AppError');
const asyncHandler = require('../utils/asyncHandler');
const { positiveInt, requireFields } = require('../utils/validate');
const { reserveStock, releaseStock, generatePickupCode } = require('../utils/inventory');
const { notify } = require('../services/notify');

// POST /api/claims   (approved CHARITY)   body: { listingId, quantity? }
// quantity defaults to everything that is left on the listing.
const createClaim = asyncHandler(async (req, res) => {
  requireFields(req.body, ['listingId']);

  let qty = req.body.quantity;
  if (qty === undefined) {
    const Listing = require('../models/Listing');
    const l = await Listing.findById(req.body.listingId);
    if (!l) throw new AppError('Listing not found', 404);
    qty = l.remainingQuantity;
  }
  qty = positiveInt(qty);

  // Atomic check + reserve: type, status, expiry and stock all verified in one DB step.
  const listing = await reserveStock(req.body.listingId, qty, 'DONATION');

  try {
    const code = await generatePickupCode(listing.business);
    const claim = await Claim.create({
      listing: listing._id,
      charity: req.user._id,
      business: listing.business,
      quantity: qty,
      code,
    });
    await notify(listing.business, {
      type: 'CLAIM_CREATED',
      title: 'Donation claimed',
      message: `${req.user.organizationName || req.user.name} claimed ${qty} ${listing.unit} of ${listing.title}. They will show a pickup code.`,
      data: { listingId: listing._id, claimId: claim._id },
    });
    res.status(201).json({
      success: true,
      message: `Claimed! Show code #${code} at pickup.`,
      claim,
    });
  } catch (err) {
    await releaseStock(listing._id, qty); // don't lose stock if saving the claim failed
    throw err;
  }
});

// GET /api/claims/my   (CHARITY)
const getMyClaims = asyncHandler(async (req, res) => {
  const claims = await Claim.find({ charity: req.user._id })
    .populate('listing', 'title unit address city pickupEnd')
    .populate('business', 'organizationName address city phone')
    .sort({ createdAt: -1 });
  res.json({ success: true, count: claims.length, claims });
});

// GET /api/claims/business   (BUSINESS) - claims on my donation listings. ?status=CLAIMED
const getBusinessClaims = asyncHandler(async (req, res) => {
  const filter = { business: req.user._id };
  if (req.query.status) filter.status = String(req.query.status).toUpperCase();
  const claims = await Claim.find(filter)
    .populate('listing', 'title unit')
    .populate('charity', 'organizationName name phone')
    .sort({ createdAt: -1 });
  // The code is for the charity to show; the business enters it to verify. Hide it from this list.
  const safe = claims.map((c) => {
    const o = c.toObject();
    delete o.code;
    return o;
  });
  res.json({ success: true, count: safe.length, claims: safe });
});

// PATCH /api/claims/:id/cancel   (CHARITY, owner)
const cancelClaim = asyncHandler(async (req, res) => {
  // Atomic status flip so a double-click can't release the stock twice.
  const claim = await Claim.findOneAndUpdate(
    { _id: req.params.id, charity: req.user._id, status: 'CLAIMED' },
    { status: 'CANCELLED', cancelledAt: new Date() },
    { new: true }
  );
  if (!claim) throw new AppError('Active claim not found', 404);

  await releaseStock(claim.listing, claim.quantity);
  res.json({ success: true, message: 'Claim cancelled, food is available again', claim });
});

module.exports = { createClaim, getMyClaims, getBusinessClaims, cancelClaim };
