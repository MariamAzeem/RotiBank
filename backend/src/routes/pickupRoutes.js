const express = require('express');
const { verifyPickup } = require('../controllers/pickupController');
const { protect } = require('../middleware/auth');
const { authorize } = require('../middleware/role');
const { verifyLimiter } = require('../utils/rateLimit');

const router = express.Router();

// Rate-limited: codes are only 4 digits, so guessing must be throttled.
router.post('/verify', protect, authorize('BUSINESS'), verifyLimiter, verifyPickup);

module.exports = router;
