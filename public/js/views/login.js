import { api } from '../api.js';
import { esc } from '../ui.js';
import { icon } from '../icons.js';

const DEMO = [
  ['admin', 'admin123', 'адміністратор'],
  ['komirnyk', 'store123', 'комірник'],
  ['manager', 'manager123', 'менеджер'],
];

export function renderLogin(root, onLogin) {
  root.innerHTML = `<div class="login-wrap">
    <aside class="login-side">
      <div class="brand">${icon('logo', { size: 18, cls: 'logo' })}<div><b>Складський облік</b><small>інформаційна система</small></div></div>
      <div class="login-pitch">
        <h2>Товари, рух і залишки — в одному журналі</h2>
        <ul>
          <li>${icon('receipt')}Прибуткові й видаткові накладні, акти списання</li>
          <li>${icon('alert')}Сповіщення, щойно залишок нижче мінімуму</li>
          <li>${icon('chart')}Стан складу на дату, динаміка руху, оцінка запасів</li>
        </ul>
      </div>
      <div class="login-foot">Курсова робота · варіант 2</div>
    </aside>
    <main class="login-main"><form class="login">
      <h1>Вхід</h1>
      <p class="muted">Увійдіть під своїм обліковим записом.</p>
      <div class="form-error" id="err"></div>
      <div class="field"><label>Логін</label><input name="username" autocomplete="username" required></div>
      <div class="field"><label>Пароль</label><input name="password" type="password" autocomplete="current-password" required></div>
      <button class="btn primary block" type="submit">Увійти</button>
      <div class="demo"><div class="demo-title">Демо-облікові записи</div>${DEMO.map(([u, p, r]) =>
        `<button type="button" data-u="${u}" data-p="${p}"><span>${esc(r)}</span><code>${esc(u)} / ${esc(p)}</code></button>`).join('')}</div>
    </form></main>
  </div>`;
  const form = root.querySelector('form');
  root.querySelectorAll('.demo button').forEach((b) => b.addEventListener('click', () => {
    form.username.value = b.dataset.u;
    form.password.value = b.dataset.p;
  }));
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const err = root.querySelector('#err');
    try {
      const { token } = await api.post('/auth/login', { username: form.username.value, password: form.password.value });
      api.token = token;
      onLogin();
    } catch (ex) {
      err.textContent = ex.message;
      err.classList.add('show');
    }
  });
  form.username.focus();
}
