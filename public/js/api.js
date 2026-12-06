const TOKEN_KEY = 'warehouse.token';

/** Клієнт REST API: додає токен авторизації, розбирає JSON і помилки. */
class ApiClient {
  get token() {
    return localStorage.getItem(TOKEN_KEY);
  }

  set token(value) {
    if (value) localStorage.setItem(TOKEN_KEY, value);
    else localStorage.removeItem(TOKEN_KEY);
  }

  async request(method, path, body, { raw = false } = {}) {
    const headers = {};
    if (this.token) headers.Authorization = `Bearer ${this.token}`;
    if (body !== undefined) headers['Content-Type'] = 'application/json';
    const res = await fetch(`/api${path}`, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) });
    if (res.status === 401 && path !== '/auth/login') {
      this.token = null;
      window.dispatchEvent(new CustomEvent('auth:logout'));
    }
    if (!res.ok) {
      let message = `Помилка ${res.status}`;
      try { message = (await res.json()).error ?? message; } catch { /* not json */ }
      throw new Error(message);
    }
    if (res.status === 204) return null;
    return raw ? res.text() : res.json();
  }

  get(path, params) {
    const qs = params ? '?' + new URLSearchParams(Object.entries(params).filter(([, v]) => v !== undefined && v !== '' && v !== null)) : '';
    return this.request('GET', path + qs);
  }
  post(path, body = {}) { return this.request('POST', path, body); }
  put(path, body = {}) { return this.request('PUT', path, body); }
  del(path) { return this.request('DELETE', path); }
  text(path) { return this.request('GET', path, undefined, { raw: true }); }
}

export const api = new ApiClient();
