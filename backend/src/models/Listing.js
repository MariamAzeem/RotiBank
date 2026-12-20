const mongoose = require('mongoose');

// The "rescue ladder" a food listing climbs as closing time approaches:
//
//   DISCOUNT  customers buy it at a normal discount
//      |  (automatically, at rescueAt)
//   RESCUE    price drops to the rescue price (default Rs 50), for approved community members
//      |  (automatically at donateAt, only if the business signed the donation agreement)
//   DONATION  a new free listing that only verified charities can claim
//
// DONATION listings can also be created directly by a business.
const LISTING_TYPES = ['DISCOUNT', 'RESCUE', 'DONATION'];
// ACTIVE   = visible and available
// SOLD_OUT = remainingQuantity hit 0 (comes back to ACTIVE if someone cancels)
// CLOSED   = business closed it, or it was converted to a donation
// EXPIRED  = pickupEnd passed while it was still ACTIVE
const LISTING_STATUSES = ['ACTIVE', 'SOLD_OUT', 'CLOSED', 'EXPIRED'];

const listingSchema = new mongoose.Schema(
  {
    business: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    title: { type: String, required: [true, 'Title is required'], trim: true },
    description: { type: String, trim: true },
    category: { type: String, trim: true }, // e.g. "Roti", "Biryani", "Bakery"
    type: { type: String, enum: LISTING_TYPES, required: true, index: true },

    quantity: { type: Number, required: true, min: 1 }, // originally listed
    remainingQuantity: { type: Number, required: true, min: 0 }, // still available right now
    unit: { type: String, default: 'pieces', trim: true },

    // Price per unit. For RESCUE listings discountedPrice already holds the rescue price.
    originalPrice: { type: Number, min: 0 },
    discountedPrice: { type: Number, min: 0 },

    pickupStart: { type: Date, default: Date.now },
    pickupEnd: { type: Date, required: [true, 'pickupEnd (closing time) is required'] },
    // Until when the food is actually safe to eat (e.g. next morning). Charities may collect until then.
    foodExpiresAt: Date,

    // ---- rescue ladder schedule (DISCOUNT listings) ----
    rescuePrice: { type: Number, min: 0 }, // price per unit once the rescue stage starts
    nudgeAt: Date, // when the business gets an advisor message ("slow seller, lower the price?")
    nudgeSentAt: Date,
    rescueAt: Date, // DISCOUNT -> RESCUE
    rescueStartedAt: Date,
    donateAt: Date, // leftovers -> DONATION (only when autoDonate is true)
    autoDonate: { type: Boolean, default: false }, // business pre-agreed to automatic donation
    autoDonated: { type: Boolean, default: false }, // this DONATION was created automatically

    address: { type: String, trim: true }, // defaults to the business address
    city: { type: String, trim: true },
    latitude: { type: Number, min: -90, max: 90 }, // defaults to the business location
    longitude: { type: Number, min: -180, max: 180 },

    status: { type: String, enum: LISTING_STATUSES, default: 'ACTIVE', index: true },

    // If this donation was created by the Sell -> Donate cascade, points to the original listing
    sourceListing: { type: mongoose.Schema.Types.ObjectId, ref: 'Listing' },
  },
  { timestamps: true }
);

// Lets the lifecycle engine find "what is due" quickly.
listingSchema.index({ status: 1, type: 1, rescueAt: 1 });
listingSchema.index({ status: 1, autoDonate: 1, donateAt: 1 });

module.exports = mongoose.model('Listing', listingSchema);
module.exports.LISTING_TYPES = LISTING_TYPES;
