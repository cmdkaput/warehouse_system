import crypto from 'node:crypto';
import { AuthError, ConflictError, NotFoundError, ValidationError } from '../errors.js';
import { Events } from '../domain/events/EventBus.js';

export const ROLES = Object.freeze({
  admin: 'Адміністратор',
  storekeeper: 'Комірник',
  manager: 'Менеджер (довідники партнерів, звіти)',
});

export function hashPassword(password) {
  const salt = crypto.randomBytes(16).toString('hex');
  const hash = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${hash}`;
}

export function verifyPassword(password, stored) {
  const [salt, hash] = String(stored).split(':');
  if (!salt || !hash) return false;
  const candidate = crypto.scryptSync(password, salt, 64);
  return crypto.timingSafeEqual(candidate, Buffer.from(hash, 'hex'));
}

const publicUser = ({ id, username, full_name, role, active }) => ({ id, username, full_name, role, active });

/** Автентифікація (токени сесій у БД) та керування користувачами. */
export class AuthService {
  constructor(userRepository, sessionRepository, eventBus, config) {
    this.users = userRepository;
    this.sessions = sessionRepository;
    this.bus = eventBus;
    this.config = config;
  }

  login(username, password) {
    const user = this.users.findByUsername(String(username ?? '').trim());
    if (!user || !user.active || !verifyPassword(String(password ?? ''), user.password_hash)) {
      throw new AuthError('Невірний логін або пароль');
    }
    const token = crypto.randomBytes(32).toString('hex');
    const expires = new Date(Date.now() + this.config.sessionTtlHours * 3600_000).toISOString();
    this.sessions.purgeExpired(new Date().toISOString());
    this.sessions.create(token, user.id, expires);
    this.bus.publish(Events.USER_LOGGED_IN, { userId: user.id, username: user.username });
    return { token, user: publicUser(user) };
  }

  logout(token) {
    this.sessions.delete(token);
  }

  authenticate(token) {
    if (!token) return null;
    const row = this.sessions.findUser(token);
    if (!row || !row.active || row.expires_at < new Date().toISOString()) return null;
    return publicUser(row);
  }

  listUsers() {
    return this.users.listPublic();
  }

  createUser({ username, password, full_name, role }) {
    username = String(username ?? '').trim();
    if (!/^[a-zA-Z0-9_.-]{3,32}$/.test(username)) {
      throw new ValidationError('Логін: 3–32 символи (латиниця, цифри, _ . -)');
    }
    if (String(password ?? '').length < 6) throw new ValidationError('Пароль повинен містити щонайменше 6 символів');
    if (!ROLES[role]) throw new ValidationError('Невідома роль');
    if (!String(full_name ?? '').trim()) throw new ValidationError("Вкажіть ПІБ користувача");
    if (this.users.findByUsername(username)) throw new ConflictError('Користувач з таким логіном вже існує');
    return publicUser(
      this.users.insert({ username, password_hash: hashPassword(password), full_name: full_name.trim(), role, active: 1 }),
    );
  }

  updateUser(id, { full_name, role, active, password }, actor) {
    const user = this.users.findById(id);
    if (!user) throw new NotFoundError('Користувача');
    if (role !== undefined && !ROLES[role]) throw new ValidationError('Невідома роль');
    if (actor?.id === user.id && (active === false || active === 0 || (role && role !== 'admin'))) {
      throw new ValidationError('Не можна позбавити прав або заблокувати власний обліковий запис');
    }
    const patch = {};
    if (full_name !== undefined) patch.full_name = String(full_name).trim();
    if (role !== undefined) patch.role = role;
    if (active !== undefined) patch.active = active ? 1 : 0;
    if (password) {
      if (String(password).length < 6) throw new ValidationError('Пароль повинен містити щонайменше 6 символів');
      patch.password_hash = hashPassword(password);
    }
    const updated = this.users.update(id, patch);
    if (patch.active === 0 || patch.password_hash) this.sessions.deleteForUser(id);
    return publicUser(updated);
  }
}
