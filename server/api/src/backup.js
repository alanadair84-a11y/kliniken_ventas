// Vigilancia de los respaldos: el iMac avisa aquí cada noche si se trajo bien la copia.
// Si falla, o si pasan más de 26 horas sin noticias, se manda un aviso a los administradores.
import crypto from 'node:crypto';
import { q } from './db.js';
import { sendTo } from './push.js';

const MAX_HOURS = 26;
let lastAlertAt = 0;

export async function ensureBackupTables() {
  await q(`CREATE TABLE IF NOT EXISTS backup_reports (
    id     BIGSERIAL PRIMARY KEY,
    at     TIMESTAMPTZ NOT NULL DEFAULT now(),
    ok     BOOLEAN NOT NULL,
    detail TEXT)`);
}

const tokenOk = (header) => {
  const want = process.env.BACKUP_TOKEN || '';
  const got = String(header || '').replace(/^Backup\s+/i, '');
  if (want.length < 32 || got.length !== want.length) return false;
  return crypto.timingSafeEqual(Buffer.from(got), Buffer.from(want));
};

export async function alertAdmins(body) {
  const { rows } = await q(
    `SELECT s.endpoint, s.keys FROM push_subscriptions s JOIN users u ON u.id = s.user_id
      WHERE u.role = 'Administrador' AND u.is_active`);
  let sent = 0;
  for (const s of rows) if (await sendTo(s, { title: '⚠️ Respaldo', body, url: '/', tag: 'respaldo' })) sent++;
  return sent;
}

export function backupRoutes(app) {
  app.post('/backup/report', async (req, reply) => {
    if (!tokenOk(req.headers.authorization)) return reply.code(401).send({ error: 'No autorizado' });
    const ok = req.body?.ok === true;
    const detail = String(req.body?.detail || '').slice(0, 2000);
    await q('INSERT INTO backup_reports (ok, detail) VALUES ($1, $2)', [ok, detail]);
    await q("DELETE FROM backup_reports WHERE at < now() - interval '180 days'");
    if (!ok) await alertAdmins(`El respaldo de anoche tuvo un problema: ${detail || 'sin detalle'}`);
    return { ok: true };
  });
}

// Lo llama el mantenimiento cada 10 minutos
export async function checkBackupsFresh(now = Date.now()) {
  if (!process.env.BACKUP_TOKEN) return false;
  const { rows: [r] } = await q('SELECT max(at) AS last_ok, count(*) AS n FROM backup_reports WHERE ok');
  if (!r || Number(r.n) === 0) return false; // todavía no se configura el iMac
  const hours = (now - new Date(r.last_ok).getTime()) / 3600000;
  if (hours < MAX_HOURS || now - lastAlertAt < 24 * 3600000) return false;
  lastAlertAt = now;
  await alertAdmins(`Hace ${Math.floor(hours)} horas que no llega un respaldo al iMac. Revisa que esté encendido y con internet.`);
  return true;
}
