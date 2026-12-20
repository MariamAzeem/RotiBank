const mongoose = require('mongoose');

// In-app notifications (the bell icon). The frontend polls GET /api/notifications.
const NOTIFICATION_TYPES = [
  'NUDGE', // advisor: slow seller, consider lowering the price
  'RESCUE_STARTED', // business: your listing moved to the rescue price
  'RESCUE_AVAILABLE', // community member: cheap food nearby
  'AUTO_DONATED', // business: leftovers were donated automatically
  'NEW_DONATION', // charity: a donation is waiting
  'ORDER_PLACED', // business
  'CLAIM_CREATED', // business
  'COMMUNITY_APPROVED', // customer
  'COMMUNITY_REJECTED', // customer
  'CHARITY_APPROVED', // charity
  'CHARITY_REJECTED', // charity
];

const notificationSchema = new mongoose.Schema(
  {
    user: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    type: { type: String, enum: NOTIFICATION_TYPES, required: true },
    title: { type: String, required: true },
    message: { type: String, required: true },
    data: { type: mongoose.Schema.Types.Mixed }, // e.g. { listingId } so the app can deep-link
    read: { type: Boolean, default: false },
  },
  { timestamps: true }
);

notificationSchema.index({ user: 1, read: 1, createdAt: -1 });

module.exports = mongoose.model('Notification', notificationSchema);
module.exports.NOTIFICATION_TYPES = NOTIFICATION_TYPES;
