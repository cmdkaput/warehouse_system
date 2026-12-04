import { createApp } from './app.js';
import { createContainer } from './container.js';
import { seedIfEmpty } from './db/seed.js';

const container = createContainer();
seedIfEmpty(container);

const { port } = container.config;
createApp(container).listen(port, () => {
  console.log(`Складський облік запущено: http://localhost:${port}`);
  console.log(`База даних: ${container.db.file}`);
});
