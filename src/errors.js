export class AppError extends Error {
  constructor(message, status = 500, details = undefined) {
    super(message);
    this.name = this.constructor.name;
    this.status = status;
    this.details = details;
  }
}

export class ValidationError extends AppError {
  constructor(message, details) {
    super(message, 400, details);
  }
}

export class NotFoundError extends AppError {
  constructor(what = 'Запис') {
    super(`${what} не знайдено`, 404);
  }
}

export class ConflictError extends AppError {
  constructor(message) {
    super(message, 409);
  }
}

export class AuthError extends AppError {
  constructor(message = 'Потрібна авторизація') {
    super(message, 401);
  }
}

export class ForbiddenError extends AppError {
  constructor(message = 'Недостатньо прав') {
    super(message, 403);
  }
}
