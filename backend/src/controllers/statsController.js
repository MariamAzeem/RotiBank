const Listing = require('../models/Listing');
const Claim = require('../models/Claim');
const Order = require('../models/Order');
const asyncHandler = require('../utils/asyncHandler');

const sumOf = (rows) => (rows[0] ? rows[0] : { quantity: 0, revenue: 0, count: 0 });

// GET /api/business/stats   (BUSINESS)
// The "impact" numbers for the business dashboard:  sold + donated + wasted.
//   itemsSold         units customers bought, at any price (orders not cancelled)
//   itemsRescueSold   of those, units sold at the Rs-50 rescue price to community members
//   itemsDonated      units charities claimed (claims not cancelled)
//   itemsAutoDonated  units donated by the lifecycle engine under the donation agreement
//   itemsUnrescued    units left on listings that expired without being sold or claimed
const getBusinessStats = asyncHandler(async (req, res) => {
  const business = req.user._id;
  const now = new Date();

  const [sold, rescueSold, donated, autoDonated, soldPickedUp, donatedPickedUp, unrescued, active] = await Promise.all([
    Order.aggregate([
      { $match: { business, status: { $in: ['PLACED', 'PICKED_UP'] } } },
      { $group: { _id: null, quantity: { $sum: '$quantity' }, revenue: { $sum: '$totalPrice' }, count: { $sum: 1 } } },
    ]),
    Order.aggregate([
      { $match: { business, tier: 'RESCUE', status: { $in: ['PLACED', 'PICKED_UP'] } } },
      { $group: { _id: null, quantity: { $sum: '$quantity' }, revenue: { $sum: '$totalPrice' }, count: { $sum: 1 } } },
    ]),
    Claim.aggregate([
      { $match: { business, status: { $in: ['CLAIMED', 'PICKED_UP'] } } },
      { $group: { _id: null, quantity: { $sum: '$quantity' }, count: { $sum: 1 } } },
    ]),
    Listing.aggregate([
      { $match: { business, type: 'DONATION', autoDonated: true } },
      { $group: { _id: null, quantity: { $sum: '$quantity' } } },
    ]),
    Order.countDocuments({ business, status: 'PICKED_UP' }),
    Claim.countDocuments({ business, status: 'PICKED_UP' }),
    Listing.aggregate([
      {
        $match: {
          business,
          status: { $in: ['ACTIVE', 'EXPIRED'] },
          pickupEnd: { $lte: now },
          remainingQuantity: { $gt: 0 },
        },
      },
      { $group: { _id: null, quantity: { $sum: '$remainingQuantity' } } },
    ]),
    Listing.countDocuments({ business, status: 'ACTIVE', remainingQuantity: { $gt: 0 }, pickupEnd: { $gt: now } }),
  ]);

  const s = sumOf(sold);
  const r = sumOf(rescueSold);
  const d = sumOf(donated);
  const u = unrescued[0] ? unrescued[0].quantity : 0;

  res.json({
    success: true,
    stats: {
      activeListings: active,
      itemsSold: s.quantity,
      revenue: s.revenue,
      itemsRescueSold: r.quantity,
      itemsDonated: d.quantity,
      itemsAutoDonated: autoDonated[0] ? autoDonated[0].quantity : 0,
      itemsRescued: s.quantity + d.quantity,
      itemsUnrescued: u,
      ordersPickedUp: soldPickedUp,
      donationsPickedUp: donatedPickedUp,
    },
  });
});

module.exports = { getBusinessStats };
