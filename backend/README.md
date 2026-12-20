# Roti Bank — Backend

Node.js + Express + MongoDB (Mongoose) + JWT (+ optional Google sign-in). A surplus-food marketplace
where unsold food climbs a **rescue ladder** instead of being wasted:

```
DISCOUNT ──(automatic, near closing)──▶ RESCUE (Rs 50) ──(automatic, if agreed)──▶ DONATION
 everyone                          approved community members only                verified charities only
```

1. **Discount.** A business lists surplus food at a normal discount. Any customer can buy it.
2. **Rescue.** As closing time nears the price drops by itself to the rescue price (default **Rs 50**).
   Only **approved community members** (people who applied and an admin verified) can see and buy it, with limits so the food reaches many people.
3. **Donation.** Before closing, whatever is still unsold becomes a free donation for **verified charities**, automatically,
   if the business signed the standing **donation agreement**. Without the agreement the owner is nudged and can tap "donate".
4. A sales **advisor** forecasts how much will be left and tells the owner what to do (optionally worded by Claude).

Every handover (customer, community member or charity) is confirmed with a 4-digit code the business types in.

## Run it

```powershell
npm install
copy .env.example .env      # then edit MONGO_URI and JWT_SECRET
npm run seed:demo           # demo data (wipes the DB!) — or `npm run seed:admin` for just an admin
npm run dev                 # http://localhost:5000/api/health
npm run test:unit           # pure-logic tests, no database needed
npm test                    # everything, including end-to-end tests (needs a database, see "Tests")
```

Demo logins (password `Password123!`): `moezaaftab1@gmail.com`, `bakery@demo.com` (signed the donation agreement),
`kitchen@demo.com` (has not), `charity@demo.com` (approved), `pending@demo.com` (waiting for approval),
`customer@demo.com` (regular), `needy@demo.com` (approved community member), `applicant@demo.com` (application pending).

## Architecture

```
React app ──REST/JSON + JWT──▶ Express API ──Mongoose──▶ MongoDB
                                  │
                                  ├─ routes → protect (JWT) → authorize (role) → controllers
                                  └─ services
                                       lifecycle   runs every 60 s: nudge → rescue price → auto-donate → expire
                                       cascade     the safe "unsold food → donation" step (manual button and engine share it)
                                       ladder      pure timing rules (default schedule, validation, "what happens next")
                                       advisor     sales forecast + recommendation (+ llm.js: optional Claude wording)
                                       notify      in-app notifications
                                       googleAuth  verifies Google ID tokens
```

```
src/
  app.js            wires middleware and routes
  config/db.js
  middleware/       auth.js (protect), role.js (authorize, requireApprovedCharity), error.js
  models/           User, Listing, Claim, Order, Notification
  controllers/      auth, listing, order, claim, pickup, business (agreement), stats, notification, admin, public
  routes/           one file per area
  services/         lifecycle, cascade, ladder, advisor, llm, notify, googleAuth
  utils/            inventory (atomic stock), geo, rateLimit, validate, seedAdmin, seedDemo
tests/              unit/ (no DB) and end-to-end (DB)
```

## Rules the backend enforces (not just the UI)

| Rule | Where |
|---|---|
| Customers never see donations; regular customers never see rescue-price food | `listingController.getListings / getListing` |
| Charities never see the customer marketplace, and see nothing until an admin approves them | same + `requireApprovedCharity` |
| Rescue food needs an admin-approved community application; max 3 per order, max 2 open rescue orders | `orderController`, `authController.applyCommunity`, admin routes |
| Automatic donation only for businesses that accepted the terms, re-checked at the moment of donating (withdrawing stops it) | `businessController`, `services/lifecycle.js` |
| Only ADMIN can approve charities and community members; ADMIN cannot be self-registered (also not via Google) | `adminRoutes`, `authController.buildProfile` |
| No double claiming / overselling: check and stock decrement are **one atomic DB operation** | `utils/inventory.js` |
| Every lifecycle step claims a listing with one atomic update, so two servers (or the admin button) never process it twice | `services/lifecycle.js` |
| A pickup code works once, only for the business that owns the food; `/pickup/verify` is rate-limited | `pickupController`, `utils/rateLimit.js` |
| The business can **not** see codes in its lists: the customer/charity shows it, the business types it in | `claimController`, `orderController` |
| Google sign-in verifies the ID token with Google (audience + verified email); charities still need admin approval | `services/googleAuth.js` |

## API

All responses are JSON: `{ success: true, ... }` or `{ success: false, message }`.
Send `Authorization: Bearer <token>` on everything except health, register, login, google and `/api/public/*`.

**Auth**
- `POST /api/auth/register` — `{ name, email, password, role: CUSTOMER|BUSINESS|CHARITY, phone?, city? }`
  - BUSINESS also: `organizationName, address, latitude?, longitude?`
  - CHARITY also: `organizationName, registrationNumber, documentUrl?` (starts `PENDING`)
- `POST /api/auth/login` — `{ email, password }` → `{ token, user }`
- `POST /api/auth/google` — `{ credential }` (+ `role` and its fields for a first-time user). Returns `{ token, user }`, or `{ needsRegistration: true, profile }` when the Google account is new and no `role` was sent.
- `GET /api/auth/me`
- `POST /api/auth/community-application` (CUSTOMER) — `{ reason, reference? }` → asks for rescue-price access

**Listings** (every route needs a login)
- `POST /api/listings` (BUSINESS) — `{ title, type: DISCOUNT|DONATION, quantity, pickupEnd, unit?, category?, description?, latitude?, longitude?, foodExpiresAt? }`
  - DISCOUNT also: `discountedPrice, originalPrice?, rescuePrice? (default 50), rescueAt?, donateAt?, autoDonate?`
  - `rescueAt` / `donateAt` default from `pickupEnd` (about 2 h and 30 min before closing). `autoDonate` defaults to the business's agreement; `true` without the agreement → 400.
- `GET /api/listings` — CUSTOMER → discounts (community members: discounts + rescue), approved CHARITY → donations, ADMIN → all. `?type= &city= &category= &lat= &lng= &radiusKm=`
- `GET /api/listings/mine` (BUSINESS) — each has `suggestDonate` and `nextStep: { action: RESCUE_PRICE|AUTO_DONATE|EXPIRES, at, price? }`
- `GET /api/listings/:id` · `PATCH /api/listings/:id` (also `rescuePrice`, `autoDonate`) · `DELETE /api/listings/:id` (closes it)
- `GET /api/listings/:id/advice` (BUSINESS) — `{ forecast, recommendation: { action, suggestedPrice?, reason }, message }`
- `POST /api/listings/:id/donate-remaining` (BUSINESS) — manual cascade; works on DISCOUNT and RESCUE listings. Optional `{ pickupEnd }`.

**Orders** (customers, pay at pickup)
- `POST /api/orders` — `{ listingId, quantity }` → order with `tier` (DISCOUNT|RESCUE) and `code`
- `GET /api/orders/my` · `PATCH /api/orders/:id/cancel` (CUSTOMER) · `GET /api/orders/business` (BUSINESS)

**Claims** (charities)
- `POST /api/claims` (approved CHARITY) — `{ listingId, quantity? }` → claim with `code`
- `GET /api/claims/my` · `PATCH /api/claims/:id/cancel` (CHARITY) · `GET /api/claims/business` (BUSINESS)

**Pickup** — `POST /api/pickup/verify` (BUSINESS) `{ code }` → marks the matching claim *or* order `PICKED_UP`

**Business** (BUSINESS)
- `GET /api/business/stats` — `itemsSold, revenue, itemsRescueSold, itemsDonated, itemsAutoDonated, itemsRescued, itemsUnrescued, ...`
- `GET /api/business/agreement` · `PUT /api/business/agreement` `{ autoDonate, accept }` — the standing donation agreement

**Notifications** (any logged-in user; poll every 20–30 s)
- `GET /api/notifications` `?unread=true&limit=` → `{ unreadCount, notifications }` · `PATCH /api/notifications/:id/read` · `POST /api/notifications/read-all`

**Public** — `GET /api/public/impact` (no login): headline numbers for the landing page

**Admin**
- `GET /api/admin/stats` · `GET /api/admin/charities?status=` · `PATCH /api/admin/charities/:id/approve|reject`
- `GET /api/admin/community?status=PENDING` · `PATCH /api/admin/community/:id/approve|reject` `{ reason? }`
- `GET /api/admin/users?role=` · `PATCH /api/admin/users/:id/active` · `GET /api/admin/listings` · `GET /api/admin/claims`
- `POST /api/admin/lifecycle/run` `?at=<ISO date>` — run the engine now; with `at`, fast-forward the clock for a demo (never expires anything)

## Demo script (the croissant story, about 8 minutes)

`npm run seed:demo` creates ABC Bakery's croissants (8 left, closing in 45 min) scheduled to climb the ladder:

1. **+1 min** the advisor sends the bakery a nudge: slow seller, lower the price? (`GET /api/notifications` as `bakery@demo.com`)
2. **+4 min** the price drops to Rs 50. `needy@demo.com` (approved community member) is notified, sees the croissants and buys 2.
   `customer@demo.com` no longer sees them. `applicant@demo.com` applies, the admin approves.
3. **+8 min** the 6 left are donated automatically (the bakery signed the agreement). `charity@demo.com` is notified, claims them and gets a code.
4. The bakery types the code on the pickup screen. `GET /api/business/stats`: sold + rescued + donated, 0 wasted.

To skip the waiting, as admin call `POST /api/admin/lifecycle/run?at=<an ISO time 10 minutes from now>`.

## Optional integrations

- **Google sign-in:** create an OAuth client ID (type *Web application*) at console.cloud.google.com, set `GOOGLE_CLIENT_ID` here and use the same ID in React with `@react-oauth/google`; send the `credential` it returns to `POST /api/auth/google`.
- **Claude wording for the advisor:** set `ANTHROPIC_API_KEY`. The numbers and the recommendation always come from the built-in rules; without a key the app uses its own plain sentence.

## Tests

- `npm run test:unit` — schedule rules, forecast and recommendations, charity ranking (no database).
- `npm test` — also runs the end-to-end tests: role gating, admin approval, **two charities claiming at the same instant**,
  **two customers buying the last items**, the full ladder (price drop, community limits, auto-donation, agreement withdrawal),
  advisor nudges, notifications, Google sign-in (with the verifier stubbed) and the admin clock fast-forward.
  Set `TEST_MONGO_URI` to a throwaway database, or leave it unset and `mongodb-memory-server` starts a temporary one.

## Not built (on purpose)

Online payment (orders are pay-at-pickup), file upload for charity documents (send a `documentUrl`), push/SMS/email
notifications (in-app only), ID verification of community applicants beyond admin review, and machine-learning models
(the advisor is a transparent sales-speed forecast).
