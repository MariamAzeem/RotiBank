// Fills the database with demo data for the hackathon presentation.
//   npm run seed:demo
// WARNING: wipes users, listings, claims, orders and notifications first. It refuses to run
// when NODE_ENV=production.
require('dotenv').config();
const mongoose = require('mongoose');
const User = require('../models/User');
const Listing = require('../models/Listing');
const Claim = require('../models/Claim');
const Order = require('../models/Order');
const Notification = require('../models/Notification');

const PASSWORD = 'Password123!';
const mins = (n) => new Date(Date.now() + n * 60 * 1000);

(async () => {
  if (process.env.NODE_ENV === 'production') {
    console.error('Refusing to seed demo data in production.');
    process.exit(1);
  }
  if (!process.env.MONGO_URI) {
    console.error('MONGO_URI is missing in .env');
    process.exit(1);
  }
  await mongoose.connect(process.env.MONGO_URI);
  await Promise.all([
    User.deleteMany({}), Listing.deleteMany({}), Claim.deleteMany({}), Order.deleteMany({}), Notification.deleteMany({}),
  ]);

  // create() (not insertMany) so the password-hashing hook runs
  const admin = await User.create({ name: process.env.ADMIN_NAME || 'Admin', email: (process.env.ADMIN_EMAIL || 'admin@rotibank.com').toLowerCase(), password: process.env.ADMIN_PASSWORD || PASSWORD, role: 'ADMIN' });
  const bakery = await User.create({
    name: 'Ayesha (ABC Bakery)', email: 'bakery@demo.com', password: PASSWORD, role: 'BUSINESS',
    organizationName: 'ABC Bakery', address: 'Shop 4, Saddar', city: 'Karachi', phone: '0300-1111111',
    latitude: 24.8607, longitude: 67.0011,
    // ABC Bakery signed the standing agreement: unsold food is donated automatically
    donationAgreement: { autoDonate: true, acceptedAt: new Date(), version: 'v1' },
  });
  const restaurant = await User.create({
    name: 'Bilal (Karachi Kitchen)', email: 'kitchen@demo.com', password: PASSWORD, role: 'BUSINESS',
    organizationName: 'Karachi Kitchen', address: 'Tariq Road', city: 'Karachi', phone: '0300-2222222',
    latitude: 24.8738, longitude: 67.0614,
    // Karachi Kitchen has NOT signed it: its leftovers only go to charity if the owner taps "donate"
  });
  const charity = await User.create({
    name: 'Hope Shelter', email: 'charity@demo.com', password: PASSWORD, role: 'CHARITY',
    organizationName: 'Hope Shelter', registrationNumber: 'REG-2021-0457', documentUrl: 'https://example.com/docs/hope.pdf',
    address: 'Clifton', city: 'Karachi', latitude: 24.8138, longitude: 67.03,
    verificationStatus: 'APPROVED', isApproved: true,
  });
  await User.create({
    name: 'New Hands NGO', email: 'pending@demo.com', password: PASSWORD, role: 'CHARITY',
    organizationName: 'New Hands NGO', registrationNumber: 'REG-2024-0911', documentUrl: 'https://example.com/docs/newhands.pdf',
    city: 'Karachi', verificationStatus: 'PENDING', isApproved: false,
  });
  await User.create({ name: 'Moeza', email: 'customer@demo.com', password: PASSWORD, role: 'CUSTOMER', city: 'Karachi' });
  // An approved community member: can buy food at the Rs-50 rescue price
  await User.create({
    name: 'Imran', email: 'needy@demo.com', password: PASSWORD, role: 'CUSTOMER', city: 'Karachi',
    communityStatus: 'APPROVED', communityReason: 'Daily wage worker, family of five', communityReviewedAt: new Date(),
  });
  // Waiting for the admin to review
  await User.create({
    name: 'Sana', email: 'applicant@demo.com', password: PASSWORD, role: 'CUSTOMER', city: 'Karachi',
    communityStatus: 'PENDING', communityReason: 'Lost my job last month and cannot afford regular meals',
  });

  const base = (b) => ({ business: b._id, address: b.address, city: b.city, latitude: b.latitude, longitude: b.longitude });
  await Listing.create([
    // THE DEMO LISTING. Moves through the whole ladder within ~8 minutes of seeding:
    //   +1 min   advisor nudge   +4 min   price drops to Rs 50   +8 min   leftovers donated automatically
    // 10 listed, only 2 sold so far: a slow seller, so the advisor has something to say
    { ...base(bakery), title: 'Croissants', category: 'Bakery', type: 'DISCOUNT', quantity: 10, remainingQuantity: 8,
      unit: 'pieces', originalPrice: 100, discountedPrice: 80, rescuePrice: 50, autoDonate: true,
      nudgeAt: mins(1), rescueAt: mins(4), donateAt: mins(8), pickupEnd: mins(45), foodExpiresAt: mins(600) },
    { ...base(bakery), title: 'Fresh Bread', category: 'Bakery', type: 'DONATION', quantity: 15, remainingQuantity: 15,
      unit: 'loaves', pickupEnd: mins(180) },
    // Default schedule (price drops 2 h before closing) and no agreement: the owner decides about donating
    { ...base(restaurant), title: 'Chicken Biryani Meals', category: 'Meals', type: 'DISCOUNT', quantity: 5, remainingQuantity: 5,
      unit: 'meals', originalPrice: 300, discountedPrice: 150, rescuePrice: 50, autoDonate: false,
      nudgeAt: mins(60), rescueAt: mins(120), donateAt: mins(210), pickupEnd: mins(240) },
    { ...base(restaurant), title: 'Roti', category: 'Roti', type: 'DONATION', quantity: 40, remainingQuantity: 40,
      unit: 'pieces', pickupEnd: mins(120) },
    // Already in the rescue stage: this is what community members see right now
    { ...base(restaurant), title: 'Samosas', category: 'Snacks', type: 'RESCUE', quantity: 12, remainingQuantity: 12,
      unit: 'pieces', originalPrice: 120, discountedPrice: 50, rescuePrice: 50, autoDonate: false,
      rescueStartedAt: new Date(), rescueAt: mins(-10), donateAt: mins(60), pickupEnd: mins(90) },
  ]);

  console.log('Demo data created. Password for every account: ' + PASSWORD);
  console.table([admin, bakery, restaurant, charity].map((u) => ({ role: u.role, email: u.email })));
  console.log('Also: pending@demo.com (CHARITY, waiting for approval), customer@demo.com (CUSTOMER),');
  console.log('      needy@demo.com (approved community member), applicant@demo.com (community application pending)');
  console.log('');
  console.log('Watch the Croissants listing: nudge in ~1 min, Rs 50 rescue price in ~4 min, auto-donation in ~8 min.');
  console.log('Or fast-forward as admin:  POST /api/admin/lifecycle/run?at=<ISO time 10 minutes from now>');
  await mongoose.disconnect();
})().catch((err) => {
  console.error(err);
  process.exit(1);
});
