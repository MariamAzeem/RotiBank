const User = require('../models/User');
const AppError = require('../utils/AppError');
const asyncHandler = require('../utils/asyncHandler');

const AGREEMENT_VERSION = 'v1';
const TERMS = [
  'Roti Bank may automatically turn food of mine that is still unsold shortly before my closing time into a free donation for verified charities.',
  'I choose the timing for each listing; if I do not, the default is about 30 minutes before closing.',
  'I confirm that food I list is safe to eat until the expiry time I enter, and I will hand it over to the charity that shows the correct pickup code.',
  'I can switch this off at any time, and I can opt out for any single listing.',
];

// GET /api/business/agreement   (BUSINESS)
const getAgreement = asyncHandler(async (req, res) => {
  const a = req.user.donationAgreement || {};
  res.json({
    success: true,
    agreement: { autoDonate: !!a.autoDonate, acceptedAt: a.acceptedAt, version: a.version },
    currentVersion: AGREEMENT_VERSION,
    terms: TERMS,
  });
});

// PUT /api/business/agreement   (BUSINESS)   body: { autoDonate: boolean, accept?: boolean }
// Turning it ON needs `accept: true` (the owner has read the terms). Turning it OFF is always allowed.
// Listings created while it is on get autoDonate = true; the engine also re-checks the agreement
// at the moment of donating, so switching it off stops automatic donation for existing listings too.
const updateAgreement = asyncHandler(async (req, res) => {
  const { autoDonate, accept } = req.body;
  if (typeof autoDonate !== 'boolean') throw new AppError('autoDonate must be true or false', 400);
  if (autoDonate && accept !== true) {
    throw new AppError('To enable automatic donation you must accept the terms (accept: true)', 400);
  }

  const set = autoDonate
    ? { 'donationAgreement.autoDonate': true, 'donationAgreement.acceptedAt': new Date(), 'donationAgreement.version': AGREEMENT_VERSION }
    : { 'donationAgreement.autoDonate': false };
  const user = await User.findByIdAndUpdate(req.user._id, { $set: set }, { new: true });

  res.json({
    success: true,
    message: autoDonate ? 'Automatic donation is on' : 'Automatic donation is off',
    agreement: user.toPublic().donationAgreement,
  });
});

module.exports = { getAgreement, updateAgreement, AGREEMENT_VERSION, TERMS };
