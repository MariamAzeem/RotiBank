// The sales advisor: predicts how much food will be left at closing and recommends what to do.
// A transparent heuristic (sales speed so far, projected to closing), not a black box, so a judge
// can read exactly why it says what it says. If ANTHROPIC_API_KEY is set, Claude phrases the
// message; the numbers and the recommendation always come from the rules below.
const llm = require('./llm');

const HOUR = 3600 * 1000;
const round1 = (n) => Math.round(n * 10) / 10;
const roundTo5 = (n) => Math.round(n / 5) * 5;
const defaultRescuePrice = () => Number(process.env.RESCUE_PRICE_DEFAULT) || 50;

// How many units will probably still be unsold at closing?
function forecast(listing, now = new Date()) {
  const nowMs = new Date(now).getTime();
  const startMs = new Date(listing.createdAt || listing.pickupStart || nowMs).getTime();
  const hoursElapsed = Math.max((nowMs - startMs) / HOUR, 0.25); // avoid dividing by ~0 right after listing
  const sold = Math.max(listing.quantity - listing.remainingQuantity, 0);
  const velocityPerHour = sold / hoursElapsed;
  const hoursLeft = Math.max((new Date(listing.pickupEnd).getTime() - nowMs) / HOUR, 0);
  const projectedSales = Math.min(listing.remainingQuantity, velocityPerHour * hoursLeft);
  const projectedLeftover = Math.max(Math.round(listing.remainingQuantity - projectedSales), 0);
  return {
    sold,
    remaining: listing.remainingQuantity,
    velocityPerHour: round1(velocityPerHour),
    hoursLeft: round1(hoursLeft),
    projectedLeftover,
    leftoverShare: listing.quantity ? round1(projectedLeftover / listing.quantity) : 0,
  };
}

// What should the business do? Returns { action, suggestedPrice?, reason }.
//   NONE, KEEP, LOWER_PRICE, WAIT_FOR_RESCUE, AUTO_DONATE_SOON, DONATE_NOW
function recommend(listing, f) {
  const floor = listing.rescuePrice ?? defaultRescuePrice();
  if (listing.type === 'DONATION') return { action: 'NONE', reason: 'Donations are claimed by verified charities.' };
  if (f.remaining <= 0) return { action: 'NONE', reason: 'Everything is sold.' };
  if (f.leftoverShare < 0.1) {
    return { action: 'KEEP', reason: `On track: about ${f.projectedLeftover} unit(s) may be left at closing.` };
  }
  if (listing.type === 'DISCOUNT') {
    const cut = f.leftoverShare > 0.4 ? 0.6 : 0.8;
    const suggestedPrice = Math.max(roundTo5(listing.discountedPrice * cut), floor);
    if (suggestedPrice < listing.discountedPrice) {
      return {
        action: 'LOWER_PRICE',
        suggestedPrice,
        reason: `Selling about ${f.velocityPerHour} per hour; roughly ${f.projectedLeftover} would be wasted at closing.`,
      };
    }
    return {
      action: 'WAIT_FOR_RESCUE',
      reason: `The price is already near the rescue price; the rescue stage will take over automatically.`,
    };
  }
  // RESCUE stage
  if (listing.autoDonate) {
    return {
      action: 'AUTO_DONATE_SOON',
      reason: `About ${f.projectedLeftover} unit(s) may remain; they will be donated to charities automatically.`,
    };
  }
  return {
    action: 'DONATE_NOW',
    reason: `About ${f.projectedLeftover} unit(s) may remain. Donate them to a charity before they are wasted.`,
  };
}

// A plain sentence the business can read. Used as-is, or as the fallback for the LLM.
function describe(listing, f, rec) {
  const base = `${listing.title}: ${f.sold} sold, ${f.remaining} left, ${f.hoursLeft} h to closing. ${rec.reason}`;
  if (rec.action === 'LOWER_PRICE') return `${base} Suggested price: Rs ${rec.suggestedPrice}.`;
  return base;
}

async function advise(listing, now = new Date()) {
  const f = forecast(listing, now);
  const rec = recommend(listing, f);
  const fallback = describe(listing, f, rec);
  const message = await llm.complete(
    `You help a restaurant avoid food waste. Rewrite the facts below as two short, friendly sentences for the owner. ` +
      `Keep every number exactly as given and do not add facts.\n\nFacts: ${fallback}`,
    fallback
  );
  return { forecast: f, recommendation: rec, message };
}

module.exports = { forecast, recommend, describe, advise };
