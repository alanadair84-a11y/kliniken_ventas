import { buildApp } from './app.js';

const app = buildApp();
const port = Number(process.env.PORT || 3100);
// Solo escucha en el propio VPS; el proxy (nginx) es quien la publica por HTTPS
app.listen({ host: '127.0.0.1', port }).catch((err) => {
  app.log.error(err);
  process.exit(1);
});
