// The timing rules of the rescue ladder. Pure functions: no database, easy to test.
const MIN = 60 * 1000;

const toMs = (d) => new Date(d).getTime();

// Default schedule for a new DISCOUNT listing, based on its closing time (pickupEnd):
//   rescue stage starts   up to 2 h before closing  (never more than half the remaining window)
//   auto-donate happens   up to 30 min before closing (never more than 15% of the window)
//   advisor nudge         halfway between now and the rescue stage
// Using fractions of the window keeps the order valid even when a business lists late.
function defaultSchedule(now, pickupEnd) {
  const nowMs = toMs(now);
  const endMs = toMs(pickupEnd);
  const windowMs = Math.max(endMs - nowMs, 0);
  const rescueLead = Math.min(120 * MIN, windowMs * 0.5);
  const donateLead = Math.min(30 * MIN, windowMs * 0.15);
  const rescueAt = new Date(endMs - rescueLead);
  const donateAt = new Date(endMs - donateLead);
  const nudgeAt = new Date(nowMs + (rescueAt.getTime() - nowMs) / 2);
  return { rescueAt, donateAt, nudgeAt };
}

// Returns a list of problems (empty list = valid).
function validateSchedule({ now, pickupEnd, rescueAt, donateAt, foodExpiresAt }) {
  const errors = [];
  const nowMs = toMs(now);
  const endMs = toMs(pickupEnd);
  if (rescueAt) {
    if (toMs(rescueAt) < nowMs - MIN) errors.push('rescueAt cannot be in the past');
    if (toMs(rescueAt) >= endMs) errors.push('rescueAt must be before pickupEnd');
  }
  if (donateAt) {
    if (toMs(donateAt) < nowMs - MIN) errors.push('donateAt cannot be in the past');
    if (toMs(donateAt) > endMs) errors.push('donateAt must not be after pickupEnd');
  }
  if (rescueAt && donateAt && toMs(rescueAt) >= toMs(donateAt)) {
    errors.push('rescueAt must be before donateAt');
  }
  if (foodExpiresAt && toMs(foodExpiresAt) < endMs) {
    errors.push('foodExpiresAt cannot be before pickupEnd');
  }
  return errors;
}

// What will happen to this listing next? Shown on the business dashboard.
//   { action: 'RESCUE_PRICE' | 'AUTO_DONATE' | 'EXPIRES', at: Date, price?: number } or null
function nextStep(listing, now = new Date()) {
  if (listing.status !== 'ACTIVE' || listing.remainingQuantity <= 0) return null;
  if (listing.type === 'DISCOUNT' && listing.rescueAt) {
    return { action: 'RESCUE_PRICE', at: listing.rescueAt, price: listing.rescuePrice };
  }
  if ((listing.type === 'DISCOUNT' || listing.type === 'RESCUE') && listing.autoDonate && listing.donateAt) {
    return { action: 'AUTO_DONATE', at: listing.donateAt };
  }
  return { action: 'EXPIRES', at: listing.pickupEnd };
}

// When may charities collect an auto/manual donation made from this listing?
// Until the food actually expires if known, else two hours after closing (at least two hours from now).
function donationPickupEnd(listing, now = new Date()) {
  const nowMs = toMs(now);
  if (listing.foodExpiresAt && toMs(listing.foodExpiresAt) > nowMs) return new Date(listing.foodExpiresAt);
  return new Date(Math.max(toMs(listing.pickupEnd), nowMs) + 120 * MIN);
}

module.exports = { defaultSchedule, validateSchedule, nextStep, donationPickupEnd };
