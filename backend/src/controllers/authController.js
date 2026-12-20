const jwt = require('jsonwebtoken');
const User = require('../models/User');
const AppError = require('../utils/AppError');
const asyncHandler = require('../utils/asyncHandler');
const { requireFields } = require('../utils/validate');
const googleAuth = require('../services/googleAuth');

const signToken = (userId) =>
  jwt.sign({ id: userId }, process.env.JWT_SECRET, { expiresIn: process.env.JWT_EXPIRES_IN || '7d' });

// Checks the role-specific fields and returns the profile part of a new user.
// Shared by email registration and first-time Google sign-in, so both follow the same rules.
// ADMIN can never be self-registered.
function buildProfile(body) {
  const {
    role = 'CUSTOMER', phone, address, city,
    organizationName, registrationNumber, documentUrl, latitude, longitude,
  } = body;

  if (!['CUSTOMER', 'BUSINESS', 'CHARITY'].includes(role)) {
    throw new AppError('role must be CUSTOMER, BUSINESS or CHARITY', 400);
  }
  if ((role === 'BUSINESS' || role === 'CHARITY') && !organizationName) {
    throw new AppError('organizationName is required for BUSINESS and CHARITY accounts', 400);
  }
  if (role === 'BUSINESS' && !address) {
    throw new AppError('address is required for BUSINESS accounts (customers need to know where to pick up)', 400);
  }
  if (role === 'CHARITY' && !registrationNumber) {
    throw new AppError('registrationNumber is required for CHARITY accounts (the admin verifies it)', 400);
  }
  if ((latitude !== undefined) !== (longitude !== undefined)) {
    throw new AppError('Provide both latitude and longitude, or neither', 400);
  }

  const isCharity = role === 'CHARITY';
  return {
    role, phone, address, city, organizationName, registrationNumber, documentUrl, latitude, longitude,
    // charities wait for admin approval; everyone else is approved immediately
    verificationStatus: isCharity ? 'PENDING' : 'APPROVED',
    isApproved: !isCharity,
  };
}

const registeredMessage = (role) =>
  role === 'CHARITY'
    ? 'Registered. Your charity must be approved by an admin before it can claim donations.'
    : 'Registered successfully';

// POST /api/auth/register
const register = asyncHandler(async (req, res) => {
  requireFields(req.body, ['name', 'email', 'password']);
  const { name, email, password } = req.body;
  const profile = buildProfile(req.body);

  const user = await User.create({ name, email, password, ...profile });

  res.status(201).json({
    success: true,
    message: registeredMessage(profile.role),
    token: signToken(user._id),
    user: user.toPublic(),
  });
});

// POST /api/auth/login
const login = asyncHandler(async (req, res) => {
  requireFields(req.body, ['email', 'password']);
  const user = await User.findOne({ email: String(req.body.email).toLowerCase() }).select('+password');

  // Same message for "no such user", "wrong password" and "Google-only account" so attackers can't probe emails.
  if (!user || !(await user.comparePassword(req.body.password))) {
    throw new AppError('Invalid email or password', 401);
  }
  if (!user.isActive) throw new AppError('This account has been deactivated', 403);

  res.json({ success: true, token: signToken(user._id), user: user.toPublic() });
});

// POST /api/auth/google   body: { credential, ...registration fields for a first-time user }
// The browser gets `credential` (a Google ID token) from "Sign in with Google"; the server verifies it
// with Google, so nobody can fake an identity by sending an email address.
//   existing user  -> logged in (a password account with the same verified email gets linked)
//   new user       -> if no `role` was sent: { needsRegistration: true, profile } so the app can ask
//                     which kind of account to create; with a `role` (and the fields it needs): created
const google = asyncHandler(async (req, res) => {
  requireFields(req.body, ['credential']);
  const g = await googleAuth.verifyGoogleToken(req.body.credential);
  if (!g.emailVerified) throw new AppError('Your Google email address is not verified', 401);
  const email = String(g.email).toLowerCase();

  let user = await User.findOne({ $or: [{ googleId: g.sub }, { email }] });

  if (user) {
    if (!user.isActive) throw new AppError('This account has been deactivated', 403);
    if (!user.googleId) {
      user.googleId = g.sub;
      if (!user.picture) user.picture = g.picture;
      await user.save();
    }
    return res.json({ success: true, token: signToken(user._id), user: user.toPublic() });
  }

  if (!req.body.role) {
    return res.json({
      success: true,
      needsRegistration: true,
      profile: { email, name: g.name, picture: g.picture },
      message: 'New account: choose CUSTOMER, BUSINESS or CHARITY and send the matching fields with the same credential.',
    });
  }

  const profile = buildProfile(req.body);
  user = await User.create({ name: req.body.name || g.name, email, googleId: g.sub, picture: g.picture, ...profile });
  res.status(201).json({
    success: true,
    message: registeredMessage(profile.role),
    token: signToken(user._id),
    user: user.toPublic(),
  });
});

// GET /api/auth/me
const me = asyncHandler(async (req, res) => {
  res.json({ success: true, user: req.user.toPublic() });
});

// POST /api/auth/community-application   (CUSTOMER)   body: { reason, reference? }
// Asks to become an approved community member: allowed to buy food at the Rs-50 rescue price.
// An admin reviews it (PATCH /api/admin/community/:id/approve).
const applyCommunity = asyncHandler(async (req, res) => {
  requireFields(req.body, ['reason']);
  const reason = String(req.body.reason).trim();
  if (reason.length < 10) throw new AppError('Please explain your situation in at least 10 characters', 400);

  const user = await User.findOneAndUpdate(
    { _id: req.user._id, communityStatus: { $in: ['NONE', 'REJECTED'] } },
    {
      $set: { communityStatus: 'PENDING', communityReason: reason, communityReference: req.body.reference },
      $unset: { communityNote: 1 },
    },
    { new: true }
  );
  if (!user) {
    throw new AppError(`You already have an application (status: ${req.user.communityStatus})`, 409);
  }
  res.status(201).json({
    success: true,
    message: 'Application received. An admin will review it shortly.',
    user: user.toPublic(),
  });
});

module.exports = { register, login, google, me, applyCommunity };
