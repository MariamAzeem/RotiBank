require('dotenv').config();

const app = require('./src/app');
const connectDB = require('./src/config/db');
const { startLifecycle } = require('./src/services/lifecycle');

const PORT = process.env.PORT || 5000;

(async () => {
  await connectDB();
  app.listen(PORT, () => {
    console.log(`Roti Bank backend running on port ${PORT}`);
  });

  // The engine that drops prices, donates leftovers and sends nudges, once a minute.
  // Set DISABLE_LIFECYCLE=true to turn it off (e.g. on a second server instance).
  if (process.env.DISABLE_LIFECYCLE !== 'true') {
    startLifecycle();
    console.log('Lifecycle engine started');
  }
})();
