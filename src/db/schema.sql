PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS users (
  id            INTEGER PRIMARY KEY AUTOINCREMENT,
  username      TEXT    NOT NULL UNIQUE,
  password_hash TEXT    NOT NULL,
  full_name     TEXT    NOT NULL,
  role          TEXT    NOT NULL CHECK (role IN ('admin', 'storekeeper', 'manager')),
  active        INTEGER NOT NULL DEFAULT 1,
  created_at    TEXT    NOT NULL DEFAULT (datetime('now', 'localtime'))
);

CREATE TABLE IF NOT EXISTS sessions (
  token      TEXT PRIMARY KEY,
  user_id    INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  expires_at TEXT    NOT NULL
);

CREATE TABLE IF NOT EXISTS suppliers (
  id             INTEGER PRIMARY KEY AUTOINCREMENT,
  name           TEXT NOT NULL,
  edrpou         TEXT,
  contact_person TEXT,
  phone          TEXT,
  email          TEXT,
  address        TEXT,
  note           TEXT,
  created_at     TEXT NOT NULL DEFAULT (datetime('now', 'localtime'))
);

CREATE TABLE IF NOT EXISTS counterparties (
  id             INTEGER PRIMARY KEY AUTOINCREMENT,
  name           TEXT NOT NULL,
  kind           TEXT NOT NULL DEFAULT 'customer' CHECK (kind IN ('customer', 'partner', 'internal')),
  edrpou         TEXT,
  contact_person TEXT,
  phone          TEXT,
  email          TEXT,
  address        TEXT,
  note           TEXT,
  created_at     TEXT NOT NULL DEFAULT (datetime('now', 'localtime'))
);

-- Довідник категорій товарів. «Інше» — системна категорія, її не можна видалити.
CREATE TABLE IF NOT EXISTS categories (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  name       TEXT    NOT NULL UNIQUE,
  is_system  INTEGER NOT NULL DEFAULT 0,
  sort_order INTEGER NOT NULL DEFAULT 100
);

INSERT OR IGNORE INTO categories (name, is_system, sort_order) VALUES
  ('Електроінструмент', 0, 10),
  ('Ручний інструмент', 0, 20),
  ('Кріплення', 0, 30),
  ('Фарби та ЛКМ', 0, 40),
  ('Будівельні суміші', 0, 50),
  ('Сантехніка', 0, 60),
  ('Засоби захисту', 0, 70),
  ('Електрика', 0, 80),
  ('Інше', 1, 1000);

CREATE TABLE IF NOT EXISTS products (
  id             INTEGER PRIMARY KEY AUTOINCREMENT,
  sku            TEXT    NOT NULL UNIQUE,
  name           TEXT    NOT NULL,
  category       TEXT    NOT NULL DEFAULT 'Інше',
  unit           TEXT    NOT NULL DEFAULT 'шт',
  purchase_price REAL    NOT NULL DEFAULT 0 CHECK (purchase_price >= 0),
  sale_price     REAL    NOT NULL DEFAULT 0 CHECK (sale_price >= 0),
  quantity       REAL    NOT NULL DEFAULT 0 CHECK (quantity >= 0),
  min_stock      REAL    NOT NULL DEFAULT 0 CHECK (min_stock >= 0),
  supplier_id    INTEGER REFERENCES suppliers(id),
  description    TEXT,
  active         INTEGER NOT NULL DEFAULT 1,
  created_at     TEXT    NOT NULL DEFAULT (datetime('now', 'localtime'))
);

-- Документ складу: прибуткова накладна, видаткова накладна, акт списання
CREATE TABLE IF NOT EXISTS documents (
  id              INTEGER PRIMARY KEY AUTOINCREMENT,
  number          TEXT    NOT NULL UNIQUE,
  type            TEXT    NOT NULL CHECK (type IN ('RECEIPT', 'SHIPMENT', 'WRITE_OFF')),
  doc_date        TEXT    NOT NULL,
  supplier_id     INTEGER REFERENCES suppliers(id),
  counterparty_id INTEGER REFERENCES counterparties(id),
  reason          TEXT,
  note            TEXT,
  status          TEXT    NOT NULL DEFAULT 'POSTED' CHECK (status IN ('POSTED', 'CANCELLED')),
  total           REAL    NOT NULL DEFAULT 0,
  created_by      INTEGER REFERENCES users(id),
  cancelled_by    INTEGER REFERENCES users(id),
  cancelled_at    TEXT,
  created_at      TEXT    NOT NULL DEFAULT (datetime('now', 'localtime'))
);

-- Рух товару: один рядок документа. direction: +1 надходження, -1 вибуття
CREATE TABLE IF NOT EXISTS movements (
  id            INTEGER PRIMARY KEY AUTOINCREMENT,
  document_id   INTEGER NOT NULL REFERENCES documents(id) ON DELETE CASCADE,
  product_id    INTEGER NOT NULL REFERENCES products(id),
  type          TEXT    NOT NULL,
  direction     INTEGER NOT NULL CHECK (direction IN (1, -1)),
  quantity      REAL    NOT NULL CHECK (quantity > 0),
  price         REAL    NOT NULL DEFAULT 0,
  movement_date TEXT    NOT NULL,
  balance_after REAL    NOT NULL,
  cancelled     INTEGER NOT NULL DEFAULT 0
);

CREATE INDEX IF NOT EXISTS idx_movements_product ON movements(product_id, movement_date);
CREATE INDEX IF NOT EXISTS idx_movements_date ON movements(movement_date);
CREATE INDEX IF NOT EXISTS idx_documents_date ON documents(doc_date);

CREATE TABLE IF NOT EXISTS notifications (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  type       TEXT    NOT NULL,
  severity   TEXT    NOT NULL DEFAULT 'info' CHECK (severity IN ('info', 'warning', 'danger')),
  product_id INTEGER REFERENCES products(id) ON DELETE CASCADE,
  message    TEXT    NOT NULL,
  is_read    INTEGER NOT NULL DEFAULT 0,
  resolved   INTEGER NOT NULL DEFAULT 0,
  created_at TEXT    NOT NULL DEFAULT (datetime('now', 'localtime'))
);

CREATE TABLE IF NOT EXISTS audit_log (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id    INTEGER REFERENCES users(id),
  action     TEXT NOT NULL,
  details    TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now', 'localtime'))
);

CREATE TABLE IF NOT EXISTS settings (
  key   TEXT PRIMARY KEY,
  value TEXT NOT NULL
);

-- Міграція: категорії, що вже використовуються товарами, потрапляють у довідник
INSERT OR IGNORE INTO categories (name) SELECT DISTINCT category FROM products WHERE category <> '';
