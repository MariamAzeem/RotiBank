// Pure-logic tests: no database needed.  Run with:  npm run test:unit
process.env.NODE_ENV = 'test';
const { test } = require('node:test');
const assert = require('node:assert/strict');

const { defaultSchedule, validateSchedule, nextStep, donationPickupEnd } = require('../../src/services/ladder');
const { forecast, recommend, describe, advise } = require('../../src/services/advisor');
const { rankCharities } = require('../../src/services/cascade');

const MIN = 60000;
const NOW = new Date('2026-12-20T18:00:00Z');
const at = (min) => new Date(NOW.getTime() + min * MIN);

test('default schedule for a long window: rescue 2h and donate 30min before closing', () => {
  const end = at(8 * 60); // closes in 8 hours
  const s = defaultSchedule(NOW, end);
  assert.equal(end - s.rescueAt, 120 * MIN);
  assert.equal(end - s.donateAt, 30 * MIN);
  assert.equal(s.nudgeAt.getTime(), NOW.getTime() + (s.rescueAt - NOW) / 2);
});

test('default schedule for a short window keeps the order nudge < rescue < donate < close', () => {
  for (const minutes of [10, 45, 90, 200, 240, 600]) {
    const end = at(minutes);
    const s = defaultSchedule(NOW, end);
    assert.ok(s.nudgeAt > NOW, `nudge in the future (${minutes} min)`);
    assert.ok(s.nudgeAt < s.rescueAt, `nudge before rescue (${minutes} min)`);
    assert.ok(s.rescueAt < s.donateAt, `rescue before donate (${minutes} min)`);
    assert.ok(s.donateAt < end, `donate before closing (${minutes} min)`);
    assert.deepEqual(validateSchedule({ now: NOW, pickupEnd: end, ...s }), []);
  }
});

test('validateSchedule rejects impossible schedules', () => {
  const end = at(120);
  assert.ok(validateSchedule({ now: NOW, pickupEnd: end, rescueAt: at(100), donateAt: at(60) }).length > 0, 'rescue after donate');
  assert.ok(validateSchedule({ now: NOW, pickupEnd: end, rescueAt: at(130) }).length > 0, 'rescue after closing');
  assert.ok(validateSchedule({ now: NOW, pickupEnd: end, donateAt: at(130) }).length > 0, 'donate after closing');
  assert.ok(validateSchedule({ now: NOW, pickupEnd: end, rescueAt: at(-30) }).length > 0, 'rescue in the past');
  assert.ok(validateSchedule({ now: NOW, pickupEnd: end, foodExpiresAt: at(60) }).length > 0, 'food expires before closing');
  assert.deepEqual(validateSchedule({ now: NOW, pickupEnd: end, rescueAt: at(30), donateAt: at(90), foodExpiresAt: at(600) }), []);
});

test('nextStep tells the business what happens next', () => {
  const base = { status: 'ACTIVE', remainingQuantity: 5, pickupEnd: at(120), rescueAt: at(30), donateAt: at(90), rescuePrice: 50 };
  assert.deepEqual(nextStep({ ...base, type: 'DISCOUNT' }, NOW).action, 'RESCUE_PRICE');
  assert.equal(nextStep({ ...base, type: 'DISCOUNT' }, NOW).price, 50);
  assert.equal(nextStep({ ...base, type: 'RESCUE', autoDonate: true }, NOW).action, 'AUTO_DONATE');
  assert.equal(nextStep({ ...base, type: 'RESCUE', autoDonate: false }, NOW).action, 'EXPIRES');
  assert.equal(nextStep({ ...base, type: 'DONATION' }, NOW).action, 'EXPIRES');
  assert.equal(nextStep({ ...base, type: 'DISCOUNT', status: 'CLOSED' }, NOW), null);
  assert.equal(nextStep({ ...base, type: 'DISCOUNT', remainingQuantity: 0 }, NOW), null);
});

test('donation pickup window: until the food expires, else 2h after closing', () => {
  assert.equal(donationPickupEnd({ pickupEnd: at(60), foodExpiresAt: at(600) }, NOW).getTime(), at(600).getTime());
  assert.equal(donationPickupEnd({ pickupEnd: at(60) }, NOW).getTime(), at(180).getTime());
  // food already expired -> falls back to closing + 2h (never in the past)
  assert.ok(donationPickupEnd({ pickupEnd: at(-60), foodExpiresAt: at(-30) }, NOW) > NOW);
});

const listing = (over = {}) => ({
  title: 'Croissants', type: 'DISCOUNT', quantity: 20, remainingQuantity: 16, discountedPrice: 100, rescuePrice: 50,
  createdAt: new Date(NOW.getTime() - 2 * 3600000), pickupEnd: at(240), autoDonate: false, ...over,
});

test('forecast projects the leftover at closing from the sales speed so far', () => {
  // 4 sold in 2 hours = 2/hour; 4 hours left -> would sell 8 of the 16 remaining
  const f = forecast(listing(), NOW);
  assert.equal(f.sold, 4);
  assert.equal(f.velocityPerHour, 2);
  assert.equal(f.hoursLeft, 4);
  assert.equal(f.projectedLeftover, 8);
  assert.equal(f.leftoverShare, 0.4);
});

test('recommend: keep when on track, lower the price when slow', () => {
  const fast = listing({ remainingQuantity: 4 }); // 16 sold in 2h = 8/h -> sells out
  assert.equal(recommend(fast, forecast(fast, NOW)).action, 'KEEP');

  const slow = listing();
  const rec = recommend(slow, forecast(slow, NOW));
  assert.equal(rec.action, 'LOWER_PRICE');
  assert.ok(rec.suggestedPrice < 100 && rec.suggestedPrice >= 50, 'between the rescue price and the current price');
  assert.equal(rec.suggestedPrice % 5, 0, 'rounded to a friendly price');

  // never suggests going below the rescue price
  const nearFloor = listing({ discountedPrice: 55 });
  const nearRec = recommend(nearFloor, forecast(nearFloor, NOW));
  assert.equal(nearRec.action, 'LOWER_PRICE');
  assert.equal(nearRec.suggestedPrice, 50);

  // already at the floor: nothing to lower, the rescue stage takes over
  const atFloor = listing({ discountedPrice: 50 });
  assert.equal(recommend(atFloor, forecast(atFloor, NOW)).action, 'WAIT_FOR_RESCUE');
});

test('recommend in the rescue stage: auto-donate when agreed, otherwise donate now', () => {
  const r = listing({ type: 'RESCUE', discountedPrice: 50 });
  assert.equal(recommend({ ...r, autoDonate: true }, forecast(r, NOW)).action, 'AUTO_DONATE_SOON');
  assert.equal(recommend({ ...r, autoDonate: false }, forecast(r, NOW)).action, 'DONATE_NOW');
  assert.equal(recommend(listing({ type: 'DONATION' }), forecast(listing(), NOW)).action, 'NONE');
  const sold = listing({ remainingQuantity: 0 });
  assert.equal(recommend(sold, forecast(sold, NOW)).action, 'NONE');
});

test('advise returns numbers + a readable message (no API key needed)', async () => {
  const a = await advise(listing(), NOW);
  assert.equal(a.recommendation.action, 'LOWER_PRICE');
  assert.match(a.message, /Croissants/);
  assert.match(a.message, /Rs \d+/);
  assert.equal(describe(listing(), a.forecast, a.recommendation), a.message);
});

test('rankCharities: nearest first, then same city, then the rest', () => {
  const donation = { latitude: 24.86, longitude: 67.0, city: 'Karachi' };
  const far = { _id: 'far', latitude: 31.5, longitude: 74.3, city: 'Lahore' };
  const near = { _id: 'near', latitude: 24.87, longitude: 67.01, city: 'Karachi' };
  const sameCity = { _id: 'city', city: 'karachi' };
  const unknown = { _id: 'unknown' };
  const order = rankCharities(donation, [unknown, far, sameCity, near]).map((c) => c._id);
  assert.deepEqual(order, ['near', 'far', 'city', 'unknown']);
});
