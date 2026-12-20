const User = require('../models/User');
const Listing = require('../models/Listing');
const Claim = require('../models/Claim');
const Order = require('../models/Order');
const AppError = require('../utils/AppError');
const asyncHandler = require('../utils/asyncHandler');
const { notify } = require('../services/notify');
const { runLifecycle } = require('../services/lifecycle');

const upper = (v) => String(v).toUpperCase();

// GET /api/admin/stats  - the numbers for the admin dashboard
const getStats = asyncHandler(async (req, res) => {
  const now = new Date();
  const live = { status: 'ACTIVE', remainingQuantity: { $gt: 0 }, pickupEnd: { $gt: now } };

  const [
    pending, approved, rejected, businesses, customers, pendingCommunity, approvedCommunity,
    activeDonations, activeDiscounts, activeRescue, claims, orders,
  ] = await Promise.all([
    User.countDocuments({ role: 'CHARITY', verificationStatus: 'PENDING' }),
    User.countDocuments({ role: 'CHARITY', verificationStatus: 'APPROVED' }),
    User.countDocuments({ role: 'CHARITY', verificationStatus: 'REJECTED' }),
    User.countDocuments({ role: 'BUSINESS' }),
    User.countDocuments({ role: 'CUSTOMER' }),
    User.countDocuments({ role: 'CUSTOMER', communityStatus: 'PENDING' }),
    User.countDocuments({ role: 'CUSTOMER', communityStatus: 'APPROVED' }),
    Listing.countDocuments({ ...live, type: 'DONATION' }),
    Listing.countDocuments({ ...live, type: 'DISCOUNT' }),
    Listing.countDocuments({ ...live, type: 'RESCUE' }),
    Claim.aggregate([{ $group: { _id: '$status', count: { $sum: 1 }, quantity: { $sum: '$quantity' } } }]),
    Order.aggregate([{ $group: { _id: '$status', count: { $sum: 1 }, quantity: { $sum: '$quantity' } } }]),
  ]);

  const byStatus = (rows) => Object.fromEntries(rows.map((r) => [r._id, { count: r.count, quantity: r.quantity }]));

  res.json({
    success: true,
    stats: {
      pendingCharities: pending,
      verifiedCharities: approved,
      rejectedCharities: rejected,
      businesses,
      customers,
      pendingCommunityApplications: pendingCommunity,
      approvedCommunityMembers: approvedCommunity,
      activeDonations,
      activeDiscounts,
      activeRescue,
      claims: byStatus(claims),
      orders: byStatus(orders),
    },
  });
});

// GET /api/admin/charities  ?status=PENDING   (default: all)
const listCharities = asyncHandler(async (req, res) => {
  const filter = { role: 'CHARITY' };
  if (req.query.status) filter.verificationStatus = upper(req.query.status);
  const charities = await User.find(filter).sort({ createdAt: -1 });
  res.json({ success: true, count: charities.length, charities: charities.map((c) => c.toPublic()) });
});

async function setCharityStatus(id, status, reason) {
  // Atomic: only a CHARITY is touched, and the status and the boolean flag change together.
  const charity = await User.findOneAndUpdate(
    { _id: id, role: 'CHARITY' },
    {
      verificationStatus: status,
      isApproved: status === 'APPROVED',
      rejectionReason: status === 'REJECTED' ? reason || 'Not specified' : undefined,
    },
    { new: true }
  );
  if (!charity) throw new AppError('Charity not found', 404);
  return charity;
}

// PATCH /api/admin/charities/:id/approve
const approveCharity = asyncHandler(async (req, res) => {
  const charity = await setCharityStatus(req.params.id, 'APPROVED');
  await notify(charity._id, {
    type: 'CHARITY_APPROVED',
    title: 'Charity approved',
    message: 'Your organisation is verified. You can now see and claim donations.',
  });
  res.json({ success: true, message: `${charity.organizationName} is now a verified charity`, charity: charity.toPublic() });
});

// PATCH /api/admin/charities/:id/reject   body: { reason? }
const rejectCharity = asyncHandler(async (req, res) => {
  const charity = await setCharityStatus(req.params.id, 'REJECTED', req.body.reason);
  await notify(charity._id, {
    type: 'CHARITY_REJECTED',
    title: 'Charity application rejected',
    message: `Reason: ${charity.rejectionReason}`,
  });
  res.json({ success: true, message: `${charity.organizationName} was rejected`, charity: charity.toPublic() });
});

// GET /api/admin/community  ?status=PENDING (default PENDING)
// Customers who asked to buy at the rescue price.
const listCommunity = asyncHandler(async (req, res) => {
  const status = req.query.status ? upper(req.query.status) : 'PENDING';
  const users = await User.find({ role: 'CUSTOMER', communityStatus: status }).sort({ updatedAt: -1 });
  res.json({
    success: true,
    count: users.length,
    applicants: users.map((u) => ({
      ...u.toPublic(),
      communityReason: u.communityReason,
      communityReference: u.communityReference,
    })),
  });
});

async function setCommunityStatus(id, status, note) {
  const update =
    status === 'REJECTED'
      ? { $set: { communityStatus: status, communityReviewedAt: new Date(), communityNote: note || 'Not specified' } }
      : { $set: { communityStatus: status, communityReviewedAt: new Date() }, $unset: { communityNote: 1 } };
  const user = await User.findOneAndUpdate(
    { _id: id, role: 'CUSTOMER', communityStatus: { $in: ['PENDING', 'APPROVED', 'REJECTED'] } },
    update,
    { new: true }
  );
  if (!user) throw new AppError('Community application not found', 404);
  return user;
}

// PATCH /api/admin/community/:id/approve
const approveCommunity = asyncHandler(async (req, res) => {
  const user = await setCommunityStatus(req.params.id, 'APPROVED');
  await notify(user._id, {
    type: 'COMMUNITY_APPROVED',
    title: 'You can now buy at the rescue price',
    message: 'Your application was approved. Food at the rescue price now appears in your marketplace.',
  });
  res.json({ success: true, user: user.toPublic() });
});

// PATCH /api/admin/community/:id/reject   body: { reason? }
const rejectCommunity = asyncHandler(async (req, res) => {
  const user = await setCommunityStatus(req.params.id, 'REJECTED', req.body.reason);
  await notify(user._id, {
    type: 'COMMUNITY_REJECTED',
    title: 'Application not approved',
    message: `Reason: ${user.communityNote}. You can apply again with more details.`,
  });
  res.json({ success: true, user: user.toPublic() });
});

// GET /api/admin/users  ?role=
const listUsers = asyncHandler(async (req, res) => {
  const filter = {};
  if (req.query.role) filter.role = upper(req.query.role);
  const users = await User.find(filter).sort({ createdAt: -1 });
  res.json({ success: true, count: users.length, users: users.map((u) => u.toPublic()) });
});

// PATCH /api/admin/users/:id/active   body: { isActive: boolean }  (suspend / reinstate)
const setUserActive = asyncHandler(async (req, res) => {
  if (typeof req.body.isActive !== 'boolean') throw new AppError('isActive must be true or false', 400);
  if (String(req.user._id) === req.params.id) throw new AppError('You cannot change your own active status', 400);

  const user = await User.findOneAndUpdate(
    { _id: req.params.id, role: { $ne: 'ADMIN' } }, // admins cannot be suspended from here
    { isActive: req.body.isActive },
    { new: true }
  );
  if (!user) throw new AppError('User not found', 404);
  res.json({ success: true, user: user.toPublic() });
});

// GET /api/admin/listings  ?type= &status=
const listListings = asyncHandler(async (req, res) => {
  const filter = {};
  if (req.query.type) filter.type = upper(req.query.type);
  if (req.query.status) filter.status = upper(req.query.status);
  const listings = await Listing.find(filter)
    .populate('business', 'organizationName name city')
    .sort({ createdAt: -1 })
    .limit(200);
  res.json({ success: true, count: listings.length, listings });
});

// GET /api/admin/claims  ?status=
const listClaims = asyncHandler(async (req, res) => {
  const filter = {};
  if (req.query.status) filter.status = upper(req.query.status);
  const claims = await Claim.find(filter)
    .populate('listing', 'title unit')
    .populate('charity', 'organizationName')
    .populate('business', 'organizationName')
    .sort({ createdAt: -1 })
    .limit(200);
  res.json({ success: true, count: claims.length, claims });
});

// POST /api/admin/lifecycle/run   optional ?at=<ISO date>
// Runs the lifecycle engine right now (it also runs by itself every minute). For the live demo:
// pass a future `at` to fast-forward the clock and watch prices drop and leftovers get donated.
// A simulated run never expires listings, so it cannot damage real data.
const runLifecycleNow = asyncHandler(async (req, res) => {
  let now = new Date();
  let simulated = false;
  if (req.query.at) {
    now = new Date(req.query.at);
    if (Number.isNaN(now.getTime())) throw new AppError('at must be a valid ISO date', 400);
    simulated = true;
  }
  const summary = await runLifecycle(now, { expire: !simulated });
  res.json({ success: true, simulated, at: now, summary });
});

module.exports = {
  getStats, listCharities, approveCharity, rejectCharity, listCommunity, approveCommunity, rejectCommunity,
  listUsers, setUserActive, listListings, listClaims, runLifecycleNow,
};
