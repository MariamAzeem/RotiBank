const app = require('../src/app');          // change to the real path of the file that exports the app
const connectDB = require('../src/config/db'); // change to the real file that connects to MongoDB

module.exports = async (req, res) => {
  await connectDB();
  return app(req, res);
};
