const express = require('express');
const { getBusinessStats } = require('../controllers/statsController');
const { getAgreement, updateAgreement } = require('../controllers/businessController');
const { protect } = require('../middleware/auth');
const { authorize } = require('../middleware/role');

const router = express.Router();

router.use(protect, authorize('BUSINESS'));

// Business dashboard: "Today's impact"
router.get('/stats', getBusinessStats);

// The standing agreement that lets Roti Bank donate unsold food automatically
router.get('/agreement', getAgreement);
router.put('/agreement', updateAgreement);

module.exports = router;
