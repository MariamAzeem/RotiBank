const express = require('express');
const c = require('../controllers/listingController');
const { protect } = require('../middleware/auth');
const { authorize, requireApprovedCharity } = require('../middleware/role');

const router = express.Router();

// Every listing route needs a login: nobody browses anonymously, and what you can
// see depends on your role (see getListings / getListing).
router.use(protect);

router.post('/', authorize('BUSINESS'), c.createListing);
router.get('/', authorize('CUSTOMER', 'CHARITY', 'ADMIN'), requireApprovedCharity, c.getListings);

// "/mine" must come before "/:id", otherwise Express would treat "mine" as an id.
router.get('/mine', authorize('BUSINESS'), c.getMyListings);

router.get('/:id', c.getListing);
router.get('/:id/advice', authorize('BUSINESS'), c.getAdvice);
router.patch('/:id', authorize('BUSINESS'), c.updateListing);
router.delete('/:id', authorize('BUSINESS'), c.closeListing);
router.post('/:id/donate-remaining', authorize('BUSINESS'), c.donateRemaining);

module.exports = router;
