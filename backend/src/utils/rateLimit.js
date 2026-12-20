const rateLimit = require('express-rate-limit');

// Disabled under tests so they can hammer endpoints freely.
const skip = () => process.env.NODE_ENV === 'test';

// Login/register: slows down password guessing.
const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 50,
  skip,
  standardHeaders: true,
  legacyHeaders: false,
  message: { success: false, message: 'Too many attempts. Try again in a few minutes.' },
});

// Pickup verification: codes are only 4 digits, so brute-forcing must be throttled.
const verifyLimiter = rateLimit({
  windowMs: 10 * 60 * 1000,
  limit: 30,
  skip,
  standardHeaders: true,
  legacyHeaders: false,
  message: { success: false, message: 'Too many verification attempts. Wait a few minutes.' },
});

module.exports = { authLimiter, verifyLimiter };
