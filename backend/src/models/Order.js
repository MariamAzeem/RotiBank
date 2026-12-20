const mongoose = require('mongoose');

// A customer's purchase from a DISCOUNT or RESCUE listing (pay at pickup).
// PLACED -> PICKED_UP (business verified the code)  or  PLACED -> CANCELLED
const orderSchema = new mongoose.Schema(
  {
    listing: { type: mongoose.Schema.Types.ObjectId, ref: 'Listing', required: true, index: true },
    customer: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    business: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    // Which stage of the ladder the food was bought in. RESCUE = the Rs-50 community price.
    tier: { type: String, enum: ['DISCOUNT', 'RESCUE'], default: 'DISCOUNT', index: true },
    quantity: { type: Number, required: true, min: 1 },
    unitPrice: { type: Number, required: true, min: 0 },
    totalPrice: { type: Number, required: true, min: 0 },
    code: { type: String, required: true },
    status: { type: String, enum: ['PLACED', 'PICKED_UP', 'CANCELLED'], default: 'PLACED', index: true },
    pickedUpAt: Date,
    cancelledAt: Date,
  },
  { timestamps: true }
);

module.exports = mongoose.model('Order', orderSchema);
