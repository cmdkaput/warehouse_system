import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { fileURLToPath } from 'node:url';
import { AppConfig } from '../config/AppConfig.js';

const SCHEMA_FILE = path.join(path.dirname(fileURLToPath(import.meta.url)), 'schema.sql');

/** SQLite не приймає undefined/boolean як параметри — нормалізуємо. */
function normalize(params) {
  return params.map((v) => (v === undefined ? null : typeof v === 'boolean' ? Number(v) : v));
}

/**
 * GoF: Singleton.
 * Одне підключення до БД на весь процес; інкапсулює виконання запитів і транзакції.
 */
/** Шаблон для пошуку без урахування регістру: використовувати разом з ulower(колонка) LIKE ? */
export const likeParam = (q) => `%${String(q).trim().toLocaleLowerCase('uk-UA')}%`;

export class Database {
  static #instance = null;
  static #token = Symbol('Database');
  #db;
  #txDepth = 0;

  constructor(token, file) {
    if (token !== Database.#token) {
      throw new Error('Database is a singleton: use Database.getInstance()');
    }
    if (file !== ':memory:') fs.mkdirSync(path.dirname(file), { recursive: true });
    this.file = file;
    this.#db = new DatabaseSync(file);
    this.#db.exec('PRAGMA foreign_keys = ON; PRAGMA journal_mode = WAL;');
    // Вбудовані LOWER()/LIKE у SQLite не знають кирилиці («Дриль» ≠ «дриль»),
    // тому реєструємо власну функцію для пошуку без урахування регістру.
    this.#db.function('ulower', { deterministic: true }, (v) => (v == null ? null : String(v).toLocaleLowerCase('uk-UA')));
    this.migrate();
  }

  static getInstance() {
    if (!Database.#instance) {
      Database.#instance = new Database(Database.#token, AppConfig.getInstance().dbFile);
    }
    return Database.#instance;
  }

  /** Закриває підключення (для тестів і скрипта seed). */
  static close() {
    if (Database.#instance) {
      Database.#instance.#db.close();
      Database.#instance = null;
    }
  }

  migrate() {
    this.#db.exec(fs.readFileSync(SCHEMA_FILE, 'utf8'));
  }

  all(sql, ...params) {
    return this.#db.prepare(sql).all(...normalize(params));
  }

  get(sql, ...params) {
    return this.#db.prepare(sql).get(...normalize(params));
  }

  run(sql, ...params) {
    const r = this.#db.prepare(sql).run(...normalize(params));
    return { changes: Number(r.changes), lastId: Number(r.lastInsertRowid) };
  }

  exec(sql) {
    this.#db.exec(sql);
  }

  /** Виконує fn в транзакції; вкладені виклики використовують SAVEPOINT. */
  transaction(fn) {
    const sp = `sp_${this.#txDepth}`;
    this.#db.exec(this.#txDepth === 0 ? 'BEGIN' : `SAVEPOINT ${sp}`);
    this.#txDepth++;
    try {
      const result = fn();
      this.#txDepth--;
      this.#db.exec(this.#txDepth === 0 ? 'COMMIT' : `RELEASE ${sp}`);
      return result;
    } catch (err) {
      this.#txDepth--;
      this.#db.exec(this.#txDepth === 0 ? 'ROLLBACK' : `ROLLBACK TO ${sp}; RELEASE ${sp}`);
      throw err;
    }
  }
}
