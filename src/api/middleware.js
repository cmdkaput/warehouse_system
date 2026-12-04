import { can } from '../security/permissions.js';
import { AppError, AuthError, ForbiddenError } from '../errors.js';

/**
 * Express-middleware утворюють ланцюжок обробників запиту (Chain of Responsibility на рівні HTTP):
 * authenticate → requireRole → контролер → errorHandler.
 */
export function authenticate(authService) {
  return (req, _res, next) => {
    const header = req.get('authorization') ?? '';
    const token = header.startsWith('Bearer ') ? header.slice(7) : req.query.token;
    const user = authService.authenticate(token);
    if (!user) return next(new AuthError());
    req.user = user;
    req.token = token;
    next();
  };
}

export const requireRole = (...roles) => (req, _res, next) =>
  roles.includes(req.user?.role) ? next() : next(new ForbiddenError());

/** Перевірка дозволу за матрицею RBAC (src/security/permissions.js). */
export const requirePermission = (permission) => (req, _res, next) =>
  can(req.user?.role, permission) ? next() : next(new ForbiddenError());

export function notFound(req, _res, next) {
  next(new AppError(`Маршрут ${req.method} ${req.path} не знайдено`, 404));
}

// eslint-disable-next-line no-unused-vars
export function errorHandler(err, _req, res, _next) {
  if (err instanceof AppError) {
    return res.status(err.status).json({ error: err.message, details: err.details });
  }
  if (err?.type === 'entity.parse.failed') {
    return res.status(400).json({ error: 'Некоректний JSON у тілі запиту' });
  }
  if (/constraint failed/i.test(err?.message ?? '')) {
    return res.status(409).json({ error: 'Порушено обмеження цілісності даних' });
  }
  console.error(err);
  res.status(500).json({ error: 'Внутрішня помилка сервера' });
}
