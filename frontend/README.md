# Roti Bank frontend (React + Vite)

1. `npm install`
2. Copy `.env.example` to `.env` and set `VITE_API_URL` to the backend (must end with `/api`).
3. `npm run dev` -> http://localhost:5173
   The backend's CLIENT_URL must match the frontend URL (CORS).

Demo logins (after the backend runs `npm run seed:demo`, password `Password123!`):
customer@demo.com, needy@demo.com, applicant@demo.com, bakery@demo.com, kitchen@demo.com,
charity@demo.com, pending@demo.com, admin@rotibank.com.
The login page has one-tap chips for these.

Deploy (Netlify): set VITE_API_URL in the site's environment variables, build command `npm run build`,
publish directory `dist`. Add a `public/_redirects` file (already included) so page refreshes work.
