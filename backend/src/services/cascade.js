// The Sell -> Rescue -> Donate cascade: turning unsold food into a donation.
// Used by the manual button (POST /api/listings/:id/donate-remaining) and by the
// automatic lifecycle engine, so both follow exactly the same safe steps.
const Listing = require('../models/Listing');
const User = require('../models/User');
const { donationPickupEnd } = require('./ladder');
const { notify, notifyMany } = require('./notify');
const { distanceKm, isCoord } = require('../utils/geo');

const charityLimit = () => Number(process.env.CHARITY_NOTIFY_LIMIT) || 10;

// Atomically close a DISCOUNT/RESCUE listing and create a DONATION from what is left.
// Returns { before, donation }, or null when there is nothing left to donate (sold out,
// closed, already donated, or someone else got there first).
async function donateLeftovers(listingId, { pickupEnd, auto = false, businessId } = {}) {
  const filter = {
    _id: listingId,
    type: { $in: ['DISCOUNT', 'RESCUE'] },
    status: 'ACTIVE',
    remainingQuantity: { $gt: 0 },
  };
  if (businessId) filter.business = businessId;

  // Closing the original and grabbing its leftover stock is ONE database operation, so a customer
  // cannot buy the same items while they are being donated. It returns the document as it was BEFORE.
  const before = await Listing.findOneAndUpdate(filter, { status: 'CLOSED', remainingQuantity: 0 });
  if (!before) return null;

  let donation;
  try {
    donation = await Listing.create({
      business: before.business,
      title: before.title,
      description: before.description,
      category: before.category,
      type: 'DONATION',
      quantity: before.remainingQuantity,
      remainingQuantity: before.remainingQuantity,
      unit: before.unit,
      pickupEnd: pickupEnd || donationPickupEnd(before),
      address: before.address,
      city: before.city,
      latitude: before.latitude,
      longitude: before.longitude,
      sourceListing: before._id,
      autoDonated: auto,
    });
  } catch (err) {
    // Creating the donation failed: put the food back rather than losing it.
    await Listing.updateOne({ _id: before._id }, { status: 'ACTIVE', remainingQuantity: before.remainingQuantity });
    throw err;
  }
  return { before, donation };
}

// Nearest charities first (by distance when both sides have coordinates, then same city, then the rest).
function rankCharities(donation, charities) {
  const hasOrigin = isCoord(donation.latitude) && isCoord(donation.longitude);
  const city = (donation.city || '').toLowerCase();
  const scored = charities.map((c) => {
    let score = 3;
    let km = null;
    if (hasOrigin && isCoord(c.latitude) && isCoord(c.longitude)) {
      km = distanceKm(donation.latitude, donation.longitude, c.latitude, c.longitude);
      score = 1;
    } else if (city && (c.city || '').toLowerCase() === city) {
      score = 2;
    }
    return { charity: c, score, km };
  });
  scored.sort((a, b) => a.score - b.score || (a.km ?? 0) - (b.km ?? 0));
  return scored.map((s) => s.charity);
}

// Tell the business (when automatic) and the nearest approved charities about the new donation.
async function announceDonation(donation, business, { auto = false, sold = 0 } = {}) {
  const what = `${donation.quantity} ${donation.unit} of ${donation.title}`;
  if (auto) {
    await notify(business._id, {
      type: 'AUTO_DONATED',
      title: 'Leftovers donated automatically',
      message: `${what} was still unsold, so it was donated to verified charities as you agreed. ${sold} sold, 0 wasted.`,
      data: { listingId: donation._id },
    });
  }
  const charities = await User.find({ role: 'CHARITY', isApproved: true, isActive: true }).select(
    '_id latitude longitude city'
  );
  const top = rankCharities(donation, charities).slice(0, charityLimit());
  await notifyMany(
    top.map((c) => c._id),
    {
      type: 'NEW_DONATION',
      title: 'New donation available',
      message: `${what} from ${business.organizationName || business.name}. Claim it before it is gone.`,
      data: { listingId: donation._id },
    }
  );
  return top.length;
}

module.exports = { donateLeftovers, announceDonation, rankCharities };
