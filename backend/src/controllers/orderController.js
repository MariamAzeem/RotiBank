const Order = require('../models/Order');
const AppError = require('../utils/AppError');
const asyncHandler = require('../utils/asyncHandler');
const { positiveInt, requireFields } = require('../utils/validate');
const { reserveStock, releaseStock, generatePickupCode } = require('../utils/inventory');
const { notify } = require('../services/notify');

const maxPerOrder = () => Number(process.env.RESCUE_MAX_PER_ORDER) || 3;
const maxOpenOrders = () => Number(process.env.RESCUE_MAX_OPEN_ORDERS) || 2;

// POST /api/orders   (CUSTOMER)   body: { listingId, quantity }
// Payment is cash at pickup; the order reserves stock and returns a pickup code.
// Approved community members may also buy RESCUE listings (the Rs-50 food), with limits so that
// the cheap food reaches many people: a cap per order and a cap on open rescue orders.
const createOrder = asyncHandler(async (req, res) => {
  requireFields(req.body, ['listingId', 'quantity']);
  const qty = positiveInt(req.body.quantity);

  const member = req.user.communityStatus === 'APPROVED';
  const listing = await reserveStock(req.body.listingId, qty, member ? ['DISCOUNT', 'RESCUE'] : ['DISCOUNT']);

  let released = false;
  try {
    if (listing.type === 'RESCUE') {
      let problem = null;
      if (qty > maxPerOrder()) {
        problem = { message: `Rescue-price orders are limited to ${maxPerOrder()} per order`, status: 400 };
      } else {
        const open = await Order.countDocuments({ customer: req.user._id, tier: 'RESCUE', status: 'PLACED' });
        if (open >= maxOpenOrders()) {
          problem = {
            message: `You already have ${open} open rescue orders. Collect them first, so others can get food too.`,
            status: 409,
          };
        }
      }
      if (problem) {
        await releaseStock(listing._id, qty); // hand the food back
        released = true;
        throw new AppError(problem.message, problem.status);
      }
    }

    const code = await generatePickupCode(listing.business);
    const order = await Order.create({
      listing: listing._id,
      customer: req.user._id,
      business: listing.business,
      tier: listing.type,
      quantity: qty,
      unitPrice: listing.discountedPrice,
      totalPrice: listing.discountedPrice * qty,
      code,
    });

    await notify(listing.business, {
      type: 'ORDER_PLACED',
      title: 'New order',
      message: `${qty} ${listing.unit} of ${listing.title} reserved${listing.type === 'RESCUE' ? ' at the rescue price' : ''}. The customer will show a pickup code.`,
      data: { listingId: listing._id, orderId: order._id },
    });

    res.status(201).json({
      success: true,
      message: `Order placed! Show code #${code} at pickup and pay Rs. ${order.totalPrice}.`,
      order,
    });
  } catch (err) {
    // Any failure after reserving must give the stock back, exactly once.
    if (!released) await releaseStock(listing._id, qty);
    throw err;
  }
});

// GET /api/orders/my   (CUSTOMER)
const getMyOrders = asyncHandler(async (req, res) => {
  const orders = await Order.find({ customer: req.user._id })
    .populate('listing', 'title unit address city pickupEnd')
    .populate('business', 'organizationName address city phone')
    .sort({ createdAt: -1 });
  res.json({ success: true, count: orders.length, orders });
});

// GET /api/orders/business   (BUSINESS)  ?status=PLACED
const getBusinessOrders = asyncHandler(async (req, res) => {
  const filter = { business: req.user._id };
  if (req.query.status) filter.status = String(req.query.status).toUpperCase();
  const orders = await Order.find(filter)
    .populate('listing', 'title unit')
    .populate('customer', 'name phone')
    .sort({ createdAt: -1 });
  const safe = orders.map((o) => {
    const obj = o.toObject();
    delete obj.code; // business verifies by entering the customer's code, so it isn't shown here
    return obj;
  });
  res.json({ success: true, count: safe.length, orders: safe });
});

// PATCH /api/orders/:id/cancel   (CUSTOMER, owner)
const cancelOrder = asyncHandler(async (req, res) => {
  const order = await Order.findOneAndUpdate(
    { _id: req.params.id, customer: req.user._id, status: 'PLACED' },
    { status: 'CANCELLED', cancelledAt: new Date() },
    { new: true }
  );
  if (!order) throw new AppError('Active order not found', 404);

  await releaseStock(order.listing, order.quantity);
  res.json({ success: true, message: 'Order cancelled', order });
});

module.exports = { createOrder, getMyOrders, getBusinessOrders, cancelOrder };
