const AppError = require('../utils/AppError');

// Usage: router.post('/', protect, authorize('BUSINESS'), handler)
// Must run AFTER protect, because it reads req.user.
const authorize =
  (...roles) =>
  (req, res, next) => {
    if (!req.user || !roles.includes(req.user.role)) {
      return next(new AppError(`Role ${req.user ? req.user.role : 'none'} is not allowed to do this`, 403));
    }
    next();
  };

// Charities must be approved by an admin before they can see or claim donations.
const requireApprovedCharity = (req, res, next) => {
  if (req.user.role === 'CHARITY' && !req.user.isApproved) {
    const msg =
      req.user.verificationStatus === 'REJECTED'
        ? `Your charity application was rejected${req.user.rejectionReason ? `: ${req.user.rejectionReason}` : ''}`
        : 'Your charity account is awaiting admin approval';
    return next(new AppError(msg, 403));
  }
  next();
};

module.exports = { authorize, requireApprovedCharity };
