/**
 * Every expected failure in the API is an ApiError. The error middleware turns it
 * into a JSON body with the right HTTP status code, so controllers can simply throw.
 */
class ApiError extends Error {
  constructor(status, message, code = 'ERROR', field = undefined) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
    this.field = field;
  }

  static badRequest(message, field) {
    return new ApiError(400, message, 'VALIDATION_ERROR', field);
  }

  static unauthorized(message = 'Authentication required.', code = 'UNAUTHORIZED') {
    return new ApiError(401, message, code);
  }

  static forbidden(message = 'You do not have permission to do that.', code = 'FORBIDDEN') {
    return new ApiError(403, message, code);
  }

  static notFound(message = 'Resource not found.', code = 'NOT_FOUND') {
    return new ApiError(404, message, code);
  }

  static conflict(message, code = 'CONFLICT') {
    return new ApiError(409, message, code);
  }
}

module.exports = { ApiError };
