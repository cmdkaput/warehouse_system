/**
 * GRASP: Pure Fabrication. Базовий репозиторій інкапсулює доступ до однієї таблиці,
 * щоб сервіси не залежали від SQL (DIP: сервіси залежать від абстракції репозиторію).
 */
export class BaseRepository {
  /**
   * @param {import('../db/Database.js').Database} db
   * @param {string} table
   * @param {string[]} columns - колонки, дозволені для insert/update
   */
  constructor(db, table, columns) {
    this.db = db;
    this.table = table;
    this.columns = columns;
  }

  findById(id) {
    return this.db.get(`SELECT * FROM ${this.table} WHERE id = ?`, id) ?? null;
  }

  findAll(orderBy = 'id') {
    return this.db.all(`SELECT * FROM ${this.table} ORDER BY ${orderBy}`);
  }

  #pick(data) {
    return this.columns.filter((c) => data[c] !== undefined);
  }

  insert(data) {
    const cols = this.#pick(data);
    const sql = `INSERT INTO ${this.table} (${cols.join(', ')}) VALUES (${cols.map(() => '?').join(', ')})`;
    const { lastId } = this.db.run(sql, ...cols.map((c) => data[c]));
    return this.findById(lastId);
  }

  update(id, data) {
    const cols = this.#pick(data);
    if (cols.length) {
      const sql = `UPDATE ${this.table} SET ${cols.map((c) => `${c} = ?`).join(', ')} WHERE id = ?`;
      this.db.run(sql, ...cols.map((c) => data[c]), id);
    }
    return this.findById(id);
  }

  delete(id) {
    return this.db.run(`DELETE FROM ${this.table} WHERE id = ?`, id).changes > 0;
  }

  count(where = '1=1', ...params) {
    return this.db.get(`SELECT COUNT(*) AS n FROM ${this.table} WHERE ${where}`, ...params).n;
  }
}
