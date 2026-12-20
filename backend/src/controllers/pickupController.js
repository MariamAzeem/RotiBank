const Claim = require('../models/Claim');
const Order = require('../models/Order');
const AppError = require('../utils/AppError');
const asyncHandler = require('../utils/asyncHandler');
const { requireFields } = require('../utils/validate');

// POST /api/pickup/verify   (BUSINESS)   body: { code: "4821" }
// Works for both charity claims and customer orders. Codes are unique per business
// among open claims/orders, so the code alone identifies exactly one pickup.
const verifyPickup = asyncHandler(async (req, res) => {
  requireFields(req.body, ['code']);
  const code = String(req.body.code).replace('#', '').trim();
  const now = new Date();

  // findOneAndUpdate = check + mark picked up in one atomic step (a code can't be used twice)
  const claim = await Claim.findOneAndUpdate(
    { business: req.user._id, code, status: 'CLAIMED' },
    { status: 'PICKED_UP', pickedUpAt: now },
    { new: true }
  )
    .populate('listing', 'title unit')
    .populate('charity', 'organizationName name');
  if (claim) {
    return res.json({
      success: true,
      kind: 'CLAIM',
      message: `Verified. ${claim.quantity} ${claim.listing.unit} of "${claim.listing.title}" handed to ${
        claim.charity.organizationName || claim.charity.name
      }.`,
      claim,
    });
  }

  const order = await Order.findOneAndUpdate(
    { business: req.user._id, code, status: 'PLACED' },
    { status: 'PICKED_UP', pickedUpAt: now },
    { new: true }
  )
    .populate('listing', 'title unit')
    .populate('customer', 'name');
  if (order) {
    return res.json({
      success: true,
      kind: 'ORDER',
      message: `Verified. Hand over ${order.quantity} ${order.listing.unit} of "${order.listing.title}" to ${order.customer.name} and collect Rs. ${order.totalPrice}.`,
      order,
    });
  }

  throw new AppError('Invalid code, or it was already used or cancelled', 404);
});

module.exports = { verifyPickup };
