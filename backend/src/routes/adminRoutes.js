const express = require('express');
const c = require('../controllers/adminController');
const { protect } = require('../middleware/auth');
const { authorize } = require('../middleware/role');

const router = express.Router();

// Everything here is ADMIN only.
router.use(protect, authorize('ADMIN'));

router.get('/stats', c.getStats);

router.get('/charities', c.listCharities); // ?status=PENDING|APPROVED|REJECTED
router.patch('/charities/:id/approve', c.approveCharity);
router.patch('/charities/:id/reject', c.rejectCharity); // body: { reason? }

// People who applied to buy at the rescue price
router.get('/community', c.listCommunity); // ?status=PENDING|APPROVED|REJECTED
router.patch('/community/:id/approve', c.approveCommunity);
router.patch('/community/:id/reject', c.rejectCommunity); // body: { reason? }

router.get('/users', c.listUsers); // ?role=BUSINESS
router.patch('/users/:id/active', c.setUserActive); // body: { isActive: true|false }

router.get('/listings', c.listListings); // ?type= &status=
router.get('/claims', c.listClaims); // ?status=

// Run the lifecycle engine now (demo helper): ?at=<ISO date> fast-forwards the clock
router.post('/lifecycle/run', c.runLifecycleNow);

module.exports = router;
