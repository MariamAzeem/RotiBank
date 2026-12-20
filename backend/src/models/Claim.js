const mongoose = require('mongoose');

// A charity's claim on a DONATION listing.
// CLAIMED -> PICKED_UP (business verified the code)  or  CLAIMED -> CANCELLED
const claimSchema = new mongoose.Schema(
  {
    listing: { type: mongoose.Schema.Types.ObjectId, ref: 'Listing', required: true, index: true },
    charity: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    business: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    quantity: { type: Number, required: true, min: 1 },
    code: { type: String, required: true }, // 4-digit pickup code, e.g. "4821"
    status: { type: String, enum: ['CLAIMED', 'PICKED_UP', 'CANCELLED'], default: 'CLAIMED', index: true },
    pickedUpAt: Date,
    cancelledAt: Date,
  },
  { timestamps: true }
);

module.exports = mongoose.model('Claim', claimSchema);
