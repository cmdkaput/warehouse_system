const TOKEN_KEY = 'warehouse.token';

/*
 * КЛІКАБЕЛЬНИЙ МАКЕТ ІНТЕРФЕЙСУ.
 * Бекенду ще немає, тому клієнт API повертає заздалегідь підготовлені дані
 * з файлу mock/data.json. Інтерфейс викликає ті самі REST-маршрути (/api/...),
 * що й майбутній сервер, — після реалізації бекенду цей файл буде замінено
 * справжнім HTTP-клієнтом без змін у сторінках.
 */

const USERS = {
  admin: { password: 'admin123', role: 'admin' },
  komirnyk: { password: 'store123', role: 'storekeeper' },
  manager: { password: 'manager123', role: 'manager' },
};
const READ_ONLY = 'Макет інтерфейсу: зміни не зберігаються — бекенд ще не підключено';

let dataPromise;
const loadData = () => (dataPromise ??= fetch('/js/mock/data.json').then((r) => r.json()));
const delay = (v) => new Promise((resolve) => setTimeout(() => resolve(structuredClone(v)), 120));
const lower = (v) => String(v ?? '').toLocaleLowerCase('uk-UA');
const matches = (q, ...fields) => !q || fields.some((f) => lower(f).includes(lower(q).trim()));

class MockApiClient {
  get token() {
    return localStorage.getItem(TOKEN_KEY);
  }

  set token(value) {
    if (value) localStorage.setItem(TOKEN_KEY, value);
    else localStorage.removeItem(TOKEN_KEY);
  }

  get role() {
    return this.token?.startsWith('mock-') ? this.token.slice(5) : null;
  }

  async request(method, path, body, query = {}) {
    const data = await loadData();
    if (method === 'POST' && path === '/auth/login') {
      const u = USERS[String(body?.username ?? '').trim()];
      if (!u || u.password !== body?.password) throw new Error('Невірний логін або пароль');
      return delay({ token: `mock-${u.role}`, user: data.roles[u.role].me.user });
    }
    if (!this.role) {
      window.dispatchEvent(new CustomEvent('auth:logout'));
      throw new Error('Потрібна авторизація');
    }
    if (method === 'POST' && path === '/auth/logout') return null;
    if (method === 'POST' && path.startsWith('/notifications')) return null;
    if (method !== 'GET') throw new Error(READ_ONLY);
    return delay(this.#get(data, path, query));
  }

  #get(data, path, q) {
    const role = data.roles[this.role];
    if (path === '/auth/me') return role.me;
    if (path === '/reports/dashboard') return role.dashboard;
    if (path === '/reports/dynamics') return data.dynamics[q.groupBy] ?? data.dynamics.week;
    if (path === '/reports/valuation') return data.valuation[q.strategy] ?? Object.values(data.valuation)[0];

    if (path === '/products') {
      return data.get['/products'].filter((p) =>
        (q.includeInactive === '1' || p.active)
        && matches(q.q, p.name, p.sku, p.category)
        && (!q.category || p.category === q.category)
        && (!q.supplierId || String(p.supplier_id) === String(q.supplierId))
        && (q.lowStock !== '1' || p.quantity < p.min_stock));
    }
    let m = path.match(/^\/products\/(\d+)(\/movements)?$/);
    if (m) {
      const p = data.products[m[1]];
      if (!p) throw new Error('Товар не знайдено');
      return m[2] ? p.movements : p.item;
    }

    if (path === '/documents') {
      const rows = data.get['/documents'].filter((d) =>
        (!q.type || d.type === q.type) && (!q.status || d.status === q.status)
        && (!q.from || d.doc_date >= q.from) && (!q.to || d.doc_date <= q.to)
        && matches(q.q, d.number, d.supplier_name, d.counterparty_name, d.reason));
      return q.limit ? rows.slice(0, Number(q.limit)) : rows;
    }
    m = path.match(/^\/documents\/(\d+)(\/print)?$/);
    if (m) {
      const doc = m[2] ? data.print[m[1]] : data.documents[m[1]];
      if (!doc) throw new Error('У макеті доступні лише 40 останніх документів');
      return doc;
    }

    if (path in data.get) return data.get[path];
    throw new Error(`Макет: маршрут ${path} ще не реалізовано`);
  }

  get(path, params) {
    const query = Object.fromEntries(Object.entries(params ?? {}).filter(([, v]) => v !== undefined && v !== '' && v !== null));
    return this.request('GET', path, undefined, query);
  }
  post(path, body = {}) { return this.request('POST', path, body); }
  put(path, body = {}) { return this.request('PUT', path, body); }
  del(path) { return this.request('DELETE', path); }
  text(path) { return this.request('GET', path); }
}

export const api = new MockApiClient();
