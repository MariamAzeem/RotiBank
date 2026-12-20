const jwt = require('jsonwebtoken');
const User = require('../models/User');
const AppError = require('../utils/AppError');
const asyncHandler = require('../utils/asyncHandler');

// "protect": request must carry  Authorization: Bearer <token>
// On success, req.user is the logged-in user document.
const protect = asyncHandler(async (req, res, next) => {
  const header = req.headers.authorization || '';
  const token = header.startsWith('Bearer ') ? header.split(' ')[1] : null;
  if (!token) throw new AppError('Not logged in. Please provide a token.', 401);

  const decoded = jwt.verify(token, process.env.JWT_SECRET);
  const user = await User.findById(decoded.id);
  if (!user) throw new AppError('The account for this token no longer exists', 401);
  if (!user.isActive) throw new AppError('This account has been deactivated', 403);

  req.user = user;
  next();
});

module.exports = { protect };
