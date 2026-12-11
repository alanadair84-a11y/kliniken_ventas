import { buildApp } from './app.js';
import { startPushScheduler } from './push.js';
import { startMaintenance } from './merge.js';

const app = buildApp();
const port = Number(process.env.PORT || 3100);
// Solo escucha en el propio VPS; el proxy (nginx) es quien la publica por HTTPS
app.listen({ host: '127.0.0.1', port }).then(() => { startMaintenance(app.log); startPushScheduler(app.log); }).catch((err) => {
  app.log.error(err);
  process.exit(1);
});
