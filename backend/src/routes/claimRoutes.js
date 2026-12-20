const express = require('express');
const c = require('../controllers/claimController');
const { protect } = require('../middleware/auth');
const { authorize, requireApprovedCharity } = require('../middleware/role');

const router = express.Router();

router.use(protect);

// Only an APPROVED charity can claim a donation.
router.post('/', authorize('CHARITY'), requireApprovedCharity, c.createClaim);
router.get('/my', authorize('CHARITY'), c.getMyClaims);
router.get('/business', authorize('BUSINESS'), c.getBusinessClaims);
router.patch('/:id/cancel', authorize('CHARITY'), c.cancelClaim);

module.exports = router;
