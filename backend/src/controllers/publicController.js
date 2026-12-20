const User = require('../models/User');
const Order = require('../models/Order');
const Claim = require('../models/Claim');
const asyncHandler = require('../utils/asyncHandler');

// GET /api/public/impact   (no login)   the headline numbers for the landing page and the pitch.
const getImpact = asyncHandler(async (req, res) => {
  const [orders, claims, businesses, charities, members] = await Promise.all([
    Order.aggregate([
      { $match: { status: { $in: ['PLACED', 'PICKED_UP'] } } },
      { $group: { _id: '$tier', quantity: { $sum: '$quantity' } } },
    ]),
    Claim.aggregate([
      { $match: { status: { $in: ['CLAIMED', 'PICKED_UP'] } } },
      { $group: { _id: null, quantity: { $sum: '$quantity' } } },
    ]),
    User.countDocuments({ role: 'BUSINESS', isActive: true }),
    User.countDocuments({ role: 'CHARITY', isApproved: true, isActive: true }),
    User.countDocuments({ role: 'CUSTOMER', communityStatus: 'APPROVED' }),
  ]);

  const tier = (name) => (orders.find((o) => o._id === name) || { quantity: 0 }).quantity;
  const soldDiscount = tier('DISCOUNT');
  const soldRescue = tier('RESCUE');
  const donated = claims[0] ? claims[0].quantity : 0;

  res.json({
    success: true,
    impact: {
      itemsSoldAtDiscount: soldDiscount,
      itemsSoldAtRescuePrice: soldRescue,
      itemsDonated: donated,
      itemsRescued: soldDiscount + soldRescue + donated,
      partnerBusinesses: businesses,
      verifiedCharities: charities,
      communityMembers: members,
    },
  });
});

module.exports = { getImpact };
