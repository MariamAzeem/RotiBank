const mongoose = require('mongoose');
const Listing = require('../models/Listing');
const AppError = require('../utils/AppError');
const asyncHandler = require('../utils/asyncHandler');
const { positiveInt, requireFields, parseFutureDate } = require('../utils/validate');
const { distanceKm, isCoord } = require('../utils/geo');
const { defaultSchedule, validateSchedule, nextStep } = require('../services/ladder');
const advisor = require('../services/advisor');
const cascade = require('../services/cascade');

const BUSINESS_FIELDS = 'name organizationName address city phone latitude longitude';
const SUGGEST_DONATE_MINUTES = () => Number(process.env.DONATE_SUGGEST_MINUTES) || 60;
const defaultRescuePrice = () => Number(process.env.RESCUE_PRICE_DEFAULT) || 50;
const isMember = (user) => user.communityStatus === 'APPROVED';

const parseDate = (value, field) => {
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) throw new AppError(`${field} is not a valid date`, 400);
  return d;
};

// Has this business signed the standing donation agreement?
const hasAgreement = (user) => !!(user.donationAgreement && user.donationAgreement.autoDonate);

// Decides a listing's autoDonate flag: defaults to the business's agreement; a business may opt a
// single listing out, but can never opt IN without having signed the agreement.
function resolveAutoDonate(user, requested) {
  if (requested === undefined) return hasAgreement(user);
  const want = requested === true || requested === 'true';
  if (want && !hasAgreement(user)) {
    throw new AppError('Sign the auto-donation agreement first (PUT /api/business/agreement)', 400);
  }
  return want;
}

// POST /api/listings   (BUSINESS)
// DISCOUNT listings climb the rescue ladder automatically (see services/lifecycle.js).
// RESCUE is never created directly: a DISCOUNT listing becomes RESCUE when rescueAt arrives.
const createListing = asyncHandler(async (req, res) => {
  requireFields(req.body, ['title', 'type', 'quantity', 'pickupEnd']);
  const { title, description, category, type, unit, originalPrice, discountedPrice, pickupStart, address, city } = req.body;

  if (!['DISCOUNT', 'DONATION'].includes(type)) {
    throw new AppError('type must be DISCOUNT or DONATION (the rescue price is applied automatically)', 400);
  }
  const quantity = positiveInt(req.body.quantity);
  const pickupEnd = parseFutureDate(req.body.pickupEnd, 'pickupEnd');
  const now = new Date();

  // Location: explicit coordinates in the body, otherwise the business's own.
  let { latitude, longitude } = req.body;
  if (!isCoord(latitude) || !isCoord(longitude)) {
    latitude = req.user.latitude;
    longitude = req.user.longitude;
  }

  const data = {
    business: req.user._id,
    title,
    description,
    category,
    type,
    quantity,
    remainingQuantity: quantity,
    unit,
    pickupEnd,
    address: address || req.user.address,
    city: city || req.user.city,
    latitude,
    longitude,
  };
  if (pickupStart) data.pickupStart = new Date(pickupStart);
  if (req.body.foodExpiresAt) data.foodExpiresAt = parseDate(req.body.foodExpiresAt, 'foodExpiresAt');

  if (type === 'DISCOUNT') {
    if (discountedPrice === undefined || Number(discountedPrice) < 0) {
      throw new AppError('discountedPrice is required for DISCOUNT listings', 400);
    }
    data.discountedPrice = Number(discountedPrice);
    if (originalPrice !== undefined) {
      if (Number(originalPrice) < data.discountedPrice) {
        throw new AppError('originalPrice cannot be lower than discountedPrice', 400);
      }
      data.originalPrice = Number(originalPrice);
    }

    // The rescue ladder: when the price drops and when leftovers are donated.
    const defaults = defaultSchedule(now, pickupEnd);
    const rescueAt = req.body.rescueAt ? parseDate(req.body.rescueAt, 'rescueAt') : defaults.rescueAt;
    const donateAt = req.body.donateAt ? parseDate(req.body.donateAt, 'donateAt') : defaults.donateAt;
    const problems = validateSchedule({ now, pickupEnd, rescueAt, donateAt, foodExpiresAt: data.foodExpiresAt });
    if (problems.length) throw new AppError(problems.join('; '), 400);

    const rescuePrice = req.body.rescuePrice !== undefined ? Number(req.body.rescuePrice) : defaultRescuePrice();
    if (!Number.isFinite(rescuePrice) || rescuePrice < 0) throw new AppError('rescuePrice must be 0 or more', 400);

    data.rescuePrice = rescuePrice;
    data.rescueAt = rescueAt;
    data.donateAt = donateAt;
    data.nudgeAt = new Date(now.getTime() + (rescueAt.getTime() - now.getTime()) / 2);
    data.autoDonate = resolveAutoDonate(req.user, req.body.autoDonate);
  } else if (req.body.foodExpiresAt && data.foodExpiresAt < pickupEnd) {
    throw new AppError('foodExpiresAt cannot be before pickupEnd', 400);
  }

  const listing = await Listing.create(data);
  res.status(201).json({ success: true, listing });
});

// GET /api/listings   (CUSTOMER, approved CHARITY, ADMIN)
//   ?type= &city= &category= &lat= &lng= &radiusKm=
// WHO SEES WHAT is decided here, on the server, not in the app:
//   CUSTOMER          -> DISCOUNT listings
//   community member  -> DISCOUNT + RESCUE (the Rs-50 food); a regular customer asking for RESCUE gets 403
//   CHARITY           -> DONATION listings only, and only once approved by an admin
//   ADMIN             -> everything
// Only active, unexpired listings with stock are returned.
const getListings = asyncHandler(async (req, res) => {
  const role = req.user.role;
  const requested = req.query.type ? String(req.query.type).toUpperCase() : undefined;
  if (requested && !['DISCOUNT', 'RESCUE', 'DONATION'].includes(requested)) {
    throw new AppError('type must be DISCOUNT, RESCUE or DONATION', 400);
  }

  let allowed;
  if (role === 'CUSTOMER') allowed = isMember(req.user) ? ['DISCOUNT', 'RESCUE'] : ['DISCOUNT'];
  else if (role === 'CHARITY') allowed = ['DONATION'];
  else if (role === 'ADMIN') allowed = ['DISCOUNT', 'RESCUE', 'DONATION'];
  else throw new AppError(`Role ${role} cannot browse listings. Use GET /api/listings/mine`, 403);

  if (requested && !allowed.includes(requested)) {
    if (requested === 'DONATION') throw new AppError('Donations are only available to verified charities', 403);
    if (requested === 'RESCUE') {
      throw new AppError('Rescue-price food is for approved community members. Apply with POST /api/auth/community-application', 403);
    }
    throw new AppError('Charities cannot access the customer marketplace', 403);
  }

  const filter = {
    status: 'ACTIVE',
    remainingQuantity: { $gt: 0 },
    pickupEnd: { $gt: new Date() },
    type: requested ? requested : { $in: allowed },
  };
  if (req.query.city) filter.city = new RegExp(`^${escapeRegex(req.query.city)}$`, 'i');
  if (req.query.category) filter.category = new RegExp(`^${escapeRegex(req.query.category)}$`, 'i');
  if (req.query.business && mongoose.isValidObjectId(req.query.business)) filter.business = req.query.business;

  const docs = await Listing.find(filter).populate('business', BUSINESS_FIELDS).sort({ pickupEnd: 1 });
  let listings = docs.map((d) => d.toObject());

  // Distance from the caller (basic "nearby"). Listings without coordinates stay in, at the end.
  if (isCoord(req.query.lat) && isCoord(req.query.lng)) {
    const lat = Number(req.query.lat);
    const lng = Number(req.query.lng);
    listings.forEach((l) => {
      const lLat = l.latitude ?? l.business?.latitude;
      const lLng = l.longitude ?? l.business?.longitude;
      l.distanceKm = isCoord(lLat) && isCoord(lLng) ? Math.round(distanceKm(lat, lng, lLat, lLng) * 10) / 10 : null;
    });
    const radius = Number(req.query.radiusKm);
    if (Number.isFinite(radius) && radius > 0) {
      listings = listings.filter((l) => l.distanceKm !== null && l.distanceKm <= radius);
    }
    listings.sort((a, b) => (a.distanceKm ?? Infinity) - (b.distanceKm ?? Infinity));
  }

  res.json({ success: true, count: listings.length, listings });
});

// GET /api/listings/mine   (BUSINESS) - all of my listings, any status.
//   suggestDonate  true when a DISCOUNT/RESCUE listing with food left is close to closing
//   nextStep       what the lifecycle engine will do next: { action, at, price? }
const getMyListings = asyncHandler(async (req, res) => {
  const docs = await Listing.find({ business: req.user._id }).sort({ createdAt: -1 });
  const now = new Date();
  const windowMs = SUGGEST_DONATE_MINUTES() * 60 * 1000;
  const listings = docs.map((d) => {
    const l = d.toObject();
    const msLeft = l.pickupEnd.getTime() - now.getTime();
    l.suggestDonate =
      (l.type === 'DISCOUNT' || l.type === 'RESCUE') && l.status === 'ACTIVE' && l.remainingQuantity > 0 && msLeft > 0 && msLeft <= windowMs;
    l.nextStep = nextStep(l, now);
    return l;
  });
  res.json({ success: true, count: listings.length, listings });
});

// GET /api/listings/:id   (any logged-in user who is allowed to see it)
// A listing the caller may not see is reported as 404, so its existence isn't leaked.
const getListing = asyncHandler(async (req, res) => {
  const listing = await Listing.findById(req.params.id).populate('business', BUSINESS_FIELDS);
  if (!listing) throw new AppError('Listing not found', 404);

  const { role } = req.user;
  const isOwner = listing.business._id.equals(req.user._id);
  const allowed =
    isOwner ||
    role === 'ADMIN' ||
    (listing.type === 'DISCOUNT' && role === 'CUSTOMER') ||
    (listing.type === 'RESCUE' && role === 'CUSTOMER' && isMember(req.user)) ||
    (listing.type === 'DONATION' && role === 'CHARITY' && req.user.isApproved);
  if (!allowed) throw new AppError('Listing not found', 404);

  res.json({ success: true, listing });
});

// GET /api/listings/:id/advice   (BUSINESS, owner)
// The sales advisor: forecast of what will be left at closing + what to do about it.
const getAdvice = asyncHandler(async (req, res) => {
  const listing = await findOwnListing(req);
  if (!['DISCOUNT', 'RESCUE'].includes(listing.type)) {
    throw new AppError('Advice is only available for DISCOUNT and RESCUE listings', 400);
  }
  const advice = await advisor.advise(listing, new Date());
  res.json({ success: true, listingId: listing._id, ...advice });
});

// PATCH /api/listings/:id   (BUSINESS, owner)
const updateListing = asyncHandler(async (req, res) => {
  const listing = await findOwnListing(req);
  if (listing.status === 'CLOSED' || listing.status === 'EXPIRED') {
    throw new AppError(`A ${listing.status.toLowerCase()} listing cannot be edited`, 409);
  }

  const { title, description, category, unit, originalPrice, discountedPrice, address, city } = req.body;
  if (title !== undefined) listing.title = title;
  if (description !== undefined) listing.description = description;
  if (category !== undefined) listing.category = category;
  if (unit !== undefined) listing.unit = unit;
  if (address !== undefined) listing.address = address;
  if (city !== undefined) listing.city = city;
  if (req.body.pickupEnd !== undefined) listing.pickupEnd = parseFutureDate(req.body.pickupEnd, 'pickupEnd');

  if (listing.type === 'DISCOUNT' || listing.type === 'RESCUE') {
    if (req.body.rescuePrice !== undefined) {
      const rp = Number(req.body.rescuePrice);
      if (!Number.isFinite(rp) || rp < 0) throw new AppError('rescuePrice must be 0 or more', 400);
      listing.rescuePrice = rp;
    }
    if (req.body.autoDonate !== undefined) listing.autoDonate = resolveAutoDonate(req.user, req.body.autoDonate);
  }

  if (listing.type === 'DISCOUNT') {
    if (discountedPrice !== undefined) listing.discountedPrice = Number(discountedPrice);
    if (originalPrice !== undefined) listing.originalPrice = Number(originalPrice);
    if (listing.originalPrice !== undefined && listing.originalPrice < listing.discountedPrice) {
      throw new AppError('originalPrice cannot be lower than discountedPrice', 400);
    }
  }

  // Changing the total quantity: units already sold/claimed stay sold/claimed.
  if (req.body.quantity !== undefined) {
    const newQty = positiveInt(req.body.quantity);
    const taken = listing.quantity - listing.remainingQuantity;
    if (newQty < taken) throw new AppError(`${taken} units are already sold/claimed; quantity can't go below that`, 400);
    listing.quantity = newQty;
    listing.remainingQuantity = newQty - taken;
    listing.status = listing.remainingQuantity === 0 ? 'SOLD_OUT' : 'ACTIVE';
  }

  await listing.save();
  res.json({ success: true, listing });
});

// DELETE /api/listings/:id   (BUSINESS, owner) - closes it (existing orders/claims are untouched)
const closeListing = asyncHandler(async (req, res) => {
  const listing = await findOwnListing(req);
  listing.status = 'CLOSED';
  await listing.save();
  res.json({ success: true, message: 'Listing closed', listing });
});

// POST /api/listings/:id/donate-remaining   (BUSINESS, owner)
// The manual version of the cascade: whatever didn't sell becomes a DONATION listing for charities.
// (With the donation agreement signed, the lifecycle engine does exactly this by itself at donateAt.)
const donateRemaining = asyncHandler(async (req, res) => {
  const original = await findOwnListing(req);
  if (!['DISCOUNT', 'RESCUE'].includes(original.type)) {
    throw new AppError('Only DISCOUNT or RESCUE listings can be converted to donations', 400);
  }

  // Validate BEFORE touching the database, so a bad date can't leave the original closed.
  const pickupEnd = req.body.pickupEnd ? parseFutureDate(req.body.pickupEnd, 'pickupEnd') : undefined;

  const done = await cascade.donateLeftovers(original._id, { pickupEnd, businessId: req.user._id });
  if (!done) throw new AppError('Nothing left to donate (sold out, closed, or already donated)', 409);

  const { before, donation } = done;
  const sold = before.quantity - before.remainingQuantity;
  await cascade.announceDonation(donation, req.user, { auto: false, sold });

  res.status(201).json({
    success: true,
    message: `${donation.quantity} ${donation.unit} of "${donation.title}" are now available to charities`,
    sold,
    donated: donation.quantity,
    donation,
  });
});

// ---- helpers ----
async function findOwnListing(req) {
  const listing = await Listing.findById(req.params.id);
  if (!listing) throw new AppError('Listing not found', 404);
  if (!listing.business.equals(req.user._id)) throw new AppError('This is not your listing', 403);
  return listing;
}

function escapeRegex(s) {
  return String(s).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

module.exports = {
  createListing, getListings, getMyListings, getListing, getAdvice, updateListing, closeListing, donateRemaining,
};
