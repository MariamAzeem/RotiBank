const express = require('express');
const { register, login, google, me, applyCommunity } = require('../controllers/authController');
const { protect } = require('../middleware/auth');
const { authorize } = require('../middleware/role');
const { authLimiter } = require('../utils/rateLimit');

const router = express.Router();

router.post('/register', authLimiter, register);
router.post('/login', authLimiter, login);
router.post('/google', authLimiter, google);
router.get('/me', protect, me);

// A customer asks to buy food at the Rs-50 rescue price; an admin reviews it.
router.post('/community-application', protect, authorize('CUSTOMER'), applyCommunity);

module.exports = router;
