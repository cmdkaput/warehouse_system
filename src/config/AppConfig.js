import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');

/**
 * GoF: Singleton.
 * Єдина точка доступу до конфігурації застосунку (порт, шлях до БД, час життя сесії).
 * Значення читаються з env один раз під час першого звернення.
 */
export class AppConfig {
  static #instance = null;
  static #token = Symbol('AppConfig');

  constructor(token) {
    if (token !== AppConfig.#token) {
      throw new Error('AppConfig is a singleton: use AppConfig.getInstance()');
    }
    this.rootDir = ROOT;
    this.port = Number(process.env.PORT || 3000);
    this.dbFile = process.env.DB_FILE || path.join(ROOT, 'data', 'warehouse.db');
    this.publicDir = path.join(ROOT, 'public');
    this.sessionTtlHours = Number(process.env.SESSION_TTL_HOURS || 12);
    Object.freeze(this);
  }

  static getInstance() {
    if (!AppConfig.#instance) AppConfig.#instance = new AppConfig(AppConfig.#token);
    return AppConfig.#instance;
  }

  /** Лише для тестів: дозволяє перечитати змінні середовища. */
  static reset() {
    AppConfig.#instance = null;
  }
}
