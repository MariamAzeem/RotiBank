// An Error that carries an HTTP status code, so controllers can do:
//   throw new AppError('Listing not found', 404);
class AppError extends Error {
  constructor(message, statusCode = 500) {
    super(message);
    this.statusCode = statusCode;
    this.isOperational = true;
  }
}

module.exports = AppError;
