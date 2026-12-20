const express = require('express');
const c = require('../controllers/orderController');
const { protect } = require('../middleware/auth');
const { authorize } = require('../middleware/role');

const router = express.Router();

router.use(protect);

router.post('/', authorize('CUSTOMER'), c.createOrder);
router.get('/my', authorize('CUSTOMER'), c.getMyOrders);
router.get('/business', authorize('BUSINESS'), c.getBusinessOrders);
router.patch('/:id/cancel', authorize('CUSTOMER'), c.cancelOrder);

module.exports = router;
