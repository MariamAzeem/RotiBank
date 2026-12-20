// End-to-end tests for the rescue ladder: community eligibility, the Rs-50 stage,
// the automatic donation agreement, the advisor, notifications and Google sign-in.
//
// Run:  npm test      (needs a database: see tests/flow.test.js for TEST_MONGO_URI)
process.env.NODE_ENV = 'test';
process.env.JWT_SECRET = 'test-secret';
process.env.CHARITY_NOTIFY_LIMIT = '50';

const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const mongoose = require('mongoose');
const request = require('supertest');

const app = require('../src/app');
const User = require('../src/models/User');
const Listing = require('../src/models/Listing');
const { runLifecycle } = require('../src/services/lifecycle');
const googleAuth = require('../src/services/googleAuth');

let mongod;
const inMinutes = (n) => new Date(Date.now() + n * 60000).toISOString();
const ago = (ms) => new Date(Date.now() - ms);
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
  register('CHARITY', { organizationName: 'Hope Shelter', registrationNumber: 'REG-1', city: 'Karachi' });

async function makeAdmin() {
  const email = uniq('admin');
  await User.create({ name: 'Admin', email, password: 'secret123', role: 'ADMIN' });
  const res = await api().post('/api/auth/login').send({ email, password: 'secret123' });
  return { token: res.body.token };
}
async function approvedCharity(admin) {
  const c = await newCharity();
  await api().patch(`/api/admin/charities/${c.user.id}/approve`).set(auth(admin));
  return c;
}
async function approvedMember(admin) {
  const m = await register('CUSTOMER', { city: 'Karachi' });
  const apply = await api().post('/api/auth/community-application').set(auth(m)).send({ reason: 'Cannot afford regular meals' });
  assert.equal(apply.status, 201, JSON.stringify(apply.body));
  const ok = await api().patch(`/api/admin/community/${m.user.id}/approve`).set(auth(admin));
  assert.equal(ok.status, 200);
  return m;
}
async function discount(biz, over = {}) {
  const res = await api().post('/api/listings').set(auth(biz)).send({
    title: 'Croissants', type: 'DISCOUNT', quantity: 10, unit: 'pieces', discountedPrice: 100, originalPrice: 150,
    pickupEnd: inMinutes(180), ...over,
  });
  assert.equal(res.status, 201, JSON.stringify(res.body));
  return res.body.listing;
}
const notifications = async (who) => (await api().get('/api/notifications').set(auth(who))).body;
const reload = (id) => Listing.findById(id);

before(async () => {
  let uri = process.env.TEST_MONGO_URI;
  if (!uri) {
    const { MongoMemoryServer } = require('mongodb-memory-server');
    mongod = await MongoMemoryServer.create();
    uri = mongod.getUri('rotibank_rescue_test');
  }
  await mongoose.connect(uri);
  await mongoose.connection.dropDatabase();
  await Promise.all(Object.values(mongoose.models).map((m) => m.init()));
});
after(async () => {
  await mongoose.disconnect();
  if (mongod) await mongod.stop();
});

test('a new DISCOUNT listing gets a valid schedule; bad schedules are refused', async () => {
  const biz = await newBusiness();
  const l = await discount(biz);
  assert.equal(l.rescuePrice, 50, 'default rescue price');
  assert.ok(new Date(l.nudgeAt) < new Date(l.rescueAt));
  assert.ok(new Date(l.rescueAt) < new Date(l.donateAt));
  assert.ok(new Date(l.donateAt) <= new Date(l.pickupEnd));
  assert.equal(l.autoDonate, false, 'no agreement signed yet');

  const bad = await api().post('/api/listings').set(auth(biz)).send({
    title: 'X', type: 'DISCOUNT', quantity: 5, discountedPrice: 10, pickupEnd: inMinutes(60),
    rescueAt: inMinutes(50), donateAt: inMinutes(20),
  });
  assert.equal(bad.status, 400, 'rescue after donate');

  const direct = await api().post('/api/listings').set(auth(biz)).send({
    title: 'X', type: 'RESCUE', quantity: 5, discountedPrice: 10, pickupEnd: inMinutes(60),
  });
  assert.equal(direct.status, 400, 'RESCUE cannot be created directly');

  const noAgreement = await api().post('/api/listings').set(auth(biz)).send({
    title: 'X', type: 'DISCOUNT', quantity: 5, discountedPrice: 10, pickupEnd: inMinutes(60), autoDonate: true,
  });
  assert.equal(noAgreement.status, 400, 'cannot opt in without the agreement');
});

test('at rescueAt the price drops to Rs 50, and only approved community members can see or buy it', async () => {
  const admin = await makeAdmin();
  const biz = await newBusiness();
  const regular = await register('CUSTOMER', { city: 'Karachi' });
  const member = await approvedMember(admin);
  const l = await discount(biz, { quantity: 10 });

  // Time passes: rescueAt arrives and the engine runs.
  await Listing.updateOne({ _id: l._id }, { rescueAt: ago(1000) });
  const summary = await runLifecycle();
  assert.ok(summary.rescued >= 1);
  const after1 = await reload(l._id);
  assert.equal(after1.type, 'RESCUE');
  assert.equal(after1.discountedPrice, 50);

  // Running again does nothing more for this listing (idempotent)
  const again = await runLifecycle();
  assert.equal((await reload(l._id)).discountedPrice, 50);
  assert.equal(again.rescued, 0);

  // Regular customer: the listing disappeared from their marketplace, and every door is closed
  const regList = await api().get('/api/listings').set(auth(regular));
  assert.ok(!regList.body.listings.some((x) => x._id === l._id));
  assert.equal((await api().get('/api/listings?type=RESCUE').set(auth(regular))).status, 403);
  assert.equal((await api().get(`/api/listings/${l._id}`).set(auth(regular))).status, 404);
  assert.equal((await api().post('/api/orders').set(auth(regular)).send({ listingId: l._id, quantity: 1 })).status, 403);

  // Community member: sees it at Rs 50 and gets notified
  const memList = await api().get('/api/listings?type=RESCUE').set(auth(member));
  assert.equal(memList.status, 200);
  const seen = memList.body.listings.find((x) => x._id === l._id);
  assert.equal(seen.discountedPrice, 50);
  const note = await notifications(member);
  assert.ok(note.notifications.some((n) => n.type === 'RESCUE_AVAILABLE' && n.data.listingId === l._id));

  // The business is told too
  const bizNote = await notifications(biz);
  assert.ok(bizNote.notifications.some((n) => n.type === 'RESCUE_STARTED'));

  // Limits: max 3 per order, max 2 open rescue orders; a refused order puts the food back
  assert.equal((await api().post('/api/orders').set(auth(member)).send({ listingId: l._id, quantity: 4 })).status, 400);
  assert.equal((await reload(l._id)).remainingQuantity, 10, 'refused order returned the stock');

  const a = await api().post('/api/orders').set(auth(member)).send({ listingId: l._id, quantity: 2 });
  assert.equal(a.status, 201, JSON.stringify(a.body));
  assert.equal(a.body.order.tier, 'RESCUE');
  assert.equal(a.body.order.unitPrice, 50);
  assert.equal(a.body.order.totalPrice, 100);
  assert.equal((await api().post('/api/orders').set(auth(member)).send({ listingId: l._id, quantity: 1 })).status, 201);
  const third = await api().post('/api/orders').set(auth(member)).send({ listingId: l._id, quantity: 1 });
  assert.equal(third.status, 409, 'third open rescue order');
  assert.equal((await reload(l._id)).remainingQuantity, 7, 'only the two accepted orders took stock');

  // Business stats count the rescue sales
  const stats = await api().get('/api/business/stats').set(auth(biz));
  assert.equal(stats.body.stats.itemsRescueSold, 3);
});

test('community application: apply once, admin decides, rejected people can re-apply', async () => {
  const admin = await makeAdmin();
  const person = await register('CUSTOMER');

  assert.equal((await api().post('/api/auth/community-application').set(auth(person)).send({ reason: 'short' })).status, 400);
  const apply = await api().post('/api/auth/community-application').set(auth(person)).send({ reason: 'Lost my job, family of four' });
  assert.equal(apply.status, 201);
  assert.equal(apply.body.user.communityStatus, 'PENDING');
  assert.equal((await api().post('/api/auth/community-application').set(auth(person)).send({ reason: 'Applying again now' })).status, 409);

  const biz = await newBusiness();
  assert.equal((await api().post('/api/auth/community-application').set(auth(biz)).send({ reason: 'I am a business' })).status, 403);
  assert.equal((await api().get('/api/admin/community').set(auth(person))).status, 403);

  const pending = await api().get('/api/admin/community').set(auth(admin));
  assert.ok(pending.body.applicants.some((u) => u.id === person.user.id && u.communityReason));

  const rej = await api().patch(`/api/admin/community/${person.user.id}/reject`).set(auth(admin)).send({ reason: 'Please add a reference' });
  assert.equal(rej.body.user.communityStatus, 'REJECTED');
  assert.ok((await notifications(person)).notifications.some((n) => n.type === 'COMMUNITY_REJECTED'));

  const again = await api().post('/api/auth/community-application').set(auth(person)).send({ reason: 'Reference: Hope Shelter, Clifton' });
  assert.equal(again.status, 201, 'a rejected applicant may apply again');
  await api().patch(`/api/admin/community/${person.user.id}/approve`).set(auth(admin));
  const me = await api().get('/api/auth/me').set(auth(person));
  assert.equal(me.body.user.communityStatus, 'APPROVED');
});

test('donation agreement: leftovers are donated automatically, and withdrawing it stops that', async () => {
  const admin = await makeAdmin();
  const charity = await approvedCharity(admin);
  const biz = await newBusiness('Agreed Bakery');

  // Turning it on needs explicit acceptance
  assert.equal((await api().put('/api/business/agreement').set(auth(biz)).send({ autoDonate: true })).status, 400);
  const terms = await api().get('/api/business/agreement').set(auth(biz));
  assert.ok(terms.body.terms.length > 0);
  const signed = await api().put('/api/business/agreement').set(auth(biz)).send({ autoDonate: true, accept: true });
  assert.equal(signed.status, 200);
  assert.equal(signed.body.agreement.autoDonate, true);
  assert.equal((await api().put('/api/business/agreement').set(auth({ token: charity.token })).send({ autoDonate: true, accept: true })).status, 403);

  const l = await discount(biz, { quantity: 20, foodExpiresAt: inMinutes(900) });
  assert.equal(l.autoDonate, true, 'inherits the agreement');

  // 12 get sold at the discount price first
  const customer = await register('CUSTOMER');
  assert.equal((await api().post('/api/orders').set(auth(customer)).send({ listingId: l._id, quantity: 12 })).status, 201);

  // donateAt arrives
  await Listing.updateOne({ _id: l._id }, { rescueAt: ago(120000), donateAt: ago(1000) });
  const summary = await runLifecycle();
  assert.ok(summary.donated >= 1);

  const original = await reload(l._id);
  assert.equal(original.status, 'CLOSED');
  assert.equal(original.remainingQuantity, 0);
  const donation = await Listing.findOne({ sourceListing: l._id });
  assert.equal(donation.type, 'DONATION');
  assert.equal(donation.quantity, 8);
  assert.equal(donation.autoDonated, true);
  assert.equal(donation.pickupEnd.getTime(), new Date(original.foodExpiresAt).getTime(), 'collectable until the food expires');

  // The charity was told and can claim; the business was told and stats show the split
  assert.ok((await notifications(charity)).notifications.some((n) => n.type === 'NEW_DONATION' && n.data.listingId === String(donation._id)));
  assert.ok((await notifications(biz)).notifications.some((n) => n.type === 'AUTO_DONATED'));
  const claim = await api().post('/api/claims').set(auth(charity)).send({ listingId: String(donation._id) });
  assert.equal(claim.status, 201);
  const stats = await api().get('/api/business/stats').set(auth(biz));
  assert.equal(stats.body.stats.itemsSold, 12);
  assert.equal(stats.body.stats.itemsAutoDonated, 8);

  // Withdrawing the agreement stops automatic donation for listings that already exist
  const l2 = await discount(biz, { quantity: 5 });
  await api().put('/api/business/agreement').set(auth(biz)).send({ autoDonate: false });
  await Listing.updateOne({ _id: l2._id }, { rescueAt: ago(120000), donateAt: ago(1000) });
  await runLifecycle();
  assert.equal(await Listing.countDocuments({ sourceListing: l2._id }), 0, 'nothing donated after withdrawal');
  assert.equal((await reload(l2._id)).type, 'RESCUE', 'but the price still dropped');
});

test('the advisor nudges a slow seller once, and /advice explains', async () => {
  const biz = await newBusiness();
  const l = await discount(biz, { quantity: 20 });

  const advice = await api().get(`/api/listings/${l._id}/advice`).set(auth(biz));
  assert.equal(advice.status, 200);
  assert.equal(advice.body.recommendation.action, 'LOWER_PRICE');
  assert.ok(advice.body.recommendation.suggestedPrice >= 50);
  assert.ok(advice.body.message.length > 10);
  const other = await newBusiness('Other');
  assert.equal((await api().get(`/api/listings/${l._id}/advice`).set(auth(other))).status, 403);

  await Listing.updateOne({ _id: l._id }, { nudgeAt: ago(1000) });
  const first = await runLifecycle();
  assert.ok(first.nudged >= 1);
  await runLifecycle();
  const nudges = (await notifications(biz)).notifications.filter((n) => n.type === 'NUDGE' && n.data.listingId === l._id);
  assert.equal(nudges.length, 1, 'exactly one nudge');
});

test('notifications: list, unread count, mark read', async () => {
  const biz = await newBusiness();
  const customer = await register('CUSTOMER');
  const l = await discount(biz);
  await api().post('/api/orders').set(auth(customer)).send({ listingId: l._id, quantity: 1 });

  const list = await notifications(biz);
  assert.ok(list.unreadCount >= 1);
  const first = list.notifications[0];
  assert.equal((await api().patch(`/api/notifications/${first._id}/read`).set(auth(customer))).status, 404, 'not yours');
  assert.equal((await api().patch(`/api/notifications/${first._id}/read`).set(auth(biz))).status, 200);
  await api().post('/api/notifications/read-all').set(auth(biz));
  assert.equal((await notifications(biz)).unreadCount, 0);
});

test('expired listings are marked EXPIRED, and an admin can fast-forward the clock safely', async () => {
  const admin = await makeAdmin();
  const biz = await newBusiness();
  const stale = await discount(biz, { quantity: 6 });
  await Listing.updateOne({ _id: stale._id }, { pickupEnd: ago(1000), rescueAt: ago(5000), donateAt: ago(2000) });
  const run = await api().post('/api/admin/lifecycle/run').set(auth(admin));
  assert.equal(run.status, 200);
  assert.equal(run.body.simulated, false);
  assert.equal((await reload(stale._id)).status, 'EXPIRED');
  const stats = await api().get('/api/business/stats').set(auth(biz));
  assert.equal(stats.body.stats.itemsUnrescued, 6);

  // Fast-forward: moves prices but never expires anything
  const fresh = await discount(biz, { quantity: 4 });
  const future = new Date(Date.now() + 170 * 60000).toISOString(); // just before closing
  const sim = await api().post(`/api/admin/lifecycle/run?at=${encodeURIComponent(future)}`).set(auth(admin));
  assert.equal(sim.body.simulated, true);
  assert.equal(sim.body.summary.expired, 0);
  assert.equal((await reload(fresh._id)).type, 'RESCUE');
  assert.equal((await reload(fresh._id)).status, 'ACTIVE');

  assert.equal((await api().post('/api/admin/lifecycle/run').set(auth(biz))).status, 403);
  assert.equal((await api().post('/api/admin/lifecycle/run?at=nonsense').set(auth(admin))).status, 400);
});

test('Google sign-in: new user, returning user, account linking, unverified email', async () => {
  const original = googleAuth.verifyGoogleToken;
  const profile = (over = {}) => ({ sub: 'g-' + Date.now() + Math.random(), email: uniq('g'), emailVerified: true, name: 'Gina', picture: 'http://x/p.png', ...over });
  try {
    // brand-new person: first call asks which kind of account, second creates it
    const p = profile();
    googleAuth.verifyGoogleToken = async () => p;
    const probe = await api().post('/api/auth/google').send({ credential: 'tok' });
    assert.equal(probe.status, 200);
    assert.equal(probe.body.needsRegistration, true);
    assert.equal(probe.body.profile.email, p.email);

    const created = await api().post('/api/auth/google').send({ credential: 'tok', role: 'CUSTOMER', city: 'Karachi' });
    assert.equal(created.status, 201, JSON.stringify(created.body));
    assert.equal(created.body.user.googleLinked, true);
    const me = await api().get('/api/auth/me').set({ Authorization: `Bearer ${created.body.token}` });
    assert.equal(me.body.user.email, p.email);

    // returning user: plain login, and a Google-only account has no password
    const back = await api().post('/api/auth/google').send({ credential: 'tok' });
    assert.equal(back.status, 200);
    assert.equal(back.body.user.id, created.body.user.id);
    assert.equal((await api().post('/api/auth/login').send({ email: p.email, password: 'anything123' })).status, 401);

    // a charity signing up with Google still needs its registration number and the admin's approval
    const c = profile();
    googleAuth.verifyGoogleToken = async () => c;
    assert.equal((await api().post('/api/auth/google').send({ credential: 't', role: 'CHARITY', organizationName: 'NGO' })).status, 400);
    const ch = await api().post('/api/auth/google').send({ credential: 't', role: 'CHARITY', organizationName: 'NGO', registrationNumber: 'R-9' });
    assert.equal(ch.status, 201);
    assert.equal(ch.body.user.verificationStatus, 'PENDING');

    // an existing password account with the same verified email gets linked
    const local = await register('CUSTOMER');
    googleAuth.verifyGoogleToken = async () => profile({ email: local.user.email });
    const linked = await api().post('/api/auth/google').send({ credential: 'tok' });
    assert.equal(linked.status, 200);
    assert.equal(linked.body.user.id, local.user.id);
    assert.equal(linked.body.user.googleLinked, true);

    // unverified Google email is refused; ADMIN can never be created this way
    googleAuth.verifyGoogleToken = async () => profile({ emailVerified: false });
    assert.equal((await api().post('/api/auth/google').send({ credential: 'tok' })).status, 401);
    googleAuth.verifyGoogleToken = async () => profile();
    assert.equal((await api().post('/api/auth/google').send({ credential: 'tok', role: 'ADMIN' })).status, 400);
  } finally {
    googleAuth.verifyGoogleToken = original;
  }
});

test('public impact numbers need no login', async () => {
  const res = await api().get('/api/public/impact');
  assert.equal(res.status, 200);
  for (const k of ['itemsSoldAtDiscount', 'itemsSoldAtRescuePrice', 'itemsDonated', 'itemsRescued', 'partnerBusinesses', 'verifiedCharities', 'communityMembers']) {
    assert.ok(k in res.body.impact, k);
  }
});
