// Express 4 doesn't catch errors thrown inside async functions.
// This wrapper forwards them to the error-handling middleware.
module.exports = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);
