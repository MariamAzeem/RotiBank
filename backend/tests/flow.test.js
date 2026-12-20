// End-to-end tests for the whole Roti Bank flow, including the two race conditions.
//
// Run:  npm test
// Database: set TEST_MONGO_URI to a throwaway MongoDB (it is WIPED), or leave it unset and
// mongodb-memory-server will download and start a temporary one (needs internet on first run).
process.env.NODE_ENV = 'test';
process.env.JWT_SECRET = 'test-secret';

const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const mongoose = require('mongoose');
const request = require('supertest');

const app = require('../src/app');
const User = require('../src/models/User');

let mongod;
const inMinutes = (n) => new Date(Date.now() + n * 60000).toISOString();
const auth = (t) => ({ Authorization: `Bearer ${t.token}` });
const api = () => request(app);
const uniq = (() => { let i = 0; return (p) => `${p}${Date.now()}${i++}@test.com`; })();

async function register(role, extra = {}) {
  const body = { name: `${role} user`, email: uniq(role.toLowerCase()), password: 'secret123', role, ...extra };
  const res = await api().post('/api/auth/register').send(body);
  assert.equal(res.status, 201, JSON.stringify(res.body));
  return { token: res.body.token, user: res.body.user };
}
const newBusiness = (name = 'ABC Bakery') =>
  register('BUSINESS', { organizationName: name, address: 'Saddar', city: 'Karachi', latitude: 24.86, longitude: 67.0 });
const newCharity = () =>
  register('CHARITY', { organizationName: 'Hope Shelter', registrationNumber: 'REG-1', documentUrl: 'https://x.test/d.pdf' });

async function makeAdmin() {
  const email = uniq('admin');
  await User.create({ name: 'Admin', email, password: 'secret123', role: 'ADMIN' });
  const res = await api().post('/api/auth/login').send({ email, password: 'secret123' });
  return { token: res.body.token };
}
async function listing(biz, over = {}) {
  const res = await api().post('/api/listings').set(auth(biz)).send({
    title: 'Bread', type: 'DONATION', quantity: 10, unit: 'loaves', pickupEnd: inMinutes(120), ...over,
  });
  assert.equal(res.status, 201, JSON.stringify(res.body));
  return res.body.listing;
}

before(async () => {
  let uri = process.env.TEST_MONGO_URI;
  if (!uri) {
    const { MongoMemoryServer } = require('mongodb-memory-server');
    mongod = await MongoMemoryServer.create();
    uri = mongod.getUri('rotibank_test');
  }
  await mongoose.connect(uri);
  await mongoose.connection.dropDatabase();
  await Promise.all(Object.values(mongoose.models).map((m) => m.init()));
});
after(async () => {
  await mongoose.disconnect();
  if (mongod) await mongod.stop();
});

test('health check works without a login', async () => {
  const res = await api().get('/api/health');
  assert.equal(res.status, 200);
  assert.equal(res.body.message, 'Roti Bank backend is running');
});

test('registration rules', async () => {
  let res = await api().post('/api/auth/register').send({ name: 'x', email: uniq('a'), password: 'secret123', role: 'ADMIN' });
  assert.equal(res.status, 400, 'nobody can self-register as ADMIN');

  res = await api().post('/api/auth/register').send({
    name: 'c', email: uniq('c'), password: 'secret123', role: 'CHARITY', organizationName: 'NoReg',
  });
  assert.equal(res.status, 400, 'charity needs a registration number');

  const charity = await newCharity();
  assert.equal(charity.user.verificationStatus, 'PENDING');
  assert.equal(charity.user.isApproved, false);

  const dup = await api().post('/api/auth/register').send({
    name: 'c', email: charity.user.email, password: 'secret123', role: 'CUSTOMER',
  });
  assert.equal(dup.status, 409, 'duplicate email');

  const login = await api().post('/api/auth/login').send({ email: charity.user.email, password: 'wrong' });
  assert.equal(login.status, 401);
});

test('listings need a login, and donations are role-gated on the server', async () => {
  const biz = await newBusiness();
  const customer = await register('CUSTOMER');
  const pendingCharity = await newCharity();
  const donation = await listing(biz, { type: 'DONATION', title: 'Free Bread' });
  const discount = await listing(biz, { type: 'DISCOUNT', title: 'Cheap Bread', discountedPrice: 50, originalPrice: 100 });

  assert.equal((await api().get('/api/listings')).status, 401, 'anonymous');

  // CUSTOMER: sees the discount, never the donation
  let res = await api().get('/api/listings').set(auth(customer));
  assert.equal(res.status, 200);
  const ids = res.body.listings.map((l) => l._id);
  assert.ok(ids.includes(discount._id));
  assert.ok(!ids.includes(donation._id), 'customer must not see donations');
  assert.ok(res.body.listings.every((l) => l.type === 'DISCOUNT'));
  assert.equal((await api().get('/api/listings?type=DONATION').set(auth(customer))).status, 403);
  assert.equal((await api().get(`/api/listings/${donation._id}`).set(auth(customer))).status, 404);
  assert.equal((await api().get(`/api/listings/${discount._id}`).set(auth(customer))).status, 200);

  // PENDING charity: nothing, and cannot claim
  assert.equal((await api().get('/api/listings').set(auth(pendingCharity))).status, 403);
  assert.equal((await api().get(`/api/listings/${donation._id}`).set(auth(pendingCharity))).status, 404);
  assert.equal((await api().post('/api/claims').set(auth(pendingCharity)).send({ listingId: donation._id })).status, 403);

  // Roles that don't belong
  assert.equal((await api().post('/api/listings').set(auth(customer)).send({})).status, 403);
  assert.equal((await api().post('/api/orders').set(auth(pendingCharity)).send({ listingId: discount._id, quantity: 1 })).status, 403);

  // Another business cannot edit mine
  const other = await newBusiness('Other');
  assert.equal((await api().patch(`/api/listings/${donation._id}`).set(auth(other)).send({ title: 'hack' })).status, 403);
});

test('admin approval -> charity sees donations (and only donations)', async () => {
  const admin = await makeAdmin();
  const biz = await newBusiness();
  const charity = await newCharity();
  const donation = await listing(biz, { title: 'Roti' });
  await listing(biz, { type: 'DISCOUNT', title: 'Cheap', discountedPrice: 10 });

  assert.equal((await api().get('/api/admin/charities').set(auth(charity))).status, 403, 'only admins');

  const pending = await api().get('/api/admin/charities?status=PENDING').set(auth(admin));
  assert.ok(pending.body.charities.some((c) => c.id === charity.user.id));

  const ok = await api().patch(`/api/admin/charities/${charity.user.id}/approve`).set(auth(admin));
  assert.equal(ok.status, 200);
  assert.equal(ok.body.charity.verificationStatus, 'APPROVED');

  const res = await api().get('/api/listings').set(auth(charity));
  assert.equal(res.status, 200);
  assert.ok(res.body.listings.length >= 1);
  assert.ok(res.body.listings.every((l) => l.type === 'DONATION'), 'charity sees donations only');
  assert.ok(res.body.listings.some((l) => l._id === donation._id));
  assert.equal((await api().get('/api/listings?type=DISCOUNT').set(auth(charity))).status, 403);

  // Rejecting takes the access away again
  const rej = await api().patch(`/api/admin/charities/${charity.user.id}/reject`).set(auth(admin)).send({ reason: 'Bad docs' });
  assert.equal(rej.body.charity.verificationStatus, 'REJECTED');
  assert.equal((await api().get('/api/listings').set(auth(charity))).status, 403);

  const stats = await api().get('/api/admin/stats').set(auth(admin));
  assert.equal(stats.status, 200);
  assert.ok('pendingCharities' in stats.body.stats);
});

test('two charities claim the same donation at the same instant: exactly one wins', async () => {
  const admin = await makeAdmin();
  const biz = await newBusiness();
  const a = await newCharity();
  const b = await newCharity();
  for (const c of [a, b]) await api().patch(`/api/admin/charities/${c.user.id}/approve`).set(auth(admin));
  const donation = await listing(biz, { quantity: 10 });

  const [r1, r2] = await Promise.all([
    api().post('/api/claims').set(auth(a)).send({ listingId: donation._id }),
    api().post('/api/claims').set(auth(b)).send({ listingId: donation._id }),
  ]);
  assert.deepEqual([r1.status, r2.status].sort(), [201, 409]);

  const winner = r1.status === 201 ? r1 : r2;
  const claim = winner.body.claim;
  assert.match(claim.code, /^\d{4}$/);

  const l = await api().get(`/api/listings/${donation._id}`).set(auth(biz));
  assert.equal(l.body.listing.remainingQuantity, 0);
  assert.equal(l.body.listing.status, 'SOLD_OUT');

  // Business list never reveals the code
  const bc = await api().get('/api/claims/business').set(auth(biz));
  assert.equal(bc.body.claims.length, 1);
  assert.equal(bc.body.claims[0].code, undefined);

  // Verify: wrong code, someone else's business, right code, reuse
  assert.equal((await api().post('/api/pickup/verify').set(auth(biz)).send({ code: claim.code === '1234' ? '4321' : '1234' })).status, 404);
  const stranger = await newBusiness('Stranger');
  assert.equal((await api().post('/api/pickup/verify').set(auth(stranger)).send({ code: claim.code })).status, 404);
  const ok = await api().post('/api/pickup/verify').set(auth(biz)).send({ code: `#${claim.code}` });
  assert.equal(ok.status, 200);
  assert.equal(ok.body.kind, 'CLAIM');
  assert.equal((await api().post('/api/pickup/verify').set(auth(biz)).send({ code: claim.code })).status, 404, 'code is single-use');
});

test('customers cannot oversell: concurrent orders for the last items', async () => {
  const biz = await newBusiness();
  const c1 = await register('CUSTOMER');
  const c2 = await register('CUSTOMER');
  const l = await listing(biz, { type: 'DISCOUNT', quantity: 5, discountedPrice: 50, originalPrice: 100 });

  const [r1, r2] = await Promise.all([
    api().post('/api/orders').set(auth(c1)).send({ listingId: l._id, quantity: 3 }),
    api().post('/api/orders').set(auth(c2)).send({ listingId: l._id, quantity: 3 }),
  ]);
  assert.deepEqual([r1.status, r2.status].sort(), [201, 409]);
  const winner = r1.status === 201 ? r1 : r2;
  assert.equal(winner.body.order.totalPrice, 150);

  let cur = await api().get(`/api/listings/${l._id}`).set(auth(c1));
  assert.equal(cur.body.listing.remainingQuantity, 2);

  const last = await api().post('/api/orders').set(auth(c1)).send({ listingId: l._id, quantity: 2 });
  assert.equal(last.status, 201);
  cur = await api().get(`/api/listings/${l._id}`).set(auth(c1));
  assert.equal(cur.body.listing.status, 'SOLD_OUT');

  // Cancelling gives the stock back and re-opens the listing
  const cancel = await api().patch(`/api/orders/${last.body.order._id}/cancel`).set(auth(c1));
  assert.equal(cancel.status, 200);
  cur = await api().get(`/api/listings/${l._id}`).set(auth(c1));
  assert.equal(cur.body.listing.status, 'ACTIVE');
  assert.equal(cur.body.listing.remainingQuantity, 2);
});

test('Sell -> Donate cascade end to end', async () => {
  const admin = await makeAdmin();
  const biz = await newBusiness();
  const customer = await register('CUSTOMER');
  const charity = await newCharity();
  await api().patch(`/api/admin/charities/${charity.user.id}/approve`).set(auth(admin));

  // 20 croissants closing in 30 minutes
  const l = await listing(biz, {
    type: 'DISCOUNT', title: 'Croissants', quantity: 20, unit: 'pieces', discountedPrice: 50, originalPrice: 100, pickupEnd: inMinutes(30),
  });
  const mine = await api().get('/api/listings/mine').set(auth(biz));
  assert.equal(mine.body.listings.find((x) => x._id === l._id).suggestDonate, true, 'close to closing -> suggest donating');

  const order = await api().post('/api/orders').set(auth(customer)).send({ listingId: l._id, quantity: 12 });
  assert.equal(order.status, 201);
  assert.equal((await api().post('/api/pickup/verify').set(auth(biz)).send({ code: order.body.order.code })).body.kind, 'ORDER');

  const cascade = await api().post(`/api/listings/${l._id}/donate-remaining`).set(auth(biz)).send({});
  assert.equal(cascade.status, 201, JSON.stringify(cascade.body));
  assert.equal(cascade.body.sold, 12);
  assert.equal(cascade.body.donated, 8);
  assert.equal(cascade.body.donation.type, 'DONATION');
  assert.equal(cascade.body.donation.sourceListing, l._id);

  // Original is closed: customers can't buy the donated food any more, and can't donate twice
  assert.equal((await api().post('/api/orders').set(auth(customer)).send({ listingId: l._id, quantity: 1 })).status, 409);
  assert.equal((await api().post(`/api/listings/${l._id}/donate-remaining`).set(auth(biz)).send({})).status, 409);

  // Charity claims the 8 and the business verifies
  const claim = await api().post('/api/claims').set(auth(charity)).send({ listingId: cascade.body.donation._id });
  assert.equal(claim.status, 201);
  assert.equal(claim.body.claim.quantity, 8);
  assert.equal((await api().post('/api/pickup/verify').set(auth(biz)).send({ code: claim.body.claim.code })).status, 200);

  // Impact numbers: 12 sold + 8 donated = 20 rescued, 0 wasted
  const stats = await api().get('/api/business/stats').set(auth(biz));
  assert.equal(stats.status, 200);
  assert.equal(stats.body.stats.itemsSold, 12);
  assert.equal(stats.body.stats.itemsDonated, 8);
  assert.equal(stats.body.stats.itemsRescued, 20);
  assert.equal(stats.body.stats.itemsUnrescued, 0);
});

test('distance sorting for nearby listings', async () => {
  const near = await newBusiness('Near');
  const far = await register('BUSINESS', {
    organizationName: 'Far', address: 'Lahore', city: 'Karachi', latitude: 31.5, longitude: 74.3,
  });
  const customer = await register('CUSTOMER');
  const nearL = await listing(near, { type: 'DISCOUNT', title: 'Near item', discountedPrice: 5 });
  const farL = await listing(far, { type: 'DISCOUNT', title: 'Far item', discountedPrice: 5 });

  const res = await api().get('/api/listings?lat=24.86&lng=67.0&category=').set(auth(customer));
  const order = res.body.listings.map((l) => l._id);
  assert.ok(order.indexOf(nearL._id) < order.indexOf(farL._id), 'nearest first');
  assert.ok(res.body.listings.find((l) => l._id === nearL._id).distanceKm < 1);

  const radius = await api().get('/api/listings?lat=24.86&lng=67.0&radiusKm=50').set(auth(customer));
  assert.ok(!radius.body.listings.some((l) => l._id === farL._id), 'outside the radius');
});
