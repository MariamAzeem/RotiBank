const AppError = require('./AppError');

// Returns a positive whole number or throws a 400.
const positiveInt = (value, fieldName = 'quantity') => {
  const n = Number(value);
  if (!Number.isInteger(n) || n < 1) {
    throw new AppError(`${fieldName} must be a whole number of at least 1`, 400);
  }
  return n;
};

const requireFields = (body, fields) => {
  const missing = fields.filter(
    (f) => body[f] === undefined || body[f] === null || String(body[f]).trim() === ''
  );
  if (missing.length) {
    throw new AppError(`Missing required field(s): ${missing.join(', ')}`, 400);
  }
};

const parseFutureDate = (value, fieldName) => {
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) throw new AppError(`${fieldName} is not a valid date`, 400);
  if (d <= new Date()) throw new AppError(`${fieldName} must be in the future`, 400);
  return d;
};

module.exports = { positiveInt, requireFields, parseFutureDate };
